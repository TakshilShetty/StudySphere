'use strict';
const mongoose = require('mongoose');
const {
  CATEGORY_VALUES, MODERATION_STATUS, VERIFICATION_STATUS, YEARS_OF_STUDY,
} = require('../config/constants');
const { buildSearchFields } = require('../utils/searchEngine');

/** Bump when derived fields change shape; scripts/db-init re-indexes older docs. */
const SCHEMA_VERSION = 1;

const fileSchema = new mongoose.Schema(
  {
    storedName: { type: String, required: true },  // random name inside UPLOAD_DIR
    originalName: { type: String, required: true, maxlength: 255 },
    size: { type: Number, required: true, min: 1 },
    mimeType: { type: String, required: true },
    kind: { type: String, enum: ['pdf', 'docx', 'pptx'], required: true },
    pageCount: { type: Number, default: null },
    hash: { type: String, required: true },        // SHA-256, for exact-duplicate detection
  },
  { _id: false }
);

/**
 * An external resource that may not be redistributed is stored as a link only,
 * with no hosted file (brief §12).
 */
const linkSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, maxlength: 500 },
    provider: { type: String, trim: true, maxlength: 120, default: '' },
    note: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { _id: false }
);

const materialSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 1200, default: '' },
    category: { type: String, enum: CATEGORY_VALUES, required: true },

    /* ── Academic path. Every material belongs to exactly one unit (brief §8). ── */
    scheme: { type: mongoose.Schema.Types.ObjectId, ref: 'Scheme', required: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicGroup', required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    unit: { type: mongoose.Schema.Types.ObjectId, required: true },

    // Denormalised for search and listing without joins. Kept in sync on renames.
    schemeName: { type: String, default: '' },
    groupName: { type: String, default: '' },
    groupCode: { type: String, default: '' },
    subjectName: { type: String, required: true },
    subjectCode: { type: String, default: '' },
    subjectAcronym: { type: String, default: '' },
    unitNumber: { type: Number, required: true, min: 1 },
    unitName: { type: String, default: '' },
    yearOfStudy: { type: Number, enum: YEARS_OF_STUDY, required: true },
    semester: { type: Number, min: 1, max: 8, default: null },
    /** Exam session of a question paper, e.g. "2024-25". Distinct from yearOfStudy. */
    examSession: { type: String, trim: true, maxlength: 9, default: null },

    uploader: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploaderName: { type: String, default: '' },
    file: { type: fileSchema, default: null },
    externalLink: { type: linkSchema, default: null },
    tags: { type: [String], default: [] },

    /** Provenance for seeded sample data. */
    sourceLabel: { type: String, trim: true, maxlength: 200, default: '' },
    sourceUrl: { type: String, trim: true, maxlength: 500, default: '' },
    licenceNote: { type: String, trim: true, maxlength: 300, default: '' },
    isSample: { type: Boolean, default: false },

    /* ── Moderation: kept separate from verification (brief §10). ── */
    moderationStatus: { type: String, enum: MODERATION_STATUS, default: 'listed' },
    moderationNote: { type: String, maxlength: 500, default: '' },
    hiddenByReports: { type: Boolean, default: false },

    /* ── Senior verification. The badge is shown only when verificationStatus is
     * 'verified' AND verification.record points at a real decision. Clients can
     * never write any of these fields. ── */
    verificationStatus: { type: String, enum: VERIFICATION_STATUS, default: 'pending' },
    verification: {
      verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      verifiedByName: { type: String, default: '' },
      verifiedAt: { type: Date, default: null },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
      comment: { type: String, maxlength: 1200, default: '' },
      record: { type: mongoose.Schema.Types.ObjectId, ref: 'VerificationRecord', default: null },
      /** Revision that was approved. A later revision invalidates the badge. */
      verifiedRevision: { type: Number, default: null },
    },
    revision: { type: Number, default: 1, min: 1 },
    resubmittedAt: { type: Date, default: null },
    /** Guards against two seniors acting on the same submission at once. */
    reviewLockedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewLockedAt: { type: Date, default: null },

    /** Completeness checks only. Never academic accuracy, never a badge. */
    quality: {
      checks: { type: mongoose.Schema.Types.Mixed, default: {} },
      missing: { type: [String], default: [] },
      score: { type: Number, default: 0, min: 0, max: 100 },
    },

    searchText: { type: String, default: '', select: false },
    searchTokens: { type: [String], default: [], select: false },
    schemaVersion: { type: Number, default: SCHEMA_VERSION },

    avgRating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    bayesRating: { type: Number, default: 3.5 },
    downloadCount: { type: Number, default: 0, min: 0 },
    viewCount: { type: Number, default: 0, min: 0 },
    reportCount: { type: Number, default: 0, min: 0 },
    score: { type: Number, default: 0 },
  },
  { timestamps: true }
);

materialSchema.pre('validate', function indexForSearch(next) {
  const { searchText, searchTokens } = buildSearchFields(this);
  this.searchText = searchText;
  this.searchTokens = searchTokens;
  this.schemaVersion = SCHEMA_VERSION;
  next();
});

/** A material must have either a hosted file or an external link, never neither. */
materialSchema.pre('validate', function requirePayload(next) {
  if (!this.file && !this.externalLink) {
    return next(new Error('A material needs either an uploaded file or an external link'));
  }
  next();
});

materialSchema.index(
  { title: 'text', tags: 'text', subjectName: 'text', unitName: 'text', description: 'text' },
  { weights: { title: 10, tags: 6, subjectName: 5, unitName: 4, description: 2 }, name: 'material_text' }
);
materialSchema.index({ subject: 1, unit: 1, category: 1, moderationStatus: 1 });
materialSchema.index({ subject: 1, moderationStatus: 1, verificationStatus: 1 });
materialSchema.index({ moderationStatus: 1, score: -1 });
materialSchema.index({ moderationStatus: 1, createdAt: -1 });
materialSchema.index({ moderationStatus: 1, bayesRating: -1, reviewCount: -1 });
materialSchema.index({ moderationStatus: 1, downloadCount: -1 });
materialSchema.index({ verificationStatus: 1, createdAt: 1 });
materialSchema.index({ uploader: 1, createdAt: -1 });
materialSchema.index({ searchTokens: 1 });
materialSchema.index({ 'file.hash': 1 });
materialSchema.index({ group: 1, semester: 1, category: 1 });
materialSchema.index({ schemaVersion: 1 });
materialSchema.index({ 'verification.verifiedAt': -1 });

materialSchema.statics.SCHEMA_VERSION = SCHEMA_VERSION;

/** True only for a real, current, senior-issued badge. */
materialSchema.methods.hasGenuineBadge = function hasGenuineBadge() {
  return (
    this.verificationStatus === 'verified' &&
    !!this.verification?.record &&
    !!this.verification?.verifiedBy &&
    this.verification?.verifiedRevision === this.revision
  );
};

module.exports = mongoose.model('Material', materialSchema);
