'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeInput, pick, assertStrongPassword, stripTags, requireObjectId, parsePaging } = require('../../middleware/validate');
const { resolveStoredPath } = require('../../middleware/upload');
const { serializeMaterial, serializeUser } = require('../../utils/serialize');

/** Runs the sanitiser over a fake request and returns it. */
function sanitize(req) {
  sanitizeInput(req, {}, () => {});
  return req;
}

test('mongo operators are stripped from a request body (NoSQL injection)', () => {
  const req = sanitize({ body: { email: { $gt: '' }, password: 'x' } });
  assert.deepEqual(req.body.email, {}, 'the $gt operator must not survive');
  assert.equal(req.body.password, 'x');
});

test('nested and array operators are stripped too', () => {
  const req = sanitize({ body: { filter: { nested: { $ne: null }, list: [{ $where: 'x' }] } } });
  assert.deepEqual(req.body.filter.nested, {});
  assert.deepEqual(req.body.filter.list[0], {});
});

test('dots in keys are neutralised so nested paths cannot be forged', () => {
  const req = sanitize({ body: { 'verification.verifiedBy': 'me' } });
  assert.ok(!('verification.verifiedBy' in req.body));
  assert.ok('verification_verifiedBy' in req.body);
});

test('query parameters are sanitised in place', () => {
  const query = { sort: 'newest', evil: { $ne: 1 } };
  const req = sanitize({ query });
  assert.equal(req.query.sort, 'newest');
  assert.deepEqual(req.query.evil, {});
});

test('pick() is the defence against mass assignment', () => {
  const body = { title: 'Notes', role: 'admin', verificationStatus: 'verified', reputation: 9999, isActive: false };
  const safe = pick(body, ['title', 'description']);
  assert.deepEqual(Object.keys(safe), ['title']);
  assert.ok(!('role' in safe));
  assert.ok(!('verificationStatus' in safe));
  assert.ok(!('reputation' in safe));
});

test('markup is stripped from stored text (XSS)', () => {
  assert.equal(stripTags('<script>alert(1)</script>Notes'), 'alert(1)Notes');
  assert.equal(stripTags('<img src=x onerror=y>Unit 4'), 'Unit 4');
  assert.equal(stripTags('Normal title'), 'Normal title');
});

test('weak passwords are refused', () => {
  for (const weak of ['short', 'password123', 'aaaaaaaaaaaa', '1234567890', 'PASSWORD1234', 'studysphere']) {
    assert.throws(() => assertStrongPassword(weak), undefined, `"${weak}" should be refused`);
  }
});

test('a password with three character classes and enough length is accepted', () => {
  assert.equal(assertStrongPassword('Str0ng-Passphrase'), 'Str0ng-Passphrase');
});

test('an invalid ObjectId is refused rather than reaching the database', () => {
  assert.throws(() => requireObjectId('not-an-id', 'subjectId'), /subjectId/);
  assert.throws(() => requireObjectId('', 'id'), /id/);
  assert.equal(requireObjectId('507f1f77bcf86cd799439011'), '507f1f77bcf86cd799439011');
});

test('paging cannot be pushed past its maximum', () => {
  assert.equal(parsePaging({ limit: '100000' }, { defaultLimit: 12, maxLimit: 50 }).limit, 50);
  assert.equal(parsePaging({ page: '-5' }).page, 1);
  assert.equal(parsePaging({ page: 'abc' }).page, 1);
});

test('a stored file name cannot escape the upload folder (path traversal)', () => {
  const path = require('path');
  const { UPLOAD } = require('../../config/constants');
  const root = path.resolve(UPLOAD.DIR) + path.sep;

  // Every attempt either throws or resolves to a plain name inside the folder.
  for (const attempt of ['../../server.js', '/etc/passwd', '..\\..\\.env', 'a/../../b.pdf', '....//....//.env']) {
    let resolved = null;
    try { resolved = resolveStoredPath(attempt); } catch (err) { continue; }
    assert.ok(resolved.startsWith(root), `"${attempt}" escaped the upload folder`);
    assert.equal(path.dirname(resolved) + path.sep, root, `"${attempt}" must resolve directly inside the folder`);
    assert.ok(!path.basename(resolved).includes('..'), `"${attempt}" left traversal characters in the name`);
  }
});

test('only a generated stored name is accepted', () => {
  // Real stored names look like "<hex>.pdf". Anything else is refused outright.
  assert.ok(resolveStoredPath('a1b2c3d4.pdf').endsWith('a1b2c3d4.pdf'));
  for (const bad of ['.env', 'no-extension', 'two.dots.pdf', '']) {
    assert.throws(() => resolveStoredPath(bad), /could not be found/);
  }
});

test('a badge is only reported when a real decision backs it', () => {
  const base = {
    _id: '1', title: 'Notes', category: 'notes', revision: 1, uploader: 'u', uploaderName: 'U',
    subjectName: 'S', unitNumber: 1, moderationStatus: 'listed', quality: {},
  };
  // Claims verified but has no record: no badge.
  assert.equal(serializeMaterial({ ...base, verificationStatus: 'verified', verification: {} }).isVerified, false);
  // Has a record but it approved an older revision: no badge.
  assert.equal(serializeMaterial({
    ...base, revision: 2, verificationStatus: 'verified',
    verification: { record: 'r', verifiedBy: 'v', verifiedRevision: 1 },
  }).isVerified, false);
  // Real decision on the current revision: badge.
  assert.equal(serializeMaterial({
    ...base, verificationStatus: 'verified',
    verification: { record: 'r', verifiedBy: 'v', verifiedRevision: 1 },
  }).isVerified, true);
});

test('a pending material is never presented as verified', () => {
  const out = serializeMaterial({
    _id: '1', title: 'N', category: 'notes', revision: 1, verificationStatus: 'pending',
    verification: {}, uploader: 'u', subjectName: 'S', unitNumber: 1, quality: {},
  });
  assert.equal(out.isVerified, false);
  assert.match(out.verificationLabel, /[Pp]ending/);
});

test('review feedback is hidden from unrelated viewers', () => {
  const material = {
    _id: '1', title: 'N', category: 'notes', revision: 1, verificationStatus: 'changes_requested',
    verification: { comment: 'Fix section 2' }, uploader: 'owner', subjectName: 'S', unitNumber: 1, quality: {},
  };
  const stranger = serializeMaterial(material, { viewer: { _id: 'someone', role: 'student' } });
  assert.equal(stranger.reviewFeedback, undefined);
  const owner = serializeMaterial(material, { viewer: { _id: 'owner', role: 'student' } });
  assert.equal(owner.reviewFeedback, 'Fix section 2');
  const senior = serializeMaterial(material, { viewer: { _id: 'x', role: 'senior' } });
  assert.equal(senior.reviewFeedback, 'Fix section 2');
});

test('a serialized user never carries the password hash', () => {
  const out = serializeUser({
    _id: '1', id: '1', name: 'A', email: 'a@b.co', role: 'student',
    passwordHash: '$2b$12$secret', passwordChangedAt: new Date(), recentSearches: ['x'],
  });
  assert.equal(out.passwordHash, undefined);
  assert.equal(out.passwordChangedAt, undefined);
  assert.equal(out.recentSearches, undefined);
});
