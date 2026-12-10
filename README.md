# StudySphere

**Unit-wise academic notes, checked by seniors.**

StudySphere is a notes-sharing platform for college students. Students upload notes, previous-year
papers, solved papers and important questions, filed by university → course → semester → subject → unit.
Everyone can search, preview, download, rate and save them. **Senior Verifiers**, accounts created only by
an administrator, review each note and verify it, request changes, or reject it. Verified notes carry a
**Senior Verified** seal everywhere they appear.

---

## What's in it

| Area | Highlights |
|---|---|
| **Smart search** | Case-insensitive, partial words, abbreviations and synonyms (DSA ⇄ Data Structures and Algorithms, DBMS, OS, CN, Maths…), unit variants (Unit 1 = Unit-1 = Unit I = Module 1), semester variants, typo tolerance with “Did you mean”, tiered ranking (exact title > title phrase > subject > tags > description > synonyms/typos), searches title, description, subject, course, semester, unit, tags and uploader. Suggestions while typing, recent searches, filters, sorting. All on the backend, using the `searchTokens` index. |
| **Uploads** | Drag and drop, file name/size, PDF preview before submitting, upload progress with cancel, double-submit protection. PDF, Word (.docx) and PowerPoint (.pptx). **The file's real bytes are inspected**: renamed executables, empty, truncated, password-protected or scripted PDFs, and macro-enabled Office files are rejected. Random stored filenames, SHA-256 duplicate detection, similar-title warning. |
| **Quality checks** | A live checklist before submitting (title, subject, unit, description, tags, academic year, categorisation mismatches such as “title says Unit 3 but it's filed under Unit 1”, duplicates). Each note shows *Complete*, *Needs more information*, *Pending review* or *Verified*. These checks cover completeness only, never academic correctness. |
| **Senior verification** | Separate login at `/senior/login`, separate review desk, review queue (oldest first), full review page, **Verify / Request changes / Reject** (reason required), verification history, resubmission loop, atomic decisions (two seniors can't collide), seniors can't review their own uploads. |
| **Notifications** | In-app notifications when a note is verified, rejected, has changes requested, or a resubmitted note is reviewed. Unread count, mark read / all read, delete. |
| **Discovery** | Personal dashboard (recommended, recently viewed, recently verified, just uploaded, popular subjects, your uploads' review status), related notes, filters for subject, course, semester, unit, academic year, senior verified, rating. |
| **Design** | A full redesign: sidebar app shell, light and dark mode, responsive down to phones, skeleton loaders, empty states, toasts, accessible dialogs, keyboard support (`/` focuses search; arrow keys move through suggestions). |
| **Kept from before** | Subjects and units, reviews with helpful votes, bookmarks, reports and moderation, reputation and badges, syllabus coverage heat map, leaderboard, admin panel. |

## Tech stack

- **Backend:** Node.js 18+, Express 4, MongoDB with Mongoose 8, JWT auth, bcrypt, Multer, Helmet, express-rate-limit
- **Frontend:** plain HTML, CSS and JavaScript (no framework, no build step), served by Express
- **Tests:** Node's built-in test runner, Supertest, mongodb-memory-server

## Project structure

```text
StudySphere/
├── server.js                 Express app: security headers, routes, serves the frontend
├── seed.js                   Demo data (npm run seed)
├── config/                   constants (roles, statuses, file types), db, multer
├── models/                   User, Subject, Resource, Review, Bookmark, Report,
│                             VerificationLog, Notification, ViewHistory
├── controllers/              one per area (auth, resources, search, senior, notifications…)
├── routes/                   URL → validation → controller
├── middleware/               auth, role checks, validation, uploads, rate limits, errors
├── utils/
│   ├── searchEngine.js       normalisation, synonyms, unit variants, typo tolerance, ranking
│   ├── fileInspect.js        checks real file content (PDF / DOCX / PPTX)
│   ├── quality.js            completeness checks + quality level
│   ├── recommend.js          recommendations and related notes
│   ├── migrate.js            safe upgrade of existing databases
│   └── notify.js, ranking.js, reputation.js, duplicateCheck.js, normalize.js, serialize.js
├── scripts/                  create-senior.js, migrate.js
├── tests/                    end-to-end API tests (npm test)
├── frontend/                 index.html, css/styles.css, js/app.js, js/theme.js
└── uploads/                  stored files (git-ignored)
```

## Getting started

### Prerequisites
- Node.js 18 or newer
- MongoDB (local, or a free MongoDB Atlas cluster)

### 1. Install
```bash
git clone https://github.com/TakshilShetty/StudySphere.git
cd StudySphere
npm install
```

### 2. Configure
```bash
cp .env.example .env
```
Edit `.env`. At minimum set `MONGO_URI` and a long random `JWT_SECRET`:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 3. Load demo data (optional)
```bash
npm run seed
```
This creates an admin, five students, subjects, 29 sample notes, reviews, and **one demo Senior Verifier**.
No verifications are faked: every note starts as *Pending review*.

| Role | Email | Password | Sign in at |
|---|---|---|---|
| Admin | admin@studysphere.test | Admin@12345 | `/#/login` |
| Student | ananya@example.com (also rahul@, meera@, karthik@, sneha@example.com) | Student@123 | `/#/login` |
| Senior Verifier | senior@studysphere.test | Senior@12345 | `/senior/login` |

Change or delete these accounts before deploying publicly. `npm run seed -- --force` wipes everything and reseeds.

### 4. Run
```bash
npm run dev        # with auto-restart
# or
npm start
```
Open **http://localhost:5000**. Senior portal: **http://localhost:5000/senior/login**.

### 5. Test
```bash
npm test
```
This runs 36 end-to-end API tests against a temporary in-memory MongoDB, which downloads automatically
the first time. They cover registration and both login portals, forged-role tokens, file-content
validation, duplicate handling, case-insensitive, partial, synonym and typo search, the full verify /
reject / request-changes / resubmit workflow, badge genuineness, notifications, recommendations, and
upgrading an old database.

## Senior Verifier accounts

Students can never become seniors by themselves: registration ignores any `role` field, and the
generic “change user role” admin endpoint refuses the senior role. Senior accounts are created in one of
two ways:

1. **Admin dashboard → Senior Verifiers → Create a Senior Verifier.** Admins can also deactivate
   seniors and reset their passwords (which signs them out everywhere).
2. **Command line**, for the very first senior:
   ```bash
   npm run create:senior -- --name "Dr. Asha Rao" --email asha.rao@college.edu.in --department "CSE" --designation "Assistant Professor"
   ```
   The password is asked for interactively, or read from `SENIOR_PASSWORD`.

To allow only official email addresses for seniors, set `SENIOR_EMAIL_DOMAINS` (for example
`rvce.edu.in,vcetputtur.ac.in`).

Seniors sign in at `/senior/login` (stricter rate limit: 10 attempts per 15 minutes). A senior who
tries the student login is redirected to the senior portal.

### How the badge stays genuine
- Every decision is written to the append-only `VerificationLog` collection.
- A note shows **Senior Verified** only if its status is `verified` **and** it has `verifiedBy`,
  `verifiedAt` and a link to the `VerificationLog` entry. Setting the status field alone (even
  directly in the database) does not produce a badge. A test checks this.
- If the uploader later changes a verified note's title, description, unit, category or file, the
  badge is removed and the note goes back into the queue. Changing only tags or the year keeps it.
- A rejection hides the note from other students. The uploader still sees it, with the reason.

## Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `MONGO_URI` | yes | | MongoDB connection string |
| `JWT_SECRET` | yes | | Signs login tokens; 32+ random characters |
| `JWT_EXPIRES_IN` | | `7d` | Token lifetime |
| `PORT` | | `5000` | HTTP port |
| `NODE_ENV` | | `development` | `production` hides error details |
| `CORS_ORIGIN` | | | Only if the frontend runs on another origin |
| `TRUST_PROXY` | | | Set to `1` behind Render, Railway or Nginx |
| `UPLOAD_DIR` | | `./uploads` | Where files are stored |
| `MAX_FILE_SIZE_MB` | | `20` | Upload size limit |
| `REQUIRE_APPROVAL` | | `false` | Hold new uploads for an admin before publishing |
| `REQUIRE_LOGIN_FOR_DOWNLOAD` | | `false` | Require login to preview or download |
| `REPORT_AUTO_HIDE_THRESHOLD` | | `5` | Reports before a note is auto-hidden |
| `RANKING_PRIOR_MEAN` | | `3.5` | Bayesian rating prior |
| **`SENIOR_EMAIL_DOMAINS`** | | | **New.** Comma-separated domains allowed for senior emails |
| **`SENIOR_PASSWORD`** | | | **New.** Non-interactive password for `npm run create:senior` |
| **`SENIOR_DEMO_EMAIL`** / **`SENIOR_DEMO_PASSWORD`** | | `senior@studysphere.test` / `Senior@12345` | **New.** Demo senior created by `npm run seed` |
| `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | | | Admin created by the seed scripts |

## Database changes

All changes are **additive**. Nothing existing is renamed or removed, and ratings, downloads,
reviews, files and statuses are untouched.

**`users`**: `role` now allows `student | senior | admin`; new optional `department`, `designation`,
`createdBy` (the admin who created a senior) and `recentSearches` (hidden by default).

**`resources`**, new fields:
- Verification: `verificationStatus` (`pending | verified | rejected | changes_requested`), and
  `verification.{verifiedBy, verifiedAt, comment, reviewedBy, reviewedAt, log}`, `revision`, `resubmittedAt`
- Quality: `quality.{checks, missing}`
- Upload metadata: `academicYear`, `file.kind` (`pdf | docx | pptx`), `file.pageCount`
- Denormalised for search and filters: `subjectCode`, `subjectAcronym`, `university`, `course`, `semester`, `uploaderName`
- Search index: `searchText`, `searchTokens` (hidden by default), `schemaVersion`
- New indexes: `searchTokens`, `verificationStatus + createdAt`, reviewer, verified date, `academicYear`, `schemaVersion`

**New collections:** `verificationlogs` (append-only decision history), `notifications` (auto-deleted
after 180 days), `viewhistories` (one row per user and note, for “recently viewed” and recommendations).

**Upgrading an existing database:** just start the server. On startup it upgrades any note written by
the old version (fills the new fields, builds the search index, sets status *Pending review*). You can
also run it yourself, which additionally syncs indexes:
```bash
npm run migrate            # only notes that need it
npm run migrate -- --all   # rebuild everything
```

## API overview

Existing endpoints keep working. New or changed ones:

| Method | Path | Who | What |
|---|---|---|---|
| POST | `/api/auth/senior/login` | public | Senior sign-in (seniors only) |
| POST | `/api/auth/logout` | logged in | Logout |
| GET | `/api/search` | public | Smart search; new filters `unitNumber`, `academicYear`, `verified`; returns `interpreted`, `didYouMean` |
| GET | `/api/search/suggest` | public | Typing suggestions (subjects, notes, corrections) |
| GET / DELETE | `/api/search/recent` | logged in | Recent searches |
| GET | `/api/search/filters` | public | Values for filter dropdowns |
| POST | `/api/resources` | logged in | Upload (PDF / DOCX / PPTX, content-checked), new `academicYear` |
| POST | `/api/resources/quality-check` | public | Pre-submit checklist |
| PUT | `/api/resources/:id` | owner/admin | Edit; resubmits notes with changes requested or rejected |
| PUT | `/api/resources/:id/file` | owner | Replace the file |
| GET | `/api/senior/overview` · `/queue` · `/queue/subjects` · `/history` · `/resources/:id` | senior | Review desk data |
| POST | `/api/senior/resources/:id/verify` · `/reject` · `/request-changes` | senior | Decisions (reason required for reject / changes) |
| GET | `/api/notifications` · `/unread-count` | logged in | Your notifications |
| PATCH | `/api/notifications/:id/read` · `/read-all` | logged in | Mark read |
| DELETE | `/api/notifications/:id` | logged in | Remove |
| GET / POST | `/api/admin/seniors` | admin | List / create seniors |
| PATCH | `/api/admin/seniors/:id` | admin | Edit, deactivate or reactivate |
| POST | `/api/admin/seniors/:id/reset-password` | admin | Reset a senior's password |
| GET | `/api/dashboard` | logged in | Now also returns recommendations, recently viewed, verified notes, popular subjects, review status |

## Security notes

- Roles are **never** taken from the browser or the token. Every request reloads the account from
  MongoDB, and `seniorOnly` / `adminOnly` check that stored role. A forged token claiming “senior” is refused (tested).
- Passwords: bcrypt (cost 12). Changing or resetting a password invalidates older tokens. Login
  responses take the same time whether or not the email exists.
- Rate limits: API-wide, student login, a stricter senior login, uploads, writes and review actions.
- Validation: every route whitelists its fields (no mass assignment), `$` and dotted keys are stripped
  (no NoSQL injection), and regex input is escaped.
- Files: magic-byte inspection, random stored names, no static serving of uploads (only through
  permission-checked endpoints), `nosniff`, a strict Content-Security-Policy, and private caching for
  non-public files.
- Notifications, edits, resubmissions and file replacements are scoped to their owner on the server.
- Self-service “forgot password” email is not included, because the project has no email service. Admins reset
  senior passwords, and all users can change their own password in Account settings.

## Files changed in this upgrade

**New:** `models/VerificationLog.js`, `models/Notification.js`, `models/ViewHistory.js`,
`controllers/seniorController.js`, `controllers/notificationController.js`, `routes/seniorRoutes.js`,
`routes/notificationRoutes.js`, `utils/searchEngine.js`, `utils/fileInspect.js`, `utils/quality.js`,
`utils/recommend.js`, `utils/notify.js`, `utils/migrate.js`, `scripts/create-senior.js`, `scripts/migrate.js`,
`tests/helpers.js`, `tests/api.test.js`, `frontend/js/theme.js`

**Rewritten:** `controllers/resourceController.js`, `controllers/searchController.js`,
`routes/resourceRoutes.js`, `routes/searchRoutes.js`, `config/multer.js`, `middleware/upload.js`,
`frontend/js/app.js`, `frontend/css/styles.css`, `frontend/index.html`, `README.md`

**Updated:** `server.js` (new routes, serves `frontend/`, `/senior/login`, startup upgrade),
`config/constants.js`, `models/Resource.js`, `models/User.js`, `controllers/authController.js`,
`controllers/adminController.js`, `controllers/dashboardController.js`, `controllers/subjectController.js`,
`controllers/coverageController.js`, `controllers/reviewController.js`, `controllers/bookmarkController.js`,
`routes/authRoutes.js`, `routes/adminRoutes.js`, `routes/dashboardRoutes.js`, `middleware/role.js`,
`middleware/rateLimit.js`, `middleware/validate.js`, `utils/serialize.js`, `utils/reputation.js`,
`seed.js`, `package.json`, `.env.example`, `frontend/README.md`

**Bugs fixed along the way**
- Searching “dsa unit 1” hid notes titled “DSA Unit 1” that were filed under another unit, or under no unit,
  because “unit 1” was applied as a hard filter. It is now a ranking signal.
- The server only served a `public/` folder that didn't exist, so the website never loaded. It now
  serves `frontend/` (or `public/` if you add one).
- The README described `backend/` and `frontend/public/` folders that don't exist.
