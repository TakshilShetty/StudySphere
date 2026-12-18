'use strict';
const { Material, VerificationRecord, User } = require('../models');
const { asyncHandler, AppError } = require('../middleware/errorHandler');
const { pick, stripTags, requireObjectId, parsePaging } = require('../middleware/validate');
const { serializeMaterial, serializeVerificationRecord } = require('../utils/serialize');
const { applyDecision } = require('../utils/verification');
const { audit } = require('../utils/audit');
const { PAGINATION } = require('../config/constants');

const QUEUE_STATUSES = ['pending', 'resubmitted', 'changes_requested', 'verified', 'rejected'];

/**
 * GET /api/senior/queue?status=pending
 * Review lists. 'pending' and 'resubmitted' are the live work; the rest are
 * history views the senior portal shows as separate tabs.
 */
const queue = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const status = String(req.query.status || 'pending');
  if (!QUEUE_STATUSES.includes(status)) throw new AppError('Unknown queue', 400);

  const filter = { verificationStatus: status, moderationStatus: { $ne: 'removed' } };
  if (req.query.subjectId) filter.subject = requireObjectId(req.query.subjectId, 'subjectId');
  if (req.query.category) filter.category = String(req.query.category);

  const [items, total, tallies] = await Promise.all([
    Material.find(filter)
      .sort(status === 'pending' || status === 'resubmitted' ? { createdAt: 1 } : { updatedAt: -1 })
      .skip(skip).limit(limit)
      .populate('uploader', 'name email'),
    Material.countDocuments(filter),
    Material.aggregate([
      { $match: { moderationStatus: { $ne: 'removed' } } },
      { $group: { _id: '$verificationStatus', count: { $sum: 1 } } },
    ]),
  ]);

  res.json({
    success: true,
    data: {
      materials: items.map((m) => serializeMaterial(m, { viewer: req.user, detailed: true })),
      counts: Object.fromEntries(tallies.map((t) => [t._id, t.count])),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    },
  });
});

/**
 * GET /api/senior/materials/:id
 * The full review view: document, academic path, uploader, revision and every
 * past decision.
 */
const reviewView = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.id, 'id');
  const material = await Material.findById(id).populate('uploader', 'name email reputation');
  if (!material) throw new AppError('That submission could not be found', 404);

  const history = await VerificationRecord.find({ material: material._id }).sort({ createdAt: -1 });
  const isOwnUpload = String(material.uploader?._id || material.uploader) === String(req.user._id);

  res.json({
    success: true,
    data: {
      material: serializeMaterial(material, { viewer: req.user, detailed: true }),
      history: history.map(serializeVerificationRecord),
      // The UI disables the controls; the server refuses the action regardless.
      canDecide: !isOwnUpload,
      blockedReason: isOwnUpload ? 'You cannot review your own upload.' : null,
      currentRevision: material.revision,
    },
  });
});

/**
 * POST /api/senior/materials/:id/decision
 * body: { decision: 'verify' | 'reject' | 'request_changes', comment, revision }
 *
 * Guards applied here, in this order:
 *  1. a senior may not review their own upload
 *  2. the decision must name the revision the senior actually looked at, so a
 *     stale approval cannot land on content that changed in the meantime
 *  3. an identical decision already recorded for this revision is refused
 *  4. the status update is a conditional write, so two seniors deciding at the
 *     same moment cannot both succeed
 */
const decide = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.id, 'id');
  const body = pick(req.body, ['decision', 'comment', 'revision']);

  // Delegates to the one shared implementation in utils/verification.js, which
  // is the same code path the sample-data seed uses for demonstration badges.
  const { material, record, plan } = await applyDecision({
    materialId: id,
    actor: req.user,
    decision: String(body.decision || ''),
    comment: stripTags(body.comment || '').slice(0, 1200),
    revision: body.revision,
  });

  await audit(req, `material.${plan.action}`, {
    targetType: 'Material', targetId: material._id, detail: { revision: material.revision },
  });

  res.json({
    success: true,
    message: { verified: 'Marked as Senior Verified', rejected: 'Rejected', changes_requested: 'Changes requested' }[plan.toStatus],
    data: { material: serializeMaterial(material, { viewer: req.user, detailed: true }), record: serializeVerificationRecord(record) },
  });
});

/** GET /api/senior/history — this senior's own decisions. */
const myHistory = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const filter = { actor: req.user._id, action: { $in: ['verified', 'rejected', 'changes_requested'] } };
  const [records, total] = await Promise.all([
    VerificationRecord.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    VerificationRecord.countDocuments(filter),
  ]);
  res.json({
    success: true,
    data: {
      records: records.map(serializeVerificationRecord),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    },
  });
});

/** GET /api/senior/dashboard — queue sizes and this senior's recent activity. */
const dashboard = asyncHandler(async (req, res) => {
  const [tallies, mine, recent, oldest] = await Promise.all([
    Material.aggregate([
      { $match: { moderationStatus: { $ne: 'removed' } } },
      { $group: { _id: '$verificationStatus', count: { $sum: 1 } } },
    ]),
    VerificationRecord.aggregate([
      { $match: { actor: req.user._id } },
      { $group: { _id: '$action', count: { $sum: 1 } } },
    ]),
    VerificationRecord.find({ actor: req.user._id }).sort({ createdAt: -1 }).limit(8),
    Material.findOne({ verificationStatus: { $in: ['pending', 'resubmitted'] }, moderationStatus: { $ne: 'removed' } })
      .sort({ createdAt: 1 }).select('createdAt title subjectName unitNumber'),
  ]);

  res.json({
    success: true,
    data: {
      queueCounts: Object.fromEntries(tallies.map((t) => [t._id, t.count])),
      myDecisions: Object.fromEntries(mine.map((m) => [m._id, m.count])),
      recent: recent.map(serializeVerificationRecord),
      oldestWaiting: oldest ? { id: String(oldest._id), title: oldest.title, subjectName: oldest.subjectName, unitNumber: oldest.unitNumber, waitingSince: oldest.createdAt } : null,
    },
  });
});

/**
 * GET /api/senior/verified-by-me/:materialId — public-facing reviewer detail.
 * Kept separate so reviewer identity is only ever returned where it is wanted.
 */
const verifierInfo = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.materialId, 'materialId');
  const material = await Material.findById(id).select('verification verificationStatus revision');
  if (!material || material.verificationStatus !== 'verified') throw new AppError('No verification record for that material', 404);
  const verifier = await User.findById(material.verification.verifiedBy).select('name designation department');
  res.json({
    success: true,
    data: {
      verifiedAt: material.verification.verifiedAt,
      verifier: verifier ? { name: verifier.name, designation: verifier.designation, department: verifier.department } : null,
    },
  });
});

module.exports = { queue, reviewView, decide, myHistory, dashboard, verifierInfo };
