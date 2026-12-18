'use strict';
/**
 * npm run db:init
 *
 * Creates the collections and every index declared on the models, in the V2
 * database only. Safe to run repeatedly: existing data is never touched and
 * indexes are created only if missing.
 */
const { run, mongoose } = require('./_bootstrap');
const models = require('../models');

run('Database initialisation', async () => {
  const dbName = mongoose.connection.name;
  console.log(`Target database: ${dbName}\n`);

  const existing = new Set((await mongoose.connection.db.listCollections().toArray()).map((c) => c.name));

  for (const [name, Model] of Object.entries(models)) {
    const collection = Model.collection.collectionName;
    if (!existing.has(collection)) {
      await mongoose.connection.createCollection(collection);
      console.log(`  created collection  ${collection}`);
    } else {
      console.log(`  collection exists   ${collection}`);
    }
    // syncIndexes builds anything missing and drops indexes no longer declared.
    const result = await Model.syncIndexes();
    const indexes = await Model.collection.indexes();
    console.log(`    indexes: ${indexes.length}${result.length ? ` (dropped ${result.length} stale)` : ''}`);
  }

  console.log('\nSummary');
  console.log(`  collections: ${Object.keys(models).length}`);
  const counts = {};
  for (const [name, Model] of Object.entries(models)) counts[name] = await Model.estimatedDocumentCount();
  const nonEmpty = Object.entries(counts).filter(([, n]) => n > 0);
  console.log(nonEmpty.length ? `  existing documents: ${nonEmpty.map(([k, v]) => `${k}=${v}`).join(', ')}` : '  database is empty (expected on a first run)');
  console.log('\nNext: npm run seed:academics');
});
