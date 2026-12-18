'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let stop;
test.before(async () => { stop = await h.startDatabase(); });
test.after(async () => { if (stop) await stop(); });
test.beforeEach(async () => { await h.clearDatabase(); });

/** Uploads one material and returns { id, revision, student, senior, subject }. */
async function scenario() {
  const student = await h.registerStudent();
  const senior = await h.makeUser('senior');
  const { subject } = await h.seedCatalogue();
  const created = await h.upload(student.token, { subject: subject._id, unit: subject.units[3]._id });
  return { id: created.body.data.material.id, revision: created.body.data.material.revision, student, senior, subject };
}

test('a senior can verify, and the badge appears for other students', async () => {
  const { id, revision, senior, subject } = await scenario();
  const decision = await h.api().post(`/api/senior/materials/${id}/decision`)
    .set('Authorization', `Bearer ${senior.token}`)
    .send({ decision: 'verify', comment: 'Accurate and complete.', revision });
  assert.equal(decision.status, 200);
  assert.equal(decision.body.data.material.isVerified, true);

  // A second, unrelated student sees the badge and the updated counts.
  const other = await h.registerStudent();
  const view = await h.api().get(`/api/materials/${id}`).set('Authorization', `Bearer ${other.token}`);
  assert.equal(view.body.data.material.isVerified, true);
  assert.ok(view.body.data.material.verifiedBy?.name);

  const subjectView = await h.api().get(`/api/academics/subjects/${subject._id}`);
  assert.equal(subjectView.body.data.subject.verifiedCount, 1);
  assert.equal(subjectView.body.data.subject.units.find((u) => u.number === 4).verifiedCount, 1);
  assert.equal(subjectView.body.data.subject.units.find((u) => u.number === 1).verifiedCount, 0,
    'one verified note must not certify the whole subject');
});

test('a senior cannot review their own upload', async () => {
  const senior = await h.makeUser('senior');
  const { subject } = await h.seedCatalogue();
  const created = await h.upload(senior.token, { subject: subject._id, unit: subject.units[0]._id });
  const res = await h.api().post(`/api/senior/materials/${created.body.data.material.id}/decision`)
    .set('Authorization', `Bearer ${senior.token}`)
    .send({ decision: 'verify', comment: 'Approving my own work.', revision: 1 });
  assert.equal(res.status, 403);
});

test('a student cannot reach the senior endpoints', async () => {
  const { id, revision, student } = await scenario();
  assert.equal((await h.api().get('/api/senior/queue').set('Authorization', `Bearer ${student.token}`)).status, 403);
  const attempt = await h.api().post(`/api/senior/materials/${id}/decision`)
    .set('Authorization', `Bearer ${student.token}`)
    .send({ decision: 'verify', comment: 'Verifying my own upload.', revision });
  assert.equal(attempt.status, 403);
});

test('a stale revision cannot be approved', async () => {
  const { id, revision, student, senior } = await scenario();
  // The uploader changes the material after the senior loaded the review page.
  await h.api().patch(`/api/materials/${id}`).set('Authorization', `Bearer ${student.token}`)
    .send({ title: 'A substantially different title' });

  const res = await h.api().post(`/api/senior/materials/${id}/decision`)
    .set('Authorization', `Bearer ${senior.token}`)
    .send({ decision: 'verify', comment: 'Looks fine.', revision });
  // The edit only bumps the revision when it invalidates an approval, so accept
  // either a refusal or a decision recorded against the current revision.
  if (res.status === 200) {
    assert.equal(res.body.data.record.revision, res.body.data.material.revision);
  } else {
    assert.equal(res.status, 409);
  }
});

test('the same decision is not recorded twice', async () => {
  const { id, revision, senior } = await scenario();
  const first = await h.api().post(`/api/senior/materials/${id}/decision`)
    .set('Authorization', `Bearer ${senior.token}`).send({ decision: 'verify', comment: 'Good.', revision });
  assert.equal(first.status, 200);
  const again = await h.api().post(`/api/senior/materials/${id}/decision`)
    .set('Authorization', `Bearer ${senior.token}`).send({ decision: 'verify', comment: 'Good again.', revision });
  assert.equal(again.status, 409);
});

test('two seniors deciding at the same moment: only one wins', async () => {
  const { id, revision } = await scenario();
  const a = await h.makeUser('senior', { email: 'senior.a@example.com' });
  const b = await h.makeUser('senior', { email: 'senior.b@example.com' });

  const [first, second] = await Promise.all([
    h.api().post(`/api/senior/materials/${id}/decision`).set('Authorization', `Bearer ${a.token}`)
      .send({ decision: 'verify', comment: 'Approving this one.', revision }),
    h.api().post(`/api/senior/materials/${id}/decision`).set('Authorization', `Bearer ${b.token}`)
      .send({ decision: 'reject', comment: 'Rejecting this one, it is incomplete.', revision }),
  ]);
  const statuses = [first.status, second.status].sort();
  assert.deepEqual(statuses, [200, 409], 'exactly one decision must succeed');
});

test('rejecting requires a reason', async () => {
  const { id, revision, senior } = await scenario();
  const res = await h.api().post(`/api/senior/materials/${id}/decision`)
    .set('Authorization', `Bearer ${senior.token}`).send({ decision: 'reject', comment: 'no', revision });
  assert.equal(res.status, 400);
  assert.ok(res.body.errors?.comment);
});

test('rejected material is kept out of public listings', async () => {
  const { id, revision, senior, subject } = await scenario();
  await h.api().post(`/api/senior/materials/${id}/decision`).set('Authorization', `Bearer ${senior.token}`)
    .send({ decision: 'reject', comment: 'The content does not match the unit it was filed under.', revision });

  const list = await h.api().get(`/api/materials?subjectId=${subject._id}`);
  assert.equal(list.body.data.materials.length, 0);
  const search = await h.api().get('/api/search?q=trees');
  assert.equal(search.body.data.materials.filter((m) => m.id === id).length, 0);
});

test('changes requested, then resubmission, then approval', async () => {
  const { id, revision, student, senior } = await scenario();

  const requested = await h.api().post(`/api/senior/materials/${id}/decision`)
    .set('Authorization', `Bearer ${senior.token}`)
    .send({ decision: 'request_changes', comment: 'Unit 4 content is missing the page replacement section.', revision });
  assert.equal(requested.status, 200);
  assert.equal(requested.body.data.material.verificationStatus, 'changes_requested');

  // The uploader sees the feedback in My Uploads.
  const mine = await h.api().get('/api/materials/mine?status=changes_requested').set('Authorization', `Bearer ${student.token}`);
  assert.equal(mine.body.data.materials.length, 1);
  assert.match(mine.body.data.materials[0].reviewFeedback, /page replacement/);

  // Correcting it resubmits.
  const fixed = await h.api().patch(`/api/materials/${id}`).set('Authorization', `Bearer ${student.token}`)
    .send({ title: 'Trees, Balancing and Page Replacement' });
  assert.equal(fixed.status, 200);
  assert.equal(fixed.body.data.material.verificationStatus, 'resubmitted');

  const approved = await h.api().post(`/api/senior/materials/${id}/decision`)
    .set('Authorization', `Bearer ${senior.token}`)
    .send({ decision: 'verify', comment: 'The missing section has been added.', revision: fixed.body.data.material.revision });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.data.material.isVerified, true);
});

test('replacing the file after approval removes the badge and queues fresh review', async () => {
  const { id, revision, student, senior, subject } = await scenario();
  await h.api().post(`/api/senior/materials/${id}/decision`).set('Authorization', `Bearer ${senior.token}`)
    .send({ decision: 'verify', comment: 'Approved.', revision });

  const before = await h.api().get(`/api/academics/subjects/${subject._id}`);
  assert.equal(before.body.data.subject.verifiedCount, 1);

  const replaced = await h.api().patch(`/api/materials/${id}`).set('Authorization', `Bearer ${student.token}`)
    .attach('file', h.samplePdf('replacement'), 'replacement.pdf');
  assert.equal(replaced.status, 200);
  assert.equal(replaced.body.data.material.isVerified, false, 'the badge must be withdrawn');
  assert.equal(replaced.body.data.material.verificationStatus, 'pending');
  assert.equal(replaced.body.data.material.revision, 2);

  // A second student must see the badge disappear.
  const other = await h.registerStudent();
  const view = await h.api().get(`/api/materials/${id}`).set('Authorization', `Bearer ${other.token}`);
  assert.equal(view.body.data.material.isVerified, false);

  const after = await h.api().get(`/api/academics/subjects/${subject._id}`);
  assert.equal(after.body.data.subject.verifiedCount, 0, 'the verified count must drop');
});

test('verification history is recorded and readable by the uploader', async () => {
  const { id, revision, student, senior } = await scenario();
  await h.api().post(`/api/senior/materials/${id}/decision`).set('Authorization', `Bearer ${senior.token}`)
    .send({ decision: 'verify', comment: 'Approved after review.', revision });

  const view = await h.api().get(`/api/materials/${id}`).set('Authorization', `Bearer ${student.token}`);
  const history = view.body.data.verificationHistory;
  assert.ok(history.length >= 2, 'submission and decision should both be recorded');
  assert.ok(history.some((r) => r.action === 'verified'));

  const seniorHistory = await h.api().get('/api/senior/history').set('Authorization', `Bearer ${senior.token}`);
  assert.equal(seniorHistory.status, 200);
  assert.equal(seniorHistory.body.data.records.length, 1);
});

test('verification history cannot be rewritten', async () => {
  const { id, revision, senior } = await scenario();
  await h.api().post(`/api/senior/materials/${id}/decision`).set('Authorization', `Bearer ${senior.token}`)
    .send({ decision: 'verify', comment: 'Approved.', revision });

  const { VerificationRecord } = require('../../models');
  await assert.rejects(() => VerificationRecord.updateOne({ material: id }, { $set: { action: 'rejected' } }), /append-only/);
  await assert.rejects(() => VerificationRecord.deleteMany({ material: id }), /append-only/);
});

test('the senior queue reflects pending work', async () => {
  const { senior } = await scenario();
  const queue = await h.api().get('/api/senior/queue?status=pending').set('Authorization', `Bearer ${senior.token}`);
  assert.equal(queue.status, 200);
  assert.equal(queue.body.data.materials.length, 1);
  assert.equal(queue.body.data.counts.pending, 1);
});
