'use strict';
/**
 * npm run create:senior
 *
 * Provisions a Senior Verifier. This is the ONLY way a senior account comes
 * into existence besides an administrator using the admin panel: public
 * registration can never produce one (brief §10).
 *
 * Usage:
 *   npm run create:senior
 *   npm run create:senior -- --name "Dr A Sharma" --email a.sharma@rvce.edu.in
 */
const { run, ask } = require('./_bootstrap');
const { User, AuditLog } = require('../models');
const { assertStrongPassword } = require('../middleware/validate');
const { SENIOR_EMAIL_DOMAINS } = require('../config/constants');

function arg(flag) {
  const i = process.argv.indexOf(`--${flag}`);
  return i > -1 ? (process.argv[i + 1] || '').trim() : '';
}

run('Senior Verifier provisioning', async () => {
  const admin = await User.findOne({ role: 'admin' });
  if (!admin) {
    throw new Error('No administrator exists yet. Run `npm run seed:admin` first — seniors are provisioned by an administrator.');
  }

  const name = arg('name') || (await ask('  Full name:'));
  const email = (arg('email') || (await ask('  Email:'))).toLowerCase();
  const department = arg('department') || (await ask('  Department (optional):'));
  const designation = arg('designation') || (await ask('  Designation (optional):'));

  if (!name || name.length < 2) throw new Error('A name is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error(`"${email}" is not a valid email address.`);
  if (SENIOR_EMAIL_DOMAINS.length) {
    const domain = email.split('@')[1];
    if (!SENIOR_EMAIL_DOMAINS.includes(domain)) {
      throw new Error(`SENIOR_EMAIL_DOMAINS allows only: ${SENIOR_EMAIL_DOMAINS.join(', ')}`);
    }
  }
  if (await User.exists({ email })) throw new Error(`An account already exists for ${email}.`);

  let password = arg('password') || process.env.SENIOR_PASSWORD || '';
  if (!password) password = await ask('  Password (at least 10 characters):', { secret: true });
  if (!password) throw new Error('No password supplied. Run this in a terminal where you can type one, or pass --password.');
  assertStrongPassword(password);

  const senior = await User.create({
    name, email, passwordHash: await User.hashPassword(password),
    role: 'senior', department, designation, createdBy: admin._id,
  });
  await AuditLog.create({
    actor: admin._id, actorEmail: admin.email, action: 'senior.create',
    targetType: 'User', targetId: String(senior._id), detail: { email, via: 'create:senior' },
  });

  console.log(`\n  Senior Verifier created: ${name} <${email}>`);
  console.log('  Sign in at /senior/login (the separate senior portal).');
  console.log('  Ask them to change this password from Settings on first sign-in.');
});
