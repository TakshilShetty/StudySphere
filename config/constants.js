'use strict';
require('dotenv').config({ quiet: true });
const path = require('path');

/* ════════════════════════════════════════════════════════════════════════════
 * EXACTLY FOUR CONTENT CATEGORIES (brief §8).
 * This array is the single source of truth. Units, upload, edit, filters,
 * search, counts, seeds and backend validation all read from here.
 * "Important Questions" and "Key Points" from V1 are deliberately removed.
 * A file format (PDF / DOCX / PPTX) is NOT a category.
 * ════════════════════════════════════════════════════════════════════════════ */
const CATEGORIES = Object.freeze([
  { value: 'notes',             label: 'Notes',                   short: 'Notes',  order: 1 },
  { value: 'short_notes',       label: 'Short Notes',             short: 'Short',  order: 2 },
  { value: 'previous_year_questions', label: 'Previous Year Questions', short: 'PYQ', order: 3 },
  { value: 'solved_questions',  label: 'Solved Questions',        short: 'Solved', order: 4 },
]);
const CATEGORY_VALUES = CATEGORIES.map((c) => c.value);
const CATEGORY_LABELS = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label]));
/** Every material belongs to a unit, including a PYQ. There are no whole-subject categories. */
const UNIT_IS_MANDATORY = true;

/* ── Academic hierarchy (brief §6) ─────────────────────────────────────────── */
const YEARS_OF_STUDY = Object.freeze([1, 2, 3, 4]);
/** First year is organised by cycle, later years by branch or cluster. */
const GROUP_KINDS = Object.freeze(['cycle', 'branch', 'cluster']);
const SEMESTERS_BY_YEAR = Object.freeze({ 1: [1, 2], 2: [3, 4], 3: [5, 6], 4: [7, 8] });
/** Elective families. A subject in one of these is offered as a choice, not to everyone. */
const ELECTIVE_GROUPS = Object.freeze([
  { value: 'core',     label: 'Core' },
  { value: 'esc',      label: 'Engineering Science Course (ESC)' },
  { value: 'plc',      label: 'Programming Language Course (PLC)' },
  { value: 'etc',      label: 'Emerging Technology Course (ETC)' },
  { value: 'kannada',  label: 'Kannada' },
  { value: 'basket',   label: 'Basket Course' },
  { value: 'elective', label: 'Elective' },
  { value: 'aec',      label: 'Ability Enhancement Course (AEC)' },
]);
const ELECTIVE_GROUP_VALUES = ELECTIVE_GROUPS.map((g) => g.value);

/* ── Roles and workflow ────────────────────────────────────────────────────── */
// "senior" = Senior Verifier. Never assignable at registration; only an admin provisions one.
const ROLES = Object.freeze(['student', 'senior', 'admin']);
const VERIFICATION_STATUS = Object.freeze(['pending', 'verified', 'rejected', 'changes_requested', 'resubmitted']);
const VERIFICATION_ACTIONS = Object.freeze(['verified', 'rejected', 'changes_requested', 'resubmitted', 'badge_invalidated', 'reset']);
/** Moderation is tracked separately from verification (brief §10). */
const MODERATION_STATUS = Object.freeze(['listed', 'hidden', 'removed']);
const REPORT_REASONS = Object.freeze(['inappropriate', 'copyright', 'wrong_content', 'spam', 'low_quality', 'duplicate', 'other']);
const REPORT_STATUS = Object.freeze(['open', 'resolved', 'dismissed']);
const SORT_OPTIONS = Object.freeze(['relevance', 'rating', 'reviews', 'newest', 'downloads', 'verified']);
const NOTIFICATION_TYPES = Object.freeze([
  'material_verified', 'material_rejected', 'changes_requested', 'material_resubmitted',
  'badge_invalidated', 'review_received', 'report_resolved', 'account_notice', 'senior_queue',
]);

/** Automated checks describe completeness only. They can NEVER confer verification. */
const QUALITY_LEVELS = Object.freeze({
  verified: 'Senior Verified',
  pending_review: 'Pending senior review',
  changes_requested: 'Changes requested',
  complete: 'Complete',
  needs_info: 'Needs more information',
});

const BADGES = Object.freeze([
  { min: 0, name: 'Newcomer' },
  { min: 25, name: 'Contributor' },
  { min: 100, name: 'Trusted' },
  { min: 250, name: 'Expert' },
]);
function badgeFor(reputation = 0) {
  let badge = BADGES[0].name;
  for (const b of BADGES) if (reputation >= b.min) badge = b.name;
  return badge;
}

/* ── Environment helpers ───────────────────────────────────────────────────── */
const bool = (v, d = false) => (v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));
const posInt = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? n : d; };
const priorMean = Number(process.env.RANKING_PRIOR_MEAN);

const RANKING = Object.freeze({
  PRIOR_MEAN: Number.isFinite(priorMean) && priorMean >= 1 && priorMean <= 5 ? priorMean : 3.5,
  PRIOR_WEIGHT: 5,
});

const UPLOAD = {
  DIR: path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads')),
  MAX_MB: posInt(process.env.MAX_FILE_SIZE_MB, 20),
  get MAX_BYTES() { return this.MAX_MB * 1024 * 1024; },
};

const SETTINGS = Object.freeze({
  // When true a material is hidden from public listings until a senior verifies it.
  REQUIRE_VERIFICATION_TO_PUBLISH: bool(process.env.REQUIRE_VERIFICATION_TO_PUBLISH, false),
  REQUIRE_LOGIN_FOR_DOWNLOAD: bool(process.env.REQUIRE_LOGIN_FOR_DOWNLOAD, false),
  REPORT_AUTO_HIDE_THRESHOLD: posInt(process.env.REPORT_AUTO_HIDE_THRESHOLD, 5),
});

/**
 * Public visibility filter. Rejected and removed material never appears publicly.
 * Under the strict policy, only senior-verified material is listed.
 */
function publicMatch() {
  const base = { moderationStatus: 'listed', verificationStatus: { $nin: ['rejected'] } };
  if (SETTINGS.REQUIRE_VERIFICATION_TO_PUBLISH) base.verificationStatus = 'verified';
  return base;
}
function isPublicMaterial(m) {
  if (!m) return false;
  if (m.moderationStatus !== 'listed') return false;
  if (m.verificationStatus === 'rejected') return false;
  if (SETTINGS.REQUIRE_VERIFICATION_TO_PUBLISH && m.verificationStatus !== 'verified') return false;
  return true;
}

const SENIOR_EMAIL_DOMAINS = (process.env.SENIOR_EMAIL_DOMAINS || '')
  .split(',').map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);

/** Accepted uploads. Content is checked by magic bytes, never by extension alone. */
const FILE_TYPES = Object.freeze({
  pdf:  { mime: 'application/pdf', ext: '.pdf', label: 'PDF' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: '.docx', label: 'Word document' },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: '.pptx', label: 'PowerPoint' },
});

const PAGINATION = Object.freeze({ DEFAULT_LIMIT: 12, MAX_LIMIT: 50 });

const JWT = Object.freeze({
  EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  ALGORITHM: 'HS256',
  ISSUER: process.env.JWT_ISSUER || 'studysphere',
  AUDIENCE: process.env.JWT_AUDIENCE || 'studysphere-client',
});

/** Fails fast rather than booting with a guessable secret. */
function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32 || /^(REPLACE_ME|CHANGE_ME)/i.test(secret)) {
    throw new Error(
      'JWT_SECRET is missing or too weak. Put a locally generated random string of at least 32 ' +
      'characters in .env. Generate one with:\n' +
      '  node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"'
    );
  }
  return secret;
}

module.exports = {
  CATEGORIES, CATEGORY_VALUES, CATEGORY_LABELS, UNIT_IS_MANDATORY,
  YEARS_OF_STUDY, GROUP_KINDS, SEMESTERS_BY_YEAR, ELECTIVE_GROUPS, ELECTIVE_GROUP_VALUES,
  ROLES, VERIFICATION_STATUS, VERIFICATION_ACTIONS, MODERATION_STATUS,
  REPORT_REASONS, REPORT_STATUS, SORT_OPTIONS, NOTIFICATION_TYPES, QUALITY_LEVELS,
  BADGES, badgeFor, RANKING, UPLOAD, SETTINGS, publicMatch, isPublicMaterial,
  SENIOR_EMAIL_DOMAINS, FILE_TYPES, PAGINATION, JWT, getJwtSecret,
};
