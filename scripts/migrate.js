// Upgrades an existing StudySphere database to the current schema. Safe to run any number of times.
//   npm run migrate            -> only notes written by an older version
//   npm run migrate -- --all   -> rebuild every note's search index and quality data
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const models = ['User', 'Subject', 'Resource', 'Review', 'Bookmark', 'Report', 'Notification', 'VerificationLog', 'ViewHistory'].map((m) => require(`../models/${m}`));
const { syncResources, upgradeOutdatedResources } = require('../utils/migrate');

(async () => {
  await connectDB();
  for (const m of models) await m.syncIndexes(); // creates new indexes, drops none that are still declared
  console.log('Indexes are up to date.');
  const result = process.argv.includes('--all') ? await syncResources({}, { log: true }) : await upgradeOutdatedResources();
  console.log(`Done. ${result.updated} note(s) upgraded${result.failed ? `, ${result.failed} failed (see above)` : ''}.`);
})()
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.connection.close());
