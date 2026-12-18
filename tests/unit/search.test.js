'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseQuery, isCloseMatch, buildSearchFields } = require('../../utils/searchEngine');

test('parses "DSA Unit 4" into an abbreviation and a unit number', () => {
  const p = parseQuery('DSA Unit 4');
  assert.equal(p.unitNumber, 4);
  assert.ok(p.terms.includes('dsa'));
  assert.ok(p.terms.includes('structures'), 'the abbreviation should expand to the full subject name');
});

test('parses "OS short notes" into a category filter', () => {
  const p = parseQuery('OS short notes');
  assert.equal(p.category, 'short_notes');
  assert.ok(p.terms.includes('operating'));
});

test('parses "ADLD solved questions" into the solved category', () => {
  const p = parseQuery('ADLD solved questions');
  assert.equal(p.category, 'solved_questions');
  assert.ok(p.terms.includes('adld'));
});

test('parses "Mathematics PYQ" into the previous-year category', () => {
  const p = parseQuery('Mathematics PYQ');
  assert.equal(p.category, 'previous_year_questions');
  assert.ok(p.terms.includes('mathematics'));
});

test('parses "Physics Unit 1" into a unit number', () => {
  const p = parseQuery('Physics Unit 1');
  assert.equal(p.unitNumber, 1);
  assert.ok(p.terms.includes('physics'));
});

test('parses a semester out of free text', () => {
  assert.equal(parseQuery('sem 3 notes').semester, 3);
  assert.equal(parseQuery('semester 5 dbms').semester, 5);
});

test('tolerates a single-word typo', () => {
  assert.ok(isCloseMatch('algoritms', 'algorithms'));
  assert.ok(isCloseMatch('netwroks', 'networks'));
  assert.ok(!isCloseMatch('physics', 'chemistry'));
});

test('is case-insensitive and ignores punctuation', () => {
  assert.deepEqual(parseQuery('D.S.A.').terms.includes('dsa'), true);
  assert.equal(parseQuery('UNIT 4').unitNumber, 4);
});

test('builds a search index that contains both the abbreviation and the full name', () => {
  const { searchTokens } = buildSearchFields({
    title: 'Trees and Balanced Search Trees',
    subjectName: 'Data Structures and Applications',
    subjectAcronym: 'dsa', unitNumber: 4, unitName: 'Unit 4', category: 'notes', tags: ['avl'],
  });
  assert.ok(searchTokens.includes('dsa'));
  assert.ok(searchTokens.includes('structures'));
  assert.ok(searchTokens.includes('avl'));
  assert.ok(searchTokens.includes('4'), 'the unit number should be searchable');
});

test('an empty query yields no terms rather than matching everything', () => {
  const p = parseQuery('');
  assert.equal(p.terms.length, 0);
  assert.equal(p.unitNumber, null);
});
