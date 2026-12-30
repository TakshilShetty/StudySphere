'use strict';
const fs = require('fs');
const { Material, Subject, User, VerificationRecord, ViewHistory, Review, Bookmark } = require('../models');
const { asyncHandler, AppError } = require('../middleware/errorHandler');
const { pick, stripTags, requireObjectId, parsePaging } = require('../middleware/validate');
const { resolveAcademicPath, assertCategory, assertExamSession } = require('../utils/academicPath');
const { runQualityChecks, checklist } = require('../utils/quality');
const { applyRankingFields, sortSpec } = require('../utils/ranking');
const { findDuplicates, duplicateWarnings } = require('../utils/duplicateCheck');
const { recomputeSubjectCounts } = require('../utils/counts');
const { serializeMaterial, serializeVerificationRecord } = require('../utils/serialize');
const { resolveStoredPath, discard } = require('../middleware/upload');
const { publicMatch, isPublicMaterial, SETTINGS, PAGINATION, CATEGORIES } = require('../config/constants');
const { notify } = require('../utils/notify');
const { publishVerificationChange } = require('../utils/events');
const { audit } = require('../utils/audit');

/** Fields a client may ever send. Everything else (verification, counts, role) is ignored. */
const CREATE_FIELDS = ['title', 'description', 'category', 'subjectId', 'unitId', 'schemeId', 'groupId', 'yearOfStudy', 'semester', 'examSession', 'tags', 'confirmDuplicate'];
const EDIT_FIELDS = ['title', 'description', 'category', 'subjectId', 'unitId', 'examSession', 'tags'];

function parseTags(value) {
  const raw = Array.isArray(value) ? value : String(value || '').split(',');
  return [...new Set(raw.map((t) => stripTags(t).toLowerCase().slice(0, 30)).filter((t) => t.length > 1))].slice(0, 8);
}

/** Can this viewer see this material at all? */
function canView(material, viewer) {
  if (isPublicMaterial(material)) return true;
  if (!viewer) return false;
  if (viewer.role === 'admin' || viewer.role === 'senior') return true;
  return String(material.uploader?._id || material.uploader) === String(viewer._id);
}

/* ────────────────────────────── Listing ────────────────────────────── */

/** GET /api/materials?subjectId=&unitId=&category=&verifiedOnly=&sort=&page= */
const listMaterials = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const filter = { ...publicMatch() };

  if (req.query.subjectId) filter.subject = requireObjectId(req.query.subjectId, 'subjectId');
  if (req.query.unitId) filter.unit = requireObjectId(req.query.unitId, 'unitId');
  if (req.query.groupId) filter.group = requireObjectId(req.query.groupId, 'groupId');
  if (req.query.category) filter.category = assertCategory(req.query.category);
  if (req.query.semester) filter.semester = Number(req.query.semester);
  if (req.query.yearOfStudy) filter.yearOfStudy = Number(req.query.yearOfStudy);
  if (['1', 'true', 'yes'].includes(String(req.query.verifiedOnly).toLowerCase())) {
    filter.verificationStatus = 'verified';
    filter['verification.record'] = { $ne: null };
  }

  const sort = sortSpec(String(req.query.sort || 'relevance'));
  const [items, total] = await Promise.all([
    Material.find(filter).sort(sort).skip(skip).limit(limit).populate('uploader', 'name'),
    Material.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      materials: items.map((m) => serializeMaterial(m, { viewer: req.user })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    },
  });
});

/** GET /api/materials/:id */
const getMaterial = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.id, 'id');
  const material = await Material.findById(id).populate('uploader', 'name email').populate('subject', 'name code units');
  if (!material) throw new AppError('That material could not be found', 404);
  if (!canView(material, req.user)) throw new AppError('That material could not be found', 404);

  // View history is per user, counted once per material. Two requests for the
  // same page at the same moment (React StrictMode in development, two tabs,
  // a double click) can both try to insert the first record; MongoDB then
  // rejects one with a duplicate-key error. Retry once, and never let view
  // tracking stop the material from opening.
  if (req.user) {
    const recordView = () => ViewHistory.updateOne(
      { user: req.user._id, material: material._id },
      { $set: { viewedAt: new Date(), subject: material.subject?._id || material.subject }, $inc: { viewCount: 1 } },
      { upsert: true }
    );
    try {
      await recordView();
    } catch (err) {
      if (err && err.code === 11000) await recordView().catch(() => {});
      else console.warn('[materials] could not record view:', err.message);
    }
    await Material.updateOne({ _id: material._id }, { $inc: { viewCount: 1 } }).catch(() => {});
  }

  const [history, related, myReview, bookmarked] = await Promise.all([
    VerificationRecord.find({ material: material._id }).sort({ createdAt: -1 }).limit(20),
    Material.find({ _id: { $ne: material._id }, subject: material.subject?._id || material.subject, unit: material.unit, ...publicMatch() })
      .sort({ score: -1 }).limit(6).select('title category verificationStatus revision verification avgRating reviewCount unitNumber subjectName'),
    req.user ? Review.findOne({ material: material._id, user: req.user._id }) : null,
    req.user ? Bookmark.exists({ material: material._id, user: req.user._id }) : null,
  ]);

  const isOwnerOrStaff = req.user && (req.user.role !== 'student' || String(material.uploader?._id || material.uploader) === String(req.user._id));

  res.json({
    success: true,
    data: {
      material: serializeMaterial(material, { viewer: req.user, detailed: true }),
      related: related.map((m) => serializeMaterial(m, { viewer: req.user })),
      myReview: myReview ? { rating: myReview.rating, comment: myReview.comment } : null,
      isBookmarked: !!bookmarked,
      // Decision history is shown to the uploader and to staff, not to every visitor.
      verificationHistory: isOwnerOrStaff ? history.map(serializeVerificationRecord) : [],
    },
  });
});

/* ────────────────────────────── Upload ────────────────────────────── */

/** GET /api/materials/upload-checklist — the pre-submit checklist and the four categories. */
const uploadChecklist = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      checklist: checklist(),
      categories: CATEGORIES,
      note: 'These checks cover completeness only. They do not confirm academic accuracy, and they never grant a Senior Verified badge.',
      maxFileSizeMb: require('../config/constants').UPLOAD.MAX_MB,
      acceptedTypes: ['pdf', 'docx', 'pptx'],
    },
  });
});

/**
 * POST /api/materials/check-duplicate
 * Lets the upload form warn before the file is sent, using title similarity.
 */
const checkDuplicate = asyncHandler(async (req, res) => {
  const body = pick(req.body, ['title', 'subjectId', 'unitId', 'category']);
  if (!body.subjectId || !body.unitId) throw new AppError('Choose a subject and unit first', 400);
  const found = await findDuplicates({
    subjectId: requireObjectId(body.subjectId, 'subjectId'),
    unitId: requireObjectId(body.unitId, 'unitId'),
    category: assertCategory(body.category),
    title: stripTags(body.title || ''),
  });
  res.json({ success: true, data: { warnings: duplicateWarnings(found), hasExact: !!found.sameUnit } });
});

/**
 * POST /api/materials
 * Guided upload. The academic path is re-validated server-side from stored ids,
 * so a mismatched subject/unit pair or a missing unit is refused regardless of
 * what the client sent.
 */
const createMaterial = asyncHandler(async (req, res) => {
  const body = pick(req.body, CREATE_FIELDS);
  try {
    if (!req.fileInfo) throw new AppError('Please attach a PDF, Word or PowerPoint file', 400, { errors: { file: 'File is required' } });

    const title = stripTags(body.title || '');
    if (title.length < 3) throw new AppError('Please enter a title', 400, { errors: { title: 'Title is required' } });
    const category = assertCategory(body.category);
    const examSession = assertExamSession(body.examSession);

    // Mandatory unit, validated against the subject's own units.
    if (!body.unitId) throw new AppError('Choose the unit this material belongs to', 400, { errors: { unitId: 'Unit is required' } });
    const { resolved, subject } = await resolveAcademicPath(body);

    const found = await findDuplicates({
      hash: req.fileInfo.hash, subjectId: resolved.subject, unitId: resolved.unit, category, title,
    });
    if (found.sameUnit) {
      throw new AppError(`This exact file is already uploaded to this unit as "${found.sameUnit.title}"`, 409, {
        errors: { file: 'Duplicate file' }, duplicate: { id: String(found.sameUnit._id), title: found.sameUnit.title },
      });
    }

    const material = new Material({
      title,
      description: stripTags(body.description || '').slice(0, 1200),
      category,
      ...resolved,
      examSession,
      uploader: req.user._id,
      uploaderName: req.user.name,
      file: {
        storedName: req.fileInfo.storedName,
        originalName: req.fileInfo.originalName,
        size: req.fileInfo.size,
        mimeType: req.fileInfo.mimeType,
        kind: req.fileInfo.kind,
        pageCount: req.fileInfo.pageCount,
        hash: req.fileInfo.hash,
      },
      tags: parseTags(body.tags),
      // Always starts unverified. There is no way for a client to set this.
      verificationStatus: 'pending',
      moderationStatus: 'listed',
      revision: 1,
    });
    material.quality = runQualityChecks(material);
    applyRankingFields(material);
    await material.save();

    await VerificationRecord.create({
      material: material._id, actor: req.user._id, actorName: req.user.name, actorRole: req.user.role,
      action: 'resubmitted', fromStatus: null, toStatus: 'pending', revision: 1,
      comment: 'Submitted for senior review', materialTitle: material.title,
      subjectName: material.subjectName, unitNumber: material.unitNumber,
    });

    await recomputeSubjectCounts(resolved.subject);
    await audit(req, 'material.create', { targetType: 'Material', targetId: material._id, detail: { subject: subject.name, unit: resolved.unitNumber } });

    const seniors = await User.find({ role: 'senior', isActive: true }).select('_id').limit(50);
    await Promise.all(seniors.map((s) => notify(s._id, {
      type: 'senior_queue', title: 'New material awaiting review',
      body: `${material.subjectName} · Unit ${material.unitNumber}`, material: material._id, link: '/senior/queue',
    })));

    res.status(201).json({
      success: true,
      message: 'Uploaded and submitted for senior review',
      data: { material: serializeMaterial(material, { viewer: req.user, detailed: true }), warnings: duplicateWarnings(found) },
    });
  } catch (err) {
    // Never leave an orphan file behind when validation fails after the upload.
    if (req.fileInfo?.absolutePath) await discard(req.fileInfo.absolutePath);
    throw err;
  }
});

/**
 * PATCH /api/materials/:id
 * Owner or admin only. A material change that alters what a senior approved
 * invalidates the badge and sends it back for fresh review (brief §10).
 */
const updateMaterial = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.id, 'id');
  const material = await Material.findById(id);
  if (!material) throw new AppError('That material could not be found', 404);

  const isOwner = String(material.uploader) === String(req.user._id);
  if (!isOwner && req.user.role !== 'admin') throw new AppError('You can only edit your own uploads', 403);

  const body = pick(req.body, EDIT_FIELDS);
  const previousSubject = String(material.subject);
  let materialChange = false;

  if (body.title !== undefined) {
    const title = stripTags(body.title);
    if (title.length < 3) throw new AppError('Please enter a title', 400, { errors: { title: 'Title is required' } });
    if (title !== material.title) materialChange = true;
    material.title = title;
  }
  if (body.description !== undefined) material.description = stripTags(body.description).slice(0, 1200);
  if (body.tags !== undefined) material.tags = parseTags(body.tags);
  if (body.examSession !== undefined) material.examSession = assertExamSession(body.examSession);
  if (body.category !== undefined) {
    const category = assertCategory(body.category);
    if (category !== material.category) materialChange = true;
    material.category = category;
  }
  // Moving to another subject or unit is a material change by definition.
  if (body.subjectId || body.unitId) {
    const { resolved } = await resolveAcademicPath({
      subjectId: body.subjectId || material.subject,
      unitId: body.unitId || material.unit,
    });
    if (String(resolved.unit) !== String(material.unit) || String(resolved.subject) !== String(material.subject)) materialChange = true;
    Object.assign(material, resolved);
  }

  // Replacing the file always invalidates an existing badge.
  let replacedFile = null;
  if (req.fileInfo) {
    replacedFile = material.file?.storedName || null;
    material.file = {
      storedName: req.fileInfo.storedName, originalName: req.fileInfo.originalName,
      size: req.fileInfo.size, mimeType: req.fileInfo.mimeType, kind: req.fileInfo.kind,
      pageCount: req.fileInfo.pageCount, hash: req.fileInfo.hash,
    };
    materialChange = true;
  }

  const hadBadge = material.verificationStatus === 'verified';
  if (materialChange && hadBadge) {
    material.verificationStatus = 'pending';
    material.revision += 1;
    material.resubmittedAt = new Date();
    material.verification.verifiedBy = null;
    material.verification.verifiedByName = '';
    material.verification.verifiedAt = null;
    material.verification.verifiedRevision = null;
    material.verification.record = null;
    material.verification.comment = 'Sent for fresh review because the material changed after approval.';
  } else if (materialChange && material.verificationStatus === 'changes_requested') {
    // The uploader acted on the feedback: this is a resubmission.
    material.verificationStatus = 'resubmitted';
    material.revision += 1;
    material.resubmittedAt = new Date();
  }

  material.quality = runQualityChecks(material);
  applyRankingFields(material);
  await material.save();

  if (materialChange) {
    await VerificationRecord.create({
      material: material._id, actor: req.user._id, actorName: req.user.name, actorRole: req.user.role,
      action: hadBadge ? 'badge_invalidated' : 'resubmitted',
      fromStatus: hadBadge ? 'verified' : 'changes_requested', toStatus: material.verificationStatus,
      revision: material.revision,
      comment: hadBadge ? 'Approved content was changed, so the badge was removed pending fresh review' : 'Updated and resubmitted',
      materialTitle: material.title, subjectName: material.subjectName, unitNumber: material.unitNumber,
    });
  }

  if (replacedFile) await discard(resolveStoredPath(replacedFile));
  await recomputeSubjectCounts(material.subject);
  if (previousSubject !== String(material.subject)) await recomputeSubjectCounts(previousSubject);

  publishVerificationChange({
    materialId: material._id, subjectId: material.subject, unitId: material.unit,
    uploaderId: material.uploader, status: material.verificationStatus, title: material.title,
  });
  await audit(req, 'material.update', { targetType: 'Material', targetId: material._id, detail: { materialChange, badgeInvalidated: hadBadge && materialChange } });

  res.json({
    success: true,
    message: hadBadge && materialChange
      ? 'Saved. Because approved content changed, the Senior Verified badge was removed and it is queued for fresh review.'
      : 'Saved',
    data: { material: serializeMaterial(material, { viewer: req.user, detailed: true }) },
  });
});

/** DELETE /api/materials/:id — owner or admin. Soft removal keeps history intact. */
const removeMaterial = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.id, 'id');
  const material = await Material.findById(id);
  if (!material) throw new AppError('That material could not be found', 404);
  if (String(material.uploader) !== String(req.user._id) && req.user.role !== 'admin') {
    throw new AppError('You can only remove your own uploads', 403);
  }

  material.moderationStatus = 'removed';
  material.moderationNote = req.user.role === 'admin' ? 'Removed by an administrator' : 'Removed by the uploader';
  await material.save();
  await recomputeSubjectCounts(material.subject);
  publishVerificationChange({ materialId: material._id, subjectId: material.subject, unitId: material.unit, uploaderId: material.uploader, status: 'removed', title: material.title });
  await audit(req, 'material.remove', { targetType: 'Material', targetId: material._id });

  res.json({ success: true, message: 'Material removed' });
});

/* ──────────────────────── Preview and download ──────────────────────── */

/** Streams the stored file, enforcing visibility first. */
async function streamFile(req, res, { asDownload }) {
  const id = requireObjectId(req.params.id, 'id');
  const material = await Material.findById(id);
  if (!material) throw new AppError('That file could not be found', 404);
  if (!canView(material, req.user)) throw new AppError('That file could not be found', 404);
  if (SETTINGS.REQUIRE_LOGIN_FOR_DOWNLOAD && !req.user) throw new AppError('Please log in to open this file', 401);
  if (!material.file) {
    throw new AppError('This entry links to an external source and has no hosted file', 400, {
      errors: { file: 'External link only' }, externalLink: material.externalLink,
    });
  }

  const absolutePath = resolveStoredPath(material.file.storedName);
  if (!fs.existsSync(absolutePath)) throw new AppError('That file is no longer on the server', 410);

  if (asDownload) await Material.updateOne({ _id: material._id }, { $inc: { downloadCount: 1 } });

  const safeName = material.file.originalName.replace(/[^\w.\-() ]+/g, '_');
  res.setHeader('Content-Type', material.file.mimeType);
  res.setHeader('Content-Length', material.file.size);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Inline for preview, attachment for download; the filename is sanitised either way.
  res.setHeader('Content-Disposition', `${asDownload ? 'attachment' : 'inline'}; filename="${safeName}"`);
  res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
  fs.createReadStream(absolutePath).pipe(res);
}

const previewMaterial = asyncHandler((req, res) => streamFile(req, res, { asDownload: false }));
const downloadMaterial = asyncHandler((req, res) => streamFile(req, res, { asDownload: true }));

/* ────────────────────────────── My uploads ────────────────────────────── */

/** GET /api/materials/mine?status= — the uploader's own list, including pending and rejected. */
const myUploads = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const filter = { uploader: req.user._id, moderationStatus: { $ne: 'removed' } };
  if (req.query.status) {
    const status = String(req.query.status);
    const allowed = ['pending', 'verified', 'rejected', 'changes_requested', 'resubmitted'];
    if (!allowed.includes(status)) throw new AppError('Unknown status filter', 400);
    filter.verificationStatus = status;
  }

  const [items, total, counts] = await Promise.all([
    Material.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit),
    Material.countDocuments(filter),
    Material.aggregate([
      { $match: { uploader: req.user._id, moderationStatus: { $ne: 'removed' } } },
      { $group: { _id: '$verificationStatus', count: { $sum: 1 } } },
    ]),
  ]);

  res.json({
    success: true,
    data: {
      materials: items.map((m) => serializeMaterial(m, { viewer: req.user, detailed: true })),
      counts: Object.fromEntries(counts.map((c) => [c._id, c.count])),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    },
  });
});

module.exports = {
  listMaterials, getMaterial, createMaterial, updateMaterial, removeMaterial,
  previewMaterial, downloadMaterial, myUploads, uploadChecklist, checkDuplicate,
};
