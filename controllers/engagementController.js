'use strict';
const { Material, Review, Bookmark, Report, Notification, User } = require('../models');
const { asyncHandler, AppError } = require('../middleware/errorHandler');
const { pick, stripTags, requireObjectId, parsePaging } = require('../middleware/validate');
const { serializeMaterial } = require('../utils/serialize');
const { applyRankingFields } = require('../utils/ranking');
const { recomputeSubjectCounts } = require('../utils/counts');
const { notify } = require('../utils/notify');
const { audit } = require('../utils/audit');
const { isPublicMaterial, SETTINGS, REPORT_REASONS, PAGINATION } = require('../config/constants');

/** Recomputes a material's rating aggregates from its reviews. */
async function refreshRating(materialId) {
  const [agg] = await Review.aggregate([
    { $match: { material: materialId } },
    { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  const material = await Material.findById(materialId);
  if (!material) return null;
  material.avgRating = agg ? Number(agg.avg.toFixed(3)) : 0;
  material.reviewCount = agg ? agg.count : 0;
  applyRankingFields(material);
  await material.save();
  return material;
}

/* ───────────────────────────── Reviews ───────────────────────────── */

/** POST /api/materials/:id/reviews — one review per user; a repeat edits it. */
const upsertReview = asyncHandler(async (req, res) => {
  const materialId = requireObjectId(req.params.id, 'id');
  const { rating, comment } = pick(req.body, ['rating', 'comment']);
  const value = Number(rating);
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    throw new AppError('Choose a rating from 1 to 5', 400, { errors: { rating: 'Must be 1-5' } });
  }

  const material = await Material.findById(materialId);
  if (!material || !isPublicMaterial(material)) throw new AppError('That material could not be found', 404);
  if (String(material.uploader) === String(req.user._id)) {
    throw new AppError('You cannot review your own upload', 403);
  }

  const existing = await Review.findOne({ material: material._id, user: req.user._id });
  await Review.updateOne(
    { material: material._id, user: req.user._id },
    { $set: { rating: value, comment: stripTags(comment || '').slice(0, 1000), userName: req.user.name } },
    { upsert: true }
  );
  await refreshRating(material._id);

  if (!existing) {
    await notify(material.uploader, {
      type: 'review_received', title: 'New review on your material',
      body: `${material.title} received ${value} star(s)`, material: material._id, link: `/materials/${material._id}`,
    });
    await User.updateOne({ _id: material.uploader }, { $inc: { reputation: 2 } });
  }

  const fresh = await Material.findById(material._id);
  res.json({ success: true, message: existing ? 'Review updated' : 'Review added', data: { material: serializeMaterial(fresh, { viewer: req.user }) } });
});

/** GET /api/materials/:id/reviews */
const listReviews = asyncHandler(async (req, res) => {
  const materialId = requireObjectId(req.params.id, 'id');
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const [reviews, total] = await Promise.all([
    Review.find({ material: materialId }).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Review.countDocuments({ material: materialId }),
  ]);
  res.json({
    success: true,
    data: {
      reviews: reviews.map((r) => ({ id: String(r._id), rating: r.rating, comment: r.comment, userName: r.userName, createdAt: r.createdAt })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    },
  });
});

/** DELETE /api/materials/:id/reviews — removes the caller's own review. */
const removeReview = asyncHandler(async (req, res) => {
  const materialId = requireObjectId(req.params.id, 'id');
  const result = await Review.deleteOne({ material: materialId, user: req.user._id });
  if (!result.deletedCount) throw new AppError('You have not reviewed this material', 404);
  await refreshRating(materialId);
  res.json({ success: true, message: 'Review removed' });
});

/* ──────────────────────────── Bookmarks ──────────────────────────── */

/** POST /api/materials/:id/bookmark — toggles saved state. */
const toggleBookmark = asyncHandler(async (req, res) => {
  const materialId = requireObjectId(req.params.id, 'id');
  const material = await Material.findById(materialId);
  if (!material || !isPublicMaterial(material)) throw new AppError('That material could not be found', 404);

  const existing = await Bookmark.findOne({ material: materialId, user: req.user._id });
  if (existing) {
    await existing.deleteOne();
    return res.json({ success: true, message: 'Removed from saved materials', data: { isBookmarked: false } });
  }
  await Bookmark.create({ material: materialId, user: req.user._id });
  res.status(201).json({ success: true, message: 'Saved', data: { isBookmarked: true } });
});

/** GET /api/bookmarks — the student's saved materials. */
const listBookmarks = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const [rows, total] = await Promise.all([
    Bookmark.find({ user: req.user._id }).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate({ path: 'material', populate: { path: 'uploader', select: 'name' } }),
    Bookmark.countDocuments({ user: req.user._id }),
  ]);
  // A saved material that was later removed simply drops out of the list.
  const materials = rows.map((r) => r.material).filter((m) => m && m.moderationStatus !== 'removed');
  res.json({
    success: true,
    data: {
      materials: materials.map((m) => serializeMaterial(m, { viewer: req.user })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    },
  });
});

/* ───────────────────────────── Reports ───────────────────────────── */

/** POST /api/materials/:id/report */
const reportMaterial = asyncHandler(async (req, res) => {
  const materialId = requireObjectId(req.params.id, 'id');
  const { reason, details } = pick(req.body, ['reason', 'details']);
  if (!REPORT_REASONS.includes(String(reason))) {
    throw new AppError('Choose a reason for the report', 400, { errors: { reason: `One of: ${REPORT_REASONS.join(', ')}` } });
  }
  const material = await Material.findById(materialId);
  if (!material) throw new AppError('That material could not be found', 404);
  if (await Report.exists({ material: materialId, reporter: req.user._id })) {
    throw new AppError('You have already reported this material', 409);
  }

  await Report.create({ material: materialId, reporter: req.user._id, reason: String(reason), details: stripTags(details || '').slice(0, 1000) });
  const reportCount = await Report.countDocuments({ material: materialId, status: 'open' });
  material.reportCount = reportCount;

  // Auto-hide once enough distinct people have reported it, pending admin review.
  if (reportCount >= SETTINGS.REPORT_AUTO_HIDE_THRESHOLD && material.moderationStatus === 'listed') {
    material.moderationStatus = 'hidden';
    material.hiddenByReports = true;
    material.moderationNote = `Hidden automatically after ${reportCount} reports, pending review`;
  }
  applyRankingFields(material);
  await material.save();
  await recomputeSubjectCounts(material.subject);
  await audit(req, 'material.report', { targetType: 'Material', targetId: material._id, detail: { reason } });

  res.status(201).json({ success: true, message: 'Report submitted. Thank you.' });
});

/* ────────────────────────── Notifications ────────────────────────── */

/** GET /api/notifications */
const listNotifications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const [items, total, unread] = await Promise.all([
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments({ user: req.user._id }),
    Notification.countDocuments({ user: req.user._id, readAt: null }),
  ]);
  res.json({
    success: true,
    data: {
      notifications: items.map((n) => ({
        id: String(n._id), type: n.type, title: n.title, body: n.body,
        link: n.link, materialId: n.material ? String(n.material) : null,
        readAt: n.readAt, createdAt: n.createdAt,
      })),
      unread,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    },
  });
});

/** POST /api/notifications/read — marks one or all as read. */
const markRead = asyncHandler(async (req, res) => {
  const { id } = pick(req.body, ['id']);
  const filter = { user: req.user._id, readAt: null };
  if (id) filter._id = requireObjectId(id, 'id');
  const result = await Notification.updateMany(filter, { $set: { readAt: new Date() } });
  res.json({ success: true, message: 'Marked as read', data: { updated: result.modifiedCount } });
});

module.exports = {
  upsertReview, listReviews, removeReview, toggleBookmark, listBookmarks,
  reportMaterial, listNotifications, markRead, refreshRating,
};
