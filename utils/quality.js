// Note quality = completeness and format checks done automatically.
// These checks say nothing about whether the content is academically correct;
// only a Senior Verifier's review can do that (see controllers/seniorController.js).

const { WHOLE_SUBJECT_CATEGORIES } = require('../config/constants');
const { normalize, tokens } = require('./searchEngine');

const GENERIC_TITLE = /^(notes?|untitled|document\d*|doc\d*|scan\d*|img[\s_-]?\d+|image\d*|new doc.*|file\d*|pdf|unit \d+)$/i;

/** Things the title claims that contradict the chosen unit / category. */
function categorisationProblems({ title, unitNumber, category }) {
  const problems = [];
  const norm = normalize(title);
  const unitsInTitle = [...norm.matchAll(/\bunit(\d+)\b/g)].map((m) => +m[1]);
  if (unitNumber && unitsInTitle.length && !unitsInTitle.includes(unitNumber)) {
    problems.push(`The title mentions Unit ${unitsInTitle.join(', ')} but the note is filed under Unit ${unitNumber}`);
  }
  if (/\b(pyq|previous year|question paper)/.test(norm) && !['pyq', 'solved_paper'].includes(category)) {
    problems.push('The title looks like a question paper, but the category is not a question paper');
  }
  if (/\bsolved\b/.test(norm) && category === 'pyq') problems.push('The title says "solved". Consider the "Solved Question Papers" category');
  return problems;
}

/**
 * Returns { checks, missing } where checks is a map of check -> { ok, label, hint } and
 * missing lists the checks that stop a note from being "Complete".
 */
function computeQuality({ title, description, tags, hasSubject, unitNumber, category, academicYear, file, similarCount = 0, exactDuplicate = false }) {
  const t = String(title || '').trim();
  const titleTokens = tokens(t);
  const desc = String(description || '').trim();
  const tagList = Array.isArray(tags) ? tags : [];
  const catProblems = categorisationProblems({ title: t, unitNumber, category });

  const checks = {
    file: {
      ok: !!file,
      label: 'Readable file',
      hint: file ? `${(file.kind || 'pdf').toUpperCase()}${file.pageCount ? ` · ${file.pageCount} page${file.pageCount === 1 ? '' : 's'}` : ''}` : 'Choose a PDF, .docx or .pptx file',
    },
    title: {
      ok: t.length >= 5 && titleTokens.length >= 1 && !GENERIC_TITLE.test(t),
      label: 'Descriptive title',
      hint: t.length < 5 ? 'Use at least 5 characters' : GENERIC_TITLE.test(t) ? 'Say what the note covers, e.g. "DSA Unit 1: Arrays and Linked Lists"' : 'Looks good',
    },
    subject: { ok: !!hasSubject, label: 'Subject selected', hint: hasSubject ? 'Looks good' : 'Pick the subject this note belongs to' },
    unit: {
      ok: !!unitNumber || WHOLE_SUBJECT_CATEGORIES.includes(category),
      label: 'Unit assigned',
      hint: unitNumber ? `Unit ${unitNumber}` : WHOLE_SUBJECT_CATEGORIES.includes(category) ? 'Whole-subject paper' : 'Choose the unit',
    },
    description: { ok: desc.length >= 30, label: 'Helpful description', hint: desc.length >= 30 ? 'Looks good' : 'Add at least 30 characters: topics covered, source, handwritten or typed' },
    tags: { ok: tagList.length >= 1, label: 'At least one tag', hint: tagList.length ? tagList.slice(0, 4).join(', ') : 'Add topic tags so others can find it' },
    academicYear: { ok: !!academicYear, label: 'Academic year', hint: academicYear || 'e.g. 2024-25' },
    categorised: { ok: catProblems.length === 0, label: 'Correctly categorised', hint: catProblems[0] || 'Looks good' },
    duplicate: {
      ok: !exactDuplicate && similarCount === 0,
      label: 'Not a duplicate',
      hint: exactDuplicate ? 'This exact file is already on StudySphere' : similarCount ? `${similarCount} similar note${similarCount === 1 ? '' : 's'} already in this unit` : 'No similar notes found',
    },
  };

  // Required for "Complete"; file/title/subject/unit are already enforced by validation.
  const missing = ['title', 'description', 'tags', 'academicYear', 'categorised'].filter((k) => !checks[k].ok);
  return { checks, missing };
}

/** Is there a genuine senior verification behind this note? */
function isGenuinelyVerified(r) {
  return !!r && r.verificationStatus === 'verified' && !!r.verification && !!r.verification.verifiedBy && !!r.verification.verifiedAt && !!r.verification.log;
}

/** verified | pending_review | complete | needs_info */
function qualityLevel(r) {
  if (isGenuinelyVerified(r)) return 'verified';
  const missing = (r.quality && r.quality.missing) || [];
  if (missing.length) return 'needs_info';
  if ((r.verificationStatus || 'pending') === 'pending') return 'pending_review';
  return 'complete';
}

module.exports = { computeQuality, qualityLevel, isGenuinelyVerified, categorisationProblems };
