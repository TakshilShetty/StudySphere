'use strict';
/**
 * npm run db:reset   — DEVELOPMENT ONLY. Destroys all V2 data.
 *
 * Three independent guards, all of which must pass:
 *   1. NODE_ENV must not be "production"
 *   2. the connected database name must equal EXPECTED_DB_NAME
 *   3. the operator must type the database name to confirm
 *
 * It is never run automatically by any other script.
 */
const { run, mongoose, ask } = require('./_bootstrap');

run('Database reset', async () => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to reset: NODE_ENV is "production".');
  }

  const dbName = mongoose.connection.name;
  const expected = process.env.EXPECTED_DB_NAME || 'studysphere_v2';
  if (dbName !== expected) {
    throw new Error(`Refusing to reset: connected to "${dbName}", expected "${expected}".`);
  }

  const collections = await mongoose.connection.db.listCollections().toArray();
  console.log(`  This will DELETE every document in "${dbName}":`);
  for (const c of collections) {
    const count = await mongoose.connection.db.collection(c.name).estimatedDocumentCount();
    console.log(`    ${c.name.padEnd(26)} ${count} docs`);
  }
  console.log('\n  Uploaded files in the uploads folder are NOT deleted by this command.');

  if (!process.stdin.isTTY) {
    throw new Error('Refusing to reset without interactive confirmation. Run this in a terminal.');
  }
  const typed = await ask(`\n  Type the database name "${dbName}" to confirm:`);
  if (typed !== dbName) throw new Error('Confirmation did not match. Nothing was deleted.');

  for (const c of collections) {
    await mongoose.connection.db.collection(c.name).deleteMany({});
    console.log(`  cleared ${c.name}`);
  }
  console.log('\n  Done. Re-seed with: npm run db:init && npm run seed:academics && npm run seed:admin');
});
