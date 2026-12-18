'use strict';
const mongoose = require('mongoose');
const { toKey, toSlug, makeAcronym } = require('../utils/normalize');
const { ELECTIVE_GROUP_VALUES, YEARS_OF_STUDY } = require('../config/constants');

/**
 * A unit of a subject. Units are seeded from the official syllabus BEFORE any
 * upload exists, and a unit's _id is stable across repeat seeds so that
 * materials never lose their parent (brief §7, §14).
 */
const unitSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true, min: 1, max: 50 },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 160 },
    /** Stable, human-readable key: "unit-4". Used to re-find a unit on reseed. */
    key: { type: String, required: true },
    /** true when the title came from an official syllabus; false when it is a placeholder. */
    titleVerified: { type: Boolean, default: false },
    materialCount: { type: Number, default: 0, min: 0 },
    verifiedCount: { type: Number, default: 0, min: 0 },
  },
  { _id: true }
);

const subjectSchema = new mongoose.Schema(
  {
    scheme: { type: mongoose.Schema.Types.ObjectId, ref: 'Scheme', required: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicGroup', required: true },
    yearOfStudy: { type: Number, required: true, enum: YEARS_OF_STUDY },
    /** Null for first-year courses that are not tied to a single semester. */
    semester: { type: Number, min: 1, max: 8, default: null },

    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
    code: { type: String, trim: true, uppercase: true, maxlength: 20, default: '' },
    /** Elective family. 'core' means every student in the group takes it. */
    electiveGroup: { type: String, enum: ELECTIVE_GROUP_VALUES, default: 'core' },
    credits: { type: Number, min: 0, max: 12, default: null },

    nameKey: { type: String, required: true },
    acronym: { type: String, default: '' },
    slug: { type: String, required: true },
    aliases: { type: [String], default: [] },

    units: { type: [unitSchema], default: [] },

    /** Denormalised counts over eligible materials. Recomputed, never client-supplied. */
    materialCount: { type: Number, default: 0, min: 0 },
    verifiedCount: { type: Number, default: 0, min: 0 },

    /** Provenance, so the catalogue can be audited (brief §7, §12). */
    source: { type: String, trim: true, maxlength: 300, default: '' },
    sourceUrl: { type: String, trim: true, maxlength: 500, default: '' },
    syllabusVerified: { type: Boolean, default: false },
    note: { type: String, trim: true, maxlength: 400, default: '' },

    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

subjectSchema.pre('validate', function setKeys(next) {
  this.nameKey = toKey(this.name);
  this.slug = toSlug(this.code || this.name);
  if (!this.acronym) this.acronym = makeAcronym(this.name);
  for (const unit of this.units) if (!unit.key) unit.key = `unit-${unit.number}`;
  next();
});

subjectSchema.virtual('unitCount').get(function unitCount() { return this.units.length; });

/** One subject per scheme + group + semester + name. */
subjectSchema.index({ scheme: 1, group: 1, semester: 1, nameKey: 1 }, { unique: true });
subjectSchema.index({ scheme: 1, group: 1, yearOfStudy: 1, semester: 1, electiveGroup: 1 });
subjectSchema.index({ nameKey: 1 });
subjectSchema.index({ acronym: 1 });
subjectSchema.index({ code: 1 });
subjectSchema.index({ slug: 1 });

/** Find an embedded unit by its _id, returning null rather than throwing. */
subjectSchema.methods.findUnit = function findUnit(unitId) {
  if (!unitId) return null;
  return this.units.id(unitId) || null;
};

module.exports = mongoose.model('Subject', subjectSchema);
