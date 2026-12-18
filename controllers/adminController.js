'use strict';
const { User, Subject, Material, Report, AcademicGroup, Scheme, AuditLog, VerificationRecord } = require('../models');
const { asyncHandler, AppError } = require('../middleware/errorHandler');
const { pick, stripTags, requireObjectId, parsePaging, assertStrongPassword } = require('../middleware/validate');
const { serializeUser, serializeSubject, serializeMaterial } = require('../utils/serialize');
const { recomputeSubjectCounts } = require('../utils/counts');
const { audit } = require('../utils/audit');
const { notify } = require('../utils/notify');
const { SENIOR_EMAIL_DOMAINS, ROLES, PAGINATION, YEARS_OF_STUDY, ELECTIVE_GROUP_VALUES } = require('../config/constants');

/** GET /api/admin/overview */
const overview = asyncHandler(async (req, res) => {
  const [users, materials, verification, reports, subjects] = await Promise.all([
    User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
    Material.countDocuments({ moderationStatus: { $ne: 'removed' } }),
    Material.aggregate([
      { $match: { moderationStatus: { $ne: 'removed' } } },
      { $group: { _id: '$verificationStatus', count: { $sum: 1 } } },
    ]),
    Report.countDocuments({ status: 'open' }),
    Subject.countDocuments({ isActive: true }),
  ]);
  res.json({
    success: true,
    data: {
      users: Object.fromEntries(users.map((u) => [u._id, u.count])),
      materials,
      verification: Object.fromEntries(verification.map((v) => [v._id, v.count])),
      openReports: reports,
      subjects,
    },
  });
});

/* ───────────────────────────── Users ───────────────────────────── */

const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const filter = {};
  if (req.query.role && ROLES.includes(String(req.query.role))) filter.role = String(req.query.role);
  if (req.query.q) {
    const { escapeRegex } = require('../utils/normalize');
    const pattern = new RegExp(escapeRegex(String(req.query.q)), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }];
  }
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  res.json({
    success: true,
    data: { users: users.map(serializeUser), pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 } },
  });
});

/**
 * POST /api/admin/seniors
 * The ONLY way a Senior Verifier account comes into existence. Public
 * registration can never produce one.
 */
const createSenior = asyncHandler(async (req, res) => {
  const body = pick(req.body, ['name', 'email', 'password', 'department', 'designation']);
  const name = stripTags(body.name || '');
  const email = String(body.email || '').trim().toLowerCase();
  if (name.length < 2) throw new AppError('Enter the verifier name', 400, { errors: { name: 'Required' } });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new AppError('Enter a valid email address', 400, { errors: { email: 'Invalid email' } });
  if (SENIOR_EMAIL_DOMAINS.length) {
    const domain = email.split('@')[1];
    if (!SENIOR_EMAIL_DOMAINS.includes(domain)) {
      throw new AppError(`Senior accounts must use one of: ${SENIOR_EMAIL_DOMAINS.join(', ')}`, 400, { errors: { email: 'Domain not allowed' } });
    }
  }
  assertStrongPassword(body.password);
  if (await User.exists({ email })) throw new AppError('An account with that email already exists', 409, { errors: { email: 'Already registered' } });

  const senior = await User.create({
    name, email,
    passwordHash: await User.hashPassword(body.password),
    role: 'senior',
    department: stripTags(body.department || ''),
    designation: stripTags(body.designation || ''),
    createdBy: req.user._id,
  });
  await audit(req, 'senior.create', { targetType: 'User', targetId: senior._id, detail: { email } });
  await notify(senior._id, { type: 'account_notice', title: 'Senior Verifier access granted', body: 'You can now review submissions in the Senior portal.', link: '/senior/queue' });

  res.status(201).json({ success: true, message: 'Senior Verifier created', data: { user: serializeUser(senior) } });
});

/**
 * PATCH /api/admin/users/:id
 * Deliberately narrow. An admin may activate/deactivate and may set a role, but
 * cannot change another account's password, and cannot deactivate or demote
 * themselves (which would leave the system without an administrator).
 */
const updateUser = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.id, 'id');
  const body = pick(req.body, ['role', 'isActive', 'department', 'designation']);
  const user = await User.findById(id);
  if (!user) throw new AppError('That account does not exist', 404);

  if (String(user._id) === String(req.user._id) && (body.role !== undefined || body.isActive === false)) {
    throw new AppError('You cannot change your own role or deactivate your own account', 400);
  }

  if (body.role !== undefined) {
    if (!ROLES.includes(String(body.role))) throw new AppError('Unknown role', 400, { errors: { role: `One of: ${ROLES.join(', ')}` } });
    if (user.role === 'admin' && body.role !== 'admin') {
      const admins = await User.countDocuments({ role: 'admin', isActive: true });
      if (admins <= 1) throw new AppError('There must be at least one active administrator', 400);
    }
    user.role = String(body.role);
    // Changing a role ends that account's existing sessions.
    user.sessionsRevokedAt = new Date();
  }
  if (body.isActive !== undefined) {
    user.isActive = !!body.isActive;
    if (!user.isActive) user.sessionsRevokedAt = new Date();
  }
  if (body.department !== undefined) user.department = stripTags(body.department);
  if (body.designation !== undefined) user.designation = stripTags(body.designation);

  await user.save();
  await audit(req, 'user.update', { targetType: 'User', targetId: user._id, detail: body });
  res.json({ success: true, message: 'Account updated', data: { user: serializeUser(user) } });
});

/* ──────────────────────── Academic catalogue ──────────────────────── */

/**
 * POST /api/admin/subjects — admins only (brief §7).
 * A student calling this receives 403 from the role gate before reaching here.
 */
const createSubject = asyncHandler(async (req, res) => {
  const body = pick(req.body, ['schemeId', 'groupId', 'yearOfStudy', 'semester', 'name', 'code', 'electiveGroup', 'credits', 'units', 'source', 'sourceUrl', 'note', 'syllabusVerified']);
  const scheme = await Scheme.findById(requireObjectId(body.schemeId, 'schemeId'));
  const group = await AcademicGroup.findById(requireObjectId(body.groupId, 'groupId'));
  if (!scheme) throw new AppError('That scheme does not exist', 404);
  if (!group) throw new AppError('That branch or cycle does not exist', 404);

  const year = Number(body.yearOfStudy);
  if (!YEARS_OF_STUDY.includes(year)) throw new AppError('Choose a valid year of study', 400, { errors: { yearOfStudy: 'Invalid' } });
  if (body.electiveGroup && !ELECTIVE_GROUP_VALUES.includes(String(body.electiveGroup))) {
    throw new AppError('Unknown elective group', 400, { errors: { electiveGroup: 'Invalid' } });
  }

  const units = Array.isArray(body.units) ? body.units : [];
  if (!units.length) throw new AppError('A subject needs at least one unit', 400, { errors: { units: 'Add the units from the syllabus' } });

  const subject = await Subject.create({
    scheme: scheme._id, group: group._id, yearOfStudy: year,
    semester: body.semester ? Number(body.semester) : null,
    name: stripTags(body.name || ''), code: stripTags(body.code || '').toUpperCase(),
    electiveGroup: body.electiveGroup ? String(body.electiveGroup) : 'core',
    credits: body.credits ? Number(body.credits) : null,
    units: units.slice(0, 50).map((u, i) => ({
      number: Number(u.number) || i + 1,
      name: stripTags(u.name || `Unit ${i + 1}`),
      key: `unit-${Number(u.number) || i + 1}`,
      titleVerified: !!u.titleVerified,
    })),
    source: stripTags(body.source || ''), sourceUrl: stripTags(body.sourceUrl || ''),
    note: stripTags(body.note || ''), syllabusVerified: !!body.syllabusVerified,
    createdBy: req.user._id,
  });
  await audit(req, 'subject.create', { targetType: 'Subject', targetId: subject._id, detail: { name: subject.name } });
  res.status(201).json({ success: true, message: 'Subject added', data: { subject: serializeSubject(subject) } });
});

/**
 * PATCH /api/admin/subjects/:id
 * Renaming keeps the denormalised copies on existing materials in step.
 * Units are never silently deleted: removing one is refused while it still
 * holds material, so a note can never be orphaned.
 */
const updateSubject = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.id, 'id');
  const body = pick(req.body, ['name', 'code', 'electiveGroup', 'credits', 'units', 'isActive', 'source', 'sourceUrl', 'note', 'syllabusVerified']);
  const subject = await Subject.findById(id);
  if (!subject) throw new AppError('That subject does not exist', 404);

  if (body.name !== undefined) subject.name = stripTags(body.name);
  if (body.code !== undefined) subject.code = stripTags(body.code).toUpperCase();
  if (body.electiveGroup !== undefined) subject.electiveGroup = String(body.electiveGroup);
  if (body.credits !== undefined) subject.credits = body.credits === null ? null : Number(body.credits);
  if (body.isActive !== undefined) subject.isActive = !!body.isActive;
  if (body.source !== undefined) subject.source = stripTags(body.source);
  if (body.sourceUrl !== undefined) subject.sourceUrl = stripTags(body.sourceUrl);
  if (body.note !== undefined) subject.note = stripTags(body.note);
  if (body.syllabusVerified !== undefined) subject.syllabusVerified = !!body.syllabusVerified;

  if (Array.isArray(body.units)) {
    const keepIds = new Set(body.units.map((u) => String(u.id || '')).filter(Boolean));
    for (const unit of subject.units) {
      if (keepIds.has(String(unit._id))) continue;
      // eslint-disable-next-line no-await-in-loop
      const inUse = await Material.countDocuments({ unit: unit._id, moderationStatus: { $ne: 'removed' } });
      if (inUse) throw new AppError(`Unit ${unit.number} still has ${inUse} material(s) and cannot be removed`, 409);
    }
    const existing = new Map(subject.units.map((u) => [String(u._id), u]));
    subject.units = body.units.slice(0, 50).map((u, i) => {
      const prior = u.id ? existing.get(String(u.id)) : null;
      if (prior) {
        prior.number = Number(u.number) || prior.number;
        prior.name = stripTags(u.name || prior.name);
        prior.key = `unit-${prior.number}`;
        if (u.titleVerified !== undefined) prior.titleVerified = !!u.titleVerified;
        return prior;
      }
      return { number: Number(u.number) || i + 1, name: stripTags(u.name || `Unit ${i + 1}`), key: `unit-${Number(u.number) || i + 1}`, titleVerified: !!u.titleVerified };
    });
  }

  await subject.save();

  // Keep the copies stored on materials accurate after a rename.
  await Material.updateMany({ subject: subject._id }, { $set: { subjectName: subject.name, subjectCode: subject.code, subjectAcronym: subject.acronym } });
  for (const unit of subject.units) {
    // eslint-disable-next-line no-await-in-loop
    await Material.updateMany({ unit: unit._id }, { $set: { unitName: unit.name, unitNumber: unit.number } });
  }
  await recomputeSubjectCounts(subject._id);
  await audit(req, 'subject.update', { targetType: 'Subject', targetId: subject._id });

  res.json({ success: true, message: 'Subject updated', data: { subject: serializeSubject(subject) } });
});

/* ──────────────────────── Moderation and reports ──────────────────────── */

const listReports = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const filter = {};
  if (req.query.status) filter.status = String(req.query.status);
  const [reports, total] = await Promise.all([
    Report.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate('material', 'title subjectName unitNumber moderationStatus')
      .populate('reporter', 'name email'),
    Report.countDocuments(filter),
  ]);
  res.json({
    success: true,
    data: {
      reports: reports.map((r) => ({
        id: String(r._id), reason: r.reason, details: r.details, status: r.status,
        createdAt: r.createdAt, resolutionNote: r.resolutionNote,
        material: r.material ? { id: String(r.material._id), title: r.material.title, subjectName: r.material.subjectName, unitNumber: r.material.unitNumber, moderationStatus: r.material.moderationStatus } : null,
        reporter: r.reporter ? { name: r.reporter.name, email: r.reporter.email } : null,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    },
  });
});

const resolveReport = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.id, 'id');
  const { action, note } = pick(req.body, ['action', 'note']);
  if (!['resolve', 'dismiss'].includes(String(action))) throw new AppError('Choose resolve or dismiss', 400);
  const report = await Report.findById(id);
  if (!report) throw new AppError('That report does not exist', 404);

  report.status = action === 'resolve' ? 'resolved' : 'dismissed';
  report.resolvedBy = req.user._id;
  report.resolvedAt = new Date();
  report.resolutionNote = stripTags(note || '').slice(0, 500);
  await report.save();

  const open = await Report.countDocuments({ material: report.material, status: 'open' });
  await Material.updateOne({ _id: report.material }, { $set: { reportCount: open } });
  await notify(report.reporter, { type: 'report_resolved', title: 'Your report was reviewed', body: report.resolutionNote || 'Thank you for flagging this.', link: `/materials/${report.material}` });
  await audit(req, `report.${action}`, { targetType: 'Report', targetId: report._id });

  res.json({ success: true, message: 'Report updated' });
});

/** PATCH /api/admin/materials/:id/moderation — list, hide or remove. */
const moderateMaterial = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.id, 'id');
  const { status, note } = pick(req.body, ['status', 'note']);
  if (!['listed', 'hidden', 'removed'].includes(String(status))) throw new AppError('Unknown moderation status', 400);
  const material = await Material.findById(id);
  if (!material) throw new AppError('That material could not be found', 404);

  material.moderationStatus = String(status);
  material.moderationNote = stripTags(note || '').slice(0, 500);
  if (status === 'listed') material.hiddenByReports = false;
  await material.save();
  await recomputeSubjectCounts(material.subject);
  await audit(req, 'material.moderate', { targetType: 'Material', targetId: material._id, detail: { status } });

  res.json({ success: true, message: 'Moderation updated', data: { material: serializeMaterial(material, { viewer: req.user, detailed: true }) } });
});

/** GET /api/admin/audit — recent security-relevant actions. */
const listAudit = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const [entries, total] = await Promise.all([
    AuditLog.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit),
    AuditLog.countDocuments({}),
  ]);
  res.json({
    success: true,
    data: {
      entries: entries.map((e) => ({
        id: String(e._id), action: e.action, actorEmail: e.actorEmail,
        targetType: e.targetType, targetId: e.targetId, detail: e.detail, createdAt: e.createdAt,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    },
  });
});

/** GET /api/admin/verification-history — every decision across the platform. */
const verificationHistory = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const { serializeVerificationRecord } = require('../utils/serialize');
  const [records, total] = await Promise.all([
    VerificationRecord.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit),
    VerificationRecord.countDocuments({}),
  ]);
  res.json({
    success: true,
    data: { records: records.map(serializeVerificationRecord), pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 } },
  });
});

module.exports = {
  overview, listUsers, createSenior, updateUser, createSubject, updateSubject,
  listReports, resolveReport, moderateMaterial, listAudit, verificationHistory,
};
