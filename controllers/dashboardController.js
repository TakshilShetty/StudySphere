'use strict';
const { Material, Subject, Bookmark, ViewHistory, Notification, AcademicGroup } = require('../models');
const { asyncHandler } = require('../middleware/errorHandler');
const { serializeMaterial, serializeSubject, serializeGroup } = require('../utils/serialize');
const { publicMatch } = require('../config/constants');

/**
 * GET /api/dashboard
 *
 * Subjects first (brief §5). Unrelated analytics are deliberately left off the
 * main screen: this returns the student's own subjects, what they were last
 * looking at, and their own upload status - nothing else.
 */
const studentDashboard = asyncHandler(async (req, res) => {
  const prefs = req.user.preferences || {};
  const needsSetup = !prefs.completedSetup || !prefs.group;

  let subjects = [];
  let group = null;
  if (!needsSetup) {
    group = await AcademicGroup.findById(prefs.group);
    const filter = { group: prefs.group, isActive: true };
    if (prefs.yearOfStudy) filter.yearOfStudy = prefs.yearOfStudy;
    if (prefs.semester) filter.$or = [{ semester: prefs.semester }, { semester: null }];
    const all = await Subject.find(filter).sort({ electiveGroup: 1, name: 1 });
    const chosen = new Set((prefs.electives || []).map(String));
    subjects = all.filter((s) => s.electiveGroup === 'core' || chosen.has(String(s._id)));
  }

  const [recentViews, savedCount, myCounts, unreadNotifications] = await Promise.all([
    ViewHistory.find({ user: req.user._id }).sort({ viewedAt: -1 }).limit(6)
      .populate({ path: 'material', select: 'title category subjectName unitNumber verificationStatus revision verification avgRating reviewCount moderationStatus uploader uploaderName' }),
    Bookmark.countDocuments({ user: req.user._id }),
    Material.aggregate([
      { $match: { uploader: req.user._id, moderationStatus: { $ne: 'removed' } } },
      { $group: { _id: '$verificationStatus', count: { $sum: 1 } } },
    ]),
    Notification.countDocuments({ user: req.user._id, readAt: null }),
  ]);

  res.json({
    success: true,
    data: {
      needsSetup,
      group: group ? serializeGroup(group) : null,
      yearOfStudy: prefs.yearOfStudy || null,
      semester: prefs.semester || null,
      subjects: subjects.map((s) => serializeSubject(s)),
      continueReading: recentViews
        .map((v) => v.material)
        .filter((m) => m && m.moderationStatus === 'listed')
        .map((m) => serializeMaterial(m, { viewer: req.user })),
      savedCount,
      myUploadCounts: Object.fromEntries(myCounts.map((c) => [c._id, c.count])),
      unreadNotifications,
    },
  });
});

/**
 * GET /api/dashboard/recommendations
 * Based on what the student has actually viewed and which units they are
 * missing material for. No fabricated statistics.
 */
const recommendations = asyncHandler(async (req, res) => {
  const views = await ViewHistory.find({ user: req.user._id }).sort({ viewedAt: -1 }).limit(20).select('subject');
  const subjectIds = [...new Set(views.map((v) => String(v.subject)).filter(Boolean))];

  const prefs = req.user.preferences || {};
  const filter = { ...publicMatch(), verificationStatus: 'verified' };
  if (subjectIds.length) filter.subject = { $in: subjectIds };
  else if (prefs.group) filter.group = prefs.group;

  const picks = await Material.find(filter).sort({ score: -1 }).limit(8);

  // Units in the student's own subjects that still have nothing in them.
  let gaps = [];
  if (prefs.group) {
    const subjects = await Subject.find({ group: prefs.group, isActive: true, ...(prefs.semester ? { $or: [{ semester: prefs.semester }, { semester: null }] } : {}) }).limit(40);
    for (const subject of subjects) {
      for (const unit of subject.units) {
        if (!unit.materialCount) {
          gaps.push({ subjectId: String(subject._id), subjectName: subject.name, unitId: String(unit._id), unitNumber: unit.number, unitName: unit.name });
        }
      }
    }
    gaps = gaps.slice(0, 10);
  }

  res.json({
    success: true,
    data: { materials: picks.map((m) => serializeMaterial(m, { viewer: req.user })), emptyUnits: gaps },
  });
});

/**
 * GET /api/dashboard/coverage?subjectId=
 * Syllabus coverage heat map: for each unit, how many materials exist in each
 * of the four categories, and how many are verified.
 */
const coverage = asyncHandler(async (req, res) => {
  const { requireObjectId } = require('../middleware/validate');
  const { CATEGORIES } = require('../config/constants');
  const subjectId = requireObjectId(req.query.subjectId, 'subjectId');
  const subject = await Subject.findById(subjectId);
  if (!subject) return res.status(404).json({ success: false, message: 'That subject does not exist' });

  const rows = await Material.aggregate([
    { $match: { subject: subject._id, ...publicMatch() } },
    {
      $group: {
        _id: { unit: '$unit', category: '$category' },
        count: { $sum: 1 },
        verified: { $sum: { $cond: [{ $and: [{ $eq: ['$verificationStatus', 'verified'] }, { $eq: ['$verification.verifiedRevision', '$revision'] }] }, 1, 0] } },
      },
    },
  ]);
  const lookup = new Map(rows.map((r) => [`${r._id.unit}|${r._id.category}`, r]));

  res.json({
    success: true,
    data: {
      subject: serializeSubject(subject, { includeUnits: false }),
      categories: CATEGORIES,
      units: subject.units.slice().sort((a, b) => a.number - b.number).map((unit) => ({
        id: String(unit._id), number: unit.number, name: unit.name,
        cells: CATEGORIES.map((c) => {
          const hit = lookup.get(`${unit._id}|${c.value}`);
          return { category: c.value, count: hit?.count || 0, verifiedCount: hit?.verified || 0 };
        }),
      })),
    },
  });
});

/** GET /api/dashboard/leaderboard — top contributors by reputation. */
const leaderboard = asyncHandler(async (req, res) => {
  const { User } = require('../models');
  const { badgeFor } = require('../config/constants');
  const users = await User.find({ isActive: true, role: 'student', reputation: { $gt: 0 } })
    .sort({ reputation: -1 }).limit(20).select('name reputation');
  const counts = await Material.aggregate([
    { $match: { uploader: { $in: users.map((u) => u._id) }, ...publicMatch() } },
    { $group: { _id: '$uploader', uploads: { $sum: 1 }, verified: { $sum: { $cond: [{ $eq: ['$verificationStatus', 'verified'] }, 1, 0] } } } },
  ]);
  const byUser = new Map(counts.map((c) => [String(c._id), c]));
  res.json({
    success: true,
    data: {
      leaders: users.map((u, i) => ({
        rank: i + 1, name: u.name, reputation: u.reputation, badge: badgeFor(u.reputation),
        uploads: byUser.get(String(u._id))?.uploads || 0,
        verified: byUser.get(String(u._id))?.verified || 0,
      })),
    },
  });
});

module.exports = { studentDashboard, recommendations, coverage, leaderboard };
