'use strict';
/**
 * npm run seed:admin
 *
 * Creates the first administrator. There is no default password anywhere in
 * this project: the password comes from ADMIN_PASSWORD in .env or from an
 * interactive prompt, and must pass the same strength rules as any other
 * account. Running it again does not change an existing administrator's
 * password.
 */
const { run, ask } = require('./_bootstrap');
const { User, AuditLog } = require('../models');
const { assertStrongPassword } = require('../middleware/validate');

run('Administrator bootstrap', async () => {
  const name = (process.env.ADMIN_NAME || 'StudySphere Administrator').trim();
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();

  if (!email) throw new Error('Set ADMIN_EMAIL in your .env file first.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error(`ADMIN_EMAIL "${email}" is not a valid email address.`);

  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      existing.sessionsRevokedAt = new Date();
      await existing.save();
      console.log(`  Promoted the existing account ${email} to administrator.`);
    } else {
      console.log(`  An administrator already exists for ${email}. Nothing changed.`);
      console.log('  To reset a forgotten password, sign in as another admin, or see DATABASE_SETUP.md.');
    }
    return;
  }

  let password = process.env.ADMIN_PASSWORD || '';
  if (!password) {
    console.log('  ADMIN_PASSWORD is not set in .env.');
    password = await ask('  Choose a password for the administrator (at least 10 characters):', { secret: true });
  }
  if (!password) {
    throw new Error(
      'No password supplied. Either set ADMIN_PASSWORD in .env, or run this command in a terminal where you can type one.\n' +
      '  There is deliberately no default administrator password.'
    );
  }
  assertStrongPassword(password);

  const admin = await User.create({ name, email, passwordHash: await User.hashPassword(password), role: 'admin' });
  await AuditLog.create({ actor: admin._id, actorEmail: email, action: 'admin.bootstrap', targetType: 'User', targetId: String(admin._id), detail: { via: 'seed:admin' } });

  console.log(`  Administrator created: ${email}`);
  console.log('  Sign in at /login, then change this password from Settings.');
  if (process.env.ADMIN_PASSWORD) {
    console.log('\n  Security note: ADMIN_PASSWORD is now sitting in your .env file.');
    console.log('  Clear that line once you have signed in successfully.');
  }
});
