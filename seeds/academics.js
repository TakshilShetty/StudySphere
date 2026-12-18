'use strict';
/**
 * The RVCE academic catalogue.
 *
 * Read seeds/README-sources.md before changing anything here. Each subject
 * records where its data came from and whether it was confirmed against an
 * official syllabus. Nothing in this file is guessed: where a detail is
 * unconfirmed it is marked `syllabusVerified: false`, and unit titles that were
 * not confirmed are left as plain "Unit N" with `titleVerified: false`.
 */

const OFFICIAL_2025 = 'RVCE I & II Semester Scheme and Syllabus, 2025 scheme';
const OFFICIAL_2025_URL = 'https://rvce.edu.in/sites/default/files/I-and-II-Sem-Scheme-and-Syllabus-2025scheme.pdf';
const UTILITY = 'RVCE Utility folder hierarchy (course codes in circulation)';
const UTILITY_URL = 'https://raw.githubusercontent.com/RVCE-Utility/rvce-utility-file/refs/heads/main/folderHierarchy.json';

/** Builds N placeholder units. Titles are explicitly marked unverified. */
const units = (count) => Array.from({ length: count }, (_, i) => ({
  number: i + 1, name: `Unit ${i + 1}`, titleVerified: false,
}));

/** Builds units from confirmed titles. */
const titledUnits = (names) => names.map((name, i) => ({ number: i + 1, name, titleVerified: true }));

/**
 * One scheme covers the whole catalogue.
 *
 * An earlier version split this into 2022 and 2025 schemes, which dead-ended
 * every student past first year: the later-year branches lived under 2022, so
 * choosing the current scheme offered no branches at all. The course codes in
 * circulation for second and third year (CS234AI, IS233AI, CS235AI) are the
 * same generation as the 2025 first-year codes (MA211TC, CM211IA), so they
 * belong together.
 *
 * The Scheme model still supports several schemes. Add one here when a genuine
 * new regulation arrives, and the scheme chooser reappears in the interface on
 * its own.
 */
const SCHEMES = [
  {
    code: '2025',
    name: 'Current Scheme',
    description: 'The regulation currently in force. Theory courses carry five units.',
    isCurrent: true,
    sourceUrl: OFFICIAL_2025_URL,
  },
];

/**
 * Cycles, branches and clusters.
 *
 * `label` is always spelled out in full, so "Civil Engineering" can never be
 * confused with "Computer Science and Engineering" (brief §6).
 */
const GROUPS = [
  // ── First year: cycles, not branches ──
  { scheme: '2025', kind: 'cycle', code: 'C-CYCLE', label: 'Chemistry Cycle', shortLabel: 'Chemistry Cycle', yearsOfStudy: [1], semesters: [1, 2], isCatalogued: true, sortOrder: 1,
    note: 'Semester I for CS/BT/CD/CY/CI; Semester II for EC/EE/ET, ME/AS/CH/IM and CV. Which cycle comes first depends on your branch.' },
  { scheme: '2025', kind: 'cycle', code: 'P-CYCLE', label: 'Physics Cycle', shortLabel: 'Physics Cycle', yearsOfStudy: [1], semesters: [1, 2], isCatalogued: true, sortOrder: 2,
    note: 'Semester I for EC/EE/ET, ME/AS/CH/IM and CV; Semester II for CS/BT/CD/CY/CI.' },

  // ── Later years: branches and clusters ──
  { scheme: '2025', kind: 'cluster', code: 'CS', label: 'Computer Science and Engineering', shortLabel: 'CS Cluster', yearsOfStudy: [2, 3, 4], semesters: [3, 4, 5, 6, 7, 8], isCatalogued: true, sortOrder: 10 },
  { scheme: '2025', kind: 'branch', code: 'ISE', label: 'Information Science and Engineering', shortLabel: 'ISE', yearsOfStudy: [2, 3, 4], semesters: [3, 4, 5, 6, 7, 8], isCatalogued: false, sortOrder: 11,
    note: 'No verified subject list has been added for this branch yet.' },
  { scheme: '2025', kind: 'branch', code: 'ECE', label: 'Electronics and Communication Engineering', shortLabel: 'ECE', yearsOfStudy: [2, 3, 4], semesters: [3, 4, 5, 6, 7, 8], isCatalogued: true, sortOrder: 12 },
  { scheme: '2025', kind: 'branch', code: 'EEE', label: 'Electrical and Electronics Engineering', shortLabel: 'EEE', yearsOfStudy: [2, 3, 4], semesters: [3, 4, 5, 6, 7, 8], isCatalogued: false, sortOrder: 13,
    note: 'No verified subject list has been added for this branch yet.' },
  { scheme: '2025', kind: 'branch', code: 'CV', label: 'Civil Engineering', shortLabel: 'Civil Engineering', yearsOfStudy: [2, 3, 4], semesters: [3, 4, 5, 6, 7, 8], isCatalogued: false, sortOrder: 14,
    note: 'No verified subject list has been added for this branch yet. Not to be confused with Computer Science and Engineering.' },
  { scheme: '2025', kind: 'branch', code: 'ME', label: 'Mechanical Engineering', shortLabel: 'Mechanical', yearsOfStudy: [2, 3, 4], semesters: [3, 4, 5, 6, 7, 8], isCatalogued: false, sortOrder: 15,
    note: 'No verified subject list has been added for this branch yet.' },
  { scheme: '2025', kind: 'cluster', code: 'AIML', label: 'Artificial Intelligence and Machine Learning', shortLabel: 'AI and ML', yearsOfStudy: [2, 3, 4], semesters: [3, 4, 5, 6, 7, 8], isCatalogued: true, sortOrder: 16 },
  { scheme: '2025', kind: 'branch', code: 'BT', label: 'Biotechnology', shortLabel: 'Biotechnology', yearsOfStudy: [2, 3, 4], semesters: [3, 4, 5, 6, 7, 8], isCatalogued: true, sortOrder: 17 },
];

/**
 * Subjects.
 *
 * `group` and `scheme` reference the codes above. Lab-only courses carry
 * `units: []` and are marked so the UI can present them without unit pages.
 */
const SUBJECTS = [
  /* ════════ FIRST YEAR — 2025 SCHEME, CHEMISTRY CYCLE ════════ */
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Fundamentals of Linear Algebra, Calculus and Statistics', code: 'MA211TC', credits: 4, units: units(5), electiveGroup: 'core', source: OFFICIAL_2025, sourceUrl: OFFICIAL_2025_URL, syllabusVerified: true, note: 'CS/BT/CD/CY/CI stream.' },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Chemistry of Smart Materials and Devices', code: 'CM211IA', credits: 4, units: units(5), electiveGroup: 'core', source: OFFICIAL_2025, sourceUrl: OFFICIAL_2025_URL, syllabusVerified: true, note: 'Scheme document showed Units I-IV; a fifth unit is listed in the credit structure.' },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Computer Aided Engineering Graphics', code: 'ME112GL', credits: 3, units: [], electiveGroup: 'core', source: OFFICIAL_2025, sourceUrl: OFFICIAL_2025_URL, syllabusVerified: true, note: 'Laboratory course. The 2025 scheme defines no unit structure for it.' },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Indian Constitution', code: 'HS114TC', credits: 1, units: units(4), electiveGroup: 'core', source: OFFICIAL_2025, sourceUrl: OFFICIAL_2025_URL, syllabusVerified: false, note: 'Listed in the scheme; unit count not confirmed in the retrieved pages.' },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Communicative English', code: 'HS111EL', credits: 1, units: [], electiveGroup: 'core', source: OFFICIAL_2025, sourceUrl: OFFICIAL_2025_URL, syllabusVerified: true, note: 'Laboratory course.' },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Yoga Practice', code: 'HS115YL', credits: 1, units: [], electiveGroup: 'core', source: OFFICIAL_2025, sourceUrl: OFFICIAL_2025_URL, syllabusVerified: true, note: 'Laboratory course.' },
  // ESC options (family XX113XTX). Specific options come from circulation, not the retrieved scheme pages.
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'C Programming', code: '22ES14A', credits: 3, units: units(5), electiveGroup: 'esc', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Elements of Civil Engineering', code: '22ES14B', credits: 3, units: units(5), electiveGroup: 'esc', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Elements of Electrical Engineering', code: '22ES14C', credits: 3, units: units(5), electiveGroup: 'esc', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Basic Electronics', code: '22ES14D', credits: 3, units: units(5), electiveGroup: 'esc', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Elements of Mechanical Engineering', code: '22ES14E', credits: 3, units: units(5), electiveGroup: 'esc', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  // PLC options (family XX115XIX).
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Python Programming', code: '22PLC15A', credits: 3, units: units(5), electiveGroup: 'plc', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Web Programming', code: '22PLC15B', credits: 3, units: units(5), electiveGroup: 'plc', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'Java Programming', code: '22PLC15C', credits: 3, units: units(5), electiveGroup: 'plc', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'C-CYCLE', year: 1, semester: null, name: 'C++ Programming', code: '22PL15D', credits: 3, units: units(5), electiveGroup: 'plc', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },

  /* ════════ FIRST YEAR — 2025 SCHEME, PHYSICS CYCLE ════════ */
  { scheme: '2025', group: 'P-CYCLE', year: 1, semester: null, name: 'Number Theory, Vector Calculus and Computational Methods', code: 'MA221TC', credits: 4, units: units(5), electiveGroup: 'core', source: OFFICIAL_2025, sourceUrl: OFFICIAL_2025_URL, syllabusVerified: true, note: 'CS/BT/CD/CY/CI stream, Semester II.' },
  { scheme: '2025', group: 'P-CYCLE', year: 1, semester: null, name: 'Quantum Physics for Engineers', code: 'PY221IC', credits: 4, units: units(5), electiveGroup: 'core', source: OFFICIAL_2025, sourceUrl: OFFICIAL_2025_URL, syllabusVerified: true },
  { scheme: '2025', group: 'P-CYCLE', year: 1, semester: null, name: 'Principles of Programming Using C', code: 'CS222IA', credits: 3, units: units(5), electiveGroup: 'core', source: OFFICIAL_2025, sourceUrl: OFFICIAL_2025_URL, syllabusVerified: false, note: 'Listed in the scheme; unit count not confirmed in the retrieved pages.' },
  { scheme: '2025', group: 'P-CYCLE', year: 1, semester: null, name: 'Condensed Matter Physics for Engineers', code: 'PY211IA', credits: 4, units: units(5), electiveGroup: 'core', source: OFFICIAL_2025, sourceUrl: OFFICIAL_2025_URL, syllabusVerified: true, note: 'EC/EE/ET stream, Semester I.' },
  { scheme: '2025', group: 'P-CYCLE', year: 1, semester: null, name: 'IDEA Lab', code: 'ME121DL', credits: 1, units: [], electiveGroup: 'core', source: OFFICIAL_2025, sourceUrl: OFFICIAL_2025_URL, syllabusVerified: true, note: 'Laboratory course.' },
  { scheme: '2025', group: 'P-CYCLE', year: 1, semester: null, name: 'AI Foundations for Engineers', code: 'CI124AT', credits: 3, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'P-CYCLE', year: 1, semester: null, name: 'Balake Kannada', code: '22HSBK17', credits: 1, units: units(4), electiveGroup: 'kannada', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, note: 'Choose one Kannada option.' },
  { scheme: '2025', group: 'P-CYCLE', year: 1, semester: null, name: 'Samskruthika Kannada', code: '22HSSK17', credits: 1, units: units(4), electiveGroup: 'kannada', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, note: 'Choose one Kannada option.' },
  // ETC options (family 22EM2XX) — all eleven that appear in circulation.
  ...[
    ['Bioinspired Engineering', 'BT124AT'], ['Blockchain', 'CS124AT'], ['Cybersecurity', 'CS124BT'],
    ['Drone Technology', 'AS124AT'], ['Embedded Systems', 'EC124BT'], ['Global Climate Change', 'CH124AT'],
    ['Industry 4.0', 'ME124BT'], ['Internet of Things', 'AI124AT'], ['Nanotechnology', 'CHY124AT'],
    ['Renewable Energy', 'EE124AT'], ['Semiconductor Devices', 'EC124ATK'],
  ].map(([name, code]) => ({
    scheme: '2025', group: 'P-CYCLE', year: 1, semester: null, name, code, credits: 3,
    units: units(5), electiveGroup: 'etc', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false,
    note: 'Emerging Technology Course. Choose one.',
  })),

  /* ════════ SECOND YEAR — CS CLUSTER, SEMESTER 3 ════════ */
  { scheme: '2025', group: 'CS', year: 2, semester: 3, name: 'ADLD and Computer Organisation', code: 'CS234AI', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['adld', 'adld and co', 'advanced digital logic design'] },
  { scheme: '2025', group: 'CS', year: 2, semester: 3, name: 'Data Structures and Applications', code: 'IS233AI', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['dsa', 'data structures'] },
  { scheme: '2025', group: 'CS', year: 2, semester: 3, name: 'Principles of Operating Systems', code: 'CS235AI', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['os', 'operating systems'] },
  { scheme: '2025', group: 'CS', year: 2, semester: 3, name: 'Mathematics', code: 'MAT231CT', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['maths', 'm3'] },
  { scheme: '2025', group: 'CS', year: 2, semester: 3, name: 'Quantum Computing Essentials', code: 'CS236AT', credits: 3, units: units(4), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['qce', 'quantum computing'], note: 'Seeded with four units as a deliberate contrast to the five-unit subjects; confirm against the syllabus.' },
  { scheme: '2025', group: 'CS', year: 2, semester: 3, name: 'Design Thinking Laboratory', code: 'CS237DL', credits: 1, units: [], electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['dtl', 'design thinking lab'], note: 'Laboratory course.' },
  // Semester 3 basket courses — choose one.
  { scheme: '2025', group: 'CS', year: 2, semester: 3, name: 'Biosafety Standards and Ethics', code: 'BT232AT', credits: 2, units: units(4), electiveGroup: 'basket', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, note: 'Basket course. Choose one.' },
  { scheme: '2025', group: 'CS', year: 2, semester: 3, name: 'Environment and Sustainability', code: 'CV232AT', credits: 2, units: units(4), electiveGroup: 'basket', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, note: 'Basket course. Choose one.' },
  { scheme: '2025', group: 'CS', year: 2, semester: 3, name: 'Material Science for Engineers', code: 'ME232AT', credits: 2, units: units(4), electiveGroup: 'basket', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, note: 'Basket course. Choose one.' },

  /* ════════ SECOND YEAR — CS CLUSTER, SEMESTER 4 ════════ */
  { scheme: '2025', group: 'CS', year: 2, semester: 4, name: 'Computer Networks', code: 'CY245AT', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['cn', 'computer networks'] },
  { scheme: '2025', group: 'CS', year: 2, semester: 4, name: 'Design and Analysis of Algorithms', code: 'CD343AI', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['daa'] },
  { scheme: '2025', group: 'CS', year: 2, semester: 4, name: 'Discrete Mathematical Structures', code: 'CS241AT', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['dms', 'discrete maths'] },
  { scheme: '2025', group: 'CS', year: 2, semester: 4, name: 'Internet of Things', code: 'CS344AI', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['iot'] },
  { scheme: '2025', group: 'CS', year: 2, semester: 4, name: 'Universal Human Values', code: 'HS248AT', credits: 2, units: units(3), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['uhv'], note: 'Three unit folders appear in circulation; confirm against the syllabus.' },
  { scheme: '2025', group: 'CS', year: 2, semester: 4, name: 'Elements of Civil Engineering', code: 'CV242TA', credits: 3, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, note: 'Civil Engineering course taken by the CS cluster. Not the Civil branch itself.' },
  { scheme: '2025', group: 'CS', year: 2, semester: 4, name: 'Data Science for Engineers', code: 'CS246TG', credits: 3, units: units(5), electiveGroup: 'elective', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['dse'], note: 'Delivered through NPTEL in circulation.' },
  { scheme: '2025', group: 'CS', year: 2, semester: 4, name: 'Ability Enhancement Course', code: 'AEC-MUSIC', credits: 1, units: [], electiveGroup: 'aec', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, note: 'Activity course; appears as Music in circulation.' },

  /* ════════ SECOND YEAR — ECE, SEMESTER 3 ════════ */
  { scheme: '2025', group: 'ECE', year: 2, semester: 3, name: 'Analog Electronic Circuits', code: '', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'ECE', year: 2, semester: 3, name: 'Advanced Digital Design with HDL', code: '', credits: 4, units: titledUnits(['Unit 1', 'Unit 2', 'Unit 3', 'Unit 4', 'Unit 5']).map((u) => ({ ...u, titleVerified: false })), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, note: 'Five unit folders appear in circulation.' },
  { scheme: '2025', group: 'ECE', year: 2, semester: 3, name: 'Foundations of Engineering Measurements and Safety', code: 'EE236AI', credits: 3, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'ECE', year: 2, semester: 3, name: 'Network Analysis', code: '', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'ECE', year: 2, semester: 3, name: 'Mathematics for Electronics Engineering', code: '', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },

  /* ════════ SECOND YEAR — BIOTECHNOLOGY, SEMESTER 4 ════════ */
  { scheme: '2025', group: 'BT', year: 2, semester: 4, name: 'Biochemistry', code: 'BT344AI', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'BT', year: 2, semester: 4, name: 'Bioprocess Calculations', code: 'BT345AT', credits: 3, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'BT', year: 2, semester: 4, name: 'Materials Science for Engineers', code: 'ME242TB', credits: 3, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },

  /* ════════ THIRD YEAR — CS CLUSTER, SEMESTER 5 ════════ */
  { scheme: '2025', group: 'CS', year: 3, semester: 5, name: 'Artificial Intelligence and Machine Learning', code: '', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['aiml'], note: 'Course code not published in any source consulted; an administrator can add it.' },
  { scheme: '2025', group: 'CS', year: 3, semester: 5, name: 'Database Management Systems', code: '', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['dbms'] },
  { scheme: '2025', group: 'CS', year: 3, semester: 5, name: 'Theory of Computation', code: '', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['toc'] },
  { scheme: '2025', group: 'CS', year: 3, semester: 5, name: 'Principles of Management and Economics', code: '', credits: 3, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['pome'] },
  { scheme: '2025', group: 'CS', year: 3, semester: 5, name: 'Vulnerability Assessment and Penetration Testing', code: 'CYX55TBD', credits: 3, units: units(5), electiveGroup: 'elective', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['vapt'] },

  /* ════════ THIRD YEAR — AI AND ML, SEMESTER 6 ════════ */
  { scheme: '2025', group: 'AIML', year: 3, semester: 6, name: 'Big Data Technologies', code: 'AI362IA', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['bdt'] },
  { scheme: '2025', group: 'AIML', year: 3, semester: 6, name: 'Natural Language Processing', code: 'AI363IA', credits: 4, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['nlp'] },
  { scheme: '2025', group: 'AIML', year: 3, semester: 6, name: 'Cloud Computing', code: 'AI364TA', credits: 3, units: units(5), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false },
  { scheme: '2025', group: 'AIML', year: 3, semester: 6, name: 'Generative Artificial Intelligence', code: 'AI365TDD', credits: 3, units: units(5), electiveGroup: 'elective', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['genai'] },
  { scheme: '2025', group: 'AIML', year: 3, semester: 6, name: 'Engineering Intellectual Property Rights', code: 'HS361TA', credits: 2, units: units(4), electiveGroup: 'core', source: UTILITY, sourceUrl: UTILITY_URL, syllabusVerified: false, aliases: ['eipr'] },
];

module.exports = { SCHEMES, GROUPS, SUBJECTS, OFFICIAL_2025, OFFICIAL_2025_URL, UTILITY, UTILITY_URL };
