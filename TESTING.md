# Testing

This file separates **what was actually executed** from **what was written but
not run**. Nothing below is reported as passing unless it was observed to pass.

---

## The constraint, stated plainly

The database-backed tests use `mongodb-memory-server`, which downloads a
MongoDB binary from `fastdl.mongodb.org` on first use. The environment this
project was built in blocks that host, so **the API test suite was never
executed by the author of this build**.

It is expected to work on your machine, where the download is not blocked.

Rather than claim results that were not observed, the tests were split:

```
tests/unit/    no database — RUN, and passing
tests/api/     needs MongoDB — WRITTEN, NOT RUN here
```

---

## What was executed, and the result

### Unit tests — **61 tests, 61 passed, 0 failed**

```
$ npm run test:unit
# tests 61
# pass 61
# fail 0
```

| File | Tests | Covers |
| --- | --- | --- |
| `tests/unit/search.test.js` | 10 | query parsing, abbreviation expansion, unit and semester extraction, category words, typo tolerance, index building |
| `tests/unit/categories.test.js` | 6 | exactly four categories, removed V1 categories absent, unit mandatory, exam session format |
| `tests/unit/quality.test.js` | 8 | completeness checks, and that they never produce a verified label |
| `tests/unit/ranking.test.js` | 7 | Bayesian rating, trust score, sort specifications |
| `tests/unit/security.test.js` | 18 | NoSQL scrubbing, mass-assignment allow-lists, XSS stripping, password policy, ObjectId validation, paging bounds, path traversal, badge genuineness, feedback visibility, serializer leakage |
| `tests/unit/models.test.js` | 12 | schema validation, mandatory unit, category enum, payload requirement, badge rules, derived keys, index declarations, append-only history hooks |

### Three real bugs these tests found, and fixed

The tests were not written to agree with the code; they were written from the
brief, and three of them failed first time against genuine defects:

1. **Bare unit numbers were not searchable.** `buildSearchFields` dropped
   single-character tokens, so "unit 4" indexed `unit` but not `4`.
   *Fix:* keep single-digit tokens (`utils/searchEngine.js`).
2. **An acronym typed with separators did not match.** `D.S.A.` normalised to
   `d s a`, which then matched nothing.
   *Fix:* `collapseSpacedInitials` joins runs of single letters
   (`utils/normalize.js`).
3. **Windows-style path traversal survived on POSIX.** `path.basename` does not
   treat `\` as a separator there, so `..\..\.env` remained a literal filename.
   *Fix:* normalise both separators and require a strict stored-name pattern
   (`middleware/upload.js`).

Three further test failures were **bugs in the tests**, not the code, and were
corrected in the tests: `validateSync()` does not run pre-validate middleware
(so those assertions needed `await validate()`), and two assertions checked for
the wrong error message.

### Build and typecheck — **passed**

```
$ npx tsc --noEmit -p client/tsconfig.app.json
(no output — clean)

$ npm run client:build
✓ 1763 modules transformed
dist/assets/index-*.css   25.55 kB │ gzip:  5.69 kB
dist/assets/index-*.js   423.80 kB │ gzip: 119.32 kB
✓ built in 2.53s
```

TypeScript is in `strict` mode with `noUnusedLocals` and `noUnusedParameters`.
Three unused imports were found and removed.

### Backend module load — **passed**

Every model, controller, route, middleware and script was required and parsed.
All 13 models register. The Express app constructs without error.

### File inspection — **passed**

A real PDF was accepted with its page count read correctly. A file beginning
with `MZ\x90\x00` named `evil.pdf` was **rejected**.

### Rendered UI — **passed, inspected visually**

The built client was served with a stub API and rendered in headless Chrome at
1440×1000, 1440×1200 and 390×844, in light and dark.

| Check | Result |
| --- | --- |
| Landing, dashboard, subject, unit, my-uploads, senior dashboard, senior queue, senior review | render correctly |
| Console errors | none (only expected 404s from unstubbed endpoints) |
| Uncaught exceptions | none |
| Horizontal overflow | none, at any width tested |
| Dark mode | correct in every screen tested |
| Unit page shows all four categories including zero | confirmed |
| Pending material shows no badge | confirmed |
| Student hitting `/senior/*` | access-denied page, confirmed |

Two layout defects and two grammar defects were found this way and fixed.

---

## What was written but NOT executed here

`tests/api/` — roughly 60 tests across four files. **Run them yourself:**

```powershell
npm test            # unit + api
npm run test:api    # api only
```

The first run downloads a MongoDB binary (a few hundred MB) and is slow;
later runs use the cache. If your network blocks that download too, point
`TEST_MONGO_URI` at a scratch database instead:

```powershell
$env:TEST_MONGO_URI="mongodb://127.0.0.1:27017/studysphere_v2_test"
npm run test:api
```

That database is dropped at the end of the run. **Do not point it at
`studysphere_v2` or at the V1 database.**

### What those tests assert

**`tests/api/auth.test.js`** — register, sign in, sign out; a revoked token
stops working immediately; registration cannot grant a role; unknown email and
wrong password give identical answers; a tampered token, and an `alg: none`
token, are rejected; a password change invalidates earlier tokens; a
deactivated account cannot use an existing token; logout-all; profile update
cannot change role or reputation; weak passwords refused; preferences persist
and reject a semester the year does not have.

**`tests/api/materials.test.js`** — a valid upload starts unverified; an upload
with no unit is refused; a unit from another subject is refused; a removed
category is refused; all four categories are accepted; a disguised executable
is rejected; client-supplied verification fields are ignored; the same file
twice in one unit is a duplicate; only the owner or an admin can edit; preview
and download enforce visibility; uploads are never served statically; my-uploads
shows pending work; counts are derived and one note does not certify a subject;
a four-unit subject shows four units and a five-unit subject five; an empty unit
returns all four categories at zero.

**`tests/api/verification.test.js`** — verification, and the badge appearing for
a *second* student with updated counts; self-review refused; students blocked
from senior endpoints; stale revisions; duplicate decisions; **two seniors
deciding simultaneously, exactly one succeeding**; rejection requires a reason;
rejected material leaves public listings and search; the full changes-requested
→ resubmit → approve cycle; **replacing a file after approval withdrawing the
badge, a second student seeing it disappear, and the verified count dropping**;
history recorded and readable by the uploader; history refusing updates and
deletes; the queue reflecting pending work.

**`tests/api/search-admin.test.js`** — search by abbreviation and unit; category
narrowing from the query text; the verified-only filter; facets always listing
four categories; a student refused subject creation while an admin succeeds; an
admin creating a senior and that senior signing in at the senior portal; the
senior portal refusing a student; an admin unable to demote themselves; a role
change ending sessions; a unit holding material refusing deletion; a rename
updating denormalised copies; an uncatalogued branch reporting itself rather
than inventing subjects; reviews, bookmarks and reports; decision notifications;
unknown API routes answering JSON; the health check.

**`tests/api/seed.test.js`** — the catalogue seeds; **seeding twice preserves
every unit id**, so an existing upload keeps its parent unit; both four-unit and
five-unit subjects exist; subjects exist before any upload and empty units are
preserved; every subject records its source; uncatalogued branches are flagged
and hold no invented subjects; the two schemes stay separate with no course code
under both; seeding the catalogue alone creates no approvals.

---

## Not covered

Said plainly, so nobody assumes otherwise.

- **No end-to-end browser tests.** The UI was inspected by rendering and
  screenshotting against a stub API, not driven through real user journeys with
  Playwright or Cypress. That inspection found four real defects, but it is not
  a substitute.
- **The two-session live-update test was not performed.** The SSE mechanism is
  implemented and the client reconnects with backoff, but "open two browsers and
  watch the badge appear" was not executed, because it needs a running database.
  `SETUP_GUIDE.md` §8 tells you how to try it.
- **No load or performance testing.** Indexes are declared for the query shapes
  used, but nothing was measured.
- **No physical device testing.** Mobile layout was checked by viewport
  emulation at 390×844 only. Browser emulation is not the same as a real phone:
  it does not reproduce touch accuracy, on-screen keyboard behaviour, real
  network latency or Safari's own quirks. Test on a real device before relying
  on it.
- **No accessibility audit tool was run.** Semantic markup, focus rings, ARIA
  roles, labels and reduced-motion support are implemented throughout, but no
  axe or Lighthouse run was performed, and no screen reader was used.
- **No cross-browser testing.** Chromium only.
- **`npm audit` was not run** in this environment.

---

## Reproducing everything

```powershell
# Clean install
npm ci            # or: npm install
npm run client:install

# Typecheck and build
npx tsc --noEmit -p client/tsconfig.app.json
npm run client:build

# Tests that need nothing
npm run test:unit

# Tests that need MongoDB
npm test

# Database health, against your own database
npm run db:validate
```

Expected from `npm run test:unit`: `# pass 61`, `# fail 0`.

If `npm test` fails at the download step, that is the constraint described at
the top of this file, not a defect in the tests.
