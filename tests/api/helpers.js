'use strict';
/**
 * Shared harness for the database-backed API tests.
 *
 * These tests need a real MongoDB. mongodb-memory-server downloads a MongoDB
 * binary on first run, so the first `npm test` needs internet access; after
 * that the binary is cached. If your network blocks that download, set
 * MONGOMS_SYSTEM_BINARY to the path of a mongod you already have, or point
 * TEST_MONGO_URI at a scratch database.
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || require('crypto').randomBytes(48).toString('hex');
process.env.EXPECTED_DB_NAME = 'studysphere_v2_test';
process.env.UPLOAD_DIR = require('path').join(require('os').tmpdir(), 'studysphere-v2-test-uploads');

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const request = require('supertest');

let memoryServer = null;

/** Starts a database and connects. Returns a teardown function. */
async function startDatabase() {
  if (process.env.TEST_MONGO_URI) {
    await mongoose.connect(process.env.TEST_MONGO_URI);
  } else {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create({ instance: { dbName: 'studysphere_v2_test' } });
    await mongoose.connect(memoryServer.getUri('studysphere_v2_test'));
  }
  fs.mkdirSync(process.env.UPLOAD_DIR, { recursive: true });
  return async function stop() {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.connection.close();
    if (memoryServer) await memoryServer.stop();
    fs.rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true });
  };
}

/** Empties every collection between tests. */
async function clearDatabase() {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

const app = () => require('../../server');
const api = () => request(app());

/** Registers a student and returns { token, user }. */
async function registerStudent(overrides = {}) {
  const body = {
    name: 'Test Student',
    email: `student${Math.random().toString(36).slice(2, 8)}@example.com`,
    password: 'Str0ng-Passphrase!',
    ...overrides,
  };
  const res = await api().post('/api/auth/register').send(body);
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.data.token, user: res.body.data.user, password: body.password, email: body.email };
}

/** Creates a user with a given role directly, then signs in. Used for admin and senior. */
async function makeUser(role, overrides = {}) {
  const { User } = require('../../models');
  const password = 'Str0ng-Passphrase!';
  const email = overrides.email || `${role}${Math.random().toString(36).slice(2, 8)}@example.com`;
  await User.create({
    name: overrides.name || `Test ${role}`,
    email,
    passwordHash: await User.hashPassword(password),
    role,
    ...(overrides.extra || {}),
  });
  const res = await api().post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed for ${role}: ${res.status}`);
  return { token: res.body.data.token, user: res.body.data.user, email, password };
}

/** Seeds one scheme, one group and one subject with `unitCount` units. */
async function seedCatalogue({ unitCount = 5, name = 'Data Structures and Applications', code = 'IS233AI', semester = 3 } = {}) {
  const { Scheme, AcademicGroup, Subject } = require('../../models');
  const scheme = await Scheme.create({ code: `T${Math.random().toString(36).slice(2, 6)}`, name: 'Test Scheme', isCurrent: true });
  const group = await AcademicGroup.create({
    scheme: scheme._id, kind: 'cluster', code: `CS${Math.random().toString(36).slice(2, 5)}`.toUpperCase(),
    label: 'Computer Science and Engineering', yearsOfStudy: [2], semesters: [3, 4], isCatalogued: true,
  });
  const subject = await Subject.create({
    scheme: scheme._id, group: group._id, yearOfStudy: 2, semester,
    name, code,
    units: Array.from({ length: unitCount }, (_, i) => ({ number: i + 1, name: `Unit ${i + 1}`, key: `unit-${i + 1}` })),
  });
  return { scheme, group, subject };
}

/** A real, tiny PDF, so upload inspection passes. */
function samplePdf(label = 'test') {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n` +
    `2 0 obj<</Type/Pages/Count 2/Kids[3 0 R]>>endobj\n` +
    `3 0 obj<</Type/Page/Parent 2 0 R>>endobj\n% ${label} ${'x'.repeat(3000)}\n%%EOF`
  );
}

/** Uploads a material as the given token. Returns the response. */
function upload(token, { subject, unit, category = 'notes', title = 'Trees and Balanced Search Trees', description = 'A full description of the unit contents for testing purposes.', label = 'a', ...rest } = {}) {
  const req = api().post('/api/materials').set('Authorization', `Bearer ${token}`)
    .field('title', title)
    .field('description', description)
    .field('category', category)
    .field('subjectId', String(subject))
    .field('unitId', String(unit));
  for (const [key, value] of Object.entries(rest)) req.field(key, String(value));
  return req.attach('file', samplePdf(label), `${label}.pdf`);
}

module.exports = { startDatabase, clearDatabase, api, app, registerStudent, makeUser, seedCatalogue, samplePdf, upload, mongoose };
