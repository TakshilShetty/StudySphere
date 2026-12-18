'use strict';
/**
 * npm run db:validate
 *
 * Read-only health check. Reports problems instead of fixing them, except for
 * recomputing derived counts, which is always safe.
 */
const { run, mongoose } = require('./_bootstrap');
const models = require('../models');
const { Scheme, AcademicGroup, Subject, Material, User, VerificationRecord } = models;
const { recomputeAllCounts } = require('../utils/counts');

run('Database validation', async () => {
  const problems = [];
  const warnings = [];
  const note = (list, message) => list.push(message);

  console.log(`Database: ${mongoose.connection.name}\n`);

  // ── Collections and indexes ──
  console.log('Collections');
  for (const [name, Model] of Object.entries(models)) {
    const count = await Model.countDocuments();
    const indexes = await Model.collection.indexes().catch(() => []);
    console.log(`  ${name.padEnd(20)} ${String(count).padStart(6)} docs, ${indexes.length} indexes`);
    if (!indexes.length) note(problems, `${name} has no indexes — run npm run db:init`);
  }

  // Confirm the text index that search relies on exists.
  const materialIndexes = (await Material.collection.indexes().catch(() => [])).map((i) => i.name);
  if (!materialIndexes.includes('material_text')) note(problems, 'The full-text index "material_text" is missing — run npm run db:init');

  // ── Referential integrity ──
  console.log('\nReferential integrity');
  const schemeIds = new Set((await Scheme.find().distinct('_id')).map(String));
  const groupIds = new Set((await AcademicGroup.find().distinct('_id')).map(String));
  const subjectIds = new Set((await Subject.find().distinct('_id')).map(String));
  const userIds = new Set((await User.find().distinct('_id')).map(String));

  for (const group of await AcademicGroup.find().select('scheme label')) {
    if (!schemeIds.has(String(group.scheme))) note(problems, `Group "${group.label}" points at a scheme that does not exist`);
  }
  for (const subject of await Subject.find().select('scheme group name units')) {
    if (!schemeIds.has(String(subject.scheme))) note(problems, `Subject "${subject.name}" points at a missing scheme`);
    if (!groupIds.has(String(subject.group))) note(problems, `Subject "${subject.name}" points at a missing branch or cycle`);
    const numbers = subject.units.map((u) => u.number);
    if (new Set(numbers).size !== numbers.length) note(problems, `Subject "${subject.name}" has duplicate unit numbers`);
  }

  // Every material must hang off a real subject and one of that subject's own units.
  let orphanUnits = 0;
  let orphanSubjects = 0;
  let orphanUploaders = 0;
  const unitsBySubject = new Map();
  for (const subject of await Subject.find().select('units')) {
    unitsBySubject.set(String(subject._id), new Set(subject.units.map((u) => String(u._id))));
  }
  for (const m of await Material.find().select('subject unit uploader title verificationStatus verification revision')) {
    if (!subjectIds.has(String(m.subject))) { orphanSubjects += 1; continue; }
    if (!unitsBySubject.get(String(m.subject))?.has(String(m.unit))) orphanUnits += 1;
    if (!userIds.has(String(m.uploader))) orphanUploaders += 1;
  }
  if (orphanSubjects) note(problems, `${orphanSubjects} material(s) reference a subject that no longer exists`);
  if (orphanUnits) note(problems, `${orphanUnits} material(s) reference a unit that does not belong to their subject`);
  if (orphanUploaders) note(warnings, `${orphanUploaders} material(s) reference a deleted uploader account`);
  console.log(`  materials checked: ${await Material.countDocuments()}`);
  console.log(`  orphaned subject refs: ${orphanSubjects}, unit refs: ${orphanUnits}, uploader refs: ${orphanUploaders}`);

  // ── Verification integrity: no badge without a real decision ──
  console.log('\nVerification integrity');
  const verified = await Material.find({ verificationStatus: 'verified' }).select('title verification revision');
  let unbacked = 0;
  let staleBadge = 0;
  for (const m of verified) {
    if (!m.verification?.record || !m.verification?.verifiedBy) { unbacked += 1; continue; }
    const record = await VerificationRecord.exists({ _id: m.verification.record, action: 'verified' });
    if (!record) { unbacked += 1; continue; }
    if (m.verification.verifiedRevision !== m.revision) staleBadge += 1;
  }
  console.log(`  verified materials: ${verified.length}`);
  console.log(`  badges without a stored decision: ${unbacked}`);
  console.log(`  badges attached to an older revision: ${staleBadge}`);
  if (unbacked) note(problems, `${unbacked} material(s) claim verification with no corresponding decision record — these must never show a badge`);
  if (staleBadge) note(warnings, `${staleBadge} verified material(s) have changed since approval; the badge is correctly suppressed but the status should be reset`);

  // ── Catalogue readiness ──
  console.log('\nCatalogue');
  const subjects = await Subject.find({ isActive: true }).select('name units materialCount verifiedCount syllabusVerified');
  const withoutUnits = subjects.filter((s) => !s.units.length);
  const unverifiedTitles = subjects.reduce((n, s) => n + s.units.filter((u) => !u.titleVerified).length, 0);
  console.log(`  active subjects: ${subjects.length}`);
  console.log(`  unit totals: ${subjects.reduce((n, s) => n + s.units.length, 0)}`);
  console.log(`  subjects with no units (lab or activity courses): ${withoutUnits.length}`);
  console.log(`  units with an unconfirmed title: ${unverifiedTitles}`);
  console.log(`  subjects confirmed against an official syllabus: ${subjects.filter((s) => s.syllabusVerified).length}`);
  if (unverifiedTitles) note(warnings, `${unverifiedTitles} unit title(s) are placeholders — an administrator can fill these in from the syllabus`);

  // ── Derived counts ──
  console.log('\nDerived counts');
  const before = subjects.map((s) => `${s._id}:${s.materialCount}:${s.verifiedCount}`).join('|');
  const recomputed = await recomputeAllCounts();
  const after = (await Subject.find({ isActive: true }).select('materialCount verifiedCount')).map((s) => `${s._id}:${s.materialCount}:${s.verifiedCount}`).join('|');
  console.log(`  recomputed ${recomputed} subject(s); counts ${before === after ? 'were already correct' : 'were corrected'}`);

  // ── Result ──
  console.log('\n────────────────────────────────────────');
  if (warnings.length) {
    console.log(`${warnings.length} warning(s):`);
    for (const w of warnings) console.log(`  - ${w}`);
  }
  if (problems.length) {
    console.log(`\n${problems.length} problem(s):`);
    for (const p of problems) console.log(`  ! ${p}`);
    throw new Error('Validation found problems. See the list above.');
  }
  console.log(warnings.length ? '\nNo problems found (warnings above are informational).' : '\nNo problems found.');
});
