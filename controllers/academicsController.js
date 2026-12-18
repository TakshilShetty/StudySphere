'use strict';
const { Scheme, AcademicGroup, Subject } = require('../models');
const { asyncHandler, AppError } = require('../middleware/errorHandler');
const { requireObjectId } = require('../middleware/validate');
const { serializeSubject, serializeGroup } = require('../utils/serialize');
const {
  CATEGORIES, YEARS_OF_STUDY, SEMESTERS_BY_YEAR, ELECTIVE_GROUPS,
} = require('../config/constants');
const { currentScheme } = require('../utils/academicPath');

/**
 * GET /api/academics/bootstrap
 * Everything the guided selection needs in one call: schemes, years, semesters
 * per year, the four categories and the elective families.
 */
const bootstrap = asyncHandler(async (req, res) => {
  const schemes = await Scheme.find().sort({ isCurrent: -1, code: -1 });
  res.json({
    success: true,
    data: {
      schemes: schemes.map((s) => ({
        id: String(s._id), code: s.code, name: s.name, isCurrent: s.isCurrent,
        description: s.description, sourceUrl: s.sourceUrl,
      })),
      years: YEARS_OF_STUDY.map((y) => ({ value: y, label: ['First', 'Second', 'Third', 'Fourth'][y - 1] + ' Year', semesters: SEMESTERS_BY_YEAR[y] })),
      categories: CATEGORIES,
      electiveGroups: ELECTIVE_GROUPS,
    },
  });
});

/**
 * GET /api/academics/groups?schemeId=&yearOfStudy=
 * First year returns cycles; later years return branches and clusters.
 */
const listGroups = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.schemeId) filter.scheme = requireObjectId(req.query.schemeId, 'schemeId');
  else {
    const scheme = await currentScheme();
    if (scheme) filter.scheme = scheme._id;
  }
  if (req.query.yearOfStudy) {
    const year = Number(req.query.yearOfStudy);
    if (!YEARS_OF_STUDY.includes(year)) throw new AppError('Choose a valid year of study', 400);
    filter.yearsOfStudy = year;
  }
  if (req.query.kind) filter.kind = String(req.query.kind);

  const groups = await AcademicGroup.find(filter).sort({ sortOrder: 1, label: 1 });
  res.json({ success: true, data: { groups: groups.map(serializeGroup) } });
});

/**
 * GET /api/academics/subjects?groupId=&semester=&yearOfStudy=&electiveGroup=
 *
 * Returns only subjects belonging to the selected year, group, scheme and
 * semester. A combination with no verified catalogue returns an empty list plus
 * `catalogueAvailable: false`, rather than inventing a curriculum (brief §6).
 */
const listSubjects = asyncHandler(async (req, res) => {
  const filter = { isActive: true };

  if (req.query.groupId) filter.group = requireObjectId(req.query.groupId, 'groupId');
  if (req.query.schemeId) filter.scheme = requireObjectId(req.query.schemeId, 'schemeId');
  if (req.query.yearOfStudy) filter.yearOfStudy = Number(req.query.yearOfStudy);
  if (req.query.electiveGroup) filter.electiveGroup = String(req.query.electiveGroup);
  if (req.query.semester) {
    const semester = Number(req.query.semester);
    const year = Number(req.query.yearOfStudy);
    if (year && !(SEMESTERS_BY_YEAR[year] || []).includes(semester)) {
      throw new AppError(`Year ${year} does not have semester ${semester}`, 400, { errors: { semester: 'Invalid for that year' } });
    }
    // First-year courses with no fixed semester stay visible alongside the semester's own subjects.
    filter.$or = [{ semester }, { semester: null }];
  }

  if (!req.query.groupId) {
    throw new AppError('Choose a branch, cluster or cycle first', 400, { errors: { groupId: 'Required' } });
  }

  const group = await AcademicGroup.findById(filter.group);
  if (!group) throw new AppError('That branch or cycle does not exist', 404);

  const subjects = await Subject.find(filter).sort({ electiveGroup: 1, name: 1 });

  res.json({
    success: true,
    data: {
      group: serializeGroup(group),
      catalogueAvailable: group.isCatalogued && subjects.length > 0,
      catalogueNote: group.isCatalogued ? group.note : (group.note || 'A verified subject list for this combination has not been added yet.'),
      subjects: subjects.map((s) => serializeSubject(s, { includeUnits: false })),
      // Electives grouped so the UI can show "choose one of these" blocks.
      electives: ELECTIVE_GROUPS
        .filter((g) => g.value !== 'core')
        .map((g) => ({
          ...g,
          options: subjects.filter((s) => s.electiveGroup === g.value).map((s) => serializeSubject(s, { includeUnits: false })),
        }))
        .filter((g) => g.options.length),
    },
  });
});

/** GET /api/academics/subjects/:id — one subject with its units and counts. */
const getSubject = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.id, 'id');
  const subject = await Subject.findById(id).populate('group scheme');
  if (!subject) throw new AppError('That subject does not exist', 404);
  res.json({ success: true, data: { subject: serializeSubject(subject) } });
});

/**
 * GET /api/academics/subjects/:id/units/:unitId
 * Unit header with the four category counts, so a unit page can show
 * "Notes 3 · Short Notes 0 · PYQ 2 · Solved 0" even where some are zero.
 */
const getUnit = asyncHandler(async (req, res) => {
  const id = requireObjectId(req.params.id, 'id');
  const unitId = requireObjectId(req.params.unitId, 'unitId');
  const subject = await Subject.findById(id).populate('group scheme');
  if (!subject) throw new AppError('That subject does not exist', 404);
  const unit = subject.findUnit(unitId);
  if (!unit) throw new AppError('That unit does not belong to this subject', 404);

  const { Material } = require('../models');
  const { publicMatch } = require('../config/constants');
  const rows = await Material.aggregate([
    { $match: { subject: subject._id, unit: unit._id, ...publicMatch() } },
    {
      $group: {
        _id: '$category',
        count: { $sum: 1 },
        verified: { $sum: { $cond: [{ $and: [{ $eq: ['$verificationStatus', 'verified'] }, { $eq: ['$verification.verifiedRevision', '$revision'] }] }, 1, 0] } },
      },
    },
  ]);
  const byCategory = new Map(rows.map((r) => [r._id, r]));

  res.json({
    success: true,
    data: {
      subject: serializeSubject(subject, { includeUnits: false }),
      unit: {
        id: String(unit._id), number: unit.number, name: unit.name,
        titleVerified: !!unit.titleVerified,
        materialCount: unit.materialCount || 0, verifiedCount: unit.verifiedCount || 0,
      },
      // Always all four, including zeros.
      categories: CATEGORIES.map((c) => ({
        ...c,
        count: byCategory.get(c.value)?.count || 0,
        verifiedCount: byCategory.get(c.value)?.verified || 0,
      })),
    },
  });
});

/**
 * GET /api/academics/my-subjects
 * The saved academic default, used by the dashboard to show subjects first.
 */
const mySubjects = asyncHandler(async (req, res) => {
  const prefs = req.user.preferences || {};
  if (!prefs.completedSetup || !prefs.group) {
    return res.json({ success: true, data: { needsSetup: true, subjects: [], group: null } });
  }
  const group = await AcademicGroup.findById(prefs.group);
  if (!group) return res.json({ success: true, data: { needsSetup: true, subjects: [], group: null } });

  const filter = { group: group._id, isActive: true, yearOfStudy: prefs.yearOfStudy || undefined };
  if (prefs.semester) filter.$or = [{ semester: prefs.semester }, { semester: null }];
  Object.keys(filter).forEach((k) => filter[k] === undefined && delete filter[k]);

  const all = await Subject.find(filter).sort({ electiveGroup: 1, name: 1 });
  const electiveIds = new Set((prefs.electives || []).map(String));
  // Core subjects for everyone, plus only the electives this student actually chose.
  const subjects = all.filter((s) => s.electiveGroup === 'core' || electiveIds.has(String(s._id)));

  res.json({
    success: true,
    data: {
      needsSetup: false,
      group: serializeGroup(group),
      yearOfStudy: prefs.yearOfStudy,
      semester: prefs.semester,
      subjects: subjects.map((s) => serializeSubject(s)),
      unchosenElectiveCount: all.length - subjects.length,
    },
  });
});

module.exports = { bootstrap, listGroups, listSubjects, getSubject, getUnit, mySubjects };
