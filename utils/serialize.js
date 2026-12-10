// Shapes database documents into the JSON the frontend receives.
// Internal fields (file hash, stored filename, __v) are never exposed.

const { CATEGORY_LABELS, badgeFor, PAGINATION, QUALITY_LEVELS, FILE_TYPES } = require('../config/constants');
const { qualityLevel, isGenuinelyVerified } = require('./quality');

const round = (n, d = 2) => Math.round((Number(n) || 0) * 10 ** d) / 10 ** d;
const plain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);
const idOf = (v) => (v && v._id ? String(v._id) : v ? String(v) : null);

function serializeUploader(u) {
  if (!u || u.name === undefined) return u ? { id: idOf(u) } : null;
  return { id: idOf(u), name: u.name, reputation: u.reputation || 0, badge: badgeFor(u.reputation || 0) };
}

function serializeSubjectRef(s) {
  if (!s || s.name === undefined) return s ? { id: idOf(s) } : null;
  return {
    id: idOf(s),
    name: s.name,
    code: s.code || null,
    university: s.university,
    course: s.course,
    semester: s.semester,
  };
}

const personRef = (p) => (p && p.name !== undefined ? { id: idOf(p), name: p.name, designation: p.designation || null, department: p.department || null } : null);

/**
 * Verification block. Public viewers see the badge and the verifier's comment; the uploader,
 * seniors and admins (privateView) also see rejection reasons and requested changes.
 */
function serializeVerification(r, privateView = false) {
  const v = r.verification || {};
  const status = r.verificationStatus || 'pending';
  const verified = isGenuinelyVerified(r);
  const out = { status: verified ? 'verified' : status === 'verified' ? 'pending' : status, isVerified: verified };
  if (verified) {
    out.verifiedAt = v.verifiedAt;
    out.verifiedBy = personRef(v.verifiedBy);
    out.comment = v.comment || '';
  }
  if (privateView) {
    out.reviewedAt = v.reviewedAt || null;
    out.reviewedBy = personRef(v.reviewedBy);
    if (!verified && v.comment) out.feedback = v.comment;
    out.revision = r.revision || 1;
    out.resubmittedAt = r.resubmittedAt || null;
  }
  return out;
}

function serializeQuality(r, privateView = false) {
  const level = qualityLevel(r);
  const q = r.quality || {};
  return { level, label: QUALITY_LEVELS[level], missing: q.missing || [], ...(privateView && { checks: q.checks || {} }) };
}

function serializeResource(resource, extra = {}, { privateView = false } = {}) {
  const r = plain(resource);
  const id = idOf(r);
  const kind = (r.file && r.file.kind) || 'pdf';
  return {
    id,
    title: r.title,
    description: r.description || '',
    category: r.category,
    categoryLabel: CATEGORY_LABELS[r.category],
    subject: serializeSubjectRef(r.subject),
    unit: r.unit ? { id: idOf(r.unit), number: r.unitNumber, name: r.unitName } : null,
    uploader: serializeUploader(r.uploader),
    file: r.file ? { originalName: r.file.originalName, size: r.file.size, mimeType: r.file.mimeType, kind, kindLabel: FILE_TYPES[kind] ? FILE_TYPES[kind].label : 'File', pageCount: r.file.pageCount || null, previewable: kind === 'pdf' } : null,
    university: r.university || (r.subject && r.subject.university) || null,
    course: r.course || (r.subject && r.subject.course) || null,
    semester: r.semester || (r.subject && r.subject.semester) || null,
    academicYear: r.academicYear || null,
    verification: serializeVerification(r, privateView),
    quality: serializeQuality(r, privateView),
    tags: r.tags || [],
    status: r.status,
    moderationNote: r.moderationNote || undefined,
    avgRating: round(r.avgRating),
    reviewCount: r.reviewCount || 0,
    downloadCount: r.downloadCount || 0,
    viewCount: r.viewCount || 0,
    score: round(r.score),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    previewUrl: `/api/resources/${id}/preview`,
    downloadUrl: `/api/resources/${id}/download`,
    ...extra,
  };
}

function serializeSubject(subject) {
  const s = plain(subject);
  return {
    id: idOf(s),
    university: s.university,
    course: s.course,
    semester: s.semester,
    name: s.name,
    code: s.code || null,
    acronym: s.acronym ? s.acronym.toUpperCase() : null,
    units: (s.units || [])
      .map((u) => ({ id: idOf(u), number: u.number, name: u.name }))
      .sort((a, b) => a.number - b.number),
    createdAt: s.createdAt,
  };
}

function parsePagination(query = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(PAGINATION.MAX_LIMIT, Math.max(1, parseInt(query.limit, 10) || PAGINATION.DEFAULT_LIMIT));
  return { page, limit, skip: (page - 1) * limit };
}

function paginationMeta(page, limit, total) {
  return { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

module.exports = {
  serializeResource,
  serializeVerification,
  personRef,
  serializeSubject,
  serializeUploader,
  serializeSubjectRef,
  parsePagination,
  paginationMeta,
  idOf,
  round,
};
