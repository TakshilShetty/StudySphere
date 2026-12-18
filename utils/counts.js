'use strict';
const { Material, Subject } = require('../models');
const { publicMatch } = require('../config/constants');

/**
 * Counts are DERIVED from eligible materials, never supplied by a client and
 * never inferred from one document standing in for a whole subject (brief §11).
 *
 * "verified" counts only materials whose current revision carries a real senior
 * decision, so a badge lost by a later edit stops being counted immediately.
 */

/** Match for materials that count towards a subject's public totals. */
function countableMatch(subjectId) {
  return { subject: subjectId, ...publicMatch() };
}

/** Match for a genuinely verified current revision. */
function verifiedMatch(subjectId) {
  return {
    subject: subjectId,
    moderationStatus: 'listed',
    verificationStatus: 'verified',
    'verification.record': { $ne: null },
    'verification.verifiedBy': { $ne: null },
    $expr: { $eq: ['$verification.verifiedRevision', '$revision'] },
  };
}

/**
 * Recomputes material/verified counts for one subject and each of its units,
 * then writes them back. Called after every upload, edit, decision and removal.
 */
async function recomputeSubjectCounts(subjectId) {
  const subject = await Subject.findById(subjectId);
  if (!subject) return null;

  const [totals, verified] = await Promise.all([
    Material.aggregate([
      { $match: countableMatch(subject._id) },
      { $group: { _id: '$unit', count: { $sum: 1 } } },
    ]),
    Material.aggregate([
      { $match: verifiedMatch(subject._id) },
      { $group: { _id: '$unit', count: { $sum: 1 } } },
    ]),
  ]);

  const totalByUnit = new Map(totals.map((t) => [String(t._id), t.count]));
  const verifiedByUnit = new Map(verified.map((v) => [String(v._id), v.count]));

  let subjectTotal = 0;
  let subjectVerified = 0;
  for (const unit of subject.units) {
    unit.materialCount = totalByUnit.get(String(unit._id)) || 0;
    unit.verifiedCount = verifiedByUnit.get(String(unit._id)) || 0;
    subjectTotal += unit.materialCount;
    subjectVerified += unit.verifiedCount;
  }
  subject.materialCount = subjectTotal;
  subject.verifiedCount = subjectVerified;

  await subject.save();
  return subject;
}

/** Recomputes counts for every subject. Used by db:validate and after bulk seeds. */
async function recomputeAllCounts() {
  const ids = await Subject.find({}).distinct('_id');
  let updated = 0;
  for (const id of ids) {
    // Sequential on purpose: a bulk reseed should not open hundreds of parallel writes.
    // eslint-disable-next-line no-await-in-loop
    if (await recomputeSubjectCounts(id)) updated += 1;
  }
  return updated;
}

module.exports = { recomputeSubjectCounts, recomputeAllCounts, countableMatch, verifiedMatch };
