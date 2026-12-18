'use strict';

/** Lower-cased, punctuation-stripped key used to detect duplicates and match searches. */
function toKey(value = '') {
  const collapsed = collapseSpacedInitials(
    String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    // '+' carries meaning in subject names: without this, "C++ Programming"
    // and "C Programming" normalise to the same key and collide.
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
  );
  return collapsed;
}

/**
 * Joins runs of single letters into one token, so an acronym typed with
 * separators ("D.S.A.", "D S A") matches the same key as "DSA".
 */
function collapseSpacedInitials(key = '') {
  return key.replace(/(?:\b[a-z]\b)(?:\s+\b[a-z]\b)+/g, (run) => run.replace(/\s+/g, ''));
}

/** URL-safe slug. "Principles of Operating Systems" -> "principles-of-operating-systems" */
function toSlug(value = '') {
  return toKey(value).replace(/ /g, '-');
}

/** Words skipped when building an acronym. */
const STOP_WORDS = new Set(['of', 'and', 'the', 'for', 'to', 'in', 'on', 'with', 'a', 'an', 'using', 'plus']);

/** "Data Structures and Applications" -> "dsa" */
function makeAcronym(name = '') {
  const words = toKey(name).split(' ').filter((w) => w && !STOP_WORDS.has(w));
  if (words.length < 2) return '';
  return words.map((w) => w[0]).join('');
}

/** Collapse whitespace and trim; returns '' for nullish input. */
function clean(value = '') {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

/** Parse "unit 4", "u4", "unit-4" from free text. Returns null when absent. */
function parseUnitNumber(text = '') {
  const m = toKey(text).match(/\bunit\s*(\d{1,2})\b/) || toKey(text).match(/\bu\s*(\d{1,2})\b/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 1 && n <= 50 ? n : null;
}

/** Parse "sem 3", "semester 3", "s3". Returns null when absent. */
function parseSemester(text = '') {
  const k = toKey(text);
  const m = k.match(/\bsem(?:ester)?\s*(\d{1,2})\b/) || k.match(/\bs(\d)\b/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 8 ? n : null;
}

/** Escape a string for safe use inside a RegExp (prevents ReDoS-ish surprises and injection). */
function escapeRegex(value = '') {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { toKey, toSlug, makeAcronym, clean, parseUnitNumber, parseSemester, escapeRegex, collapseSpacedInitials, STOP_WORDS };
