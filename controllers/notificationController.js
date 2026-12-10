const Notification = require('../models/Notification');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { parsePagination, paginationMeta, idOf } = require('../utils/serialize');

const serialize = (n) => ({
  id: idOf(n),
  type: n.type,
  title: n.title,
  message: n.message,
  resourceId: n.resource ? idOf(n.resource) : null,
  read: n.read,
  createdAt: n.createdAt,
});

// GET /api/notifications?unread=true&page=
exports.list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { user: req.user._id };
  if (req.query.unread) filter.read = false;
  const [items, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: req.user._id, read: false }),
  ]);
  res.json({ success: true, data: items.map(serialize), unread, pagination: paginationMeta(page, limit, total) });
});

// GET /api/notifications/unread-count
exports.unreadCount = asyncHandler(async (req, res) => {
  const unread = await Notification.countDocuments({ user: req.user._id, read: false });
  res.json({ success: true, data: { unread } });
});

// PATCH /api/notifications/:id/read  { read?: boolean }
exports.markRead = asyncHandler(async (req, res) => {
  const read = req.body.read !== false;
  const n = await Notification.findOneAndUpdate({ _id: req.params.id, user: req.user._id }, { read, readAt: read ? new Date() : null }, { new: true });
  if (!n) throw new AppError('Notification not found', 404);
  res.json({ success: true, data: serialize(n) });
});

// PATCH /api/notifications/read-all
exports.markAllRead = asyncHandler(async (req, res) => {
  const r = await Notification.updateMany({ user: req.user._id, read: false }, { read: true, readAt: new Date() });
  res.json({ success: true, message: 'All notifications marked as read', data: { updated: r.modifiedCount } });
});

// DELETE /api/notifications/:id
exports.remove = asyncHandler(async (req, res) => {
  const r = await Notification.deleteOne({ _id: req.params.id, user: req.user._id });
  if (!r.deletedCount) throw new AppError('Notification not found', 404);
  res.json({ success: true, message: 'Notification removed' });
});
