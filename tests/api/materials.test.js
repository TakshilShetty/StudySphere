'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let stop;
test.before(async () => { stop = await h.startDatabase(); });
test.after(async () => { if (stop) await stop(); });
test.beforeEach(async () => { await h.clearDatabase(); });

test('a valid upload is accepted and starts unverified', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  const res = await h.upload(token, { subject: subject._id, unit: subject.units[3]._id, category: 'notes' });

  assert.equal(res.status, 201);
  const material = res.body.data.material;
  assert.equal(material.verificationStatus, 'pending');
  assert.equal(material.isVerified, false, 'a new upload must never carry a badge');
  assert.equal(material.academic.unitNumber, 4);
  assert.equal(material.revision, 1);
});

test('an upload without a unit is refused', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  const res = await h.api().post('/api/materials').set('Authorization', `Bearer ${token}`)
    .field('title', 'No unit chosen')
    .field('description', 'This upload deliberately omits the unit field.')
    .field('category', 'previous_year_questions')
    .field('subjectId', String(subject._id))
    .attach('file', h.samplePdf('nounit'), 'nounit.pdf');
  assert.equal(res.status, 400);
  assert.ok(res.body.errors?.unitId, 'a unit is mandatory for every category');
});

test('a unit belonging to another subject is refused', async () => {
  const { token } = await h.registerStudent();
  const a = await h.seedCatalogue({ name: 'Subject A', code: 'AAA111' });
  const b = await h.seedCatalogue({ name: 'Subject B', code: 'BBB222' });
  const res = await h.upload(token, { subject: a.subject._id, unit: b.subject.units[0]._id });
  assert.equal(res.status, 400);
  assert.ok(res.body.errors?.unitId);
});

test('a removed category is refused', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  const res = await h.upload(token, { subject: subject._id, unit: subject.units[0]._id, category: 'important_questions' });
  assert.equal(res.status, 400);
  assert.ok(res.body.errors?.category);
});

test('all four categories are accepted', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  for (const [i, category] of ['notes', 'short_notes', 'previous_year_questions', 'solved_questions'].entries()) {
    const res = await h.upload(token, {
      subject: subject._id, unit: subject.units[i]._id, category,
      title: `Material for ${category}`, label: `cat${i}`,
    });
    assert.equal(res.status, 201, `${category} should be accepted`);
    assert.equal(res.body.data.material.category, category);
  }
});

test('a file that is not really a PDF is rejected', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  const res = await h.api().post('/api/materials').set('Authorization', `Bearer ${token}`)
    .field('title', 'Disguised executable')
    .field('description', 'The bytes of this file are not a PDF at all, only the name is.')
    .field('category', 'notes')
    .field('subjectId', String(subject._id))
    .field('unitId', String(subject.units[0]._id))
    .attach('file', Buffer.from('MZ\x90\x00not a pdf at all'), 'evil.pdf');
  assert.equal(res.status, 400);
  assert.ok(res.body.errors?.file);
});

test('a client cannot set verification fields on upload', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  const res = await h.upload(token, {
    subject: subject._id, unit: subject.units[0]._id,
    verificationStatus: 'verified', isVerified: 'true', score: '100', revision: '9',
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.material.verificationStatus, 'pending');
  assert.equal(res.body.data.material.isVerified, false);
  assert.equal(res.body.data.material.revision, 1);
});

test('the same file twice in the same unit is refused as a duplicate', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  const first = await h.upload(token, { subject: subject._id, unit: subject.units[0]._id, label: 'same' });
  assert.equal(first.status, 201);
  const second = await h.upload(token, { subject: subject._id, unit: subject.units[0]._id, title: 'A different title', label: 'same' });
  assert.equal(second.status, 409);
});

test('only the uploader or an admin can edit a material', async () => {
  const owner = await h.registerStudent();
  const stranger = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  const created = await h.upload(owner.token, { subject: subject._id, unit: subject.units[0]._id });
  const id = created.body.data.material.id;

  const byStranger = await h.api().patch(`/api/materials/${id}`).set('Authorization', `Bearer ${stranger.token}`).send({ title: 'Hijacked' });
  assert.equal(byStranger.status, 403);

  const byOwner = await h.api().patch(`/api/materials/${id}`).set('Authorization', `Bearer ${owner.token}`).send({ title: 'Renamed by the owner' });
  assert.equal(byOwner.status, 200);
  assert.equal(byOwner.body.data.material.title, 'Renamed by the owner');
});

test('preview and download enforce visibility', async () => {
  const owner = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  const created = await h.upload(owner.token, { subject: subject._id, unit: subject.units[0]._id });
  const id = created.body.data.material.id;

  const preview = await h.api().get(`/api/materials/${id}/preview`);
  assert.equal(preview.status, 200);
  assert.match(preview.headers['content-type'], /application\/pdf/);
  assert.match(preview.headers['content-disposition'], /^inline/);

  const download = await h.api().get(`/api/materials/${id}/download`);
  assert.equal(download.status, 200);
  assert.match(download.headers['content-disposition'], /^attachment/);

  // A removed material is invisible to everyone but its owner and staff.
  await h.api().delete(`/api/materials/${id}`).set('Authorization', `Bearer ${owner.token}`);
  assert.equal((await h.api().get(`/api/materials/${id}/preview`)).status, 404);
});

test('uploaded files are never served as static assets', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  const created = await h.upload(token, { subject: subject._id, unit: subject.units[0]._id });
  const { Material } = require('../../models');
  const material = await Material.findById(created.body.data.material.id);

  for (const guess of [`/uploads/${material.file.storedName}`, `/${material.file.storedName}`, `/api/uploads/${material.file.storedName}`]) {
    const res = await h.api().get(guess);
    assert.notEqual(res.status, 200, `${guess} must not serve the file directly`);
  }
});

test('my-uploads shows the owner their pending work with feedback', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue();
  await h.upload(token, { subject: subject._id, unit: subject.units[0]._id });

  const res = await h.api().get('/api/materials/mine').set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.materials.length, 1);
  assert.equal(res.body.data.counts.pending, 1);
});

test('subject and unit counts are derived, and a subject is not certified by one note', async () => {
  const { token } = await h.registerStudent();
  const { subject } = await h.seedCatalogue({ unitCount: 5 });
  await h.upload(token, { subject: subject._id, unit: subject.units[3]._id, label: 'u4' });

  const res = await h.api().get(`/api/academics/subjects/${subject._id}`);
  assert.equal(res.status, 200);
  const payload = res.body.data.subject;
  assert.equal(payload.unitCount, 5, 'a five-unit subject must show five units');
  assert.equal(payload.materialCount, 1);
  assert.equal(payload.verifiedCount, 0, 'nothing is verified yet');

  const unit4 = payload.units.find((u) => u.number === 4);
  const unit1 = payload.units.find((u) => u.number === 1);
  assert.equal(unit4.materialCount, 1);
  assert.equal(unit1.materialCount, 0, 'other units stay empty');
});

test('a four-unit subject shows four units and a five-unit subject shows five', async () => {
  const four = await h.seedCatalogue({ unitCount: 4, name: 'Quantum Computing Essentials', code: 'CS236AT' });
  const five = await h.seedCatalogue({ unitCount: 5, name: 'Computer Networks', code: 'CY245AT' });
  assert.equal((await h.api().get(`/api/academics/subjects/${four.subject._id}`)).body.data.subject.unitCount, 4);
  assert.equal((await h.api().get(`/api/academics/subjects/${five.subject._id}`)).body.data.subject.unitCount, 5);
});

test('an empty unit returns all four categories at zero', async () => {
  const { subject } = await h.seedCatalogue();
  const res = await h.api().get(`/api/academics/subjects/${subject._id}/units/${subject.units[0]._id}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.categories.length, 4);
  for (const c of res.body.data.categories) assert.equal(c.count, 0);
});
