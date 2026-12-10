require('dotenv').config({ quiet: true });
const path = require('path');

// ── Resource categories ──────────────────────────────────────────────────────
// "wholeSubject" categories (question papers) may be uploaded without choosing
// a unit, because a paper usually covers the entire subject.
const CATEGORIES = [
  { value: 'full_notes', label: 'Full Notes', wholeSubject: false },
  { value: 'short_notes', label: 'Short Notes', wholeSubject: false },
  { value: 'pyq', label: 'Previous-Year Question Papers', wholeSubject: true },
  { value: 'solved_paper', label: 'Solved Question Papers', wholeSubject: true },
  { value: 'important_questions', label: 'Important Questions', wholeSubject: false },
];
const CATEGORY_VALUES = CATEGORIES.map((c) => c.value);
const CATEGORY_LABELS = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label]));
const WHOLE_SUBJECT_CATEGORIES = CATEGORIES.filter((c) => c.wholeSubject).map((c) => c.value);

// Severity used by the syllabus-coverage dashboard when a category is missing.
const GAP_SEVERITY = {
  full_notes: 'high',
  pyq: 'high',
  short_notes: 'medium',
  important_questions: 'medium',
  solved_paper: 'low',
};

// ── Enums ────────────────────────────────────────────────────────────────────
// "senior" = Senior Verifier. Never assignable through registration; created only by an admin.
const ROLES = ['student', 'senior', 'admin'];
const VERIFICATION_STATUS = ['pending', 'verified', 'rejected', 'changes_requested'];
const VERIFICATION_ACTIONS = ['verified', 'rejected', 'changes_requested', 'resubmitted', 'reset'];
// What students see on a note. Computed from stored checks + verification (see utils/quality.js).
const QUALITY_LEVELS = { verified: 'Verified', pending_review: 'Pending review', complete: 'Complete', needs_info: 'Needs more information' };
const ACADEMIC_YEAR_PATTERN = /^(19|20)\d{2}(-(\d{2}|(19|20)\d{2}))?$/;
const RESOURCE_STATUS = ['approved', 'pending', 'removed'];
const REPORT_REASONS = ['inappropriate', 'copyright', 'wrong_content', 'spam', 'low_quality', 'duplicate', 'other'];
const REPORT_STATUS = ['open', 'resolved', 'dismissed'];
const SORT_OPTIONS = ['relevance', 'rating', 'reviews', 'newest', 'downloads'];

// ── Contributor badges (by reputation points) ────────────────────────────────
const BADGES = [
  { min: 0, name: 'Newcomer' },
  { min: 25, name: 'Contributor' },
  { min: 100, name: 'Trusted' },
  { min: 250, name: 'Expert' },
];
function badgeFor(reputation = 0) {
  let badge = BADGES[0].name;
  for (const b of BADGES) if (reputation >= b.min) badge = b.name;
  return badge;
}

// ── Environment-driven settings ──────────────────────────────────────────────
const bool = (v, d = false) =>
  v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
const posInt = (v, d) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : d;
};
const priorMean = Number(process.env.RANKING_PRIOR_MEAN);

const RANKING = {
  PRIOR_MEAN: Number.isFinite(priorMean) && priorMean >= 1 && priorMean <= 5 ? priorMean : 3.5,
  PRIOR_WEIGHT: 5, // how many "virtual" reviews at the prior mean every resource starts with
};

const UPLOAD = {
  DIR: path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads')),
  MAX_MB: posInt(process.env.MAX_FILE_SIZE_MB, 20),
  get MAX_BYTES() {
    return this.MAX_MB * 1024 * 1024;
  },
};

const SETTINGS = {
  REQUIRE_APPROVAL: bool(process.env.REQUIRE_APPROVAL, false),
  REQUIRE_LOGIN_FOR_DOWNLOAD: bool(process.env.REQUIRE_LOGIN_FOR_DOWNLOAD, false),
  REPORT_AUTO_HIDE_THRESHOLD: posInt(process.env.REPORT_AUTO_HIDE_THRESHOLD, 5),
};

// Public visibility: published by moderation AND not rejected by a senior verifier.
const PUBLIC_MATCH = Object.freeze({ status: 'approved', verificationStatus: { $ne: 'rejected' } });
const isPublicResource = (r) => !!r && r.status === 'approved' && r.verificationStatus !== 'rejected';

// Optional: only allow senior accounts on these email domains, e.g. "rvce.edu.in,vcetputtur.ac.in".
const SENIOR_EMAIL_DOMAINS = (process.env.SENIOR_EMAIL_DOMAINS || '')
  .split(',')
  .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
  .filter(Boolean);

// Accepted upload types. Content is verified by magic bytes in utils/fileInspect.js, never by extension alone.
const FILE_TYPES = {
  pdf: { mime: 'application/pdf', ext: '.pdf', label: 'PDF' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: '.docx', label: 'Word document' },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: '.pptx', label: 'PowerPoint' },
};

const PAGINATION = { DEFAULT_LIMIT: 12, MAX_LIMIT: 50 };

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32 || secret.startsWith('CHANGE_ME')) {
    throw new Error(
      'JWT_SECRET is missing or too weak. Set a random string of at least 32 characters in your .env file ' +
        '(see .env.example for a one-line command to generate one).'
    );
  }
  return secret;
}

module.exports = {
  CATEGORIES,
  CATEGORY_VALUES,
  CATEGORY_LABELS,
  WHOLE_SUBJECT_CATEGORIES,
  GAP_SEVERITY,
  ROLES,
  VERIFICATION_STATUS,
  VERIFICATION_ACTIONS,
  QUALITY_LEVELS,
  ACADEMIC_YEAR_PATTERN,
  PUBLIC_MATCH,
  isPublicResource,
  SENIOR_EMAIL_DOMAINS,
  FILE_TYPES,
  RESOURCE_STATUS,
  REPORT_REASONS,
  REPORT_STATUS,
  SORT_OPTIONS,
  BADGES,
  badgeFor,
  RANKING,
  UPLOAD,
  SETTINGS,
  PAGINATION,
  JWT_EXPIRES_IN,
  getJwtSecret,
};
