'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { runQualityChecks, qualityLabel, checklist } = require('../../utils/quality');
const { QUALITY_LEVELS } = require('../../config/constants');

const complete = {
  title: 'Virtual Memory and Page Replacement',
  description: 'Covers demand paging, the page fault path, replacement algorithms and thrashing.',
  unit: 'abc123', unitNumber: 4, category: 'notes',
  file: { hash: 'h', size: 120000, kind: 'pdf', pageCount: 12 },
};

test('a complete material passes every check', () => {
  const result = runQualityChecks(complete);
  assert.equal(result.missing.length, 0);
  assert.equal(result.score, 100);
});

test('a material with no unit fails the unit check', () => {
  const result = runQualityChecks({ ...complete, unit: null, unitNumber: null });
  assert.ok(result.missing.includes('Belongs to a unit'));
  assert.ok(result.score < 100);
});

test('a thin description is reported as missing information', () => {
  const result = runQualityChecks({ ...complete, description: 'notes' });
  assert.ok(result.missing.includes('Description provided'));
});

test('automated checks never produce a verified label', () => {
  const perfect = { ...complete, verificationStatus: 'pending', quality: runQualityChecks(complete) };
  assert.equal(qualityLabel(perfect), QUALITY_LEVELS.pending_review);
  assert.notEqual(qualityLabel(perfect), QUALITY_LEVELS.verified);
});

test('verification outranks the automated checks', () => {
  const incomplete = { verificationStatus: 'verified', quality: { missing: ['Description provided'] } };
  assert.equal(qualityLabel(incomplete), QUALITY_LEVELS.verified);
});

test('changes requested is surfaced ahead of completeness', () => {
  assert.equal(qualityLabel({ verificationStatus: 'changes_requested', quality: { missing: [] } }), QUALITY_LEVELS.changes_requested);
});

test('a resubmitted material reads as pending, not approved', () => {
  assert.equal(qualityLabel({ verificationStatus: 'resubmitted', quality: { missing: [] } }), QUALITY_LEVELS.pending_review);
});

test('the pre-submit checklist is exposed to the upload form', () => {
  const items = checklist();
  assert.ok(items.length >= 5);
  for (const item of items) { assert.ok(item.key); assert.ok(item.label); }
});
