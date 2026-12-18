'use strict';
/**
 * Sample material manifest.
 *
 * Rules this file follows (brief §12):
 *  - One populated unit per subject in the primary scope. Every other unit stays
 *    empty and usable, which is the point: an empty unit is a valid destination,
 *    not a gap to be filled with filler.
 *  - The populated unit and the category VARY across subjects.
 *  - Hosted files are original educational material written for this data set.
 *    They are real, readable documents, not empty or placeholder PDFs.
 *  - Nothing here is presented as a genuine past examination paper. Where a
 *    Previous Year Questions entry exists it is an EXTERNAL LINK to where real
 *    papers are published, with no hosted file, because redistribution of those
 *    papers is not established.
 *  - Every entry records its source and licence position.
 */

const ORIGINAL = 'Original sample written for StudySphere V2';
const ORIGINAL_LICENCE = 'Written for this project. Free to use, adapt and replace with your own material.';

/**
 * `subject` matches a subject code, `unit` is a unit number, `file` is a name in
 * seeds/assets. An entry with `externalUrl` instead of `file` is stored as a
 * link only.
 */
const SAMPLE_MATERIALS = [
  {
    subject: 'IS233AI', unit: 4, category: 'notes',
    title: 'Trees and Balanced Search Trees',
    description: 'Binary search tree operations, why unbalanced trees degenerate on sorted input, AVL rotations with a worked example, and a comparison of BST, AVL, red-black and B-trees.',
    tags: ['trees', 'avl', 'bst', 'rotations'],
    file: 'dsa-unit4-trees-notes.pdf',
    source: ORIGINAL, licence: ORIGINAL_LICENCE,
    decision: 'verify', decisionComment: 'Accurate, well organised and covers the unit properly. Rotations are explained with a worked example.',
  },
  {
    subject: 'CS235AI', unit: 3, category: 'short_notes',
    title: 'Memory Management and Virtual Memory',
    description: 'Condensed revision notes: paging and the TLB, demand paging and effective access time, the page replacement algorithms with a comparison table, Belady\'s anomaly and thrashing.',
    tags: ['paging', 'virtual memory', 'page replacement', 'thrashing'],
    file: 'os-unit3-memory-short-notes.pdf',
    source: ORIGINAL, licence: ORIGINAL_LICENCE,
    decision: 'verify', decisionComment: 'Concise and correct. The effective access time formula and Belady example are right, and it suits last-minute revision.',
  },
  {
    subject: 'CS234AI', unit: 2, category: 'solved_questions',
    title: 'Combinational Logic — Worked Solutions',
    description: 'Five original exercises with full solutions: K-map simplification, full adder design and gate delay, multiplexer implementation, NAND-only conversion, and removing a static-1 hazard with a consensus term.',
    tags: ['kmap', 'adder', 'multiplexer', 'hazards'],
    file: 'adld-unit2-solved-questions.pdf',
    source: ORIGINAL, licence: ORIGINAL_LICENCE,
    decision: 'verify', decisionComment: 'Solutions are complete and the working is shown at each step. The hazard question is a useful addition.',
  },
  {
    subject: 'CY245AT', unit: 2, category: 'short_notes',
    title: 'The Data Link Layer — Short Notes',
    description: 'Framing methods, error detection schemes compared, CRC worked through, stop-and-wait against Go-Back-N and selective repeat, and medium access from ALOHA to CSMA/CA.',
    tags: ['framing', 'crc', 'arq', 'csma'],
    file: 'cn-unit2-datalink-short-notes.pdf',
    source: ORIGINAL, licence: ORIGINAL_LICENCE,
    decision: 'verify', decisionComment: 'Good coverage of the unit in a compact form. The sequence-space constraint for selective repeat is correctly stated.',
  },
  {
    subject: 'CD343AI', unit: 3, category: 'notes',
    title: 'Greedy Method and Dynamic Programming',
    description: 'When a greedy choice is provably correct, why 0/1 knapsack breaks it with a concrete counterexample, Kruskal against Prim, and the knapsack recurrence with a note on pseudo-polynomial time.',
    tags: ['greedy', 'dynamic programming', 'knapsack', 'mst'],
    file: 'daa-unit3-greedy-notes.pdf',
    source: ORIGINAL, licence: ORIGINAL_LICENCE,
    // Deliberately left pending, so the senior queue is not empty after seeding.
    decision: null,
  },
  {
    subject: 'CS236AT', unit: 1, category: 'notes',
    title: 'Qubits, Superposition and Measurement',
    description: 'Amplitudes against probabilities, destructive measurement, the single-qubit gates, why every gate is unitary, entanglement via a Bell state, and what quantum speed-up actually is.',
    tags: ['qubit', 'superposition', 'entanglement', 'gates'],
    file: 'qce-unit1-qubits-notes.pdf',
    source: ORIGINAL, licence: ORIGINAL_LICENCE,
    decision: 'verify', decisionComment: 'Correct on the point students most often get wrong: interference, not parallel evaluation, is where the speed-up comes from.',
  },
  {
    subject: '22PLC15A', unit: 1, category: 'solved_questions',
    title: 'Python Fundamentals — Worked Solutions',
    description: 'Five exercises with solutions covering the mutable default argument trap, identity against equality, second largest element, shallow versus deep copy, and word frequency counting.',
    tags: ['python', 'mutable defaults', 'copy', 'collections'],
    file: 'python-unit1-solved-questions.pdf',
    source: ORIGINAL, licence: ORIGINAL_LICENCE,
    // Shows the "changes requested" state in My Uploads and in the senior history.
    decision: 'request_changes',
    decisionComment: 'Solid solutions, but Q3 should state the behaviour for an empty list explicitly and Q5 needs a line on why the apostrophe is kept in the character class.',
  },
  {
    subject: 'HS248AT', unit: 1, category: 'notes',
    title: 'Value Education and the Basic Human Aspiration',
    description: 'Why value education sits in an engineering degree, the basic human aspiration, self-exploration as the stated method, needs of the self against needs of the body, and harmony at four levels.',
    tags: ['value education', 'self exploration', 'harmony'],
    file: 'uhv-unit1-notes.pdf',
    source: ORIGINAL, licence: ORIGINAL_LICENCE,
    decision: 'verify', decisionComment: 'Faithful to the course framing and keeps the distinction between self-exploration and moral instruction, which matters here.',
  },

  /* ── External links. No hosted file: these point at where real material is
   *    published, because redistribution is not established. Previous Year
   *    Questions appear ONLY in this form, never as generated content. ── */
  {
    subject: 'IS233AI', unit: 1, category: 'previous_year_questions',
    title: 'Past question papers — where to find them',
    description: 'RVCE Utility publishes previous-year question papers contributed by students. This entry links to the project rather than copying the papers, because permission to redistribute them has not been established.',
    tags: ['question papers', 'external'],
    externalUrl: 'https://rvce-utility.vercel.app/',
    provider: 'RVCE Utility',
    externalNote: 'External resource. Not hosted by StudySphere and not redistributed here.',
    source: 'RVCE Utility project', licence: 'Not redistributed. Link only.',
    decision: null,
  },
  {
    subject: 'CS235AI', unit: 1, category: 'previous_year_questions',
    title: 'Past question papers — where to find them',
    description: 'Link to the RVCE Utility project, where previous-year papers for this subject are collected. Not copied here.',
    tags: ['question papers', 'external'],
    externalUrl: 'https://rvce-utility.vercel.app/',
    provider: 'RVCE Utility',
    externalNote: 'External resource. Not hosted by StudySphere and not redistributed here.',
    source: 'RVCE Utility project', licence: 'Not redistributed. Link only.',
    decision: null,
  },
];

/** Demo accounts. Clearly identifiable; never presented as real students. */
const DEMO_USERS = [
  { key: 'uploader1', name: 'Demo Student (Contributor)', email: 'demo.student@studysphere.local', role: 'student',
    preferences: { groupCode: 'CS', yearOfStudy: 2, semester: 3 } },
  { key: 'uploader2', name: 'Demo Student (Second Contributor)', email: 'demo.student2@studysphere.local', role: 'student',
    preferences: { groupCode: 'CS', yearOfStudy: 2, semester: 4 } },
  { key: 'senior', name: 'Demo Senior Verifier', email: 'demo.senior@studysphere.local', role: 'senior',
    department: 'Computer Science and Engineering', designation: 'Senior Verifier (demonstration account)' },
];

/** Which demo account uploads which entry, so the senior never reviews their own work. */
const UPLOADER_ROTATION = ['uploader1', 'uploader2'];

module.exports = { SAMPLE_MATERIALS, DEMO_USERS, UPLOADER_ROTATION, ORIGINAL, ORIGINAL_LICENCE };
