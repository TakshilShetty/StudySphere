# Sample data: coverage, sources, rights and gaps

Two separate things ship with this project:

1. **The academic catalogue** (`npm run seed:academics`) — schemes, branches,
   subjects and units. Part of normal setup.
2. **Demonstration materials** (`npm run seed:materials`) — optional, clearly
   labelled, and separate from production setup.

---

## 1. The academic catalogue

### Sources

| Source | Used for | Verified? |
| --- | --- | --- |
| RVCE I & II Semester Scheme and Syllabus, 2025 scheme (`rvce.edu.in`) | First-year subject names, course codes, credits, unit counts, cycle-to-branch mapping | **Yes** — retrieved and read during the build |
| RVCE Utility folder hierarchy (`RVCE-Utility/rvce-utility-file`, `folderHierarchy.json`) | Which subjects and course codes are actually in circulation for first year, 3rd/4th semester CSE and part of third year | **Yes** — retrieved during the build |
| RVCE Utility web app (`rvce-utility.vercel.app/resources`) | Intended cross-check of material listings | **No** — the page returned a client error when fetched; the JSON hierarchy above was used instead |

### What the official scheme establishes

- **Theory subjects carry five units.** Laboratory-only courses (Computer Aided
  Engineering Graphics, IDEA Lab, Yoga, Communicative English) have no unit
  structure in the scheme document, and are seeded with zero units.
- **Chemistry is not universally first.** In the 2025 scheme the Physics cycle
  is Semester I for EC/EE/ET, ME/AS/CH/IM and CV, and Semester II for
  CS/BT/CD/CY/CI; Chemistry is the reverse. The catalogue therefore never
  assumes an order, and both cycle records carry a note explaining it.
- **ESC and PLC are course families** (`XX113XTX`, `XX115XIX`). The specific
  options were not enumerated in the retrieved pages, so the options seeded come
  from the Utility hierarchy's 2022-scheme codes and are marked unverified.

### Coverage

| Scope | Subjects | Catalogued |
| --- | --- | --- |
| First year, Chemistry Cycle (2025) | 15 incl. 5 ESC + 4 PLC options | Yes |
| First year, Physics Cycle (2025) | 19 incl. 11 ETC + 2 Kannada options | Yes |
| Second year, CS Cluster, Semester 3 | 9 incl. 3 basket courses | Yes |
| Second year, CS Cluster, Semester 4 | 8 | Yes |
| Second year, ECE, Semester 3 | 5 | Yes |
| Second year, Biotechnology, Semester 4 | 3 | Yes |
| Third year, CS Cluster, Semester 5 | 5 | Partial |
| Third year, AI and ML, Semester 6 | 5 | Partial |
| **Fourth year, any branch** | **0** | **No** |
| ISE, EEE, Civil, Mechanical, any year | **0** | **No** |

69 subjects in total: 54 with five units, 8 with four, 1 with three, 6 with
none (laboratory and activity courses). Both four-unit and five-unit subjects
are present deliberately, so the "do not infer unit count from uploads"
behaviour is visible.

### What is deliberately absent

**Unit titles.** The scheme document gave unit *counts* but not titles for most
subjects. Units are seeded as "Unit 1" … "Unit 5" with `titleVerified: false`.
The subject page marks them "title unconfirmed", and an administrator fills in
the real titles at **Admin → Catalogue**; saving marks them confirmed.

**Fourth year.** The Utility hierarchy contains no fourth-year data at all, and
no official fourth-year syllabus was retrieved. Fourth-year branches exist so
the selection path works, but carry `isCatalogued: false` and return an explicit
"no verified subject list has been added for this branch yet" message. **No
curriculum was invented to fill the gap.**

**Several branches.** ISE, EEE, Civil and Mechanical appear in the branch list
with the same flag and the same explicit message. Civil Engineering is spelled
out in full everywhere, so it can never be confused with Computer Science.

### Two schemes, kept separate

`2022` and `2025` are separate `Scheme` documents. A 2022 subject (`22MA11C
Maths`) and its 2025 counterpart (`MA211TC Fundamentals of Linear Algebra,
Calculus and Statistics`) are different records with different codes and are
never merged. A test asserts that no course code appears under both.

### Auditing it yourself

Every subject carries `source`, `sourceUrl` and `syllabusVerified`, visible in
the admin catalogue and in the API. Nine subjects are confirmed against the
official 2025 scheme; the rest are marked unverified, meaning the name and code
are in circulation but were not confirmed against an official document.

```javascript
// Subjects not yet confirmed against an official syllabus
db.subjects.find({ syllabusVerified: false }, { name: 1, code: 1, source: 1 })

// Units still carrying a placeholder title
db.subjects.aggregate([
  { $unwind: '$units' },
  { $match: { 'units.titleVerified': false } },
  { $group: { _id: '$name', units: { $sum: 1 } } }
])
```

---

## 2. Demonstration materials

`npm run seed:materials`. Optional, and separate from production setup.

### What is seeded

Ten entries: **eight hosted files** and **two external links**.

| Subject | Unit | Category | Outcome | Form |
| --- | --- | --- | --- | --- |
| Data Structures and Applications | 4 | Notes | Verified | hosted |
| Principles of Operating Systems | 3 | Short Notes | Verified | hosted |
| ADLD and Computer Organisation | 2 | Solved Questions | Verified | hosted |
| Computer Networks | 2 | Short Notes | Verified | hosted |
| Design and Analysis of Algorithms | 3 | Notes | **Left pending** | hosted |
| Quantum Computing Essentials | 1 | Notes | Verified | hosted |
| Python Programming | 1 | Solved Questions | **Changes requested** | hosted |
| Universal Human Values | 1 | Notes | Verified | hosted |
| Data Structures and Applications | 1 | Previous Year Questions | Pending | **external link** |
| Principles of Operating Systems | 1 | Previous Year Questions | Pending | **external link** |

One populated unit per subject in the primary scope; the populated unit and the
category vary across subjects (units 1, 2, 3 and 4 all appear). Every other unit
is left empty, because an empty unit is a valid destination, not a gap.

One entry is left pending and one has changes requested, so the senior queue
and the "needs your attention" path are not empty after seeding.

### Where the hosted files come from

**They are original study material written for this project.** They are real,
readable, multi-page PDFs on the actual topics — AVL rotations with a worked
example, page replacement with Belady's anomaly, K-map simplification with
solutions, the data link layer, greedy versus dynamic programming, qubits and
measurement, Python's mutable-default trap, the UHV framework.

They are **not** reproductions of any RVCE handout, textbook or examination
paper. Each one carries a provenance note on its final page, and each record
carries `sourceLabel: "Original sample written for StudySphere V2"`,
`licenceNote` and `isSample: true`.

They exist so the platform can be demonstrated with genuine readable content
rather than blank placeholders. Replace them with real material whenever you
have it.

### Why Previous Year Questions are links only

**Generated practice questions are never presented as genuine past papers.**
That would be a lie to every student who downloads one.

Real question papers exist in the RVCE Utility collection, but permission to
redistribute them is not established. So those two entries are stored as
external links with no hosted file, marked "External resource. Not hosted by
StudySphere and not redistributed here."

If you obtain papers you are permitted to host, upload them normally through
the platform.

### Rights and licensing

| Item | Status |
| --- | --- |
| The eight sample PDFs | Written for this project. Free to use, adapt, replace. |
| The two external links | Not redistributed. Links only. |
| Course names, codes, unit counts | Factual academic reference data. |
| Third-party personal data | **None.** No real student or staff names, no contact details, no uploaded personal content. |

### Demonstration accounts

| Account | Role |
| --- | --- |
| `demo.student@studysphere.local` | student (uploads the samples) |
| `demo.student2@studysphere.local` | student (second uploader) |
| `demo.senior@studysphere.local` | Senior Verifier (makes the decisions) |

Every account is named "Demo …" so it is never mistaken for a real person.

**Each gets a randomly generated password that is never printed or stored
anywhere.** They exist to demonstrate the workflow, not to be signed into. For
an account you will actually use, run `npm run create:senior`.

### No approval is ever manufactured

This is the part that matters most.

Every demonstration badge is produced by the **demo senior account** calling
`utils/verification.applyDecision` — **the same function the senior portal
calls**. The seed never writes a verification field directly.

That means every seeded badge:

- has a real `VerificationRecord` behind it,
- was issued by a real senior account,
- is attached to the revision that was approved,
- and was issued by someone who is **not** the uploader, because uploads
  rotate between two demo students while the senior does the reviewing, so
  self-review is impossible by construction.

A test asserts that seeding the catalogue alone creates **zero** approvals, and
`npm run db:validate` reports any badge lacking a stored decision.

### Verifying the sample data

```powershell
npm run db:validate
```

Reports badges without a stored decision (should be 0), badges attached to an
older revision, orphaned references, and units still carrying placeholder
titles.

```javascript
// Every seeded badge should have a matching decision record
db.materials.find({ isSample: true, verificationStatus: 'verified' })
  .forEach(m => print(m.title, '->', db.verificationrecords.countDocuments({
    material: m._id, action: 'verified'
  })))
```

### Removing the sample data

```javascript
db.materials.deleteMany({ isSample: true })
db.users.deleteMany({ email: /@studysphere\.local$/ })
```

Then `npm run db:validate` to recompute the counts. The uploaded sample files
stay in `uploads/` and can be deleted by hand.
