// StudySphere smart search: text normalisation, synonyms, unit/semester variants,
// typo tolerance and tiered relevance ranking. Pure functions only (no database access),
// so the same rules are used when a note is indexed and when a query is scored.
//
//   "DSA Unit 1" == "dsa unit 1" == "Data Structures unit-I" == "dsa module 1"
//
// Ranking tiers (highest first): exact title > title contains the whole query >
// every term in the title > subject match > tag match > description match > synonym / typo match.

const { CATEGORY_LABELS } = require('../config/constants');

// ── normalisation ────────────────────────────────────────────────────────────

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8 };
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
const NUM_RE = '(\\d{1,2}|[ivx]{1,4}|one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|eighth)';

function toNumber(token) {
  const t = String(token).toLowerCase();
  if (/^\d+$/.test(t)) {
    const n = parseInt(t, 10);
    return n >= 1 && n <= 50 ? n : null;
  }
  return ROMAN[t] || NUMBER_WORDS[t] || null;
}

const UNIT_RE = new RegExp(`\\b(?:unit|units|module|mod|chapter|chap|ch|lesson)[\\s\\-_:.#]*${NUM_RE}(?![a-z0-9])`, 'g');
const UNIT_SHORT_RE = /\b(?:u|m)(\d{1,2})\b/g; // "u1", "m2"
const SEM_RE = new RegExp(`\\b(?:semester|sem)[\\s\\-_:.#]*${NUM_RE}(?:st|nd|rd|th)?(?![a-z0-9])`, 'g');
const SEM_ORDINAL_RE = /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-_]*(?:semester|sem)\b/g;

/** Lower-case, unify symbols, and rewrite unit/semester variants to canonical tokens ("unit1", "sem3"). */
function normalize(value) {
  let s = String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/c\+\+/g, ' cpp ')
    .replace(/c#/g, ' csharp ')
    .replace(/&/g, ' and ');
  s = s.replace(UNIT_RE, (m, n) => {
    const num = toNumber(n);
    return num ? ` unit${num} ` : m;
  });
  s = s.replace(UNIT_SHORT_RE, (m, n) => ` unit${parseInt(n, 10)} `);
  s = s.replace(SEM_RE, (m, n) => {
    const num = toNumber(n);
    return num && num <= 12 ? ` sem${num} ` : m;
  });
  s = s.replace(SEM_ORDINAL_RE, (m, n) => ` sem${parseInt(n, 10)} `);
  return s
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Very light English stemming so "networks" finds "network" and "algorithms" finds "algorithm". */
function stem(token) {
  const t = token;
  if (t.length <= 4 || /\d/.test(t)) return t;
  if (/(ss|us|is)$/.test(t)) return t;
  if (/ies$/.test(t) && t.length > 5) return t.slice(0, -3) + 'y';
  if (/(sses|xes|ches|shes)$/.test(t)) return t.slice(0, -2);
  if (t.endsWith('s')) return t.slice(0, -1);
  return t;
}

const STOP_WORDS = new Set(['the', 'of', 'and', 'a', 'an', 'in', 'on', 'for', 'to', 'with', 'by', 'at', 'from', 'about', 'notes', 'note', 'pdf', 'material', 'materials', 'study', 'all', 'complete', 'full', 'my']);

function tokens(value, { keepStopWords = false } = {}) {
  const out = [];
  for (const raw of normalize(value).split(' ')) {
    if (!raw) continue;
    if (!keepStopWords && STOP_WORDS.has(raw)) continue;
    out.push(stem(raw));
  }
  return out;
}

// ── synonyms / abbreviations ────────────────────────────────────────────────
// Every phrase in a group means the same thing. Add your own groups here.
const SYNONYM_GROUPS = [
  ['dsa', 'data structures and algorithms', 'data structure and algorithms', 'data structures', 'data structure', 'ds'],
  ['dbms', 'database management system', 'database management systems', 'database systems', 'database', 'databases', 'db'],
  ['os', 'operating system', 'operating systems'],
  ['cn', 'computer networks', 'computer network', 'computer networking', 'networking'],
  ['maths', 'math', 'mathematics', 'engineering mathematics', 'engg maths'],
  ['oop', 'oops', 'object oriented programming', 'object oriented'],
  ['daa', 'design and analysis of algorithms', 'analysis of algorithms', 'ada', 'analysis and design of algorithms'],
  ['coa', 'computer organization and architecture', 'computer organisation and architecture', 'computer organization', 'computer architecture', 'co'],
  ['toc', 'theory of computation', 'automata theory', 'automata', 'flat', 'formal languages and automata theory'],
  ['cd', 'compiler design', 'compilers', 'compiler'],
  ['se', 'software engineering'],
  ['ai', 'artificial intelligence'],
  ['ml', 'machine learning'],
  ['dl', 'deep learning'],
  ['nlp', 'natural language processing'],
  ['cg', 'computer graphics'],
  ['iot', 'internet of things'],
  ['wt', 'web technology', 'web technologies', 'web programming', 'web development'],
  ['dm', 'discrete mathematics', 'discrete maths', 'discrete structures', 'dms'],
  ['ld', 'logic design', 'digital logic', 'digital electronics', 'dld', 'digital logic design'],
  ['ccn', 'cloud computing'],
  ['cns', 'cryptography and network security', 'network security', 'cryptography'],
  ['som', 'strength of materials', 'mechanics of materials'],
  ['fm', 'fluid mechanics'],
  ['bee', 'basic electrical engineering', 'basic electrical'],
  ['evs', 'environmental studies', 'environmental science'],
  ['physics', 'engineering physics', 'phy'],
  ['chemistry', 'engineering chemistry', 'chem'],
  ['cpp', 'c plus plus'],
  ['js', 'javascript'],
  ['py', 'python'],
];

// Words in a query that describe a category rather than a topic.
const CATEGORY_INTENTS = [
  { category: 'pyq', phrases: ['pyq', 'pyqs', 'previous year question paper', 'previous year questions', 'previous year paper', 'previous year', 'question paper', 'question papers', 'past paper', 'past papers', 'old paper', 'old papers'] },
  { category: 'solved_paper', phrases: ['solved paper', 'solved papers', 'solved question paper', 'solution', 'solutions', 'solved'] },
  { category: 'important_questions', phrases: ['important questions', 'important question', 'imp questions', 'imp question', 'imp q', 'important'] },
  { category: 'short_notes', phrases: ['short notes', 'short note', 'quick notes', 'revision notes', 'cheat sheet', 'summary'] },
  { category: 'full_notes', phrases: ['full notes', 'complete notes', 'detailed notes', 'handwritten notes', 'handwritten'] },
];

const BARE_STRUCTURE_WORDS = new Set(['unit', 'units', 'module', 'modules', 'chapter', 'chapters', 'sem', 'semester', 'lesson']);

const phraseTokens = (p) => tokens(p, { keepStopWords: true }).filter((t) => !['and', 'of', 'the'].includes(t));

// Pre-tokenised synonym phrases, longest first so "data structures and algorithms" beats "data structures".
const SYN_PHRASES = [];
SYNONYM_GROUPS.forEach((group, gi) => {
  group.forEach((phrase) => {
    const toks = phraseTokens(phrase);
    if (toks.length) SYN_PHRASES.push({ group: gi, toks });
  });
});
SYN_PHRASES.sort((a, b) => b.toks.length - a.toks.length);
const GROUP_ALTS = SYNONYM_GROUPS.map((group) => {
  const seen = new Set();
  return group.map(phraseTokens).filter((t) => t.length && !seen.has(t.join(' ')) && seen.add(t.join(' ')));
});

const INTENT_PHRASES = CATEGORY_INTENTS.flatMap((ci) =>
  ci.phrases.map((p) => ({ category: ci.category, toks: normalize(p).split(' ').filter(Boolean) }))
).sort((a, b) => b.toks.length - a.toks.length);

// ── typo tolerance ───────────────────────────────────────────────────────────

/** Damerau-Levenshtein distance with an early exit once it exceeds `max`. */
function editDistance(a, b, max = 2) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2 = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  let cur = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let rowMin = cur[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j++) prev2[j] = prev[j];
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

const allowedTypos = (len) => (len >= 7 ? 2 : len >= 4 ? 1 : 0);

/** Closest vocabulary words for a token the library has never seen ("algoritm" -> "algorithm"). */
function fuzzyCorrections(token, vocabulary, limit = 2) {
  const max = allowedTypos(token.length);
  if (!max || !vocabulary) return [];
  const found = [];
  for (const word of vocabulary) {
    if (Math.abs(word.length - token.length) > max || /\d/.test(word)) continue;
    const d = editDistance(token, word, max);
    if (d <= max) found.push({ word, d });
  }
  return found.sort((x, y) => x.d - y.d || x.word.length - y.word.length).slice(0, limit).map((f) => f.word);
}

// ── query parsing ────────────────────────────────────────────────────────────

/**
 * Turns a raw query into concepts. Each concept has alternatives (arrays of tokens);
 * a concept matches a field when every token of any one alternative is present.
 *
 * parseQuery("DSA unit 1 pyq") ->
 *   { concepts: [{ label: 'dsa', alts: [['dsa'], ['data','structure','algorithm'], ...] }],
 *     units: [1], semesters: [], categories: ['pyq'], ... }
 */
function parseQuery(raw, { vocabulary = null } = {}) {
  const norm = normalize(raw);
  let words = norm.split(' ').filter(Boolean);

  const units = [];
  const semesters = [];
  const years = [];
  words = words.filter((w) => {
    let m = /^unit(\d+)$/.exec(w);
    if (m) return units.push(+m[1]) && false;
    m = /^sem(\d+)$/.exec(w);
    if (m) return semesters.push(+m[1]) && false;
    if (/^(19|20)\d{2}$/.test(w)) return years.push(w) && false;
    return true;
  });

  // Category intent phrases ("pyq", "question papers") are removed from the topic words.
  const categories = new Set();
  for (let i = 0; i < words.length; i++) {
    for (const ip of INTENT_PHRASES) {
      if (words.slice(i, i + ip.toks.length).join(' ') === ip.toks.join(' ')) {
        categories.add(ip.category);
        words.splice(i, ip.toks.length);
        i -= 1;
        break;
      }
    }
  }

  // Bare "unit" / "module" / "sem" without a number add nothing ("DSA Unit" == "DSA").
  const toks = words.filter((w) => !STOP_WORDS.has(w) && !BARE_STRUCTURE_WORDS.has(w)).map(stem);

  // Greedy synonym-phrase matching over the remaining tokens.
  const concepts = [];
  for (let i = 0; i < toks.length; ) {
    const hit = SYN_PHRASES.find((sp) => sp.toks.every((t, k) => toks[i + k] === t));
    if (hit) {
      const original = toks.slice(i, i + hit.toks.length);
      const alts = [original, ...GROUP_ALTS[hit.group].filter((a) => a.join(' ') !== original.join(' '))];
      // (GROUP_ALTS is already de-duplicated: "data structures" and "data structure" stem to one alternative)
      concepts.push({ label: original.join(' '), alts, group: hit.group, synonymAltsFrom: 1, fuzzyAltsFrom: alts.length });
      i += hit.toks.length;
    } else {
      concepts.push({ label: toks[i], alts: [[toks[i]]], synonymAltsFrom: 1, fuzzyAltsFrom: 1 });
      i += 1;
    }
  }

  // Typo tolerance for single words the library has never seen.
  const corrections = [];
  if (vocabulary) {
    for (const c of concepts) {
      if (c.alts.length > 1 || c.alts[0].length !== 1) continue;
      const t = c.alts[0][0];
      if (t.length < 4 || /\d/.test(t) || vocabulary.has(t)) continue;
      const fixes = fuzzyCorrections(t, vocabulary);
      if (fixes.length) {
        // A corrected word may itself be an abbreviation with synonyms ("dbsm" -> "dbms").
        for (const f of fixes) {
          c.alts.push([f]);
          const syn = SYN_PHRASES.find((sp) => sp.toks.length === 1 && sp.toks[0] === f);
          if (syn) {
            GROUP_ALTS[syn.group].forEach((a) => c.alts.push(a));
            c.group = syn.group;
          }
        }
        c.fuzzyAltsFrom = 1;
        c.synonymAltsFrom = c.alts.length;
        corrections.push({ from: t, to: fixes[0] });
      }
    }
  }

  const fixMap = new Map(corrections.map((c) => [c.from, c.to]));
  const didYouMean = corrections.length
    ? collapseSpaces(norm.split(' ').map((w) => fixMap.get(stem(w)) || w).join(' ').replace(/\bunit(\d+)\b/g, 'unit $1').replace(/\bsem(\d+)\b/g, 'sem $1'))
    : null;

  return {
    raw: String(raw ?? ''),
    norm,
    phrase: toks.join(' '),
    concepts,
    units,
    semesters,
    years,
    categories: [...categories],
    corrections,
    didYouMean,
    isEmpty: !concepts.length && !units.length && !semesters.length && !categories.size && !years.length,
  };
}

const collapseSpaces = (s) => s.replace(/\s+/g, ' ').trim();

/** Every token that could match the query: used to pull candidates from the searchTokens index. */
function retrievalTerms(parsed) {
  const exact = new Set();
  const prefixes = new Set();
  for (const c of parsed.concepts) {
    for (const alt of c.alts) {
      for (const t of alt) {
        exact.add(t);
        if (t.length >= 3 && !/\d/.test(t)) prefixes.add(t);
      }
    }
  }
  parsed.units.forEach((u) => exact.add(`unit${u}`));
  parsed.semesters.forEach((s) => exact.add(`sem${s}`));
  return { exact: [...exact], prefixes: [...prefixes] };
}

// ── indexing ─────────────────────────────────────────────────────────────────

/** Builds the stored search fields for a resource (called from the model's pre-validate hook). */
function buildSearchFields(r) {
  const parts = [
    r.title,
    r.subjectName,
    r.subjectAcronym,
    r.subjectCode,
    r.course,
    r.university,
    r.unitName,
    r.unitNumber ? `unit ${r.unitNumber}` : '',
    r.semester ? `sem ${r.semester}` : '',
    (r.tags || []).join(' '),
    r.uploaderName,
    r.academicYear ? String(r.academicYear).replace('-', ' ') : '',
    CATEGORY_LABELS[r.category] || '',
    String(r.description || '').slice(0, 600),
  ];
  const text = normalize(parts.filter(Boolean).join(' | '));
  const set = new Set();
  for (const w of text.split(' ')) {
    if (!w || STOP_WORDS.has(w)) continue;
    set.add(stem(w));
    if (set.size >= 250) break;
  }
  return { searchText: text, searchTokens: [...set] };
}

// ── scoring ──────────────────────────────────────────────────────────────────

const tokenSet = (...values) => new Set(values.flatMap((v) => (Array.isArray(v) ? v : [v])).flatMap((v) => tokens(v)));

/** 1 = every token present exactly, 0.8 = present as prefixes ("struct" -> "structure"), 0 = no match. */
function altMatch(alt, set) {
  let quality = 1;
  for (const t of alt) {
    if (set.has(t)) continue;
    if (t.length >= 3 && !/\d/.test(t)) {
      let pref = false;
      for (const w of set) {
        if (w.length > t.length && w.startsWith(t)) {
          pref = true;
          break;
        }
      }
      if (pref) {
        quality = Math.min(quality, 0.8);
        continue;
      }
    }
    return 0;
  }
  return quality;
}

/** Best match of a concept against a set of field tokens, discounted for synonym / typo alternatives. */
function conceptMatch(concept, set) {
  let best = 0;
  concept.alts.forEach((alt, i) => {
    let m = altMatch(alt, set);
    if (!m) return;
    if (i >= concept.fuzzyAltsFrom && i < concept.synonymAltsFrom) m *= 0.6; // typo correction
    else if (i >= concept.synonymAltsFrom) m *= 0.8; // synonym / abbreviation
    if (m > best) best = m;
  });
  return best;
}

const FIELD_WEIGHTS = { title: 100, subject: 70, tags: 45, unit: 35, course: 25, uploader: 20, description: 15 };

/**
 * Scores one candidate (a lean resource with the denormalised fields). Returns 0 when it does not match.
 * `doc.score` (trust score 0-100) and verification only break ties between similar matches.
 */
function scoreResource(doc, parsed) {
  const fields = {
    title: tokenSet(doc.title),
    subject: tokenSet(doc.subjectName, doc.subjectAcronym, doc.subjectCode),
    tags: tokenSet(doc.tags || []),
    unit: tokenSet(doc.unitName),
    course: tokenSet(doc.course, doc.university),
    uploader: tokenSet(doc.uploaderName),
    description: tokenSet(String(doc.description || '').slice(0, 600)),
  };
  const normTitle = normalize(doc.title);
  let score = 0;
  let matched = 0;
  let inTitle = 0;

  for (const c of parsed.concepts) {
    let best = 0;
    for (const [field, weight] of Object.entries(FIELD_WEIGHTS)) {
      const m = conceptMatch(c, fields[field]);
      if (m) {
        best = Math.max(best, m * weight);
        if (field === 'title') inTitle += 1;
      }
    }
    if (best) {
      matched += 1;
      score += best;
    }
  }

  const n = parsed.concepts.length;
  if (n) {
    if (!matched) return 0;
    const coverage = matched / n;
    score *= 0.35 + 0.65 * coverage; // notes that match every term beat notes that match one
    if (coverage === 1) score += 120;
    if (inTitle === n) score += 150; // tier: every term appears in the title
  }

  // Tier: exact title / whole phrase in the title.
  const fullQuery = parsed.norm;
  if (fullQuery && normTitle === fullQuery) score += 1000;
  else if (fullQuery && fullQuery.length >= 3 && ` ${normTitle} `.includes(` ${fullQuery} `)) score += 450;
  else if (parsed.phrase && parsed.phrase.includes(' ') && tokens(doc.title).join(' ').includes(parsed.phrase)) score += 250;

  // Units are a strong hint, never a hard filter: "DSA Unit 1" filed under another unit still shows up.
  if (parsed.units.length) {
    const titleUnit = parsed.units.some((u) => fields.title.has(`unit${u}`));
    if (titleUnit || parsed.units.includes(doc.unitNumber)) score += 90;
    else if (doc.unitNumber) score -= 30;
    if (!n && !titleUnit && !parsed.units.includes(doc.unitNumber)) return 0;
  }
  if (parsed.semesters.length) {
    if (parsed.semesters.includes(doc.semester)) score += 40;
    else if (!n && !parsed.units.length) return 0;
  }
  if (parsed.categories.length) {
    if (parsed.categories.includes(doc.category)) score += 80;
    else if (!n && !parsed.units.length) return 0;
  }
  if (parsed.years.length && doc.academicYear && parsed.years.some((y) => String(doc.academicYear).includes(y))) score += 20;

  if (score <= 0) return 0;
  // Tie-breakers: trust score and senior verification.
  score += (doc.score || 0) * 0.25 + (doc.verificationStatus === 'verified' ? 12 : 0);
  return Math.round(score * 100) / 100;
}

module.exports = {
  normalize,
  stem,
  tokens,
  toNumber,
  parseQuery,
  retrievalTerms,
  buildSearchFields,
  scoreResource,
  editDistance,
  fuzzyCorrections,
  SYNONYM_GROUPS,
  STOP_WORDS,
};
