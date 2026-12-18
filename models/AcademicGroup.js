'use strict';
const mongoose = require('mongoose');
const { toKey, toSlug } = require('../utils/normalize');
const { GROUP_KINDS, YEARS_OF_STUDY } = require('../config/constants');

/**
 * A cycle (first year), or a branch / cluster (later years).
 *
 * `label` must be unambiguous: "Civil Engineering" and "Computer Science and
 * Engineering" are spelled out in full so that CS and CV can never be confused
 * by an abbreviation (brief §6).
 */
const academicGroupSchema = new mongoose.Schema(
  {
    scheme: { type: mongoose.Schema.Types.ObjectId, ref: 'Scheme', required: true },
    kind: { type: String, enum: GROUP_KINDS, required: true },
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 16 },  // "CS", "CV", "C-CYCLE"
    label: { type: String, required: true, trim: true, maxlength: 120 },                 // full unambiguous name
    shortLabel: { type: String, trim: true, maxlength: 60, default: '' },                // "CS Cluster"
    yearsOfStudy: { type: [Number], default: [], validate: { validator: (a) => a.every((y) => YEARS_OF_STUDY.includes(y)), message: 'Invalid year of study' } },
    semesters: { type: [Number], default: [] },
    /** false when the catalogue for this group has not been verified against an official syllabus. */
    isCatalogued: { type: Boolean, default: false },
    note: { type: String, trim: true, maxlength: 400, default: '' },
    sortOrder: { type: Number, default: 100 },
    slug: { type: String, required: true },
    key: { type: String, required: true },
  },
  { timestamps: true }
);

academicGroupSchema.pre('validate', function setKeys(next) {
  this.key = toKey(this.code);
  this.slug = toSlug(this.code);
  if (!this.shortLabel) this.shortLabel = this.label;
  next();
});

academicGroupSchema.index({ scheme: 1, key: 1 }, { unique: true });
academicGroupSchema.index({ scheme: 1, kind: 1, sortOrder: 1 });
academicGroupSchema.index({ slug: 1 });

module.exports = mongoose.model('AcademicGroup', academicGroupSchema);
