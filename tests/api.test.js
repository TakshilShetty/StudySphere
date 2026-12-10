// End-to-end API tests against a real (in-memory) MongoDB.  Run:  npm test
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { startDb, stopDb, makePdf, makeDocx } = require('./helpers');

let app;
let User;
let Resource;
const S = {}; // shared state between tests

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const api = () => request(app);

/** Upload helper: multipart with a buffer as the file. */
function upload(token, fields, file, filename = 'notes.pdf', contentType = 'application/pdf') {
  const req = api().post('/api/resources').set(auth(token));
  for (const [k, v] of Object.entries(fields)) req.field(k, Array.isArray(v) ? v.join(',') : String(v));
  return req.attach('file', file, { filename, contentType });
}

async function search(q, extra = {}) {
  const res = await api().get('/api/search').query({ q, ...extra });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.data.results;
}

before(async () => {
  app = await startDb();
  User = require('../models/User');
  Resource = require('../models/Resource');
});
after(stopDb);

describe('Accounts and roles', () => {
  it('registers students and ignores any role sent by the client', async () => {
    const a = await api().post('/api/auth/register').send({ name: 'Asha Student', email: 'asha@example.com', password: 'Student123', course: 'BE CSE', semester: 3, role: 'senior' });
    assert.equal(a.status, 201);
    assert.equal(a.body.data.user.role, 'student');
    S.asha = a.body.data.token;
    S.ashaId = a.body.data.user.id;

    const b = await api().post('/api/auth/register').send({ name: 'Bharat Kumar', email: 'bharat@example.com', password: 'Student123', role: 'admin' });
    assert.equal(b.body.data.user.role, 'student');
    S.bharat = b.body.data.token;
  });

  it('rejects weak passwords and duplicate emails', async () => {
    const weak = await api().post('/api/auth/register').send({ name: 'X Y', email: 'weak@example.com', password: 'short' });
    assert.equal(weak.status, 400);
    const dup = await api().post('/api/auth/register').send({ name: 'Asha Two', email: 'asha@example.com', password: 'Student123' });
    assert.equal(dup.status, 409);
  });

  it('students log in normally but cannot use the senior portal', async () => {
    const ok = await api().post('/api/auth/login').send({ email: 'asha@example.com', password: 'Student123' });
    assert.equal(ok.status, 200);
    const portal = await api().post('/api/auth/senior/login').send({ email: 'asha@example.com', password: 'Student123' });
    assert.equal(portal.status, 401);
  });

  it('only an admin can create a Senior Verifier', async () => {
    await User.create({ name: 'Admin', email: 'admin@example.com', passwordHash: await User.hashPassword('Admin12345'), role: 'admin' });
    S.admin = (await api().post('/api/auth/login').send({ email: 'admin@example.com', password: 'Admin12345' })).body.data.token;

    const byStudent = await api().post('/api/admin/seniors').set(auth(S.asha)).send({ name: 'Fake Senior', email: 'fake@college.edu', password: 'Senior123' });
    assert.equal(byStudent.status, 403);

    const created = await api().post('/api/admin/seniors').set(auth(S.admin)).send({ name: 'Dr. Meera Rao', email: 'meera.rao@college.edu', password: 'Senior123', designation: 'Assistant Professor', department: 'CSE' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    S.seniorId = created.body.data.id;

    await api().post('/api/admin/seniors').set(auth(S.admin)).send({ name: 'Second Senior', email: 'second.senior@college.edu', password: 'Senior123' });

    // The generic user endpoint cannot hand out the senior role.
    const promote = await api().patch(`/api/admin/users/${S.ashaId}`).set(auth(S.admin)).send({ role: 'senior' });
    assert.equal(promote.status, 400);
  });

  it('seniors sign in only through the senior portal', async () => {
    const normal = await api().post('/api/auth/login').send({ email: 'meera.rao@college.edu', password: 'Senior123' });
    assert.equal(normal.status, 403);
    assert.equal(normal.body.errorCode, 'USE_SENIOR_LOGIN');

    const wrong = await api().post('/api/auth/senior/login').send({ email: 'meera.rao@college.edu', password: 'Wrong1234' });
    assert.equal(wrong.status, 401);

    const ok = await api().post('/api/auth/senior/login').send({ email: 'meera.rao@college.edu', password: 'Senior123' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.user.role, 'senior');
    S.senior = ok.body.data.token;
    S.senior2 = (await api().post('/api/auth/senior/login').send({ email: 'second.senior@college.edu', password: 'Senior123' })).body.data.token;
  });
});

describe('Subjects and uploads', () => {
  it('creates subjects with units', async () => {
    const mk = async (name, code, units, semester = 3) =>
      (await api().post('/api/subjects').set(auth(S.asha)).send({ university: 'VTU', course: 'BE CSE', semester, name, code, units })).body.data.subject;
    S.dsa = await mk('Data Structures and Algorithms', 'BCS304', ['Arrays and Linked Lists', 'Stacks and Queues', 'Trees']);
    S.dbms = await mk('Database Management Systems', 'BCS403', ['ER Model', 'SQL'], 4);
    S.os = await mk('Operating Systems', 'BCS303', ['Processes', 'Memory'], 4);
    S.maths = await mk('Engineering Mathematics', 'BMATS301', ['Laplace Transforms', 'Fourier Series']);
    assert.ok(S.dsa && S.dbms && S.os && S.maths);
  });

  it('uploads a valid PDF with full metadata (quality = pending review)', async () => {
    // Filed under Unit 2 on purpose: the old search hid it from "dsa unit 1" because of the unit filter.
    const res = await upload(S.bharat, {
      title: 'DSA Unit 1',
      description: 'Arrays, linked lists and complexity analysis, typed notes with solved examples.',
      category: 'full_notes',
      subjectId: S.dsa.id,
      unitId: S.dsa.units[1].id,
      tags: ['arrays', 'linked list'],
      academicYear: '2024-25',
    }, makePdf('DSA Unit 1', { pages: 3 }));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    S.dsaNote = res.body.data;
    assert.equal(S.dsaNote.verification.status, 'pending');
    assert.equal(S.dsaNote.verification.isVerified, false);
    assert.equal(S.dsaNote.file.pageCount, 3);
    assert.equal(S.dsaNote.academicYear, '2024-25');
    // The title says Unit 1 but it is filed under Unit 2: the quality check flags the mismatch.
    assert.equal(S.dsaNote.quality.checks.categorised.ok, false);
    assert.equal(S.dsaNote.quality.level, 'needs_info');
  });

  it('a complete note is "Pending review"; a sparse note "Needs more information"', async () => {
    const full = await upload(S.asha, { title: 'Normalization and SQL Joins', description: 'Covers 1NF to BCNF with worked examples and all SQL join types.', category: 'full_notes', subjectId: S.dbms.id, unitId: S.dbms.units[1].id, tags: 'sql,normalization', academicYear: '2024' }, makePdf('DBMS'));
    assert.equal(full.status, 201, JSON.stringify(full.body));
    assert.equal(full.body.data.quality.level, 'pending_review');
    S.dbmsNote = full.body.data;

    const sparse = await upload(S.asha, { title: 'OS Module-I Processes', category: 'short_notes', subjectId: S.os.id, unitId: S.os.units[0].id }, makePdf('OS'));
    assert.equal(sparse.status, 201);
    assert.equal(sparse.body.data.quality.level, 'needs_info');
    assert.deepEqual(sparse.body.data.quality.missing.sort(), ['academicYear', 'description', 'tags'].sort());
    S.osNote = sparse.body.data;

    const maths = await upload(S.bharat, { title: 'Laplace Transform Problems', description: 'Fifty solved Laplace transform problems with inverse transforms.', category: 'important_questions', subjectId: S.maths.id, unitId: S.maths.units[0].id, tags: 'laplace', academicYear: '2023-24' }, makePdf('Maths'));
    assert.equal(maths.status, 201);
    S.mathsNote = maths.body.data;
  });

  it('accepts a real .docx and rejects a macro-enabled one', async () => {
    const ok = await upload(S.asha, { title: 'Stacks and Queues summary', description: 'Short revision sheet for stacks, queues and their applications.', category: 'short_notes', subjectId: S.dsa.id, unitId: S.dsa.units[1].id, tags: 'stack,queue', academicYear: '2024-25' }, makeDocx('stacks'), 'stacks.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.data.file.kind, 'docx');
    assert.equal(ok.body.data.file.previewable, false);
    S.docxNote = ok.body.data;

    const macro = await upload(S.asha, { title: 'Trees macro file', category: 'short_notes', subjectId: S.dsa.id, unitId: S.dsa.units[2].id }, makeDocx('trees', { macro: true }), 'trees.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    assert.equal(macro.status, 400);
    assert.equal(macro.body.errorCode, 'UNSAFE_FILE');
  });

  it('validates real file content, not the extension', async () => {
    const base = { title: 'Trees unit notes', category: 'full_notes', subjectId: S.dsa.id, unitId: S.dsa.units[2].id };
    const exe = await upload(S.asha, base, Buffer.concat([Buffer.from('MZ\x90\x00'), Buffer.alloc(200)]), 'trees.pdf');
    assert.equal(exe.status, 400);
    const exeExt = await upload(S.asha, base, Buffer.from('%PDF-1.4 fake'), 'virus.exe', 'application/octet-stream');
    assert.equal(exeExt.status, 400);
    const truncated = await upload(S.asha, base, makePdf('Trees', { truncate: true }));
    assert.equal(truncated.status, 400);
    assert.equal(truncated.body.errorCode, 'CORRUPTED_FILE');
    const encrypted = await upload(S.asha, base, makePdf('Trees', { encrypt: true }));
    assert.equal(encrypted.body.errorCode, 'ENCRYPTED_FILE');
    const scripted = await upload(S.asha, base, makePdf('Trees', { javascript: true }));
    assert.equal(scripted.body.errorCode, 'UNSAFE_FILE');
    const empty = await upload(S.asha, base, makePdf('Trees', { pages: 0 }));
    assert.equal(empty.body.errorCode, 'EMPTY_FILE');
    const missingFields = await upload(S.asha, { category: 'full_notes' }, makePdf('x'));
    assert.equal(missingFields.status, 400);
    assert.ok(missingFields.body.errors.title && missingFields.body.errors.subjectId);
    const anon = await api().post('/api/resources').attach('file', makePdf('x'), 'x.pdf');
    assert.equal(anon.status, 401);
  });

  it('blocks exact duplicates and warns about similar titles', async () => {
    const pdf = makePdf('Queues', { salt: 'fixed' });
    const fields = { title: 'Queues using arrays', category: 'full_notes', subjectId: S.dsa.id, unitId: S.dsa.units[1].id };
    assert.equal((await upload(S.asha, fields, pdf)).status, 201);
    const same = await upload(S.bharat, { ...fields, title: 'Some other title' }, pdf);
    assert.equal(same.status, 409);
    assert.equal(same.body.errorCode, 'DUPLICATE_FILE');
    const similar = await upload(S.bharat, { ...fields, title: 'Queues using array' }, makePdf('Queues 2'));
    assert.equal(similar.status, 409);
    assert.equal(similar.body.errorCode, 'SIMILAR_RESOURCE');
    const forced = await upload(S.bharat, { ...fields, title: 'Queues using array', force: 'true' }, makePdf('Queues 3'));
    assert.equal(forced.status, 201);
    assert.equal(forced.body.data.quality.checks.duplicate.ok, false);
  });

  it('quality-check endpoint returns the pre-submit checklist', async () => {
    const res = await api().post('/api/resources/quality-check').send({ title: 'notes', subjectId: S.dsa.id, category: 'full_notes', unitId: S.dsa.units[0].id });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.checks.title.ok, false);
    assert.equal(res.body.data.complete, false);
  });
});

describe('Smart search', () => {
  const titles = (rs) => rs.map((r) => r.title);

  it('is case-insensitive: every casing finds "DSA Unit 1" first', async () => {
    for (const q of ['DSA Unit 1', 'dsa unit 1', 'Dsa Unit 1', 'DSA UNIT 1']) {
      const rs = await search(q);
      assert.equal(rs[0] && rs[0].title, 'DSA Unit 1', `query "${q}" -> ${titles(rs)}`);
    }
  });

  it('matches partial queries', async () => {
    for (const q of ['DSA', 'Unit 1', 'Data Structures', 'DSA Unit', 'struct', 'linked']) {
      assert.ok(titles(await search(q)).includes('DSA Unit 1'), `query "${q}"`);
    }
  });

  it('understands abbreviations, synonyms and unit variants', async () => {
    assert.ok(titles(await search('dbms')).includes('Normalization and SQL Joins'));
    assert.ok(titles(await search('database')).includes('Normalization and SQL Joins'));
    assert.ok(titles(await search('Operating System unit-1')).includes('OS Module-I Processes'));
    assert.ok(titles(await search('os module 1')).includes('OS Module-I Processes'));
    assert.ok(titles(await search('OS Unit I')).includes('OS Module-I Processes'));
    assert.ok(titles(await search('maths')).includes('Laplace Transform Problems'));
    assert.ok(titles(await search('data structures and algorithms unit-I')).includes('DSA Unit 1'));
  });

  it('tolerates spelling mistakes and suggests a correction', async () => {
    const res = await api().get('/api/search').query({ q: 'laplase tranform' });
    assert.ok(titles(res.body.data.results).includes('Laplace Transform Problems'));
    assert.ok(res.body.data.query.didYouMean);
    assert.ok(titles(await search('normalisation')).includes('Normalization and SQL Joins'));
  });

  it('searches tags, description, course, semester and uploader name', async () => {
    assert.ok(titles(await search('normalization')).includes('Normalization and SQL Joins')); // tag
    assert.ok(titles(await search('complexity analysis')).includes('DSA Unit 1')); // description
    assert.ok(titles(await search('bharat')).includes('DSA Unit 1')); // uploader name
    assert.ok(titles(await search('sem 4 sql')).includes('Normalization and SQL Joins'));
  });

  it('ranks exact title above partial and description matches', async () => {
    const rs = await search('Stacks and Queues summary');
    assert.equal(rs[0].title, 'Stacks and Queues summary');
  });

  it('sorts and filters', async () => {
    const newest = await search('dsa', { sort: 'newest' });
    for (let i = 1; i < newest.length; i++) assert.ok(new Date(newest[i - 1].createdAt) >= new Date(newest[i].createdAt));
    const year = await search('', { academicYear: '2023-24' });
    assert.deepEqual(titles(year), ['Laplace Transform Problems']);
    const cat = await search('dsa', { category: 'short_notes' });
    assert.ok(cat.every((r) => r.category === 'short_notes'));
  });

  it('returns a helpful empty result and suggestions', async () => {
    assert.equal((await search('quantum chromodynamics')).length, 0);
    const sug = await api().get('/api/search/suggest').query({ q: 'dsa' });
    assert.ok(sug.body.data.some((s) => s.type === 'subject' && s.label === 'Data Structures and Algorithms'));
    assert.ok(sug.body.data.some((s) => s.type === 'resource'));
  });

  it('remembers recent searches for logged-in users', async () => {
    await api().get('/api/search').set(auth(S.asha)).query({ q: 'dbms joins' });
    await new Promise((r) => setTimeout(r, 150));
    const recent = await api().get('/api/search/recent').set(auth(S.asha));
    assert.equal(recent.body.data[0], 'dbms joins');
  });
});

describe('Senior verification: access control', () => {
  it('anonymous users and students cannot reach senior APIs', async () => {
    assert.equal((await api().get('/api/senior/overview')).status, 401);
    assert.equal((await api().get('/api/senior/overview').set(auth(S.asha))).status, 403);
    assert.equal((await api().get('/api/senior/queue').set(auth(S.asha))).status, 403);
    assert.equal((await api().post(`/api/senior/resources/${S.dsaNote.id}/verify`).set(auth(S.asha)).send({})).status, 403);
    assert.equal((await api().post(`/api/senior/resources/${S.dsaNote.id}/reject`).set(auth(S.bharat)).send({ comment: 'not good enough at all' })).status, 403);
    assert.equal((await api().get('/api/senior/overview').set(auth(S.admin))).status, 403); // admins aren't verifiers
  });

  it('a forged token claiming the senior role is still refused (role comes from the database)', async () => {
    const forged = jwt.sign({ sub: S.ashaId, role: 'senior' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    assert.equal((await api().post(`/api/senior/resources/${S.dsaNote.id}/verify`).set(auth(forged)).send({})).status, 403);
    const badSig = jwt.sign({ sub: S.seniorId, role: 'senior' }, 'not-the-secret', { expiresIn: '1h' });
    assert.equal((await api().get('/api/senior/overview').set(auth(badSig))).status, 401);
  });

  it('students cannot set verification fields through the edit API', async () => {
    const res = await api().put(`/api/resources/${S.dsaNote.id}`).set(auth(S.bharat)).send({ verificationStatus: 'verified', verification: { verifiedBy: S.ashaId }, tags: ['arrays', 'linked list', 'complexity'] });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.verification.status, 'pending');
    assert.equal(res.body.data.verification.isVerified, false);
  });
});

describe('Senior verification: workflow', () => {
  it('senior dashboard shows the pending queue', async () => {
    const o = await api().get('/api/senior/overview').set(auth(S.senior));
    assert.equal(o.status, 200);
    assert.ok(o.body.data.counts.pending >= 5);
    const q = await api().get('/api/senior/queue').set(auth(S.senior)).query({ status: 'pending', q: 'dsa' });
    assert.ok(q.body.data.some((r) => r.id === S.dsaNote.id));
    const one = await api().get(`/api/senior/resources/${S.dsaNote.id}`).set(auth(S.senior));
    assert.equal(one.status, 200);
    assert.equal(one.body.data.uploader.name, 'Bharat Kumar');
    assert.ok(one.body.data.quality.checks);
  });

  it('verifying stores verifier + timestamp, shows the badge everywhere and notifies the uploader', async () => {
    const v = await api().post(`/api/senior/resources/${S.dbmsNote.id}/verify`).set(auth(S.senior)).send({ comment: 'Accurate and well organised.' });
    assert.equal(v.status, 200, JSON.stringify(v.body));
    const db = await Resource.findById(S.dbmsNote.id).lean();
    assert.equal(db.verificationStatus, 'verified');
    assert.equal(String(db.verification.verifiedBy), S.seniorId);
    assert.ok(db.verification.verifiedAt && db.verification.log);

    const detail = (await api().get(`/api/resources/${S.dbmsNote.id}`)).body.data; // anonymous viewer
    assert.equal(detail.verification.isVerified, true);
    assert.equal(detail.verification.verifiedBy.name, 'Dr. Meera Rao');
    assert.equal(detail.verification.comment, 'Accurate and well organised.');
    assert.equal(detail.quality.level, 'verified');

    const inSearch = (await search('dbms')).find((r) => r.id === S.dbmsNote.id);
    assert.equal(inSearch.verification.isVerified, true);
    const onlyVerified = await search('', { verified: 'true' });
    assert.deepEqual(onlyVerified.map((r) => r.id), [S.dbmsNote.id]);

    const notes = await api().get('/api/notifications').set(auth(S.asha));
    assert.equal(notes.body.unread, 1);
    assert.equal(notes.body.data[0].type, 'note_verified');

    const again = await api().post(`/api/senior/resources/${S.dbmsNote.id}/verify`).set(auth(S.senior)).send({});
    assert.equal(again.status, 409);
  });

  it('a "verified" status without a verification record never shows the badge', async () => {
    await Resource.updateOne({ _id: S.mathsNote.id }, { verificationStatus: 'verified' }); // e.g. tampered directly in the DB
    const d = (await api().get(`/api/resources/${S.mathsNote.id}`)).body.data;
    assert.equal(d.verification.isVerified, false);
    assert.ok(!(await search('', { verified: 'true' })).some((r) => r.id === S.mathsNote.id));
    await Resource.updateOne({ _id: S.mathsNote.id }, { verificationStatus: 'pending' });
  });

  it('rejecting requires a reason, hides the note from the public and notifies the uploader', async () => {
    const noReason = await api().post(`/api/senior/resources/${S.mathsNote.id}/reject`).set(auth(S.senior)).send({});
    assert.equal(noReason.status, 400);
    const r = await api().post(`/api/senior/resources/${S.mathsNote.id}/reject`).set(auth(S.senior)).send({ comment: 'Several answers are wrong; please recheck problems 12 to 20.' });
    assert.equal(r.status, 200);
    assert.equal((await api().get(`/api/resources/${S.mathsNote.id}`)).status, 404);
    assert.ok(!(await search('laplace')).some((x) => x.id === S.mathsNote.id));
    const owner = (await api().get(`/api/resources/${S.mathsNote.id}`).set(auth(S.bharat))).body.data;
    assert.equal(owner.verification.status, 'rejected');
    assert.match(owner.verification.feedback, /recheck/);
    const n = (await api().get('/api/notifications').set(auth(S.bharat))).body.data;
    assert.equal(n[0].type, 'note_rejected');
  });

  it('request changes -> student edits and resubmits -> senior reviews again', async () => {
    const rc = await api().post(`/api/senior/resources/${S.osNote.id}/request-changes`).set(auth(S.senior)).send({ comment: 'Please add a description and tag the topics covered.' });
    assert.equal(rc.status, 200);
    let n = (await api().get('/api/notifications').set(auth(S.asha))).body.data;
    assert.equal(n[0].type, 'changes_requested');

    // Another student cannot edit it.
    assert.equal((await api().put(`/api/resources/${S.osNote.id}`).set(auth(S.bharat)).send({ description: 'hijack' })).status, 403);

    const edit = await api().put(`/api/resources/${S.osNote.id}`).set(auth(S.asha)).send({ description: 'Process states, PCB, context switching and scheduling basics.', tags: ['process', 'scheduling'], academicYear: '2024-25' });
    assert.equal(edit.status, 200);
    assert.match(edit.body.message, /resubmitted/);
    assert.equal(edit.body.data.verification.status, 'pending');
    assert.equal(edit.body.data.verification.revision, 2);
    assert.equal(edit.body.data.quality.level, 'pending_review');

    const ok = await api().post(`/api/senior/resources/${S.osNote.id}/verify`).set(auth(S.senior2)).send({});
    assert.equal(ok.status, 200);
    n = (await api().get('/api/notifications').set(auth(S.asha))).body.data;
    assert.equal(n[0].type, 'resubmission_reviewed');

    const history = await api().get(`/api/senior/resources/${S.osNote.id}`).set(auth(S.senior));
    assert.deepEqual(history.body.data.history.map((h) => h.action), ['verified', 'resubmitted', 'changes_requested']);
  });

  it('replacing the file of a verified note removes the badge until it is re-verified', async () => {
    const res = await api().put(`/api/resources/${S.osNote.id}/file`).set(auth(S.asha)).attach('file', makePdf('OS v2', { pages: 2 }), 'os-v2.pdf');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.verification.isVerified, false);
    assert.equal(res.body.data.file.pageCount, 2);
  });

  it('verification history is available to the senior', async () => {
    const h = await api().get('/api/senior/history').set(auth(S.senior));
    assert.ok(h.body.data.length >= 3);
    assert.ok(h.body.data.every((x) => x.resource && x.resource.title));
  });
});

describe('Notifications', () => {
  it('counts unread, marks one read, marks all read, and stays private', async () => {
    const count = (await api().get('/api/notifications/unread-count').set(auth(S.asha))).body.data.unread;
    assert.ok(count >= 2);
    const list = (await api().get('/api/notifications').set(auth(S.asha))).body.data;
    assert.equal((await api().patch(`/api/notifications/${list[0].id}/read`).set(auth(S.bharat)).send({})).status, 404); // someone else's
    assert.equal((await api().patch(`/api/notifications/${list[0].id}/read`).set(auth(S.asha)).send({})).status, 200);
    assert.equal((await api().get('/api/notifications/unread-count').set(auth(S.asha))).body.data.unread, count - 1);
    await api().patch('/api/notifications/read-all').set(auth(S.asha));
    assert.equal((await api().get('/api/notifications/unread-count').set(auth(S.asha))).body.data.unread, 0);
  });
});

describe('Dashboard and discovery', () => {
  it('tracks recently viewed notes and recommends related ones', async () => {
    await api().get(`/api/resources/${S.dsaNote.id}`).set(auth(S.asha));
    await new Promise((r) => setTimeout(r, 150));
    const d = (await api().get('/api/dashboard').set(auth(S.asha))).body.data;
    assert.ok(d.recentlyViewed.some((r) => r.id === S.dsaNote.id));
    assert.ok(Array.isArray(d.recommended));
    assert.ok(d.verifiedNotes.some((r) => r.id === S.dbmsNote.id));
    assert.ok(d.popularSubjects.length > 0);
    assert.ok(d.stats.totalUploads >= 4);
    const detail = (await api().get(`/api/resources/${S.dsaNote.id}`)).body.data;
    assert.ok(detail.related.some((r) => r.subject.id === S.dsa.id));
  });

  it('previews PDFs only and downloads any type', async () => {
    const pv = await api().get(`/api/resources/${S.dsaNote.id}/preview`);
    assert.equal(pv.status, 200);
    assert.equal(pv.headers['content-type'], 'application/pdf');
    assert.equal((await api().get(`/api/resources/${S.docxNote.id}/preview`)).status, 415);
    const dl = await api().get(`/api/resources/${S.docxNote.id}/download`);
    assert.equal(dl.status, 200);
    assert.match(dl.headers['content-disposition'], /\.docx/);
  });
});

describe('Existing databases', () => {
  it('upgrades notes created by the old version so they become searchable', async () => {
    const mongoose = require('mongoose');
    const id = new mongoose.Types.ObjectId();
    await Resource.collection.insertOne({
      _id: id,
      title: 'Legacy Trees Notes',
      description: '',
      category: 'full_notes',
      subject: new mongoose.Types.ObjectId(S.dsa.id),
      subjectName: 'Data Structures and Algorithms',
      unit: new mongoose.Types.ObjectId(S.dsa.units[2].id),
      unitNumber: 3,
      unitName: 'Trees',
      uploader: new mongoose.Types.ObjectId(S.ashaId),
      file: { storedName: 'missing.pdf', originalName: 'x.pdf', size: 10, mimeType: 'application/pdf', hash: 'legacy' },
      tags: ['bst'],
      status: 'approved',
      avgRating: 4,
      reviewCount: 2,
      downloadCount: 17,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const { upgradeOutdatedResources } = require('../utils/migrate');
    const r = await upgradeOutdatedResources();
    assert.ok(r.updated >= 1);
    const doc = await Resource.findById(id).select('+searchTokens').lean();
    assert.equal(doc.verificationStatus, 'pending');
    assert.equal(doc.course, 'Be CSE'.replace('Be', 'BE'));
    assert.equal(doc.downloadCount, 17); // untouched
    assert.ok(doc.searchTokens.includes('dsa'));
    assert.ok((await search('dsa trees unit 3')).some((x) => x.title === 'Legacy Trees Notes'));
  });
});

describe('Frontend routes', () => {
  it('serves the app and the /senior/login shortcut', async () => {
    const home = await api().get('/');
    assert.equal(home.status, 200);
    assert.match(home.text, /StudySphere/);
    const senior = await api().get('/senior/login');
    assert.equal(senior.status, 302);
    assert.equal(senior.headers.location, '/#/senior/login');
  });
});
