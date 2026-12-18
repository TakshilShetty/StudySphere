'use strict';
const { Material } = require('../models');
const { toKey } = require('./normalize');

/**
 * Duplicate detection (brief §9).
 *  - exact: the same file bytes already exist (SHA-256 match)
 *  - similar: same subject + unit + category with a near-identical title
 *
 * An exact duplicate in the same unit is refused; everything else is returned as
 * a warning so the uploader can decide.
 */
async function findDuplicates({ hash, subjectId, unitId, category, title, excludeId = null }) {
  const result = { exact: null, sameUnit: null, similar: [] };
  const notSelf = excludeId ? { _id: { $ne: excludeId } } : {};

  if (hash) {
    const matches = await Material.find({ 'file.hash': hash, moderationStatus: { $ne: 'removed' }, ...notSelf })
      .select('title subjectName unitNumber category subject unit')
      .limit(5);
    if (matches.length) {
      result.exact = matches[0];
      result.sameUnit = matches.find(
        (m) => String(m.subject) === String(subjectId) && String(m.unit) === String(unitId)
      ) || null;
    }
  }

  if (title && subjectId && unitId) {
    const key = toKey(title);
    const candidates = await Material.find({
      subject: subjectId, unit: unitId, category, moderationStatus: { $ne: 'removed' }, ...notSelf,
    }).select('title createdAt').limit(25);
    result.similar = candidates
      .filter((c) => {
        const other = toKey(c.title);
        return other === key || other.includes(key) || key.includes(other);
      })
      .slice(0, 5);
  }

  return result;
}

/** Human-readable warnings for the upload preview step. */
function duplicateWarnings(found) {
  const warnings = [];
  if (found.sameUnit) {
    warnings.push(`This exact file is already uploaded to this unit as "${found.sameUnit.title}".`);
  } else if (found.exact) {
    warnings.push(`This exact file already exists under ${found.exact.subjectName} Unit ${found.exact.unitNumber}.`);
  }
  for (const s of found.similar) warnings.push(`A material with a very similar title already exists here: "${s.title}".`);
  return warnings;
}

module.exports = { findDuplicates, duplicateWarnings };
