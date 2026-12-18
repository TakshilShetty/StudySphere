'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { Material, Subject, User, VerificationRecord } = require('../../models');

const oid = () => new mongoose.Types.ObjectId();

/** A material that satisfies every required field. */
function validMaterial(overrides = {}) {
  return new Material({
    title: 'Trees and Balanced Search Trees',
    category: 'notes',
    scheme: oid(), group: oid(), subject: oid(), unit: oid(),
    subjectName: 'Data Structures and Applications',
    unitNumber: 4, yearOfStudy: 2,
    uploader: oid(), uploaderName: 'Student',
    file: { storedName: 'a.pdf', originalName: 'a.pdf', size: 1000, mimeType: 'application/pdf', kind: 'pdf', hash: 'h' },
    ...overrides,
  });
}

test('a material without a unit fails validation', () => {
  const m = validMaterial({ unit: undefined });
  const err = m.validateSync();
  assert.ok(err?.errors?.unit, 'unit must be required for every category');
});

test('a previous-year-questions material still needs a unit', () => {
  const m = validMaterial({ category: 'previous_year_questions', unit: undefined });
  assert.ok(m.validateSync()?.errors?.unit, 'there is no whole-subject exemption in V2');
});

test('a removed category is rejected by the schema enum', () => {
  assert.ok(validMaterial({ category: 'important_questions' }).validateSync()?.errors?.category);
  assert.ok(validMaterial({ category: 'full_notes' }).validateSync()?.errors?.category);
});

test('all four categories validate', () => {
  for (const category of ['notes', 'short_notes', 'previous_year_questions', 'solved_questions']) {
    assert.equal(validMaterial({ category }).validateSync()?.errors?.category, undefined);
  }
});

test('a material with neither a file nor a link is rejected', async () => {
  // validateSync() skips pre-validate middleware, so the async path is used here.
  const m = validMaterial({ file: null });
  await assert.rejects(() => m.validate(), /file or an external link/);
});

test('an external-link-only material is accepted', async () => {
  const m = validMaterial({ file: null, externalLink: { url: 'https://example.org', provider: 'X' } });
  await m.validate();
});

test('hasGenuineBadge requires a record, a verifier and the current revision', () => {
  const m = validMaterial();
  m.verificationStatus = 'verified';
  assert.equal(m.hasGenuineBadge(), false, 'no record yet');
  m.verification.record = oid();
  m.verification.verifiedBy = oid();
  m.verification.verifiedRevision = 1;
  assert.equal(m.hasGenuineBadge(), true);
  m.revision = 2; // content changed after approval
  assert.equal(m.hasGenuineBadge(), false, 'a later revision must drop the badge');
});

test('the search index is rebuilt by the validate hook', async () => {
  const m = validMaterial();
  await m.validate();
  assert.ok(m.searchTokens.length > 0);
  assert.ok(m.searchTokens.includes('dsa'), 'the acronym should be indexed');
});

test('a subject derives its keys and gives every unit a stable key', async () => {
  const s = new Subject({
    scheme: oid(), group: oid(), yearOfStudy: 2, semester: 3,
    name: 'Data Structures and Applications', code: 'IS233AI',
    units: [{ number: 1, name: 'Unit 1' }, { number: 2, name: 'Unit 2' }],
  });
  await s.validate();
  assert.equal(s.nameKey, 'data structures and applications');
  assert.equal(s.acronym, 'dsa');
  assert.equal(s.slug, 'is233ai');
  assert.deepEqual(s.units.map((u) => u.key), ['unit-1', 'unit-2']);
});

test('findUnit only matches units of that subject', async () => {
  const s = new Subject({
    scheme: oid(), group: oid(), yearOfStudy: 2, name: 'Subject', units: [{ number: 1, name: 'Unit 1' }],
  });
  await s.validate();
  assert.ok(s.findUnit(s.units[0]._id));
  assert.equal(s.findUnit(oid()), null, 'a foreign unit id must not resolve');
  assert.equal(s.findUnit(null), null);
});

test('a user cannot be created with an unknown role', () => {
  const u = new User({ name: 'A', email: 'a@b.co', passwordHash: 'x', role: 'superadmin' });
  assert.ok(u.validateSync()?.errors?.role);
});

test('isTokenStale rejects tokens issued before a password change', () => {
  const u = new User({ name: 'A', email: 'a@b.co', passwordHash: 'x' });
  const now = Math.floor(Date.now() / 1000);
  assert.equal(u.isTokenStale(now), false);
  u.passwordChangedAt = new Date();
  assert.equal(u.isTokenStale(now - 60), true, 'a token from before the change must be stale');
  u.passwordChangedAt = null;
  u.sessionsRevokedAt = new Date();
  assert.equal(u.isTokenStale(now - 60), true, 'a forced logout must also invalidate');
});

test('verification history refuses updates and deletes', async () => {
  // The guards are registered as pre-hooks on the query middleware.
  const hooks = VerificationRecord.schema.s.hooks;
  assert.ok(hooks, 'hooks should be registered');
  for (const op of ['findOneAndUpdate', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany']) {
    const registered = hooks._pres.get(op);
    assert.ok(registered && registered.length, `${op} should be blocked on the append-only history`);
  }
});

test('the material model declares the indexes search and counting rely on', () => {
  const names = Material.schema.indexes().map(([fields, options]) => options?.name || Object.keys(fields).join('_'));
  assert.ok(names.includes('material_text'), 'full-text index');
  assert.ok(names.some((n) => n.includes('searchTokens')), 'token index');
  assert.ok(names.some((n) => n.includes('subject') && n.includes('unit')), 'subject+unit index');
  assert.ok(names.some((n) => n.includes('file.hash')), 'duplicate-detection index');
});
