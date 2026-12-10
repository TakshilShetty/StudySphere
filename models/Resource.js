const mongoose = require('mongoose');
const { CATEGORY_VALUES, RESOURCE_STATUS, VERIFICATION_STATUS } = require('../config/constants');
const { buildSearchFields } = require('../utils/searchEngine');

// Bump when the derived fields (search index, denormalised subject data, quality) change shape.
// utils/migrate.js re-indexes every resource whose schemaVersion is lower.
const SCHEMA_VERSION = 2;

const fileSchema = new mongoose.Schema(
  {
    storedName: { type: String, required: true }, // random name on disk inside UPLOAD_DIR
    originalName: { type: String, required: true, maxlength: 255 },
    size: { type: Number, required: true, min: 1 },
    mimeType: { type: String, default: 'application/pdf' },
    kind: { type: String, enum: ['pdf', 'docx', 'pptx'], default: 'pdf' },
    pageCount: { type: Number, default: null }, // PDFs only, when it can be read from the file
    hash: { type: String, required: true }, // SHA-256, used for exact-duplicate detection
  },
  { _id: false }
);

const resourceSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    category: { type: String, enum: CATEGORY_VALUES, required: true },

    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    // `unit` is the _id of an embedded unit in the subject. Optional for question papers.
    unit: { type: mongoose.Schema.Types.ObjectId, default: null },
    // Denormalised so keyword search and sorting don't need joins (kept in sync by admin renames).
    subjectName: { type: String, required: true },
    unitNumber: { type: Number, default: null },
    unitName: { type: String, default: null },
    subjectCode: { type: String, default: null },
    subjectAcronym: { type: String, default: '' },
    university: { type: String, default: '' },
    course: { type: String, default: '' },
    semester: { type: Number, default: null },
    academicYear: { type: String, trim: true, maxlength: 9, default: null }, // "2024-25"
    uploaderName: { type: String, default: '' },

    uploader: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    file: { type: fileSchema, required: true },
    tags: { type: [String], default: [] },

    status: { type: String, enum: RESOURCE_STATUS, default: 'approved' },
    moderationNote: { type: String, maxlength: 500 },
    hiddenByReports: { type: Boolean, default: false }, // auto-hidden after too many reports

    // ── Senior verification ──
    // The badge is shown only when status is "verified" AND verifiedBy + verificationLog exist.
    verificationStatus: { type: String, enum: VERIFICATION_STATUS, default: 'pending' },
    verification: {
      verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      verifiedAt: { type: Date, default: null },
      comment: { type: String, maxlength: 1000, default: '' }, // verification comment / rejection reason / requested changes
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // last senior who acted
      reviewedAt: { type: Date, default: null },
      log: { type: mongoose.Schema.Types.ObjectId, ref: 'VerificationLog', default: null }, // record behind the current status
    },
    revision: { type: Number, default: 1, min: 1 }, // +1 every time the uploader resubmits
    resubmittedAt: { type: Date, default: null },

    // ── Automated quality checks (format and completeness only, never academic correctness) ──
    quality: {
      checks: { type: mongoose.Schema.Types.Mixed, default: {} },
      missing: { type: [String], default: [] },
    },

    // ── Search index (built by utils/searchEngine.buildSearchFields) ──
    searchText: { type: String, default: '', select: false },
    searchTokens: { type: [String], default: [], select: false },
    schemaVersion: { type: Number, default: SCHEMA_VERSION },

    // Community stats (maintained by utils/ranking.js)
    avgRating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    bayesRating: { type: Number, default: 3.5 }, // review-count-aware rating used for "sort by rating"
    downloadCount: { type: Number, default: 0, min: 0 },
    viewCount: { type: Number, default: 0, min: 0 },
    reportCount: { type: Number, default: 0, min: 0 },
    score: { type: Number, default: 0 }, // trust score 0-100 used for default ranking
  },
  { timestamps: true }
);

// Keep the search index in step with whatever was edited.
resourceSchema.pre('validate', function indexForSearch(next) {
  const { searchText, searchTokens } = buildSearchFields(this);
  this.searchText = searchText;
  this.searchTokens = searchTokens;
  this.schemaVersion = SCHEMA_VERSION;
  next();
});

// Full-text search across the fields students actually search by.
resourceSchema.index(
  { title: 'text', tags: 'text', subjectName: 'text', unitName: 'text', description: 'text' },
  { weights: { title: 10, tags: 6, subjectName: 5, unitName: 4, description: 2 }, name: 'resource_text' }
);
resourceSchema.index({ subject: 1, unit: 1, category: 1, status: 1 });
resourceSchema.index({ status: 1, score: -1 });
resourceSchema.index({ status: 1, createdAt: -1 });
resourceSchema.index({ status: 1, bayesRating: -1, reviewCount: -1 });
resourceSchema.index({ status: 1, downloadCount: -1 });
resourceSchema.index({ 'file.hash': 1 });
resourceSchema.index({ uploader: 1, createdAt: -1 });
resourceSchema.index({ searchTokens: 1 });
resourceSchema.index({ verificationStatus: 1, createdAt: 1 });
resourceSchema.index({ 'verification.reviewedBy': 1, 'verification.reviewedAt': -1 });
resourceSchema.index({ status: 1, verificationStatus: 1, 'verification.verifiedAt': -1 });
resourceSchema.index({ academicYear: 1 });
resourceSchema.index({ schemaVersion: 1 });

resourceSchema.statics.SCHEMA_VERSION = SCHEMA_VERSION;

module.exports = mongoose.model('Resource', resourceSchema);
