const Resource = require('../models/Resource');
const Subject = require('../models/Subject');
const User = require('../models/User');
const Bookmark = require('../models/Bookmark');
const Review = require('../models/Review');
const { asyncHandler } = require('../middleware/errorHandler');
const { CATEGORY_VALUES, PUBLIC_MATCH } = require('../config/constants');
const { toKey, collapse, escapeRegex } = require('../utils/normalize');
const { parseQuery, retrievalTerms, scoreResource, tokens, SYNONYM_GROUPS } = require('../utils/searchEngine');

/** Human-readable synonyms for the "also matching" line ("dsa" -> "data structures and algorithms"). */
const alsoMatching = (c) =>
  c.group !== undefined
    ? SYNONYM_GROUPS[c.group]
        .filter((p, i, all) => p !== c.label && p.length > 2 && all.findIndex((q) => tokens(q).join(' ') === tokens(p).join(' ')) === i)
        .slice(0, 2)
    : c.alts.slice(1, 3).map((a) => a.join(' '));
const { serializeResource, parsePagination, paginationMeta, idOf } = require('../utils/serialize');

const CANDIDATE_CAP = 1500; // keyword searches rank at most this many matches in memory
const LIST_FIELDS = '-file.hash -file.storedName';
const POPULATE = [
  { path: 'uploader', select: 'name reputation' },
  { path: 'subject', select: 'name code university course semester' },
  { path: 'verification.verifiedBy', select: 'name designation department' },
];

// MongoDB sort specs for searches without a keyword.
const SORT_SPECS = {
  relevance: { score: -1, createdAt: -1 },
  rating: { bayesRating: -1, reviewCount: -1, createdAt: -1 },
  reviews: { reviewCount: -1, avgRating: -1, createdAt: -1 },
  newest: { createdAt: -1 },
  downloads: { downloadCount: -1, createdAt: -1 },
};

// Same orderings as JS comparators, for keyword searches that are ranked in memory.
const COMPARATORS = {
  rating: (a, b) => b.bayesRating - a.bayesRating || b.reviewCount - a.reviewCount,
  reviews: (a, b) => b.reviewCount - a.reviewCount || b.avgRating - a.avgRating,
  newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
  downloads: (a, b) => b.downloadCount - a.downloadCount,
  relevance: (a, b) => b._relevance - a._relevance,
};

// ── vocabulary for typo tolerance (cached, refreshed at most once a minute) ──
let vocab = { set: null, at: 0 };
async function getVocabulary() {
  if (vocab.set && Date.now() - vocab.at < 60 * 1000) return vocab.set;
  const [resourceTokens, subjects] = await Promise.all([
    Resource.distinct('searchTokens', PUBLIC_MATCH),
    Subject.find().select('name acronym code').lean(),
  ]);
  const set = new Set(resourceTokens);
  subjects.forEach((s) => tokens(`${s.name} ${s.acronym || ''} ${s.code || ''}`).forEach((t) => set.add(t)));
  vocab = { set, at: Date.now() };
  return set;
}

async function withViewerFlags(req, docs) {
  if (!req.user || !docs.length) return new Set();
  const marks = await Bookmark.find({ user: req.user._id, resource: { $in: docs.map((d) => d._id) } }).select('resource').lean();
  return new Set(marks.map((m) => String(m.resource)));
}

/** Structural filters shared by keyword and browse searches. */
async function buildBaseFilter(query) {
  const { subjectId, unitId, unitNumber, uploaderId, university, course, semester, academicYear, verified, minRating } = query;
  const base = { ...PUBLIC_MATCH };
  if (unitId) base.unit = unitId;
  if (unitNumber) base.unitNumber = unitNumber;
  if (uploaderId) base.uploader = uploaderId;
  if (academicYear) base.academicYear = academicYear;
  if (verified) {
    base.verificationStatus = 'verified';
    base['verification.log'] = { $ne: null };
  }
  if (minRating) {
    base.avgRating = { $gte: minRating };
    base.reviewCount = { $gte: 1 };
  }

  let subjectScope = null; // ids allowed by university/course/semester filters
  if (university || course || semester) {
    const f = {};
    if (university) f.universityKey = toKey(university);
    if (course) f.courseKey = toKey(course);
    if (semester) f.semester = semester;
    subjectScope = (await Subject.distinct('_id', f)).map(String);
  }
  if (subjectId) {
    if (subjectScope && !subjectScope.includes(subjectId)) subjectScope = [];
    else subjectScope = [subjectId];
  }
  if (subjectScope) base.subject = { $in: subjectScope };
  return base;
}

/** Finds candidates for a parsed query through the searchTokens index and scores them. */
async function rankedMatches(base, parsed) {
  const { exact, prefixes } = retrievalTerms(parsed);
  const or = [];
  if (exact.length || prefixes.length) {
    or.push({ searchTokens: { $in: [...exact, ...prefixes.map((p) => new RegExp(`^${escapeRegex(p)}`))] } });
  }
  if (parsed.units.length) or.push({ unitNumber: { $in: parsed.units } });
  if (parsed.categories.length && !parsed.concepts.length) or.push({ category: { $in: parsed.categories } });
  if (parsed.semesters.length && !parsed.concepts.length) or.push({ semester: { $in: parsed.semesters } });

  let candidates = or.length ? await Resource.find({ ...base, $or: or }).select(LIST_FIELDS).limit(CANDIDATE_CAP).lean() : [];
  let scored = candidates.map((c) => ({ ...c, _relevance: scoreResource(c, parsed) })).filter((c) => c._relevance > 0);

  // Last resort for partial words in the middle of other words ("tructure"): substring scan.
  if (!scored.length && parsed.concepts.length) {
    const parts = parsed.concepts.map((c) => c.alts[0].join(' ')).filter((p) => p.length >= 3);
    if (parts.length) {
      candidates = await Resource.find({ ...base, $and: parts.map((p) => ({ searchText: new RegExp(escapeRegex(p)) })) })
        .select(LIST_FIELDS)
        .limit(300)
        .lean();
      scored = candidates.map((c) => ({ ...c, _relevance: Math.max(1, scoreResource(c, parsed)) }));
    }
  }
  return scored;
}

function rememberSearch(req, q) {
  if (!req.user || !q || q.length < 2) return;
  const term = collapse(q).slice(0, 100);
  User.updateOne({ _id: req.user._id }, { $pull: { recentSearches: term } })
    .then(() => User.updateOne({ _id: req.user._id }, { $push: { recentSearches: { $each: [term], $position: 0, $slice: 15 } } }))
    .catch((err) => console.error('recent search:', err.message));
}

// GET /api/search
exports.search = asyncHandler(async (req, res) => {
  const { q, category, sort } = req.query;
  const sortKey = sort || 'relevance';
  const { page, limit, skip } = parsePagination(req.query);
  const base = await buildBaseFilter(req.query);

  const parsed = parseQuery(q || '', { vocabulary: q ? await getVocabulary() : null });
  let docs;
  let facets;
  let matchedSubjects = [];

  if (!parsed.isEmpty) {
    const scored = await rankedMatches(base, parsed);
    facets = Object.fromEntries(CATEGORY_VALUES.map((v) => [v, scored.filter((c) => c.category === v).length]));
    docs = category ? scored.filter((c) => c.category === category) : scored;
    docs.sort((a, b) => (COMPARATORS[sortKey] || COMPARATORS.relevance)(a, b) || b._relevance - a._relevance || b.score - a.score);
    matchedSubjects = await matchSubjects(parsed, 5);
    rememberSearch(req, q);
  }

  let total;
  let pageDocs;
  if (docs) {
    total = docs.length;
    pageDocs = docs.slice(skip, skip + limit);
    await Resource.populate(pageDocs, POPULATE);
  } else {
    // No keyword: filtered query with database sorting and paging.
    const filter = category ? { ...base, category } : base;
    const [found, count, ...facetCounts] = await Promise.all([
      Resource.find(filter).select(LIST_FIELDS).sort(SORT_SPECS[sortKey] || SORT_SPECS.relevance).skip(skip).limit(limit).populate(POPULATE).lean(),
      Resource.countDocuments(filter),
      ...CATEGORY_VALUES.map((v) => Resource.countDocuments({ ...base, category: v })),
    ]);
    pageDocs = found;
    total = count;
    facets = Object.fromEntries(CATEGORY_VALUES.map((v, i) => [v, facetCounts[i]]));
  }

  const bookmarked = await withViewerFlags(req, pageDocs);
  facets.all = Object.values(facets).reduce((a, b) => a + b, 0);

  res.json({
    success: true,
    data: {
      results: pageDocs.map((d) => serializeResource(d, { bookmarked: bookmarked.has(String(d._id)), relevance: d._relevance })),
      facets,
      query: {
        q: collapse(q || ''),
        unitNumber: parsed.units[0] || null,
        interpreted: {
          terms: parsed.concepts.map((c) => c.label),
          expanded: parsed.concepts.filter((c) => c.alts.length > 1).map((c) => ({ term: c.label, also: alsoMatching(c) })).filter((e) => e.also.length),
          units: parsed.units,
          semesters: parsed.semesters,
          categories: parsed.categories,
        },
        didYouMean: parsed.didYouMean,
        matchedSubjects: matchedSubjects.map((s) => ({ id: idOf(s), name: s.name, code: s.code || null })),
        sort: sortKey,
      },
    },
    pagination: paginationMeta(page, limit, total),
  });
});

/** Subjects whose name, acronym or code matches any query concept (synonyms included). */
async function matchSubjects(parsed, limit = 5) {
  const or = [];
  for (const c of parsed.concepts) {
    for (const alt of c.alts.slice(0, 6)) {
      if (alt.length === 1) {
        or.push({ acronym: alt[0] });
        or.push({ code: new RegExp(`^${escapeRegex(alt[0])}`, 'i') });
      }
      if (alt.every((t) => t.length >= 2)) or.push({ $and: alt.map((t) => ({ nameKey: new RegExp(`(^|\\s)${escapeRegex(t)}`) })) });
    }
  }
  if (!or.length) return [];
  return Subject.find({ $or: or }).select('name code university course semester').limit(limit).lean();
}

// GET /api/search/suggest?q=  (search-box autocomplete)
exports.suggest = asyncHandler(async (req, res) => {
  const q = collapse(req.query.q || '');
  if (toKey(q).length < 2) return res.json({ success: true, data: [] });

  const parsed = parseQuery(q, { vocabulary: await getVocabulary() });
  if (parsed.isEmpty) return res.json({ success: true, data: [] });

  const [subjects, scored] = await Promise.all([matchSubjects(parsed, 4), rankedMatches({ ...PUBLIC_MATCH }, parsed)]);
  scored.sort((a, b) => b._relevance - a._relevance);

  const data = [
    ...(parsed.didYouMean ? [{ type: 'correction', label: parsed.didYouMean, sublabel: 'Did you mean' }] : []),
    ...subjects.map((s) => ({ type: 'subject', id: idOf(s), label: s.name, sublabel: `${s.course}, semester ${s.semester}, ${s.university}`, code: s.code || null })),
    ...scored.slice(0, 6).map((r) => ({
      type: 'resource',
      id: idOf(r),
      label: r.title,
      sublabel: [r.subjectName, r.unitNumber ? `unit ${r.unitNumber}` : null].filter(Boolean).join(', '),
      category: r.category,
      verified: r.verificationStatus === 'verified' && !!(r.verification && r.verification.log),
    })),
  ];
  res.json({ success: true, data });
});

// GET /api/search/recent  — the logged-in user's recent searches
exports.recent = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+recentSearches').lean();
  res.json({ success: true, data: (user && user.recentSearches) || [] });
});

// DELETE /api/search/recent
exports.clearRecent = asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $set: { recentSearches: [] } });
  res.json({ success: true, message: 'Recent searches cleared', data: [] });
});

// GET /api/search/stats  (home page counters)
exports.publicStats = asyncHandler(async (req, res) => {
  const [resources, subjects, students, reviews, downloads, byCategory, verified] = await Promise.all([
    Resource.countDocuments(PUBLIC_MATCH),
    Subject.countDocuments(),
    User.countDocuments({ isActive: true, role: 'student' }),
    Review.countDocuments(),
    Resource.aggregate([{ $match: PUBLIC_MATCH }, { $group: { _id: null, total: { $sum: '$downloadCount' } } }]),
    Resource.aggregate([{ $match: PUBLIC_MATCH }, { $group: { _id: '$category', count: { $sum: 1 } } }]),
    Resource.countDocuments({ ...PUBLIC_MATCH, verificationStatus: 'verified', 'verification.log': { $ne: null } }),
  ]);

  const categories = Object.fromEntries(CATEGORY_VALUES.map((v) => [v, 0]));
  byCategory.forEach((c) => {
    categories[c._id] = c.count;
  });

  res.json({
    success: true,
    data: { resources, subjects, students, reviews, verified, downloads: downloads[0] ? downloads[0].total : 0, categories },
  });
});

// GET /api/search/filters — values for the filter dropdowns (only values that exist in the library)
exports.filterOptions = asyncHandler(async (req, res) => {
  const [years, courses, semesters] = await Promise.all([
    Resource.distinct('academicYear', PUBLIC_MATCH),
    Subject.distinct('course'),
    Subject.distinct('semester'),
  ]);
  res.json({
    success: true,
    data: {
      academicYears: years.filter(Boolean).sort().reverse(),
      courses: courses.sort(),
      semesters: semesters.sort((a, b) => a - b),
    },
  });
});
