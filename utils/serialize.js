'use strict';
const { CATEGORY_LABELS } = require('../config/constants');
const { qualityLabel } = require('./quality');

/**
 * Shapes a material for the API.
 *
 * The badge flag is computed here from stored verification evidence, so a
 * client cannot ask for one and a pending item can never be presented as
 * verified. Reviewer identity is included only on the detail view.
 */
function serializeMaterial(material, { viewer = null, detailed = false } = {}) {
  if (!material) return null;
  const m = typeof material.toObject === 'function' ? material.toObject({ virtuals: true }) : material;

  const badgeIsGenuine =
    m.verificationStatus === 'verified' &&
    !!m.verification?.record &&
    !!m.verification?.verifiedBy &&
    m.verification?.verifiedRevision === m.revision;

  const isOwner = viewer && String(m.uploader?._id || m.uploader) === String(viewer._id);
  const isStaff = viewer && (viewer.role === 'admin' || viewer.role === 'senior');

  const out = {
    id: String(m._id),
    title: m.title,
    description: m.description,
    category: m.category,
    categoryLabel: CATEGORY_LABELS[m.category] || m.category,

    academic: {
      schemeId: String(m.scheme?._id || m.scheme || ''),
      schemeName: m.schemeName,
      groupId: String(m.group?._id || m.group || ''),
      groupName: m.groupName,
      groupCode: m.groupCode,
      subjectId: String(m.subject?._id || m.subject || ''),
      subjectName: m.subjectName,
      subjectCode: m.subjectCode,
      unitId: String(m.unit || ''),
      unitNumber: m.unitNumber,
      unitName: m.unitName,
      yearOfStudy: m.yearOfStudy,
      semester: m.semester,
    },
    examSession: m.examSession,

    uploader: { id: String(m.uploader?._id || m.uploader || ''), name: m.uploaderName || m.uploader?.name || 'Unknown' },
    file: m.file
      ? { originalName: m.file.originalName, size: m.file.size, kind: m.file.kind, pageCount: m.file.pageCount }
      : null,
    externalLink: m.externalLink ? { url: m.externalLink.url, provider: m.externalLink.provider, note: m.externalLink.note } : null,
    tags: m.tags || [],

    isVerified: badgeIsGenuine,
    verificationStatus: m.verificationStatus,
    verificationLabel: qualityLabel(m),
    revision: m.revision,

    stats: {
      avgRating: Number((m.avgRating || 0).toFixed(2)),
      reviewCount: m.reviewCount || 0,
      downloadCount: m.downloadCount || 0,
      viewCount: m.viewCount || 0,
    },
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };

  // Who verified it, and when, is shown on the detail view only.
  if (badgeIsGenuine) {
    out.verifiedBy = { name: m.verification.verifiedByName || '', at: m.verification.verifiedAt };
  }

  if (detailed) {
    out.quality = { missing: m.quality?.missing || [], score: m.quality?.score || 0, checks: m.quality?.checks || {} };
    out.sourceLabel = m.sourceLabel || '';
    out.sourceUrl = m.sourceUrl || '';
    out.licenceNote = m.licenceNote || '';
    out.isSample = !!m.isSample;
  }

  // Review feedback is private to the uploader and to staff.
  if (isOwner || isStaff) {
    out.moderationStatus = m.moderationStatus;
    out.reviewFeedback = m.verification?.comment || '';
    out.reviewedAt = m.verification?.reviewedAt || null;
    out.resubmittedAt = m.resubmittedAt || null;
  }
  if (isStaff) {
    out.reportCount = m.reportCount || 0;
    out.hiddenByReports = !!m.hiddenByReports;
    out.uploaderEmail = m.uploader?.email || undefined;
  }

  return out;
}

/** Shapes a subject, including per-unit counts. */
function serializeSubject(subject, { includeUnits = true } = {}) {
  if (!subject) return null;
  const s = typeof subject.toObject === 'function' ? subject.toObject({ virtuals: true }) : subject;
  const out = {
    id: String(s._id),
    name: s.name,
    code: s.code,
    slug: s.slug,
    acronym: s.acronym,
    yearOfStudy: s.yearOfStudy,
    semester: s.semester,
    electiveGroup: s.electiveGroup,
    credits: s.credits,
    unitCount: (s.units || []).length,
    materialCount: s.materialCount || 0,
    verifiedCount: s.verifiedCount || 0,
    syllabusVerified: !!s.syllabusVerified,
    source: s.source || '',
    sourceUrl: s.sourceUrl || '',
    note: s.note || '',
    groupId: String(s.group?._id || s.group || ''),
    groupName: s.group?.label || '',
    schemeId: String(s.scheme?._id || s.scheme || ''),
    schemeName: s.scheme?.name || '',
  };
  if (includeUnits) {
    out.units = (s.units || [])
      .slice()
      .sort((a, b) => a.number - b.number)
      .map((u) => ({
        id: String(u._id),
        number: u.number,
        name: u.name,
        titleVerified: !!u.titleVerified,
        materialCount: u.materialCount || 0,
        verifiedCount: u.verifiedCount || 0,
      }));
  }
  return out;
}

function serializeGroup(group) {
  if (!group) return null;
  const g = typeof group.toObject === 'function' ? group.toObject() : group;
  return {
    id: String(g._id),
    kind: g.kind,
    code: g.code,
    label: g.label,
    shortLabel: g.shortLabel,
    slug: g.slug,
    yearsOfStudy: g.yearsOfStudy || [],
    semesters: g.semesters || [],
    isCatalogued: !!g.isCatalogued,
    note: g.note || '',
    schemeId: String(g.scheme?._id || g.scheme || ''),
  };
}

function serializeUser(user) {
  if (!user) return null;
  const u = typeof user.toJSON === 'function' ? user.toJSON() : user;
  return {
    id: String(u.id || u._id),
    name: u.name,
    email: u.email,
    role: u.role,
    usn: u.usn || '',
    department: u.department || '',
    designation: u.designation || '',
    reputation: u.reputation || 0,
    badge: u.badge,
    isActive: u.isActive !== false,
    preferences: u.preferences || {},
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

function serializeVerificationRecord(record) {
  if (!record) return null;
  const r = typeof record.toObject === 'function' ? record.toObject() : record;
  return {
    id: String(r._id),
    action: r.action,
    fromStatus: r.fromStatus,
    toStatus: r.toStatus,
    comment: r.comment || '',
    revision: r.revision,
    actor: { id: String(r.actor?._id || r.actor || ''), name: r.actorName || r.actor?.name || '', role: r.actorRole || '' },
    materialTitle: r.materialTitle,
    subjectName: r.subjectName,
    unitNumber: r.unitNumber,
    createdAt: r.createdAt,
  };
}

module.exports = { serializeMaterial, serializeSubject, serializeGroup, serializeUser, serializeVerificationRecord };
