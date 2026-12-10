// Senior Verifier portal. Every route here is mounted behind protect + seniorOnly
// (routes/seniorRoutes.js): the role comes from the database record of the logged-in account,
// never from anything the browser sends.

const Resource = require('../models/Resource');
const User = require('../models/User');
const VerificationLog = require('../models/VerificationLog');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { escapeRegex, collapse } = require('../utils/normalize');
const { notify } = require('../utils/notify');
const { recalculateReputation } = require('../utils/reputation');
const { serializeResource, parsePagination, paginationMeta, personRef, idOf } = require('../utils/serialize');

const LIST_FIELDS = '-file.hash -file.storedName';
const POPULATE = [
  { path: 'uploader', select: 'name reputation university course semester' },
  { path: 'subject', select: 'name code university course semester' },
  { path: 'verification.verifiedBy', select: 'name designation department' },
  { path: 'verification.reviewedBy', select: 'name designation department' },
];
const REVIEWABLE = { status: { $ne: 'removed' } };
const GENUINE_VERIFIED = { verificationStatus: 'verified', 'verification.log': { $ne: null } };

const serializeLog = (h) => ({
  id: idOf(h),
  action: h.action,
  fromStatus: h.fromStatus,
  toStatus: h.toStatus,
  comment: h.comment,
  revision: h.revision,
  createdAt: h.createdAt,
  actor: h.actor && h.actor.name !== undefined ? { ...personRef(h.actor), role: h.actor.role } : null,
  resource: h.resource && h.resource.title !== undefined
    ? { id: idOf(h.resource), title: h.resource.title, verificationStatus: h.resource.verificationStatus, subjectName: h.resource.subjectName }
    : { id: idOf(h.resource), title: h.resourceTitle, deleted: !h.resource },
});

// GET /api/senior/overview
exports.overview = asyncHandler(async (req, res) => {
  const me = req.user._id;
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [pending, changesRequested, verified, rejected, myVerified, myWeek, recent, history] = await Promise.all([
    Resource.countDocuments({ ...REVIEWABLE, verificationStatus: 'pending' }),
    Resource.countDocuments({ ...REVIEWABLE, verificationStatus: 'changes_requested' }),
    Resource.countDocuments({ ...REVIEWABLE, ...GENUINE_VERIFIED }),
    Resource.countDocuments({ ...REVIEWABLE, verificationStatus: 'rejected' }),
    VerificationLog.countDocuments({ actor: me, action: 'verified' }),
    VerificationLog.countDocuments({ actor: me, action: { $in: ['verified', 'rejected', 'changes_requested'] }, createdAt: { $gte: weekAgo } }),
    Resource.find({ ...REVIEWABLE, verificationStatus: 'pending', uploader: { $ne: me } }).select(LIST_FIELDS).sort({ createdAt: -1 }).limit(6).populate(POPULATE).lean(),
    VerificationLog.find({ actor: me }).sort({ createdAt: -1 }).limit(8).populate('resource', 'title verificationStatus subjectName').lean(),
  ]);
  const resubmitted = await Resource.countDocuments({ ...REVIEWABLE, verificationStatus: 'pending', revision: { $gt: 1 } });

  res.json({
    success: true,
    data: {
      senior: { id: idOf(req.user), name: req.user.name, designation: req.user.designation || null, department: req.user.department || null },
      counts: { pending, resubmitted, changesRequested, verified, rejected, myVerified, myActionsThisWeek: myWeek },
      recentSubmissions: recent.map((r) => serializeResource(r, {}, { privateView: true })),
      recentHistory: history.map(serializeLog),
    },
  });
});

// GET /api/senior/queue?status=pending&q=&subjectId=&category=&semester=&sort=oldest
exports.queue = asyncHandler(async (req, res) => {
  const { status, q, subjectId, category, semester, sort } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { ...REVIEWABLE, verificationStatus: status || 'pending' };
  if (status === 'verified') filter['verification.log'] = { $ne: null };
  if (subjectId) filter.subject = subjectId;
  if (category) filter.category = category;
  if (semester) filter.semester = semester;
  if (q) {
    const re = new RegExp(escapeRegex(collapse(q)), 'i');
    filter.$or = [{ title: re }, { subjectName: re }, { uploaderName: re }, { tags: re }];
  }
  const order = sort === 'newest' ? { createdAt: -1 } : sort === 'updated' ? { updatedAt: -1 } : { createdAt: 1 }; // oldest first = fair queue

  const [items, total] = await Promise.all([
    Resource.find(filter).select(LIST_FIELDS).sort(order).skip(skip).limit(limit).populate(POPULATE).lean(),
    Resource.countDocuments(filter),
  ]);
  res.json({
    success: true,
    data: items.map((r) => serializeResource(r, { isOwnUpload: String(r.uploader._id) === String(req.user._id) }, { privateView: true })),
    pagination: paginationMeta(page, limit, total),
  });
});

// GET /api/senior/resources/:id — everything a senior needs to make a decision
exports.getForReview = asyncHandler(async (req, res) => {
  const resource = await Resource.findOne({ _id: req.params.id, ...REVIEWABLE }).select(LIST_FIELDS).populate(POPULATE);
  if (!resource) throw new AppError('Note not found', 404);

  const uploaderId = resource.uploader._id;
  const [history, uploads, verifiedUploads] = await Promise.all([
    VerificationLog.find({ resource: resource._id }).sort({ createdAt: -1 }).limit(30).populate('actor', 'name role designation department').lean(),
    Resource.countDocuments({ uploader: uploaderId, status: { $ne: 'removed' } }),
    Resource.countDocuments({ uploader: uploaderId, ...GENUINE_VERIFIED }),
  ]);
  const u = resource.uploader;

  res.json({
    success: true,
    data: {
      ...serializeResource(resource, { isOwnUpload: String(uploaderId) === String(req.user._id) }, { privateView: true }),
      uploader: {
        id: idOf(u),
        name: u.name,
        university: u.university || null,
        course: u.course || null,
        semester: u.semester || null,
        reputation: u.reputation || 0,
        badge: u.get('badge'),
        uploads,
        verifiedUploads,
      },
      history: history.map(serializeLog),
    },
  });
});

const ACTIONS = {
  verify: { to: 'verified', log: 'verified', allowedFrom: ['pending', 'changes_requested', 'rejected'] },
  reject: { to: 'rejected', log: 'rejected', allowedFrom: ['pending', 'changes_requested', 'verified'] },
  request_changes: { to: 'changes_requested', log: 'changes_requested', allowedFrom: ['pending', 'verified'] },
};

const MESSAGES = {
  verified: (t, c) => ({ type: 'note_verified', title: `“${t}” is now Senior Verified ✓`, message: c ? `Senior's comment: ${c}` : 'A senior reviewed your note and verified it. It now shows the Senior Verified badge.' }),
  rejected: (t, c) => ({ type: 'note_rejected', title: `“${t}” was not approved`, message: `Reason: ${c}` }),
  changes_requested: (t, c) => ({ type: 'changes_requested', title: `Changes requested on “${t}”`, message: `${c}\n\nUpdate the note and save it to resubmit.` }),
};

/** Shared verify / reject / request-changes handler with an atomic compare-and-set. */
function decide(kind) {
  const spec = ACTIONS[kind];
  return asyncHandler(async (req, res) => {
    const comment = collapse(req.body.comment || '');
    const resource = await Resource.findOne({ _id: req.params.id, ...REVIEWABLE }).select('title uploader verificationStatus revision resubmittedAt');
    if (!resource) throw new AppError('Note not found', 404);
    if (String(resource.uploader) === String(req.user._id)) throw new AppError('You can’t review your own upload. Another senior must review it', 403);

    const from = resource.verificationStatus || 'pending';
    if (from === spec.to) throw new AppError(`This note is already ${spec.to.replace('_', ' ')}`, 409);
    if (!spec.allowedFrom.includes(from)) throw new AppError(`A ${from.replace('_', ' ')} note can’t be moved to ${spec.to.replace('_', ' ')}`, 409);

    const log = await VerificationLog.create({
      resource: resource._id,
      actor: req.user._id,
      action: spec.log,
      fromStatus: from,
      toStatus: spec.to,
      comment,
      revision: resource.revision || 1,
      resourceTitle: resource.title,
    });

    const now = new Date();
    const update = {
      verificationStatus: spec.to,
      'verification.reviewedBy': req.user._id,
      'verification.reviewedAt': now,
      'verification.comment': comment,
      'verification.log': log._id,
      'verification.verifiedBy': spec.to === 'verified' ? req.user._id : null,
      'verification.verifiedAt': spec.to === 'verified' ? now : null,
    };
    // Only succeeds if nobody changed the note since we read it (two seniors clicking at once).
    const updated = await Resource.findOneAndUpdate(
      { _id: resource._id, verificationStatus: from, revision: resource.revision },
      { $set: update },
      { new: true }
    );
    if (!updated) {
      await VerificationLog.deleteOne({ _id: log._id });
      throw new AppError('This note was just updated by someone else. Refresh and try again', 409);
    }

    const msg = MESSAGES[spec.to](resource.title, comment);
    const wasResubmission = (resource.revision || 1) > 1 || !!resource.resubmittedAt;
    await notify({
      user: resource.uploader,
      type: wasResubmission ? 'resubmission_reviewed' : msg.type,
      title: wasResubmission ? `Your updated note was reviewed: ${msg.title}` : msg.title,
      message: msg.message,
      resource: resource._id,
    });
    recalculateReputation(resource.uploader).catch((err) => console.error('reputation refresh:', err.message));

    await updated.populate(POPULATE);
    res.json({
      success: true,
      message: { verified: 'Note verified. The uploader has been notified', rejected: 'Note rejected. The uploader has been notified', changes_requested: 'Changes requested. The uploader has been notified' }[spec.to],
      data: serializeResource(updated, {}, { privateView: true }),
    });
  });
}

exports.verify = decide('verify');
exports.reject = decide('reject');
exports.requestChanges = decide('request_changes');

// GET /api/senior/history?action=&page=
exports.history = asyncHandler(async (req, res) => {
  const { action, scope } = req.query;
  const { page, limit, skip } = parsePagination(req.query);
  const filter = scope === 'all' ? { action: { $in: ['verified', 'rejected', 'changes_requested'] } } : { actor: req.user._id };
  if (action) filter.action = action;
  const [logs, total] = await Promise.all([
    VerificationLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('resource', 'title verificationStatus subjectName').populate('actor', 'name role designation').lean(),
    VerificationLog.countDocuments(filter),
  ]);
  res.json({ success: true, data: logs.map(serializeLog), pagination: paginationMeta(page, limit, total) });
});

// GET /api/senior/me — lets the senior portal confirm the session belongs to a senior
exports.me = asyncHandler(async (req, res) => {
  const reviewed = await VerificationLog.countDocuments({ actor: req.user._id, action: { $in: ['verified', 'rejected', 'changes_requested'] } });
  res.json({ success: true, data: { user: req.user, reviewed } });
});

exports.listSubjectsInQueue = asyncHandler(async (req, res) => {
  const rows = await Resource.aggregate([
    { $match: { status: { $ne: 'removed' }, verificationStatus: { $in: ['pending', 'changes_requested'] } } },
    { $group: { _id: '$subject', name: { $first: '$subjectName' }, count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 100 },
  ]);
  res.json({ success: true, data: rows.map((r) => ({ id: idOf(r._id), name: r.name, count: r.count })) });
});

exports.User = User; // (kept for tests)
