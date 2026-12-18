# Catalogue sources and confidence

Every subject in `seeds/academics.js` carries a `source`, a `sourceUrl` and a
`syllabusVerified` flag. Nothing here is invented: where a detail could not be
confirmed against an official document it is marked unverified and says so.

| Source | Used for | Checked |
| --- | --- | --- |
| RVCE I & II Semester Scheme and Syllabus, 2025 scheme (`rvce.edu.in`) | First-year subject names, course codes, credits, unit counts, cycle-to-branch mapping | Yes — retrieved during the build |
| RVCE Utility folder hierarchy (`RVCE-Utility/rvce-utility-file`, `folderHierarchy.json`) | Which subjects and course codes actually appear in circulation for first year, 3rd/4th semester CSE, and part of third year | Yes — retrieved during the build |
| RVCE Utility web app (`rvce-utility.vercel.app/resources`) | Intended as a cross-check of available material listings | **No** — the page returned a client error when fetched; the JSON hierarchy above was used instead |

## What the official 2025 scheme establishes

- Theory subjects in the first year carry **5 units**. Laboratory-only courses
  (Computer Aided Engineering Graphics, IDEA Lab, Yoga, Communicative English)
  have no unit structure in the scheme document.
- The Physics and Chemistry cycles are **not** a fixed first-or-second choice.
  In the 2025 scheme, Physics cycle is Semester I for EC/EE/ET, ME/AS/CH/IM and
  CV, and Semester II for CS/BT/CD/CY/CI. Chemistry cycle is the reverse. The
  catalogue therefore never assumes a student takes Chemistry first.
- ESC and PLC are course *families* (XX113XTX, XX115XIX), with the specific
  options not enumerated in the part of the scheme document that was retrieved.
  The options seeded here come from the Utility hierarchy's 2022-scheme codes
  and are marked `syllabusVerified: false`.

## What is deliberately absent

- **Unit titles.** The scheme document retrieved lists unit counts but the unit
  titles were not confirmed for most subjects. Units are therefore seeded as
  "Unit 1" … "Unit 5" with `titleVerified: false`. An administrator can fill in
  real titles from the syllabus; the UI shows a subtle marker until they do.
- **Fourth year.** The Utility hierarchy contains no fourth-year data at all,
  and no official fourth-year syllabus was retrieved. Fourth-year branches exist
  in the hierarchy so the selection path works, but are flagged
  `isCatalogued: false` and return an explicit "no verified subject list yet"
  message instead of a guessed curriculum.
- **Third year beyond CSE Sem 5 and AIML-CS Sem 6.** Only those two appear in
  the Utility hierarchy, and only their subject names and codes are seeded.

## Two schemes, kept separate

`2022` and `2025` are separate `Scheme` documents. A 2022-scheme subject
(`22MA11C Maths`) and its 2025-scheme counterpart (`MA211TC Fundamentals of
Linear Algebra, Calculus and Statistics`) are different records with different
codes and are never merged.
