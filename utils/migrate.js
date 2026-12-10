// Safe, idempotent schema upgrade for existing databases.
//
// Older StudySphere resources have no verification status, quality data, search index or
// denormalised subject fields. syncResources() fills them in without touching anything else:
// ratings, downloads, reviews, files and status are left exactly as they were.
// It runs automatically at server start (only for documents that need it) and via `npm run migrate`.

const Resource = require('../models/Resource');
const Subject = require('../models/Subject');
const User = require('../models/User');
const { computeQuality } = require('./quality');

async function syncResources(filter = {}, { log = false } = {}) {
  const subjects = new Map();
  const users = new Map();
  const getSubject = async (id) => {
    const key = String(id);
    if (!subjects.has(key)) subjects.set(key, await Subject.findById(id).lean());
    return subjects.get(key);
  };
  const getUser = async (id) => {
    const key = String(id);
    if (!users.has(key)) users.set(key, await User.findById(id).select('name').lean());
    return users.get(key);
  };

  let updated = 0;
  let failed = 0;
  const cursor = Resource.find(filter).cursor();
  for await (const r of cursor) {
    try {
      const subject = await getSubject(r.subject);
      const uploader = await getUser(r.uploader);
      if (subject) {
        r.subjectName = subject.name;
        r.subjectCode = subject.code || null;
        r.subjectAcronym = subject.acronym || '';
        r.university = subject.university;
        r.course = subject.course;
        r.semester = subject.semester;
        const unit = r.unit ? (subject.units || []).find((u) => String(u._id) === String(r.unit)) : null;
        if (unit) {
          r.unitNumber = unit.number;
          r.unitName = unit.name;
        }
      }
      if (uploader) r.uploaderName = uploader.name;
      if (!r.get('verificationStatus', null, { getters: false })) r.set('verificationStatus', 'pending');
      r.markModified('verificationStatus');
      if (!r.file.kind) r.file.kind = 'pdf';

      // Recompute completeness (duplicate state is unknown for old notes, so it is not penalised).
      const q = computeQuality({
        title: r.title,
        description: r.description,
        tags: r.tags,
        hasSubject: !!subject,
        unitNumber: r.unitNumber,
        category: r.category,
        academicYear: r.academicYear,
        file: { kind: r.file.kind, pageCount: r.file.pageCount },
      });
      r.quality = { checks: q.checks, missing: q.missing };
      r.markModified('quality');

      await r.save(); // pre-validate hook rebuilds searchText/searchTokens and schemaVersion
      updated += 1;
    } catch (err) {
      failed += 1;
      console.error(`Could not upgrade resource ${r._id}: ${err.message}`);
    }
  }
  if (log) console.log(`Resources upgraded: ${updated}${failed ? `, failed: ${failed}` : ''}`);
  return { updated, failed };
}

/** Upgrades only resources written by an older version of the app. Cheap when there is nothing to do. */
async function upgradeOutdatedResources() {
  const filter = { $or: [{ schemaVersion: { $exists: false } }, { schemaVersion: { $lt: Resource.SCHEMA_VERSION } }] };
  const pending = await Resource.countDocuments(filter);
  if (!pending) return { updated: 0, failed: 0 };
  console.log(`Upgrading ${pending} resource(s) to schema v${Resource.SCHEMA_VERSION}...`);
  return syncResources(filter, { log: true });
}

module.exports = { syncResources, upgradeOutdatedResources };
