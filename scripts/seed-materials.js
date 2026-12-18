'use strict';
/**
 * npm run seed:materials
 *
 * Optional demonstration data, kept separate from production setup.
 *
 * Every badge in the seeded set is produced by running the REAL review workflow
 * (utils/verification.applyDecision), by a demo senior account, against a
 * different demo account's upload. No approval is written directly, and
 * self-review is impossible because the uploader and reviewer always differ.
 *
 * Idempotent: an entry already present (same file hash in the same unit) is
 * skipped rather than duplicated.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { run, ask } = require('./_bootstrap');
const { User, Subject, Material, AcademicGroup, VerificationRecord } = require('../models');
const { SAMPLE_MATERIALS, DEMO_USERS, UPLOADER_ROTATION } = require('../seeds/materials');
const { inspectUpload } = require('../utils/fileInspect');
const { runQualityChecks } = require('../utils/quality');
const { applyRankingFields } = require('../utils/ranking');
const { recomputeSubjectCounts } = require('../utils/counts');
const { applyDecision } = require('../utils/verification');
const { UPLOAD } = require('../config/constants');

const ASSETS = path.join(__dirname, '..', 'seeds', 'assets');

run('Sample material seed', async () => {
  if (!(await Subject.countDocuments())) {
    throw new Error('The catalogue is empty. Run `npm run seed:academics` first.');
  }
  if (!(await User.exists({ role: 'admin' }))) {
    throw new Error('No administrator exists. Run `npm run seed:admin` first — demo accounts are provisioned by an administrator.');
  }

  // ── Demo accounts ──
  // A random password is generated per account; it is never written to a file
  // and never printed, because these accounts exist to demonstrate the workflow,
  // not to be signed into. Use `npm run create:senior` for an account you will use.
  const admin = await User.findOne({ role: 'admin' });
  const accounts = {};
  for (const def of DEMO_USERS) {
    let user = await User.findOne({ email: def.email });
    if (!user) {
      user = await User.create({
        name: def.name, email: def.email,
        passwordHash: await User.hashPassword(`${crypto.randomBytes(24).toString('base64url')}Aa1!`),
        role: def.role, department: def.department || '', designation: def.designation || '',
        createdBy: admin._id,
      });
      console.log(`  created demo account  ${def.email}  (${def.role})`);
    } else {
      console.log(`  demo account exists   ${def.email}`);
    }
    accounts[def.key] = user;

    if (def.preferences) {
      const group = await AcademicGroup.findOne({ code: def.preferences.groupCode });
      if (group) {
        user.preferences = {
          scheme: group.scheme, group: group._id,
          yearOfStudy: def.preferences.yearOfStudy, semester: def.preferences.semester,
          electives: [], completedSetup: true, updatedAt: new Date(),
        };
        await user.save();
      }
    }
  }

  // ── Materials ──
  const report = { created: 0, skipped: 0, verified: 0, pending: 0, changesRequested: 0, links: 0, missingAssets: [], unmatchedSubjects: [] };
  let rotation = 0;

  for (const def of SAMPLE_MATERIALS) {
    const subject = await Subject.findOne({ code: def.subject }).populate('group scheme');
    if (!subject) { report.unmatchedSubjects.push(def.subject); continue; }

    const unit = subject.units.find((u) => u.number === def.unit);
    if (!unit) {
      report.unmatchedSubjects.push(`${def.subject} unit ${def.unit}`);
      continue;
    }

    const uploader = accounts[UPLOADER_ROTATION[rotation % UPLOADER_ROTATION.length]];
    rotation += 1;

    // ── External-link entry: no hosted file ──
    if (def.externalUrl) {
      const exists = await Material.findOne({ subject: subject._id, unit: unit._id, 'externalLink.url': def.externalUrl });
      if (exists) { report.skipped += 1; continue; }
      const material = new Material({
        title: def.title, description: def.description, category: def.category,
        scheme: subject.scheme._id, group: subject.group._id, subject: subject._id, unit: unit._id,
        schemeName: subject.scheme.name, groupName: subject.group.label, groupCode: subject.group.code,
        subjectName: subject.name, subjectCode: subject.code, subjectAcronym: subject.acronym,
        unitNumber: unit.number, unitName: unit.name,
        yearOfStudy: subject.yearOfStudy, semester: subject.semester,
        uploader: uploader._id, uploaderName: uploader.name,
        file: null,
        externalLink: { url: def.externalUrl, provider: def.provider || '', note: def.externalNote || '' },
        tags: def.tags || [], sourceLabel: def.source || '', licenceNote: def.licence || '',
        isSample: true, verificationStatus: 'pending', moderationStatus: 'listed', revision: 1,
      });
      material.quality = runQualityChecks(material);
      applyRankingFields(material);
      await material.save();
      await recomputeSubjectCounts(subject._id);
      report.created += 1; report.links += 1; report.pending += 1;
      console.log(`  link    ${subject.code} U${unit.number} ${def.category.padEnd(24)} ${def.title}`);
      continue;
    }

    // ── Hosted file entry ──
    const assetPath = path.join(ASSETS, def.file);
    if (!fs.existsSync(assetPath)) { report.missingAssets.push(def.file); continue; }

    const probe = await inspectUpload(assetPath, path.extname(def.file).slice(1));
    const duplicate = await Material.findOne({ subject: subject._id, unit: unit._id, 'file.hash': probe.hash });
    if (duplicate) { report.skipped += 1; console.log(`  skip    ${def.title} (already seeded)`); continue; }

    // Copy into the upload folder under a random name, exactly like a real upload.
    fs.mkdirSync(UPLOAD.DIR, { recursive: true });
    const storedName = `${crypto.randomBytes(24).toString('hex')}.${probe.kind}`;
    fs.copyFileSync(assetPath, path.join(UPLOAD.DIR, storedName));

    const material = new Material({
      title: def.title, description: def.description, category: def.category,
      scheme: subject.scheme._id, group: subject.group._id, subject: subject._id, unit: unit._id,
      schemeName: subject.scheme.name, groupName: subject.group.label, groupCode: subject.group.code,
      subjectName: subject.name, subjectCode: subject.code, subjectAcronym: subject.acronym,
      unitNumber: unit.number, unitName: unit.name,
      yearOfStudy: subject.yearOfStudy, semester: subject.semester,
      uploader: uploader._id, uploaderName: uploader.name,
      file: {
        storedName, originalName: def.file, size: probe.size,
        mimeType: probe.mimeType, kind: probe.kind, pageCount: probe.pageCount, hash: probe.hash,
      },
      tags: def.tags || [], sourceLabel: def.source || '', licenceNote: def.licence || '',
      isSample: true, verificationStatus: 'pending', moderationStatus: 'listed', revision: 1,
    });
    material.quality = runQualityChecks(material);
    applyRankingFields(material);
    await material.save();

    // The submission record, written the same way a real upload writes it.
    await VerificationRecord.create({
      material: material._id, actor: uploader._id, actorName: uploader.name, actorRole: uploader.role,
      action: 'resubmitted', fromStatus: null, toStatus: 'pending', revision: 1,
      comment: 'Submitted for senior review', materialTitle: material.title,
      subjectName: material.subjectName, unitNumber: material.unitNumber,
    });
    await recomputeSubjectCounts(subject._id);
    report.created += 1;

    // ── Decision through the real workflow, by the demo senior ──
    if (def.decision) {
      const { material: decided } = await applyDecision({
        materialId: material._id,
        actor: accounts.senior,
        decision: def.decision,
        comment: def.decisionComment || '',
        revision: material.revision,
        notifyUploader: true,
      });
      if (decided.verificationStatus === 'verified') report.verified += 1;
      if (decided.verificationStatus === 'changes_requested') report.changesRequested += 1;
      console.log(`  ${def.decision === 'verify' ? 'verified' : 'changes '} ${subject.code} U${unit.number} ${def.category.padEnd(24)} ${def.title}`);
    } else {
      report.pending += 1;
      console.log(`  pending  ${subject.code} U${unit.number} ${def.category.padEnd(24)} ${def.title}`);
    }
  }

  // ── Report ──
  console.log('\nSummary');
  console.log(`  created: ${report.created} (${report.links} external link(s), ${report.created - report.links} hosted file(s))`);
  console.log(`  skipped as already present: ${report.skipped}`);
  console.log(`  verified by the demo senior: ${report.verified}`);
  console.log(`  changes requested: ${report.changesRequested}`);
  console.log(`  left pending in the review queue: ${report.pending}`);
  if (report.missingAssets.length) console.log(`  MISSING asset files: ${report.missingAssets.join(', ')}`);
  if (report.unmatchedSubjects.length) console.log(`  could not match: ${report.unmatchedSubjects.join(', ')}`);

  // Confirm the "one populated unit per subject" rule actually held.
  const populated = await Material.aggregate([
    { $match: { isSample: true, moderationStatus: 'listed' } },
    { $group: { _id: '$subject', units: { $addToSet: '$unit' } } },
  ]);
  const multi = populated.filter((p) => p.units.length > 1);
  console.log(`\n  subjects with sample data: ${populated.length}`);
  console.log(`  subjects with more than one populated unit: ${multi.length}${multi.length ? ' (expected only where a link entry sits in a different unit)' : ''}`);

  const emptyUnits = (await Subject.find({ isActive: true }).select('units'))
    .reduce((n, s) => n + s.units.filter((u) => !u.materialCount).length, 0);
  console.log(`  empty units left as valid upload destinations: ${emptyUnits}`);

  console.log('\n  Every badge above was issued by the demo senior account through the same');
  console.log('  review workflow the senior portal uses. No approval was written directly.');
  console.log('\n  Demo accounts have randomly generated passwords and are not meant for sign-in.');
  console.log('  Create an account you will actually use with: npm run create:senior');
});
