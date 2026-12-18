'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let stop;
test.before(async () => { stop = await h.startDatabase(); });
test.after(async () => { if (stop) await stop(); });
test.beforeEach(async () => { await h.clearDatabase(); });

test('a student can register, sign in and sign out', async () => {
  const { email, password, token } = await h.registerStudent();

  const me = await h.api().get('/api/auth/me').set('Authorization', `Bearer ${token}`);
  assert.equal(me.status, 200);
  assert.equal(me.body.data.user.role, 'student');

  const logout = await h.api().post('/api/auth/logout').set('Authorization', `Bearer ${token}`);
  assert.equal(logout.status, 200);

  // The revoked token must stop working immediately, not at expiry.
  const after = await h.api().get('/api/auth/me').set('Authorization', `Bearer ${token}`);
  assert.equal(after.status, 401);

  const again = await h.api().post('/api/auth/login').send({ email, password });
  assert.equal(again.status, 200);
});

test('registration cannot grant a privileged role', async () => {
  const res = await h.api().post('/api/auth/register').send({
    name: 'Sneaky', email: 'sneaky@example.com', password: 'Str0ng-Passphrase!',
    role: 'admin', reputation: 9999, isActive: true,
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.user.role, 'student');
  assert.equal(res.body.data.user.reputation, 0);
});

test('an unknown email and a wrong password give the same answer', async () => {
  const { email } = await h.registerStudent();
  const wrongPassword = await h.api().post('/api/auth/login').send({ email, password: 'Wrong-Passphrase!1' });
  const unknownEmail = await h.api().post('/api/auth/login').send({ email: 'nobody@example.com', password: 'Wrong-Passphrase!1' });
  assert.equal(wrongPassword.status, 401);
  assert.equal(unknownEmail.status, 401);
  assert.equal(wrongPassword.body.message, unknownEmail.body.message);
});

test('a protected route rejects a missing, malformed or tampered token', async () => {
  assert.equal((await h.api().get('/api/auth/me')).status, 401);
  assert.equal((await h.api().get('/api/auth/me').set('Authorization', 'Bearer not.a.token')).status, 401);

  const { token } = await h.registerStudent();
  const tampered = `${token.slice(0, -4)}aaaa`;
  assert.equal((await h.api().get('/api/auth/me').set('Authorization', `Bearer ${tampered}`)).status, 401);
});

test('an unsigned token (alg: none) is rejected', async () => {
  const { user } = await h.registerStudent();
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: user.id, role: 'admin' })).toString('base64url');
  const res = await h.api().get('/api/auth/me').set('Authorization', `Bearer ${header}.${payload}.`);
  assert.equal(res.status, 401);
});

test('changing the password invalidates tokens issued earlier', async () => {
  const { token, password } = await h.registerStudent();
  const change = await h.api().post('/api/auth/change-password')
    .set('Authorization', `Bearer ${token}`)
    .send({ currentPassword: password, newPassword: 'An0ther-Passphrase!' });
  assert.equal(change.status, 200);
  assert.ok(change.body.data.token, 'a fresh token is returned to the caller');

  assert.equal((await h.api().get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status, 401);
  assert.equal((await h.api().get('/api/auth/me').set('Authorization', `Bearer ${change.body.data.token}`)).status, 200);
});

test('the current password is required to change it', async () => {
  const { token } = await h.registerStudent();
  const res = await h.api().post('/api/auth/change-password')
    .set('Authorization', `Bearer ${token}`)
    .send({ currentPassword: 'Not-The-Password!1', newPassword: 'An0ther-Passphrase!' });
  assert.equal(res.status, 401);
});

test('a deactivated account cannot use an existing token', async () => {
  const { token, user } = await h.registerStudent();
  const { User } = require('../../models');
  await User.updateOne({ _id: user.id }, { $set: { isActive: false, sessionsRevokedAt: new Date() } });
  const res = await h.api().get('/api/auth/me').set('Authorization', `Bearer ${token}`);
  assert.ok([401, 403].includes(res.status));
});

test('logout-all ends every session', async () => {
  const { email, password } = await h.registerStudent();
  const first = (await h.api().post('/api/auth/login').send({ email, password })).body.data.token;
  const second = (await h.api().post('/api/auth/login').send({ email, password })).body.data.token;

  await h.api().post('/api/auth/logout-all').set('Authorization', `Bearer ${second}`);
  assert.equal((await h.api().get('/api/auth/me').set('Authorization', `Bearer ${first}`)).status, 401);
});

test('a profile update cannot change the role or reputation', async () => {
  const { token } = await h.registerStudent();
  const res = await h.api().patch('/api/auth/me').set('Authorization', `Bearer ${token}`)
    .send({ name: 'Renamed', role: 'admin', reputation: 5000, isActive: false });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.user.name, 'Renamed');
  assert.equal(res.body.data.user.role, 'student');
  assert.equal(res.body.data.user.reputation, 0);
});

test('a weak password is refused at registration', async () => {
  const res = await h.api().post('/api/auth/register').send({ name: 'A', email: 'weak@example.com', password: 'password123' });
  assert.equal(res.status, 400);
  assert.ok(res.body.errors?.password);
});

test('preferences persist and reject a semester that the year does not have', async () => {
  const { token } = await h.registerStudent();
  const { scheme, group } = await h.seedCatalogue();

  const ok = await h.api().put('/api/auth/preferences').set('Authorization', `Bearer ${token}`)
    .send({ schemeId: String(scheme._id), groupId: String(group._id), yearOfStudy: 2, semester: 3 });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.user.preferences.semester, 3);
  assert.equal(ok.body.data.user.preferences.completedSetup, true);

  const bad = await h.api().put('/api/auth/preferences').set('Authorization', `Bearer ${token}`)
    .send({ yearOfStudy: 2, semester: 7 });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.errors?.semester);
});
