# Changes from V1

**Original repository:** <https://github.com/TakshilShetty/StudySphere>
**Source revision inspected:** `460c5ce` — *Merge pull request #1 from TakshilShetty/upgrade*
**V1 stack:** Node.js, Express 4, MongoDB, Mongoose 8, vanilla HTML/CSS/JS (≈11,250 lines)

V2 is a **separate working copy**. The original repository, its database and its
uploads were never modified, and no legacy seed, reset or migration script was
run against existing data.

---

## What V1 got right, and was kept

Worth saying, because a rewrite that discards good work is a bad rewrite. These
ideas came from V1 and survive, in some cases improved:

- Random stored filenames, with the original kept in the database only
- Magic-byte file inspection rather than trusting the extension
- SHA-256 hashing for duplicate detection
- Role read from the database rather than the token
- `passwordHash` with `select: false`
- Bayesian rating, so one five-star review does not outrank forty
- Trust-score ranking
- Senior verification as a concept, with a separate portal and an append-only log
- Uploads deliberately not served statically
- Abbreviation-aware search
- Quality checks that describe completeness, never accuracy
- Helmet with an explicit CSP, and per-route rate limiting

---

## Breaking changes

### 1. Five categories became four

| V1 | V2 |
| --- | --- |
| `full_notes` | `notes` |
| `short_notes` | `short_notes` |
| `pyq` | `previous_year_questions` |
| `solved_paper` | `solved_questions` |
| `important_questions` | **removed** |

Defined once in `config/constants.js` and used by units, upload, edit, filters,
search, counts, seeds and backend validation. The model enum rejects the old
values.

### 2. A unit is mandatory for everything

V1 had `WHOLE_SUBJECT_CATEGORIES`, letting a question paper sit outside the
hierarchy. V2 has no such concept: `unit` is `required` on the model and
re-validated against the subject's own units on every create and edit.

### 3. The academic hierarchy was replaced

V1 keyed subjects on free-text `university`, `course` and `semester`, created
implicitly when someone uploaded. That meant "Data Structures" and "data
structures and applications" could become two folders, and a unit existed only
once a file was filed under it.

V2 models the real structure:

```
Scheme (2022 | 2025)
  └── AcademicGroup (cycle | branch | cluster)
        └── Subject (year, semester, elective family, credits)
              └── units[]  — seeded from the syllabus, before any upload
```

Units exist first. A four-unit subject shows four units and a five-unit subject
shows five, whether or not anything has been uploaded.

### 4. A fresh database

`studysphere_v2`, with no automatic migration from V1. Field names, the
category values and the hierarchy all differ, so a migration would have had to
invent the year, branch, scheme and unit for every existing record. Re-uploading
the material through the new guided flow produces correct data; a guessed
migration would not.

The V1 database, accounts, files and credentials are untouched.

---

## Added

### Backend

| File | Purpose |
| --- | --- |
| `models/Scheme.js` | Academic regulation year |
| `models/AcademicGroup.js` | Cycle, branch or cluster |
| `models/Material.js` | Replaces `Resource.js` |
| `models/VerificationRecord.js` | Replaces `VerificationLog.js`; now genuinely append-only |
| `models/AuditLog.js` | Role changes, provisioning, moderation |
| `models/RevokedToken.js` | Logout revocation, TTL-expired |
| `models/index.js` | Single registration point |
| `utils/academicPath.js` | Server-side re-validation of the whole path |
| `utils/counts.js` | Derived material and verified counts |
| `utils/verification.js` | **The one implementation of a decision**, shared by the API and the seed |
| `utils/events.js` | Server-sent-events hub |
| `utils/audit.js` | Audit helper |
| `controllers/academicsController.js` | The guided hierarchy |
| `controllers/engagementController.js` | Reviews, bookmarks, reports, notifications |
| `routes/eventRoutes.js` | `GET /api/events` |
| `scripts/db-init.js` | Collections and indexes |
| `scripts/db-validate.js` | Read-only health check |
| `scripts/db-reset.js` | Development-only, triple-guarded |
| `scripts/seed-academics.js` | Idempotent catalogue seed |
| `scripts/seed-materials.js` | Demonstration data through the real workflow |
| `scripts/seed-admin.js` | First administrator, no default password |
| `seeds/academics.js` | The catalogue, with provenance on every record |
| `seeds/materials.js` | Sample manifest |
| `seeds/assets/*.pdf` | Eight original sample documents |

### Frontend

Entirely new: `client/` — React 18, Vite 5, TypeScript (strict), Tailwind 3,
React Router 6, TanStack Query 5, Zustand 5, Lucide. 17 student pages, 4 senior
pages, 5 admin pages, a hand-built component library, and loading, empty,
offline, access-denied and not-found states throughout.

---

## Replaced

| V1 | V2 | Why |
| --- | --- | --- |
| `models/Resource.js` | `models/Material.js` | mandatory unit, new hierarchy, moderation split from verification, revision tracking |
| `models/Subject.js` | rewritten | scheme and group references, embedded units with stable ids, derived counts, provenance |
| `models/User.js` | rewritten | `preferences`, `sessionsRevokedAt`, lockout fields, `isTokenStale()` |
| `models/VerificationLog.js` | `VerificationRecord.js` | mutation hooks block updates and deletes |
| `middleware/auth.js` | rewritten | pinned algorithm, issuer and audience; `jti` revocation |
| `middleware/upload.js` | rewritten | stricter stored-name validation; cross-platform traversal guard |
| `controllers/seniorController.js` | rewritten | self-review, stale-revision and concurrency guards; delegates to `utils/verification.js` |
| `frontend/` (vanilla, 1,498-line `app.js`) | `client/` | complete redesign |
| `seed.js` | `scripts/seed-*.js` | split, idempotent, guarded |
| `utils/migrate.js`, `scripts/migrate.js` | **not carried over** | V1-specific; V2 starts from a fresh schema |

---

## Retained in spirit, reimplemented

`utils/normalize.js`, `utils/searchEngine.js`, `utils/quality.js`,
`utils/ranking.js`, `utils/duplicateCheck.js`, `utils/fileInspect.js`,
`utils/serialize.js`, `utils/notify.js`, `middleware/errorHandler.js`,
`middleware/validate.js`, `middleware/rateLimit.js`, `middleware/role.js`,
`config/constants.js`, `config/db.js`, `config/multer.js` — all present, all
adapted to the new model, several hardened. Details in `SECURITY.md`.

---

## Obsolete files

If you are replacing V1 in place rather than starting fresh, these have no V2
counterpart. **Copying a folder over another leaves removed files behind**, so
they must be deleted deliberately.

```
controllers/resourceController.js      → materialController.js
controllers/subjectController.js       → academicsController.js
controllers/coverageController.js      → folded into dashboardController.js
controllers/bookmarkController.js      → engagementController.js
controllers/reviewController.js        → engagementController.js
controllers/reportController.js        → engagementController.js
controllers/notificationController.js  → engagementController.js
routes/resourceRoutes.js               → materialRoutes.js
routes/subjectRoutes.js                → academicsRoutes.js
routes/coverageRoutes.js               → folded into dashboardRoutes.js
routes/bookmarkRoutes.js               → engagementRoutes.js
routes/reviewRoutes.js                 → materialRoutes.js
routes/reportRoutes.js                 → materialRoutes.js
routes/notificationRoutes.js           → engagementRoutes.js
models/Resource.js                     → Material.js
models/VerificationLog.js              → VerificationRecord.js
utils/migrate.js                       → no counterpart
utils/recommend.js                     → folded into dashboardController.js
utils/reputation.js                    → folded into engagementController.js
scripts/migrate.js                     → no counterpart
seed.js                                → scripts/seed-*.js
frontend/                              → client/   (the whole directory)
tests/api.test.js                      → tests/unit/ + tests/api/
tests/helpers.js                       → tests/api/helpers.js
```

`GITHUB_GUIDE.md` has the PowerShell to review and remove these safely.

---

## Assumptions recorded

1. **The 2022 scheme is the right home for second and third year.** The
   retrieved official document covers first year only; the 2022 codes in
   circulation match those years. Move them if your institution says otherwise.
2. **Quantum Computing Essentials seeded with four units**, deliberately, so a
   four-unit subject exists alongside the five-unit ones. Confirm against the
   syllabus.
3. **Universal Human Values seeded with three units**, from the three unit
   folders visible in circulation.
4. **Lab courses carry zero units.** CAEG, IDEA Lab, Yoga, Communicative
   English, Design Thinking Laboratory and the AEC. They render as "laboratory
   course" with no unit pages.
5. **`REQUIRE_VERIFICATION_TO_PUBLISH` defaults to `false`.** Material is
   listed while pending, clearly marked, and gains a badge only once reviewed.
   Set it to `true` for a strict policy where nothing is public until verified.
   Both are documented; the default favours usefulness during a semester.
6. **No password reset flow**, because there is no email delivery. A half-built
   reset is a liability.
7. **Units are embedded in the subject document**, not a separate collection.
   Justified in `DATABASE_SCHEMA.md`.

---

## Interface: the "Field Notes" visual system

The first V2 interface was functional but generic — Inter for both body and
display, a grid of equally sized cards, an indigo accent. That combination is a
well-documented signature of machine-generated design, and it read as one.

The replacement is a deliberate visual system rather than a set of defaults.

**Three inks, one meaning each.**

| Ink | Token | Means |
| --- | --- | --- |
| Coral | `--accent` | An action, a link, the current selection |
| Teal | `--verified` | A Senior Verifier approved this revision — and nothing else, anywhere |
| Mustard | `--partial` | A unit holds material that has not been verified |

Teal remains exclusive to verification, so a teal mark anywhere on the site
carries exactly one meaning. Mustard was added because the old interface had no
way to say "material exists here but nobody has checked it" — the state most
units are actually in.

**Typography.** Bricolage Grotesque for interface and display, JetBrains Mono
for course codes, unit numbers, counts and labels. Both are bundled through
`@fontsource-variable` and served from the app's own origin, so there is no CDN
request at runtime, the Content-Security-Policy still needs no font host, and
the app renders correctly with no internet connection.

**Drawing language.** Hard 1.5px outlines and offset shadows, as though printed
in two passes slightly out of register. Corner radii are near-square (the
Tailwind radius scale was redefined under the existing names, so the roughly 85
existing `rounded-*` usages picked it up without each page being edited). A
raised control presses into its own shadow on click rather than scaling.

**Subject cards** now show one numbered square per unit instead of a thin
coverage strip: outlined where the unit is empty, mustard where it holds
material, teal where something in it is verified. A subject with any verified
material is outlined and shadowed in teal. The verified count stays per subject
and derived from genuine decisions, so a single approved note still never reads
as certifying the whole subject.

**Destructive actions are outlined, not filled.** A solid crimson button sits a
few degrees of hue from the coral primary and the two are mistaken for one
another at a glance. Outlined, a destructive action is unmistakable — and
fractionally less inviting to click, which is the right bias.

### Contrast is now checked by a script, not by eye

An earlier palette passed visual review and still shipped white text on a light
tint at roughly 1.8:1. `client/scripts/check-contrast.mjs` reads the tokens
straight out of `src/index.css` and measures all 21 foreground/background pairs
the app actually renders, in both themes:

```
npm run check:contrast --prefix client
```

Every pair currently meets WCAG AA — 4.5:1 for body text, 3:1 for large text and
UI boundaries. The script exits non-zero on failure, so it belongs in CI before
any palette change lands.
