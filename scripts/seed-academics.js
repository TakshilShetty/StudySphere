'use strict';
/**
 * npm run seed:academics
 *
 * Seeds schemes, cycles/branches/clusters and the subject catalogue, with every
 * unit created BEFORE any upload can exist (brief §7).
 *
 * Idempotent by design. Running it twice:
 *   - keeps every existing unit _id, so materials never lose their parent
 *   - updates names, codes and provenance in place
 *   - adds units that are new in the catalogue
 *   - refuses to delete a unit that still holds material
 */
const { run } = require('./_bootstrap');
const { Scheme, AcademicGroup, Subject, Material } = require('../models');
const { SCHEMES, GROUPS, SUBJECTS } = require('../seeds/academics');
const { recomputeAllCounts } = require('../utils/counts');

run('Academic catalogue seed', async () => {
  const stats = { schemes: 0, groups: 0, subjectsCreated: 0, subjectsUpdated: 0, unitsAdded: 0, unitsKept: 0, unitsRefused: 0 };

  // ── Schemes ──
  const schemeByCode = new Map();
  for (const def of SCHEMES) {
    const scheme = await Scheme.findOneAndUpdate(
      { code: def.code },
      { $set: { name: def.name, description: def.description, isCurrent: def.isCurrent, sourceUrl: def.sourceUrl, key: def.code.toLowerCase() } },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    );
    schemeByCode.set(def.code, scheme);
    stats.schemes += 1;
    console.log(`  scheme  ${def.code.padEnd(6)} ${def.name}`);
  }

  // ── Groups ──
  /*
   * A group is matched on its CODE ALONE, not on scheme + code.
   *
   * A group's code is unique within an installation, and matching on the pair
   * means that moving a branch to a different scheme creates a duplicate and
   * orphans every subject hanging off the old one. Matching on the code lets
   * the existing record follow its branch to the new scheme, keeping its _id
   * and therefore keeping its subjects and their materials attached.
   */
  const groupByCode = new Map();
  for (const def of GROUPS) {
    const scheme = schemeByCode.get(def.scheme);
    if (!scheme) throw new Error(`Group ${def.code} references unknown scheme ${def.scheme}`);
    const group = await AcademicGroup.findOneAndUpdate(
      { key: def.code.toLowerCase() },
      {
        $set: {
          scheme: scheme._id, kind: def.kind, code: def.code, label: def.label,
          shortLabel: def.shortLabel || def.label, yearsOfStudy: def.yearsOfStudy,
          semesters: def.semesters || [], isCatalogued: !!def.isCatalogued,
          note: def.note || '', sortOrder: def.sortOrder || 100,
          key: def.code.toLowerCase(), slug: def.code.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    );
    groupByCode.set(def.code, group);
    stats.groups += 1;
  }
  console.log(`  groups  ${stats.groups} cycles, branches and clusters`);

  // ── Subjects and units ──
  for (const def of SUBJECTS) {
    const scheme = schemeByCode.get(def.scheme);
    const group = groupByCode.get(def.group);
    if (!scheme || !group) throw new Error(`Subject "${def.name}" references unknown scheme or group`);

    const { toKey } = require('../utils/normalize');
    /*
     * Matched on group + semester + name, deliberately WITHOUT the scheme, for
     * the same reason as groups above: a subject must be able to follow its
     * branch to another scheme without being duplicated.
     */
    let subject = await Subject.findOne({
      group: group._id, semester: def.semester ?? null, nameKey: toKey(def.name),
    });

    if (!subject) {
      subject = new Subject({ scheme: scheme._id, group: group._id, semester: def.semester ?? null, name: def.name });
      stats.subjectsCreated += 1;
    } else {
      stats.subjectsUpdated += 1;
    }

    subject.scheme = scheme._id; // follows the group if the scheme changed
    subject.yearOfStudy = def.year;
    subject.name = def.name;
    subject.code = def.code || '';
    subject.electiveGroup = def.electiveGroup || 'core';
    subject.credits = def.credits ?? null;
    subject.aliases = def.aliases || [];
    subject.source = def.source || '';
    subject.sourceUrl = def.sourceUrl || '';
    subject.syllabusVerified = !!def.syllabusVerified;
    subject.note = def.note || '';
    subject.isActive = true;

    // Match units by their stable key so existing _ids survive a reseed.
    const byKey = new Map(subject.units.map((u) => [u.key, u]));
    const wantedKeys = new Set(def.units.map((u) => `unit-${u.number}`));

    for (const unitDef of def.units) {
      const key = `unit-${unitDef.number}`;
      const existing = byKey.get(key);
      if (existing) {
        existing.number = unitDef.number;
        // Do not overwrite a title an administrator has already verified.
        if (!existing.titleVerified) {
          existing.name = unitDef.name;
          existing.titleVerified = !!unitDef.titleVerified;
        }
        stats.unitsKept += 1;
      } else {
        subject.units.push({ number: unitDef.number, name: unitDef.name, key, titleVerified: !!unitDef.titleVerified });
        stats.unitsAdded += 1;
      }
    }

    // A unit that has left the catalogue is removed only when it is empty.
    for (const unit of [...subject.units]) {
      if (wantedKeys.has(unit.key)) continue;
      const inUse = await Material.countDocuments({ unit: unit._id, moderationStatus: { $ne: 'removed' } });
      if (inUse) {
        console.log(`    kept ${subject.name} ${unit.key}: still holds ${inUse} material(s)`);
        stats.unitsRefused += 1;
      } else {
        subject.units.pull(unit._id);
      }
    }

    subject.units.sort((a, b) => a.number - b.number);
    await subject.save();
  }

  console.log(`\n  subjects: ${stats.subjectsCreated} created, ${stats.subjectsUpdated} updated`);
  console.log(`  units:    ${stats.unitsAdded} added, ${stats.unitsKept} preserved with stable ids${stats.unitsRefused ? `, ${stats.unitsRefused} kept because they hold material` : ''}`);

  /* ── Retire records that have left the catalogue ──────────────────────
   * Only ever removes something that holds no material, so a reseed can
   * never orphan an upload. Anything still in use is reported and kept.
   * ──────────────────────────────────────────────────────────────────── */
  const keptSchemeIds = [...schemeByCode.values()].map((s) => s._id);
  const keptGroupIds = [...groupByCode.values()].map((g) => g._id);

  const staleSubjects = await Subject.find({ group: { $nin: keptGroupIds } }).select('name units');
  let retiredSubjects = 0;
  for (const subject of staleSubjects) {
    const inUse = await Material.countDocuments({ subject: subject._id, moderationStatus: { $ne: 'removed' } });
    if (inUse) {
      console.log(`    kept "${subject.name}": no longer in the catalogue but holds ${inUse} material(s)`);
      continue;
    }
    await Subject.deleteOne({ _id: subject._id });
    retiredSubjects += 1;
  }

  const staleGroups = await AcademicGroup.find({ _id: { $nin: keptGroupIds } }).select('label');
  let retiredGroups = 0;
  for (const group of staleGroups) {
    if (await Subject.countDocuments({ group: group._id })) continue;
    await AcademicGroup.deleteOne({ _id: group._id });
    retiredGroups += 1;
  }

  const staleSchemes = await Scheme.find({ _id: { $nin: keptSchemeIds } }).select('name');
  let retiredSchemes = 0;
  for (const scheme of staleSchemes) {
    if (await AcademicGroup.countDocuments({ scheme: scheme._id })) continue;
    if (await Subject.countDocuments({ scheme: scheme._id })) continue;
    await Scheme.deleteOne({ _id: scheme._id });
    retiredSchemes += 1;
  }

  if (retiredSubjects || retiredGroups || retiredSchemes) {
    console.log(`  retired: ${retiredSubjects} subject(s), ${retiredGroups} group(s), ${retiredSchemes} scheme(s) no longer in the catalogue`);
  }

  // Any account whose saved preference pointed at a retired record is reset to
  // the setup screen rather than left pointing at nothing.
  const { User } = require('../models');
  const reset = await User.updateMany(
    { 'preferences.group': { $nin: keptGroupIds }, 'preferences.completedSetup': true },
    { $set: { 'preferences.completedSetup': false, 'preferences.group': null, 'preferences.scheme': null } }
  );
  if (reset.modifiedCount) {
    console.log(`  ${reset.modifiedCount} account(s) asked to redo academic setup (their branch was retired)`);
  }

  const updated = await recomputeAllCounts();
  console.log(`  counts recomputed for ${updated} subject(s)`);

  // Report what is deliberately not catalogued, rather than hiding it.
  const uncatalogued = await AcademicGroup.find({ isCatalogued: false }).select('label');
  if (uncatalogued.length) {
    console.log('\n  No verified subject list for (these return an explicit message, not a guessed curriculum):');
    for (const g of uncatalogued) console.log(`    - ${g.label}`);
  }
  console.log('\nNext: npm run seed:admin, then npm run create:senior, then npm run seed:materials');
});
