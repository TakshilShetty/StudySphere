const fs = require('fs');
const path = require('path');
const Resource = require('../models/Resource');
const Subject = require('../models/Subject');
const Review = require('../models/Review');
const Bookmark = require('../models/Bookmark');
const Report = require('../models/Report');
const ViewHistory = require('../models/ViewHistory');
const VerificationLog = require('../models/VerificationLog');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { UPLOAD, SETTINGS, WHOLE_SUBJECT_CATEGORIES, CATEGORY_LABELS, FILE_TYPES, isPublicResource } = require('../config/constants');
const { collapse, parseTags } = require('../utils/normalize');
const { findExactDuplicate, findSimilarResources } = require('../utils/duplicateCheck');
const { recalculateReputation } = require('../utils/reputation');
const { rescoreResource } = require('../utils/ranking');
const { computeQuality } = require('../utils/quality');
const { relatedTo } = require('../utils/recommend');
const { serializeResource, personRef, idOf } = require('../utils/serialize');

const logError = (label) => (err) => console.error(`${label}:`, err.message);

// ── helpers ──────────────────────────────────────────────────────────────────

const isOwner = (resource, user) => !!user && idOf(resource.uploader) === String(user._id);
const isOwnerOrAdmin = (resource, user) => !!user && (user.role === 'admin' || isOwner(resource, user));
const isStaff = (user) => !!user && (user.role === 'admin' || user.role === 'senior');

/**
 * Public notes are visible to everyone. Pending / rejected / removed notes are visible only to
 * their owner, admins, and senior verifiers (who need to review them; removed ones excepted).
 */
const canView = (resource, user) =>
  isPublicResource(resource) || isOwnerOrAdmin(resource, user) || (!!user && user.role === 'senior' && resource.status !== 'removed');

const filePathOf = (resource) => path.join(UPLOAD.DIR, path.basename(resource.file.storedName));
const removeFileSafe = (resource) => fs.promises.unlink(filePathOf(resource)).catch(() => {});

const POPULATE = [
  { path: 'uploader', select: 'name reputation' },
  { path: 'subject', select: 'name code university course semester' },
  { path: 'verification.verifiedBy', select: 'name designation department' },
];

/** Validates the chosen unit against the subject and the category's rules. Returns the unit or null. */
function resolveUnit(subject, unitId, category) {
  if (!unitId) {
    if (!WHOLE_SUBJECT_CATEGORIES.includes(category)) {
      throw new AppError(`Please choose a unit for ${CATEGORY_LABELS[category]}`, 400, { errors: { unitId: 'Unit is required for this category' } });
    }
    return null;
  }
  const unit = subject.units.id(unitId);
  if (!unit) throw new AppError('That unit does not belong to the selected subject', 400, { errors: { unitId: 'Unit not found in this subject' } });
  return unit;
}

function downloadName(title, kind = 'pdf') {
  const clean = collapse(title).replace(/[^\p{L}\p{N}\s\-_.()]/gu, '').trim().slice(0, 100) || 'studysphere-notes';
  return `${clean}${(FILE_TYPES[kind] || FILE_TYPES.pdf).ext}`;
}

function setFileHeaders(res, disposition, name, mime) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  res.setHeader('Content-Type', mime || 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

const applySubject = (doc, subject) => {
  doc.subjectName = subject.name;
  doc.subjectCode = subject.code || null;
  doc.subjectAcronym = subject.acronym || '';
  doc.university = subject.university;
  doc.course = subject.course;
  doc.semester = subject.semester;
};

/** Recomputes the stored completeness checks for a resource document. */
async function refreshQuality(resource, { similarCount } = {}) {
  let similar = similarCount;
  if (similar === undefined) {
    similar = (await findSimilarResources({ subjectId: resource.subject, unitId: resource.unit, category: resource.category, title: resource.title, excludeId: resource._id })).length;
  }
  const q = computeQuality({
    title: resource.title,
    description: resource.description,
    tags: resource.tags,
    hasSubject: !!resource.subject,
    unitNumber: resource.unitNumber,
    category: resource.category,
    academicYear: resource.academicYear,
    file: { kind: resource.file.kind, pageCount: resource.file.pageCount },
    similarCount: similar,
  });
  resource.quality = { checks: q.checks, missing: q.missing };
  resource.markModified('quality');
}

/**
 * After the uploader edits a note:
 *  - "changes requested" / "rejected" notes go back to the senior queue as a new revision;
 *  - a verified note whose content changed loses its badge until a senior reviews it again,
 *    because the badge vouches for the content that was reviewed.
 */
async function handleRevision(resource, actor, { contentChanged }) {
  const from = resource.verificationStatus || 'pending';
  let action = null;
  let comment = '';
  if (from === 'changes_requested' || from === 'rejected') {
    action = 'resubmitted';
    comment = 'Updated by the uploader and resubmitted for review';
  } else if (from === 'verified' && contentChanged) {
    action = 'reset';
    comment = 'Edited after verification, so it needs to be reviewed again';
  }
  if (!action) return null;

  resource.verificationStatus = 'pending';
  resource.revision = (resource.revision || 1) + 1;
  resource.resubmittedAt = new Date();
  resource.verification.verifiedBy = null;
  resource.verification.verifiedAt = null;
  resource.verification.log = null;
  const log = await VerificationLog.create({
    resource: resource._id,
    actor: actor._id,
    action,
    fromStatus: from,
    toStatus: 'pending',
    comment,
    revision: resource.revision,
    resourceTitle: resource.title,
  });
  return log;
}

/** Deletes a resource and everything that points at it. Used by owners and by admin "purge". */
async function purgeResource(resource) {
  await Promise.all([
    Review.deleteMany({ resource: resource._id }),
    Bookmark.deleteMany({ resource: resource._id }),
    Report.deleteMany({ resource: resource._id }),
    ViewHistory.deleteMany({ resource: resource._id }),
  ]);
  await Resource.deleteOne({ _id: resource._id });
  await removeFileSafe(resource);
  await recalculateReputation(resource.uploader).catch(logError('reputation refresh'));
}

// Count a download at most once per visitor per resource per hour so refreshing can't inflate the numbers.
const recentDownloads = new Map();
setInterval(() => {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [key, ts] of recentDownloads) if (ts < cutoff) recentDownloads.delete(key);
}, 10 * 60 * 1000).unref();

function shouldCountDownload(req, resourceId) {
  const visitor = req.user ? `u:${req.user._id}` : `ip:${req.ip}`;
  const key = `${visitor}:${resourceId}`;
  const last = recentDownloads.get(key);
  if (last && Date.now() - last < 60 * 60 * 1000) return false;
  recentDownloads.set(key, Date.now());
  return true;
}

// ── controllers ──────────────────────────────────────────────────────────────

// POST /api/resources  (multipart: file + fields)
exports.createResource = asyncHandler(async (req, res) => {
  const { title, description, category, subjectId, unitId, tags, academicYear, force } = req.body;

  const subject = await Subject.findById(subjectId);
  if (!subject) throw new AppError('Subject not found', 404, { errors: { subjectId: 'Subject not found' } });
  const unit = resolveUnit(subject, unitId, category);

  // 1) Identical file already in the library: always blocked.
  const duplicate = await findExactDuplicate(req.fileHash);
  if (duplicate) {
    throw new AppError('This exact file has already been uploaded', 409, {
      errorCode: 'DUPLICATE_FILE',
      details: { existing: serializeResource(duplicate) },
    });
  }

  // 2) Near-identical title in the same place: warn, but let the uploader confirm with force=true.
  const similar = await findSimilarResources({ subjectId: subject._id, unitId: unit ? unit._id : null, category, title });
  if (similar.length && !force) {
    throw new AppError('Similar notes already exist here. Check them before uploading', 409, {
      errorCode: 'SIMILAR_RESOURCE',
      details: { similar },
    });
  }

  const status = SETTINGS.REQUIRE_APPROVAL && req.user.role !== 'admin' ? 'pending' : 'approved';
  const resource = new Resource({
    title: collapse(title),
    description: description ? description.trim() : '',
    category,
    subject: subject._id,
    unit: unit ? unit._id : null,
    unitNumber: unit ? unit.number : null,
    unitName: unit ? unit.name : null,
    academicYear: academicYear || null,
    uploader: req.user._id,
    uploaderName: req.user.name,
    file: {
      storedName: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      mimeType: req.fileInfo.mime,
      kind: req.fileInfo.kind,
      pageCount: req.fileInfo.pageCount,
      hash: req.fileHash,
    },
    tags: parseTags(tags),
    status,
    verificationStatus: 'pending',
  });
  applySubject(resource, subject);
  await refreshQuality(resource, { similarCount: similar.length });
  await resource.save();

  await recalculateReputation(req.user._id).catch(logError('reputation refresh'));
  await resource.populate(POPULATE);

  res.status(201).json({
    success: true,
    message:
      status === 'pending'
        ? 'Uploaded. It will appear once a moderator approves it'
        : 'Uploaded! It’s live now and has been sent to a senior for verification',
    data: serializeResource(resource, {}, { privateView: true }),
  });
});

// GET /api/resources/similar?subjectId=&unitId=&category=&title=  (pre-upload duplicate warning)
exports.checkSimilar = asyncHandler(async (req, res) => {
  const { subjectId, unitId, category, title } = req.query;
  const similar = await findSimilarResources({ subjectId, unitId: unitId || null, category, title });
  res.json({ success: true, data: similar });
});

// POST /api/resources/quality-check — the checklist shown before submitting (no file needed)
exports.qualityCheck = asyncHandler(async (req, res) => {
  const { title, description, tags, subjectId, unitId, category, academicYear, excludeId, fileKind, pageCount } = req.body;
  let unitNumber = null;
  let similar = [];
  const subject = subjectId ? await Subject.findById(subjectId).select('units').lean() : null;
  if (subject && unitId) {
    const u = subject.units.find((x) => String(x._id) === unitId);
    unitNumber = u ? u.number : null;
  }
  if (subject && title && title.length >= 3 && category) {
    similar = await findSimilarResources({ subjectId, unitId: unitId || null, category, title, excludeId: excludeId || null });
  }
  const q = computeQuality({
    title,
    description,
    tags: parseTags(tags || []),
    hasSubject: !!subject,
    unitNumber,
    category,
    academicYear,
    file: fileKind ? { kind: fileKind, pageCount: pageCount || null } : null,
    similarCount: similar.length,
  });
  res.json({ success: true, data: { ...q, complete: q.missing.length === 0, similar } });
});

// GET /api/resources/:id
exports.getResource = asyncHandler(async (req, res) => {
  const resource = await Resource.findById(req.params.id)
    .populate('uploader', 'name reputation university course createdAt')
    .populate('subject', 'name code university course semester')
    .populate('verification.verifiedBy', 'name designation department')
    .populate('verification.reviewedBy', 'name designation department');
  if (!resource || !canView(resource, req.user)) throw new AppError('Resource not found', 404);

  const owner = isOwner(resource, req.user);
  const privateView = owner || isStaff(req.user);

  Resource.updateOne({ _id: resource._id }, { $inc: { viewCount: 1 } }).catch(logError('view count'));
  if (req.user && !owner) {
    ViewHistory.updateOne(
      { user: req.user._id, resource: resource._id },
      { $set: { viewedAt: new Date() }, $inc: { views: 1 } },
      { upsert: true }
    ).catch(logError('view history'));
  }

  const [bookmark, myReview, related, history] = await Promise.all([
    req.user ? Bookmark.exists({ user: req.user._id, resource: resource._id }) : null,
    req.user ? Review.findOne({ user: req.user._id, resource: resource._id }).lean() : null,
    relatedTo(resource),
    privateView ? VerificationLog.find({ resource: resource._id }).sort({ createdAt: -1 }).limit(20).populate('actor', 'name role designation').lean() : [],
  ]);

  res.json({
    success: true,
    data: {
      ...serializeResource(
        resource,
        {
          isBookmarked: !!bookmark,
          isOwner: owner,
          canEdit: isOwnerOrAdmin(resource, req.user),
        },
        { privateView }
      ),
      uploader: {
        id: idOf(resource.uploader),
        name: resource.uploader.name,
        reputation: resource.uploader.reputation,
        badge: resource.uploader.get('badge'),
        university: resource.uploader.university,
        course: resource.uploader.course,
        memberSince: resource.uploader.createdAt,
      },
      myReview: myReview ? { id: idOf(myReview), rating: myReview.rating, comment: myReview.comment, updatedAt: myReview.updatedAt } : null,
      related: related.map((r) => serializeResource(r)),
      verificationHistory: history.map((h) => ({
        id: idOf(h),
        action: h.action,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        comment: h.comment,
        revision: h.revision,
        actor: h.actor ? { ...personRef(h.actor), role: h.actor.role } : null,
        createdAt: h.createdAt,
      })),
    },
  });
});

async function sendStoredFile(req, res, next, { disposition }) {
  const resource = await Resource.findById(req.params.id).select('title status verificationStatus uploader file');
  if (!resource || !canView(resource, req.user)) throw new AppError('Resource not found', 404);
  const kind = resource.file.kind || 'pdf';
  if (disposition === 'inline' && kind !== 'pdf') {
    throw new AppError('Preview is only available for PDFs. Download the file to open it', 415, { errorCode: 'NO_PREVIEW' });
  }

  const file = filePathOf(resource);
  try {
    await fs.promises.access(file, fs.constants.R_OK);
  } catch {
    throw new AppError('The file for this note is missing from storage. Please report it so an admin can fix it', 404, { errorCode: 'FILE_MISSING' });
  }

  if (disposition === 'attachment' && shouldCountDownload(req, resource._id)) {
    Resource.updateOne({ _id: resource._id }, { $inc: { downloadCount: 1 } })
      .then(() => rescoreResource(resource._id))
      .catch(logError('download count'));
  }

  setFileHeaders(res, disposition, downloadName(resource.title, kind), (FILE_TYPES[kind] || FILE_TYPES.pdf).mime);
  res.setHeader('Cache-Control', isPublicResource(resource) ? 'private, max-age=600' : 'private, no-store');
  res.sendFile(file, (err) => {
    if (err && !res.headersSent) next(err);
  });
}

// GET /api/resources/:id/preview  — streams a PDF inline so it can be shown in an <iframe>
exports.previewFile = asyncHandler((req, res, next) => sendStoredFile(req, res, next, { disposition: 'inline' }));

// GET /api/resources/:id/download
exports.downloadFile = asyncHandler((req, res, next) => sendStoredFile(req, res, next, { disposition: 'attachment' }));

// PUT /api/resources/:id  (owner or admin) — edit details; resubmits notes that needed changes
exports.updateResource = asyncHandler(async (req, res) => {
  const resource = await Resource.findById(req.params.id);
  if (!resource) throw new AppError('Resource not found', 404);
  if (!isOwnerOrAdmin(resource, req.user)) throw new AppError('You can only edit your own uploads', 403);

  const { title, description, tags, category, unitId, academicYear, clearUnit } = req.body;
  const before = { title: resource.title, description: resource.description, category: resource.category, unit: String(resource.unit) };

  if (category !== undefined || unitId !== undefined || clearUnit) {
    const subject = await Subject.findById(resource.subject);
    if (!subject) throw new AppError('Subject not found', 404);
    const nextCategory = category !== undefined ? category : resource.category;
    const nextUnitId = clearUnit ? null : unitId !== undefined ? unitId : resource.unit ? String(resource.unit) : null;
    const unit = resolveUnit(subject, nextUnitId, nextCategory);
    resource.category = nextCategory;
    resource.unit = unit ? unit._id : null;
    resource.unitNumber = unit ? unit.number : null;
    resource.unitName = unit ? unit.name : null;
  }
  if (title !== undefined) resource.title = collapse(title);
  if (description !== undefined) resource.description = description;
  if (tags !== undefined) resource.tags = parseTags(tags);
  if (academicYear !== undefined) resource.academicYear = academicYear || null;

  const contentChanged =
    before.title !== resource.title || before.description !== resource.description || before.category !== resource.category || before.unit !== String(resource.unit);

  await refreshQuality(resource);
  const log = await handleRevision(resource, req.user, { contentChanged });
  await resource.save();
  await resource.populate(POPULATE);

  res.json({
    success: true,
    message: log ? (log.action === 'resubmitted' ? 'Updated and resubmitted for senior review' : 'Updated. It will be re-verified by a senior') : 'Note updated',
    data: serializeResource(resource, {}, { privateView: true }),
  });
});

// PUT /api/resources/:id/file  (owner only, multipart "file") — replace the uploaded file
exports.replaceFile = asyncHandler(async (req, res) => {
  const resource = await Resource.findById(req.params.id);
  if (!resource) throw new AppError('Resource not found', 404);
  if (!isOwner(resource, req.user)) throw new AppError('Only the uploader can replace the file', 403);

  const duplicate = await findExactDuplicate(req.fileHash);
  if (duplicate && String(duplicate._id) !== String(resource._id)) {
    throw new AppError('This exact file is already on StudySphere as another note', 409, { errorCode: 'DUPLICATE_FILE', details: { existing: serializeResource(duplicate) } });
  }
  if (resource.file.hash === req.fileHash) throw new AppError('This is the same file that is already attached', 400, { errors: { file: 'Same file as before' } });

  const oldFile = filePathOf(resource);
  resource.file = {
    storedName: req.file.filename,
    originalName: req.file.originalname,
    size: req.file.size,
    mimeType: req.fileInfo.mime,
    kind: req.fileInfo.kind,
    pageCount: req.fileInfo.pageCount,
    hash: req.fileHash,
  };
  await refreshQuality(resource);
  const log = await handleRevision(resource, req.user, { contentChanged: true });
  await resource.save();
  fs.promises.unlink(oldFile).catch(() => {});
  await resource.populate(POPULATE);

  res.json({
    success: true,
    message: log ? (log.action === 'resubmitted' ? 'File replaced and resubmitted for senior review' : 'File replaced. It will be re-verified by a senior') : 'File replaced',
    data: serializeResource(resource, {}, { privateView: true }),
  });
});

// DELETE /api/resources/:id  (owner or admin)
exports.deleteResource = asyncHandler(async (req, res) => {
  const resource = await Resource.findById(req.params.id);
  if (!resource) throw new AppError('Resource not found', 404);
  if (!isOwnerOrAdmin(resource, req.user)) throw new AppError('You can only delete your own uploads', 403);

  await purgeResource(resource);
  res.json({ success: true, message: 'Note deleted' });
});

exports.purgeResource = purgeResource;
exports.canView = canView;
exports.isOwnerOrAdmin = isOwnerOrAdmin;
exports.POPULATE = POPULATE;
