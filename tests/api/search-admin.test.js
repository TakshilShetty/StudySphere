'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let stop;
test.before(async () => { stop = await h.startDatabase(); });
test.after(async () => { if (stop) await stop(); });
test.beforeEach(async () => { await h.clearDatabase(); });

test('search finds a note by subject abbreviation and unit', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  await h.upload(token, { subject: subject._id, unit: subject.units[3]._id, title: 'Trees and Balanced Search Trees', label: 'dsa4' });

  const res = await h.api().get('/api/search?q=DSA%20Unit%204');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.interpreted.unitNumber, 4);
  assert.ok(res.body.data.materials.length >= 1);
});

test('search narrows by a category word in the query', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue({ name: 'Principles of Operating Systems', code: 'CS235AI' });
  await h.upload(token, { subject: subject._id, unit: subject.units[2]._id, category: 'short_notes', title: 'Memory Management', label: 'os-short' });
  await h.upload(token, { subject: subject._id, unit: subject.units[1]._id, category: 'notes', title: 'Process Scheduling', label: 'os-full' });

  const res = await h.api().get('/api/search?q=OS%20short%20notes');
  assert.equal(res.body.data.interpreted.category, 'short_notes');
  for (const m of res.body.data.materials) assert.equal(m.category, 'short_notes');
});

test('the verified-only filter excludes unverified material', async () => {
  const { token } = await h.registerStudent();
  const senior = await h.makeUser('senior');
  const { subject } = await h.seedCatalogue();
  const a = await h.upload(token, { subject: subject._id, unit: subject.units[0]._id, title: 'Verified material', label: 'v' });
  await h.upload(token, { subject: subject._id, unit: subject.units[1]._id, title: 'Unverified material', label: 'u' });
  await h.api().post(`/api/senior/materials/${a.body.data.material.id}/decision`)
    .set('Authorization', `Bearer ${senior.token}`).send({ decision: 'verify', comment: 'Approved.', revision: 1 });

  const res = await h.api().get(`/api/materials?subjectId=${subject._id}&verifiedOnly=true`);
  assert.equal(res.body.data.materials.length, 1);
  assert.equal(res.body.data.materials[0].isVerified, true);
});

test('search facets always list all four categories', async () => {
  await h.seedCatalogue();
  const res = await h.api().get('/api/search?q=anything');
  assert.equal(res.body.data.categoryCounts.length, 4);
});

test('a student cannot create a subject; an admin can', async () => {
  const student = await h.registerStudent();
  const admin = await h.makeUser('admin');
  const { scheme, group } = await h.seedCatalogue();

  const blocked = await h.api().post('/api/admin/subjects').set('Authorization', `Bearer ${student.token}`)
    .send({ schemeId: String(scheme._id), groupId: String(group._id), yearOfStudy: 2, name: 'Fake Subject', units: [{ number: 1, name: 'Unit 1' }] });
  assert.equal(blocked.status, 403, 'students must not change the catalogue');

  const allowed = await h.api().post('/api/admin/subjects').set('Authorization', `Bearer ${admin.token}`)
    .send({ schemeId: String(scheme._id), groupId: String(group._id), yearOfStudy: 2, semester: 3, name: 'A New Subject', code: 'NEW101', units: [{ number: 1, name: 'Unit 1' }, { number: 2, name: 'Unit 2' }] });
  assert.equal(allowed.status, 201);
  assert.equal(allowed.body.data.subject.unitCount, 2);
});

test('an admin creates a senior; registration never can', async () => {
  const admin = await h.makeUser('admin');
  const res = await h.api().post('/api/admin/seniors').set('Authorization', `Bearer ${admin.token}`)
    .send({ name: 'Dr Reviewer', email: 'reviewer@example.com', password: 'Str0ng-Passphrase!', department: 'CSE' });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.user.role, 'senior');

  const login = await h.api().post('/api/auth/login').send({ email: 'reviewer@example.com', password: 'Str0ng-Passphrase!', portal: 'senior' });
  assert.equal(login.status, 200);
});

test('the senior portal refuses a student account', async () => {
  const { email, password } = await h.registerStudent();
  const res = await h.api().post('/api/auth/login').send({ email, password, portal: 'senior' });
  assert.equal(res.status, 403);
});

test('an admin cannot demote or deactivate themselves', async () => {
  const admin = await h.makeUser('admin');
  const res = await h.api().patch(`/api/admin/users/${admin.user.id}`).set('Authorization', `Bearer ${admin.token}`).send({ role: 'student' });
  assert.equal(res.status, 400);
});

test('a role change ends the affected account\'s sessions', async () => {
  const admin = await h.makeUser('admin');
  const student = await h.registerStudent();
  await h.api().patch(`/api/admin/users/${student.user.id}`).set('Authorization', `Bearer ${admin.token}`).send({ role: 'senior' });
  assert.equal((await h.api().get('/api/auth/me').set('Authorization', `Bearer ${student.token}`)).status, 401);
});

test('a unit still holding material cannot be deleted', async () => {
  const student = await h.registerStudent();
  const admin = await h.makeUser('admin');
  const { subject } = await h.seedCatalogue({ unitCount: 2 });
  await h.upload(student.token, { subject: subject._id, unit: subject.units[0]._id });

  const res = await h.api().patch(`/api/admin/subjects/${subject._id}`).set('Authorization', `Bearer ${admin.token}`)
    .send({ units: [{ id: String(subject.units[1]._id), number: 2, name: 'Unit 2' }] });
  assert.equal(res.status, 409);
});

test('renaming a subject updates the copies stored on its materials', async () => {
  const student = await h.registerStudent();
  const admin = await h.makeUser('admin');
  const { subject } = await h.seedCatalogue();
  const created = await h.upload(student.token, { subject: subject._id, unit: subject.units[0]._id });

  await h.api().patch(`/api/admin/subjects/${subject._id}`).set('Authorization', `Bearer ${admin.token}`)
    .send({ name: 'Data Structures and Applications (renamed)' });

  const view = await h.api().get(`/api/materials/${created.body.data.material.id}`);
  assert.match(view.body.data.material.academic.subjectName, /renamed/);
});

test('an uncatalogued branch says so instead of inventing subjects', async () => {
  const { Scheme, AcademicGroup } = require('../../models');
  const scheme = await Scheme.create({ code: 'X1', name: 'X', isCurrent: true });
  const group = await AcademicGroup.create({
    scheme: scheme._id, kind: 'branch', code: 'CV', label: 'Civil Engineering',
    yearsOfStudy: [2], isCatalogued: false, note: 'No verified subject list has been added for this branch yet.',
  });
  const res = await h.api().get(`/api/academics/subjects?groupId=${group._id}&yearOfStudy=2`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.catalogueAvailable, false);
  assert.equal(res.body.data.subjects.length, 0);
  assert.match(res.body.data.catalogueNote, /not been added/);
});

test('reviews, bookmarks and reports behave', async () => {
  const owner = await h.registerStudent();
  const reader = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  const created = await h.upload(owner.token, { subject: subject._id, unit: subject.units[0]._id });
  const id = created.body.data.material.id;

  // The uploader cannot review their own upload.
  assert.equal((await h.api().post(`/api/materials/${id}/reviews`).set('Authorization', `Bearer ${owner.token}`).send({ rating: 5 })).status, 403);

  const review = await h.api().post(`/api/materials/${id}/reviews`).set('Authorization', `Bearer ${reader.token}`).send({ rating: 4, comment: 'Useful.' });
  assert.equal(review.status, 200);
  assert.equal(review.body.data.material.stats.reviewCount, 1);

  // A second review from the same person edits the first rather than adding one.
  await h.api().post(`/api/materials/${id}/reviews`).set('Authorization', `Bearer ${reader.token}`).send({ rating: 5 });
  const reviews = await h.api().get(`/api/materials/${id}/reviews`);
  assert.equal(reviews.body.data.reviews.length, 1);

  const saved = await h.api().post(`/api/materials/${id}/bookmark`).set('Authorization', `Bearer ${reader.token}`);
  assert.equal(saved.status, 201);
  assert.equal((await h.api().get('/api/bookmarks').set('Authorization', `Bearer ${reader.token}`)).body.data.materials.length, 1);
  await h.api().post(`/api/materials/${id}/bookmark`).set('Authorization', `Bearer ${reader.token}`);
  assert.equal((await h.api().get('/api/bookmarks').set('Authorization', `Bearer ${reader.token}`)).body.data.materials.length, 0);

  assert.equal((await h.api().post(`/api/materials/${id}/report`).set('Authorization', `Bearer ${reader.token}`).send({ reason: 'wrong_content', details: 'Filed under the wrong unit.' })).status, 201);
  assert.equal((await h.api().post(`/api/materials/${id}/report`).set('Authorization', `Bearer ${reader.token}`).send({ reason: 'spam' })).status, 409);
});

test('the uploader is notified of a decision', async () => {
  const student = await h.registerStudent();
  const senior = await h.makeUser('senior');
  const { subject } = await h.seedCatalogue();
  const created = await h.upload(student.token, { subject: subject._id, unit: subject.units[0]._id });
  await h.api().post(`/api/senior/materials/${created.body.data.material.id}/decision`)
    .set('Authorization', `Bearer ${senior.token}`).send({ decision: 'verify', comment: 'Approved.', revision: 1 });

  const res = await h.api().get('/api/notifications').set('Authorization', `Bearer ${student.token}`);
  assert.ok(res.body.data.notifications.some((n) => n.type === 'material_verified'));
  assert.ok(res.body.data.unread >= 1);
});

test('unknown API routes answer with JSON, not HTML', async () => {
  const res = await h.api().get('/api/does-not-exist');
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
  assert.match(res.headers['content-type'], /json/);
});

test('health check responds', async () => {
  const res = await h.api().get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
});
