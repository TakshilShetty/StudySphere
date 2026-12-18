'use strict';
const { Material, Subject } = require('../models');
const { asyncHandler } = require('../middleware/errorHandler');
const { parsePaging, requireObjectId } = require('../middleware/validate');
const { parseQuery, isCloseMatch } = require('../utils/searchEngine');
const { serializeMaterial, serializeSubject } = require('../utils/serialize');
const { sortSpec } = require('../utils/ranking');
const { publicMatch, PAGINATION, CATEGORIES } = require('../config/constants');
const { escapeRegex } = require('../utils/normalize');

/**
 * GET /api/search?q=&subjectId=&unitId=&category=&verifiedOnly=&sort=
 *
 * Handles abbreviations ("DSA"), unit parsing ("Unit 4"), category words
 * ("short notes") and single-word typos. Academic filters and visibility rules
 * are applied to results, suggestions and counts alike.
 */
const search = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePaging(req.query, PAGINATION);
  const parsed = parseQuery(req.query.q || '');

  const filter = { ...publicMatch() };
  // Explicit filters from the UI always win over anything inferred from the text.
  if (req.query.subjectId) filter.subject = requireObjectId(req.query.subjectId, 'subjectId');
  if (req.query.unitId) filter.unit = requireObjectId(req.query.unitId, 'unitId');
  if (req.query.groupId) filter.group = requireObjectId(req.query.groupId, 'groupId');
  if (req.query.yearOfStudy) filter.yearOfStudy = Number(req.query.yearOfStudy);
  if (req.query.semester) filter.semester = Number(req.query.semester);

  const category = req.query.category || parsed.category;
  if (category && CATEGORIES.some((c) => c.value === category)) filter.category = category;

  const unitNumber = req.query.unitNumber ? Number(req.query.unitNumber) : parsed.unitNumber;
  if (unitNumber && !filter.unit) filter.unitNumber = unitNumber;
  if (!filter.semester && parsed.semester) filter.semester = parsed.semester;

  if (['1', 'true', 'yes'].includes(String(req.query.verifiedOnly).toLowerCase())) {
    filter.verificationStatus = 'verified';
    filter['verification.record'] = { $ne: null };
  }

  // Token match is the primary signal; it already contains synonym expansions.
  if (parsed.terms.length) {
    filter.$and = [{ $or: [
      { searchTokens: { $in: parsed.terms } },
      { title: new RegExp(escapeRegex(parsed.words[0] || ''), 'i') },
    ] }];
  }

  const sort = String(req.query.sort || 'relevance');
  let [materials, total] = await Promise.all([
    Material.find(filter).sort(sortSpec(sort)).skip(skip).limit(limit),
    Material.countDocuments(filter),
  ]);

  // Nothing matched: retry once with typo tolerance against subject names.
  let didYouMean = null;
  if (!total && parsed.words.length) {
    const subjects = await Subject.find({ isActive: true }).select('name nameKey acronym').limit(400);
    const guess = subjects.find((s) =>
      parsed.words.some((w) => isCloseMatch(w, s.acronym) || s.nameKey.split(' ').some((part) => isCloseMatch(w, part)))
    );
    if (guess) {
      didYouMean = guess.name;
      const retry = { ...filter };
      delete retry.$and;
      retry.subject = guess._id;
      [materials, total] = await Promise.all([
        Material.find(retry).sort(sortSpec(sort)).skip(skip).limit(limit),
        Material.countDocuments(retry),
      ]);
    }
  }

  // Facet counts respect the same visibility and filters.
  const facetBase = { ...filter };
  delete facetBase.category;
  const facets = await Material.aggregate([
    { $match: facetBase },
    { $group: { _id: '$category', count: { $sum: 1 } } },
  ]);
  const byCategory = new Map(facets.map((f) => [f._id, f.count]));

  res.json({
    success: true,
    data: {
      query: parsed.original,
      interpreted: {
        unitNumber: unitNumber || null,
        category: category || null,
        semester: filter.semester || null,
        expandedTerms: parsed.terms.slice(0, 12),
      },
      didYouMean,
      materials: materials.map((m) => serializeMaterial(m, { viewer: req.user })),
      categoryCounts: CATEGORIES.map((c) => ({ ...c, count: byCategory.get(c.value) || 0 })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
    },
  });
});

/**
 * GET /api/search/suggest?q=
 * Subject and unit suggestions for the search box. Only catalogued subjects are
 * suggested, so a student is never sent to a page that cannot exist.
 */
const suggest = asyncHandler(async (req, res) => {
  const parsed = parseQuery(req.query.q || '');
  if (!parsed.key || parsed.key.length < 2) return res.json({ success: true, data: { subjects: [], units: [] } });

  const pattern = new RegExp(escapeRegex(parsed.key), 'i');
  const subjects = await Subject.find({
    isActive: true,
    $or: [{ nameKey: pattern }, { acronym: pattern }, { code: pattern }, { aliases: pattern }],
  }).limit(8).populate('group', 'label');

  const units = [];
  if (parsed.unitNumber) {
    for (const subject of subjects) {
      const unit = subject.units.find((u) => u.number === parsed.unitNumber);
      if (unit) {
        units.push({
          subjectId: String(subject._id), subjectName: subject.name,
          unitId: String(unit._id), number: unit.number, name: unit.name,
          materialCount: unit.materialCount || 0,
        });
      }
    }
  }

  res.json({
    success: true,
    data: {
      subjects: subjects.map((s) => ({ ...serializeSubject(s, { includeUnits: false }), groupName: s.group?.label || '' })),
      units,
    },
  });
});

module.exports = { search, suggest };
