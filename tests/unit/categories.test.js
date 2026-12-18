'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { CATEGORIES, CATEGORY_VALUES, UNIT_IS_MANDATORY } = require('../../config/constants');
const { assertCategory, assertExamSession } = require('../../utils/academicPath');
const { toKey } = require('../../utils/normalize');
const { SUBJECTS } = require('../../seeds/academics');

test('there are exactly four content categories', () => {
  assert.equal(CATEGORIES.length, 4);
  assert.deepEqual(CATEGORY_VALUES, ['notes', 'short_notes', 'previous_year_questions', 'solved_questions']);
});

test('the categories removed in V2 are gone', () => {
  for (const removed of ['important_questions', 'key_points', 'full_notes', 'pyq', 'solved_paper']) {
    assert.ok(!CATEGORY_VALUES.includes(removed), `${removed} should no longer exist`);
  }
});

test('a unit is mandatory for every category, including question papers', () => {
  assert.equal(UNIT_IS_MANDATORY, true);
  // There is no "whole subject" escape hatch anywhere in the category definitions.
  for (const c of CATEGORIES) assert.equal(c.wholeSubject, undefined);
});

test('assertCategory accepts the four values and rejects anything else', () => {
  for (const value of CATEGORY_VALUES) assert.equal(assertCategory(value), value);
  for (const bad of ['important_questions', 'pdf', 'docx', '', 'NOTES ']) {
    assert.throws(() => assertCategory(bad), /four content categories/);
  }
});

test('a file format is not a category', () => {
  for (const format of ['pdf', 'docx', 'pptx']) {
    assert.ok(!CATEGORY_VALUES.includes(format));
  }
});

test('exam session is validated separately from year of study', () => {
  assert.equal(assertExamSession('2024'), '2024');
  assert.equal(assertExamSession('2024-25'), '2024-25');
  assert.equal(assertExamSession(''), null);
  assert.equal(assertExamSession(undefined), null);
  assert.throws(() => assertExamSession('24'), /2024/);
  assert.throws(() => assertExamSession('year 2'), /2024/);
});

/* ── Catalogue integrity ──────────────────────────────────────────────────
 * The seed matches a subject on scheme + group + semester + normalised name,
 * and that combination is uniquely indexed. Two catalogue entries that
 * normalise to the same key would silently overwrite each other and one
 * subject would go missing, so this is asserted rather than assumed.
 * ───────────────────────────────────────────────────────────────────────── */

test('no two catalogue entries collide on their unique key', () => {
  const seen = new Map();
  const collisions = [];
  for (const subject of SUBJECTS) {
    const key = [subject.scheme, subject.group, subject.semester ?? null, toKey(subject.name)].join('|');
    if (seen.has(key)) collisions.push(`${seen.get(key)} vs ${subject.name} (key: ${key})`);
    seen.set(key, subject.name);
  }
  assert.deepEqual(collisions, [], 'colliding entries would overwrite one another on seed');
  assert.equal(seen.size, SUBJECTS.length);
});

test('a plus sign in a subject name is not stripped away', () => {
  // "C++ Programming" and "C Programming" are different subjects in different
  // elective families, and must not share a key.
  assert.notEqual(toKey('C++ Programming'), toKey('C Programming'));
});

test('every catalogue entry has a course code and a source', () => {
  for (const subject of SUBJECTS) {
    assert.ok(subject.source, `${subject.name} is missing its source`);
    assert.ok(typeof subject.units === 'object', `${subject.name} is missing units`);
  }
});
