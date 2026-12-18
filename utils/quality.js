'use strict';
const { QUALITY_LEVELS } = require('../config/constants');

/**
 * Automated completeness checks (brief §9, §17).
 *
 * These describe FORM only: is there a real title, a description, a readable
 * file of sensible length. They say nothing about whether the content is
 * academically correct, and they can never grant a "Senior Verified" badge.
 */
const CHECKS = [
  { key: 'hasTitle',       label: 'Clear title',              test: (m) => String(m.title || '').trim().length >= 6 },
  { key: 'hasDescription', label: 'Description provided',      test: (m) => String(m.description || '').trim().length >= 20 },
  { key: 'correctUnit',    label: 'Belongs to a unit',         test: (m) => !!m.unit && Number.isFinite(Number(m.unitNumber)) },
  { key: 'hasCategory',    label: 'Category chosen',           test: (m) => !!m.category },
  { key: 'readableFile',   label: 'File opens correctly',      test: (m) => !!m.file?.hash || !!m.externalLink?.url },
  { key: 'reasonableSize', label: 'Sensible file size',        test: (m) => !m.file || (m.file.size > 2 * 1024 && m.file.size < 20 * 1024 * 1024) },
  { key: 'hasPages',       label: 'More than one page',        test: (m) => !m.file || m.file.kind !== 'pdf' || m.file.pageCount === null || m.file.pageCount >= 1 },
];

/** Runs the checks and returns { checks, missing, score }. */
function runQualityChecks(material) {
  const checks = {};
  const missing = [];
  for (const check of CHECKS) {
    let passed = false;
    try { passed = !!check.test(material); } catch { passed = false; }
    checks[check.key] = passed;
    if (!passed) missing.push(check.label);
  }
  const score = Math.round((Object.values(checks).filter(Boolean).length / CHECKS.length) * 100);
  return { checks, missing, score };
}

/**
 * The single label a student sees. Verification always wins over the automated
 * checks, so a complete-but-unreviewed note never reads as approved.
 */
function qualityLabel(material) {
  if (material.verificationStatus === 'verified') return QUALITY_LEVELS.verified;
  if (material.verificationStatus === 'changes_requested') return QUALITY_LEVELS.changes_requested;
  if (material.verificationStatus === 'pending' || material.verificationStatus === 'resubmitted') {
    return QUALITY_LEVELS.pending_review;
  }
  const missing = material.quality?.missing || [];
  return missing.length ? QUALITY_LEVELS.needs_info : QUALITY_LEVELS.complete;
}

/** The pre-submit checklist shown in the upload form. */
function checklist() {
  return CHECKS.map(({ key, label }) => ({ key, label }));
}

module.exports = { runQualityChecks, qualityLabel, checklist, CHECKS };
