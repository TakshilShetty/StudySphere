// Recommendations and related notes, built from real signals only:
// subjects/tags of notes the student viewed or saved, their recent searches, course and semester.

const Resource = require('../models/Resource');
const ViewHistory = require('../models/ViewHistory');
const Bookmark = require('../models/Bookmark');
const User = require('../models/User');
const { PUBLIC_MATCH } = require('../config/constants');
const { tokens } = require('./searchEngine');

const LIST_FIELDS = '-file.hash -file.storedName';
const POPULATE = [
  { path: 'uploader', select: 'name reputation' },
  { path: 'subject', select: 'name code university course semester' },
];

const overlap = (a = [], set) => a.reduce((n, x) => n + (set.has(x) ? 1 : 0), 0);

async function recommendFor(user, { limit = 8 } = {}) {
  const uid = user._id;
  const [views, marks, withSearches] = await Promise.all([
    ViewHistory.find({ user: uid }).sort({ viewedAt: -1 }).limit(30).lean(),
    Bookmark.find({ user: uid }).sort({ createdAt: -1 }).limit(30).lean(),
    User.findById(uid).select('+recentSearches').lean(),
  ]);
  const seenIds = [...views.map((v) => v.resource), ...marks.map((m) => m.resource)];
  const seen = await Resource.find({ _id: { $in: seenIds } }).select('subject tags').lean();

  const subjects = new Set(seen.map((r) => String(r.subject)));
  const tags = new Set(seen.flatMap((r) => r.tags || []));
  const searchTerms = new Set(((withSearches && withSearches.recentSearches) || []).slice(0, 10).flatMap((q) => tokens(q)));
  const recentlyViewed = new Set(views.slice(0, 8).map((v) => String(v.resource)));

  const or = [];
  if (subjects.size) or.push({ subject: { $in: [...subjects] } });
  if (tags.size) or.push({ tags: { $in: [...tags].slice(0, 50) } });
  if (searchTerms.size) or.push({ searchTokens: { $in: [...searchTerms].slice(0, 50) } });
  if (user.course) or.push({ course: user.course });

  const base = { ...PUBLIC_MATCH, uploader: { $ne: uid } };
  let pool = or.length
    ? await Resource.find({ ...base, $or: or }).select(`${LIST_FIELDS} +searchTokens`).sort({ score: -1 }).limit(300).lean()
    : [];

  const scored = pool
    .filter((r) => !recentlyViewed.has(String(r._id)))
    .map((r) => {
      let s = 0;
      const reasons = [];
      if (subjects.has(String(r.subject))) {
        s += 30;
        reasons.push('subject');
      }
      const t = overlap(r.tags, tags);
      if (t) {
        s += t * 8;
        reasons.push('tags');
      }
      const q = overlap(r.searchTokens, searchTerms);
      if (q) {
        s += q * 5;
        reasons.push('searches');
      }
      if (user.course && r.course === user.course) s += 12;
      if (user.semester && r.semester === user.semester) s += 10;
      if (r.verificationStatus === 'verified') s += 10;
      s += (r.score || 0) * 0.2;
      return { r, s, reasons };
    })
    .sort((a, b) => b.s - a.s)
    .slice(0, limit);

  let result = scored.map(({ r, reasons }) => ({ ...r, _reason: reasons[0] || 'popular' }));
  // Not enough personal signal yet: fall back to the best-ranked notes.
  if (result.length < limit) {
    const have = new Set([...result.map((r) => String(r._id)), ...recentlyViewed]);
    const top = await Resource.find({ ...base, _id: { $nin: [...have] } }).select(LIST_FIELDS).sort({ score: -1, createdAt: -1 }).limit(limit - result.length).lean();
    result = result.concat(top.map((r) => ({ ...r, _reason: 'popular' })));
  }
  pool = null;
  await Resource.populate(result, POPULATE);
  return result;
}

/** Notes related to one note: same subject/unit first, then shared tags, then same course and semester. */
async function relatedTo(resource, { limit = 6 } = {}) {
  const tagSet = new Set(resource.tags || []);
  const or = [{ subject: resource.subject._id || resource.subject }];
  if (tagSet.size) or.push({ tags: { $in: [...tagSet] } });
  if (resource.course && resource.semester) or.push({ course: resource.course, semester: resource.semester });

  const pool = await Resource.find({ ...PUBLIC_MATCH, _id: { $ne: resource._id }, $or: or })
    .select(LIST_FIELDS)
    .sort({ score: -1 })
    .limit(200)
    .lean();

  const subjectId = String(resource.subject._id || resource.subject);
  const unitId = resource.unit ? String(resource.unit) : null;
  const ranked = pool
    .map((r) => {
      let s = 0;
      if (String(r.subject) === subjectId) s += 40;
      if (unitId && String(r.unit) === unitId) s += 25;
      s += overlap(r.tags, tagSet) * 10;
      if (r.category === resource.category) s += 5;
      if (r.verificationStatus === 'verified') s += 8;
      s += (r.score || 0) * 0.2;
      return { r, s };
    })
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.r);
  await Resource.populate(ranked, POPULATE);
  return ranked;
}

module.exports = { recommendFor, relatedTo };
