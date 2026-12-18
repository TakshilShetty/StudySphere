'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let stop;
test.before(async () => { stop = await h.startDatabase(); });
test.after(async () => { if (stop) await stop(); });
test.beforeEach(async () => { await h.clearDatabase(); });

/** Runs the academics seed logic directly against the test database. */
async function seedAcademics() {
  const { Scheme, AcademicGroup, Subject, Material } = require('../../models');
  const { SCHEMES, GROUPS, SUBJECTS } = require('../../seeds/academics');
  const { toKey } = require('../../utils/normalize');

  const schemeByCode = new Map();
  for (const def of SCHEMES) {
    schemeByCode.set(def.code, await Scheme.findOneAndUpdate(
      { code: def.code },
      { $set: { name: def.name, description: def.description, isCurrent: def.isCurrent, sourceUrl: def.sourceUrl, key: def.code.toLowerCase() } },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    ));
  }
  const groupByCode = new Map();
  for (const def of GROUPS) {
    const scheme = schemeByCode.get(def.scheme);
    groupByCode.set(def.code, await AcademicGroup.findOneAndUpdate(
      { scheme: scheme._id, key: def.code.toLowerCase() },
      { $set: {
        scheme: scheme._id, kind: def.kind, code: def.code, label: def.label,
        shortLabel: def.shortLabel || def.label, yearsOfStudy: def.yearsOfStudy, semesters: def.semesters || [],
        isCatalogued: !!def.isCatalogued, note: def.note || '', sortOrder: def.sortOrder || 100,
        key: def.code.toLowerCase(), slug: def.code.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      } },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    ));
  }
  for (const def of SUBJECTS) {
    const scheme = schemeByCode.get(def.scheme);
    const group = groupByCode.get(def.group);
    let subject = await Subject.findOne({ scheme: scheme._id, group: group._id, semester: def.semester ?? null, nameKey: toKey(def.name) });
    if (!subject) subject = new Subject({ scheme: scheme._id, group: group._id, semester: def.semester ?? null, name: def.name });
    Object.assign(subject, {
      yearOfStudy: def.year, name: def.name, code: def.code || '', electiveGroup: def.electiveGroup || 'core',
      credits: def.credits ?? null, aliases: def.aliases || [], source: def.source || '',
      sourceUrl: def.sourceUrl || '', syllabusVerified: !!def.syllabusVerified, note: def.note || '', isActive: true,
    });
    const byKey = new Map(subject.units.map((u) => [u.key, u]));
    for (const unitDef of def.units) {
      const key = `unit-${unitDef.number}`;
      const existing = byKey.get(key);
      if (existing) { existing.number = unitDef.number; if (!existing.titleVerified) existing.name = unitDef.name; }
      else subject.units.push({ number: unitDef.number, name: unitDef.name, key, titleVerified: !!unitDef.titleVerified });
    }
    subject.units.sort((a, b) => a.number - b.number);
    await subject.save();
  }
  return { Scheme, AcademicGroup, Subject, Material };
}

test('the catalogue seeds, and seeding twice keeps every unit id stable', async () => {
  const { Subject } = await seedAcademics();
  const firstRun = await Subject.find().select('name units').sort({ name: 1 });
  assert.ok(firstRun.length > 50, 'the catalogue should contain the seeded subjects');

  const idsBefore = firstRun.flatMap((s) => s.units.map((u) => String(u._id))).sort();
  const countBefore = await Subject.countDocuments();

  await seedAcademics(); // run it a second time

  assert.equal(await Subject.countDocuments(), countBefore, 'no duplicate subjects');
  const idsAfter = (await Subject.find().select('units').sort({ name: 1 }))
    .flatMap((s) => s.units.map((u) => String(u._id))).sort();
  assert.deepEqual(idsAfter, idsBefore, 'unit ids must survive a reseed so materials keep their parent');
});

test('reseeding does not detach an existing upload from its unit', async () => {
  const { Subject } = await seedAcademics();
  const subject = await Subject.findOne({ code: 'IS233AI' });
  const unitId = String(subject.units[3]._id);

  const { token } = await h.registerStudent();
  const created = await h.upload(token, { subject: subject._id, unit: subject.units[3]._id });
  assert.equal(created.status, 201);

  await seedAcademics();

  const after = await Subject.findOne({ code: 'IS233AI' });
  assert.ok(after.units.some((u) => String(u._id) === unitId), 'the unit must still exist with the same id');

  const view = await h.api().get(`/api/materials/${created.body.data.material.id}`);
  assert.equal(view.status, 200);
  assert.equal(view.body.data.material.academic.unitId, unitId);
});

test('the catalogue contains both four-unit and five-unit subjects', async () => {
  const { Subject } = await seedAcademics();
  const subjects = await Subject.find().select('units');
  const counts = new Set(subjects.map((s) => s.units.length));
  assert.ok(counts.has(4), 'at least one four-unit subject');
  assert.ok(counts.has(5), 'at least one five-unit subject');
});

test('subjects exist before any upload, and empty units are preserved', async () => {
  const { Subject } = await seedAcademics();
  const subject = await Subject.findOne({ code: 'CY245AT' });
  assert.ok(subject, 'the subject exists with no material at all');
  assert.equal(subject.materialCount, 0);
  assert.equal(subject.units.length, 5);
  for (const unit of subject.units) assert.equal(unit.materialCount, 0);

  const res = await h.api().get(`/api/academics/subjects/${subject._id}`);
  assert.equal(res.body.data.subject.units.length, 5, 'empty units stay visible as upload destinations');
});

test('every seeded subject records its source', async () => {
  const { Subject } = await seedAcademics();
  const withoutSource = await Subject.countDocuments({ $or: [{ source: '' }, { source: { $exists: false } }] });
  assert.equal(withoutSource, 0, 'provenance is required on every catalogue entry');
});

test('uncatalogued branches are flagged rather than filled with guesses', async () => {
  const { AcademicGroup, Subject } = await seedAcademics();
  const uncatalogued = await AcademicGroup.find({ isCatalogued: false });
  assert.ok(uncatalogued.length > 0, 'branches without a verified syllabus should be marked');
  for (const group of uncatalogued) {
    assert.equal(await Subject.countDocuments({ group: group._id }), 0, `${group.label} must have no invented subjects`);
    assert.ok(group.note, 'and must explain why it is empty');
  }
});

test('the two schemes stay separate', async () => {
  const { Scheme, Subject } = await seedAcademics();
  const s2022 = await Scheme.findOne({ code: '2022' });
  const s2025 = await Scheme.findOne({ code: '2025' });
  assert.ok(s2022 && s2025);
  const in2025 = await Subject.countDocuments({ scheme: s2025._id });
  const in2022 = await Subject.countDocuments({ scheme: s2022._id });
  assert.ok(in2025 > 0 && in2022 > 0);
  // No subject may belong to both, and codes do not collide across schemes.
  const overlap = await Subject.aggregate([
    { $group: { _id: '$code', schemes: { $addToSet: '$scheme' } } },
    { $match: { 'schemes.1': { $exists: true }, _id: { $ne: '' } } },
  ]);
  assert.equal(overlap.length, 0, 'a course code must not appear under two schemes');
});

test('db:validate finds no problems on a freshly seeded database', async () => {
  await seedAcademics();
  const { Material, VerificationRecord } = require('../../models');
  // The checks db-validate performs, inline: no badge without a stored decision.
  const unbacked = await Material.countDocuments({
    verificationStatus: 'verified',
    $or: [{ 'verification.record': null }, { 'verification.verifiedBy': null }],
  });
  assert.equal(unbacked, 0);
  assert.equal(await VerificationRecord.countDocuments({ action: 'verified' }), 0, 'seeding the catalogue alone creates no approvals');
});
