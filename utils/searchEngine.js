'use strict';
const { CATEGORY_LABELS } = require('../config/constants');
const { toKey, parseUnitNumber, parseSemester, escapeRegex } = require('./normalize');

/* ── Abbreviations and synonyms students actually type (brief §17) ──────────── */
const SYNONYMS = {
  dsa: ['data structures and applications', 'data structures', 'data structures and algorithms'],
  os: ['operating systems', 'principles of operating systems'],
  adld: ['advanced digital logic design', 'adld and computer organisation', 'adld and computer organization'],
  co: ['computer organisation', 'computer organization'],
  cn: ['computer networks', 'computer networking'],
  daa: ['design and analysis of algorithms'],
  dms: ['discrete mathematical structures', 'discrete maths'],
  dbms: ['database management systems', 'databases'],
  iot: ['internet of things'],
  aiml: ['artificial intelligence and machine learning', 'ai and ml'],
  ml: ['machine learning'],
  ai: ['artificial intelligence'],
  toc: ['theory of computation'],
  dtl: ['design thinking lab', 'design thinking laboratory'],
  qce: ['quantum computing essentials'],
  uhv: ['universal human values'],
  caeg: ['computer aided engineering graphics'],
  maths: ['mathematics', 'math'],
  math: ['mathematics', 'maths'],
  phy: ['physics'],
  chem: ['chemistry'],
  ds: ['data science', 'data structures'],
  nlp: ['natural language processing'],
  bdt: ['big data technologies'],
  vapt: ['vulnerability assessment and penetration testing'],
  pyq: ['previous year questions', 'question paper', 'previous year question paper'],
  qp: ['previous year questions', 'question paper'],
};

/** Category keywords -> category value, so "os short notes" filters by category. */
const CATEGORY_HINTS = [
  { value: 'short_notes', phrases: ['short notes', 'short note', 'brief notes', 'summary notes', 'quick notes'] },
  { value: 'previous_year_questions', phrases: ['previous year questions', 'previous year question', 'question paper', 'question papers', 'pyq', 'pyqs', 'qp', 'past paper', 'past papers'] },
  { value: 'solved_questions', phrases: ['solved questions', 'solved question', 'solved paper', 'solved papers', 'solutions', 'answer key', 'worked solutions'] },
  { value: 'notes', phrases: ['notes', 'note', 'full notes', 'complete notes', 'lecture notes'] },
];

/** Build the stored keyword blob + token list for a material document. */
function buildSearchFields(doc) {
  const parts = [
    doc.title, doc.description, doc.subjectName, doc.subjectCode, doc.subjectAcronym,
    doc.unitName, doc.unitNumber ? `unit ${doc.unitNumber}` : '',
    CATEGORY_LABELS[doc.category] || doc.category,
    doc.groupName, doc.groupCode, doc.semester ? `semester ${doc.semester}` : '',
    doc.schemeName, Array.isArray(doc.tags) ? doc.tags.join(' ') : '',
  ];
  const searchText = toKey(parts.filter(Boolean).join(' '));
  // Keep single digits: a bare unit number must stay searchable ("unit 4" -> "4").
  const tokens = new Set(searchText.split(' ').filter((t) => t.length > 1 || /^\d$/.test(t)));
  // Index the expansions too, so "dsa" finds "Data Structures and Applications" and vice versa.
  for (const token of [...tokens]) {
    if (SYNONYMS[token]) for (const phrase of SYNONYMS[token]) for (const w of toKey(phrase).split(' ')) tokens.add(w);
  }
  for (const [abbr, phrases] of Object.entries(SYNONYMS)) {
    if (phrases.some((p) => searchText.includes(toKey(p)))) tokens.add(abbr);
  }
  return { searchText, searchTokens: [...tokens].slice(0, 300) };
}

/**
 * Turn a raw query into structured intent.
 * "DSA Unit 4" -> { terms:['dsa','data','structures',...], unitNumber:4 }
 * "OS short notes" -> { category:'short_notes', ... }
 */
function parseQuery(raw = '') {
  const original = String(raw).slice(0, 200);
  const key = toKey(original);
  const unitNumber = parseUnitNumber(original);
  const semester = parseSemester(original);

  let category = null;
  let stripped = key;
  for (const hint of CATEGORY_HINTS) {
    for (const phrase of hint.phrases) {
      const p = toKey(phrase);
      if (new RegExp(`(^| )${escapeRegex(p)}( |$)`).test(stripped)) {
        category = category || hint.value;
        stripped = stripped.replace(new RegExp(`(^| )${escapeRegex(p)}( |$)`, 'g'), ' ');
      }
    }
    if (category) break;
  }
  stripped = stripped.replace(/\bunit\s*\d{1,2}\b/g, ' ').replace(/\bsem(?:ester)?\s*\d{1,2}\b/g, ' ');

  const words = stripped.split(' ').map((w) => w.trim()).filter((w) => w.length > 1);
  const terms = new Set(words);
  for (const w of words) if (SYNONYMS[w]) for (const phrase of SYNONYMS[w]) for (const t of toKey(phrase).split(' ')) terms.add(t);

  return { original, key, terms: [...terms], words, unitNumber, semester, category };
}

/** Cheap edit-distance fuzzy match used for single-word typo tolerance ("algoritms"). */
function isCloseMatch(a = '', b = '', maxDistance = 2) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > maxDistance) return false;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[a.length][b.length] <= maxDistance;
}

module.exports = { buildSearchFields, parseQuery, isCloseMatch, SYNONYMS, CATEGORY_HINTS };
