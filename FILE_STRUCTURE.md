# File structure

```
StudySphere_V2_Complete_Project/
├── server.js                     Express app: security headers, routes, static client, startup
├── package.json                  Scripts and backend dependencies
├── package-lock.json             Pinned backend dependency tree
├── .env.example                  Configuration template — placeholders only
├── .gitignore                    Excludes node_modules, .env, uploads, build output
│
├── config/
│   ├── constants.js              THE FOUR CATEGORIES, roles, statuses, limits, JWT settings
│   ├── db.js                     Mongoose connection with the database-name guard
│   └── multer.js                 Upload storage: random names, size and field limits
│
├── models/                       Mongoose schemas — see DATABASE_SCHEMA.md
│   ├── index.js                  Registers every model exactly once
│   ├── Scheme.js                 Academic regulation year (2022, 2025)
│   ├── AcademicGroup.js          Cycle, branch or cluster
│   ├── Subject.js                Subject with EMBEDDED units (stable ids)
│   ├── Material.js               The central collection; unit is required
│   ├── User.js                   Accounts, roles, saved academic preferences
│   ├── VerificationRecord.js     Append-only decision history
│   ├── Review.js  Bookmark.js  Report.js  Notification.js  ViewHistory.js
│   ├── AuditLog.js               Security-relevant actions
│   └── RevokedToken.js           Logged-out token ids, TTL-expired
│
├── middleware/
│   ├── auth.js                   Token signing and verification; role read from the DB
│   ├── role.js                   requireRole, adminOnly, seniorOnly, requireOwnerOrAdmin
│   ├── validate.js               NoSQL scrubbing, tag stripping, allow-lists, password policy
│   ├── upload.js                 Byte-level file verification; path-traversal guard
│   ├── rateLimit.js              Per-route limits
│   └── errorHandler.js           AppError, asyncHandler, safe error responses
│
├── controllers/
│   ├── authController.js         Register, sign in, sign out, preferences, password
│   ├── academicsController.js    The guided hierarchy; unit pages with four category counts
│   ├── materialController.js     Upload, edit, remove, preview, download, my uploads
│   ├── seniorController.js       Queue, review view, decision, history, dashboard
│   ├── engagementController.js   Reviews, bookmarks, reports, notifications
│   ├── dashboardController.js    Student dashboard, recommendations, coverage, leaderboard
│   └── adminController.js        Users, seniors, catalogue, moderation, reports, audit
│
├── routes/                       One module per area; mounted in server.js
│   ├── authRoutes.js  academicsRoutes.js  materialRoutes.js  searchRoutes.js
│   ├── dashboardRoutes.js  seniorRoutes.js  adminRoutes.js  engagementRoutes.js
│   └── eventRoutes.js            GET /api/events — server-sent events
│
├── utils/
│   ├── academicPath.js           Re-validates subject/unit/scheme/group from STORED ids
│   ├── verification.js           THE single decision implementation (API + seed share it)
│   ├── counts.js                 Derives material and verified counts
│   ├── searchEngine.js           Abbreviations, unit parsing, category words, typos
│   ├── normalize.js              Keys, slugs, acronyms, regex escaping
│   ├── quality.js                Completeness checks — never academic accuracy
│   ├── ranking.js                Bayesian rating and trust score
│   ├── duplicateCheck.js         Exact (hash) and similar (title) duplicates
│   ├── fileInspect.js            Magic bytes, SHA-256, PDF page count
│   ├── serialize.js              API shapes; computes the badge from stored evidence
│   ├── notify.js                 Notifications plus a live push
│   ├── events.js                 SSE hub
│   └── audit.js                  Audit helper
│
├── scripts/                      Run with npm — see DATABASE_SETUP.md for the order
│   ├── _bootstrap.js             Shared connect/run/prompt helpers
│   ├── db-init.js                Collections and indexes
│   ├── db-validate.js            Read-only health check
│   ├── db-reset.js               DEVELOPMENT ONLY, triple-guarded
│   ├── seed-academics.js         Idempotent catalogue seed (preserves unit ids)
│   ├── seed-materials.js         Demo data through the real review workflow
│   ├── seed-admin.js             First administrator, no default password
│   └── create-senior.js          Provision a Senior Verifier
│
├── seeds/
│   ├── academics.js              THE CATALOGUE — 69 subjects with provenance
│   ├── materials.js              Sample manifest
│   ├── README-sources.md         Where every catalogue fact came from
│   └── assets/                   Eight original sample PDFs
│
├── tests/
│   ├── unit/                     No database. RUN and passing (61 tests)
│   │   ├── search.test.js  categories.test.js  quality.test.js
│   │   ├── ranking.test.js  security.test.js  models.test.js
│   └── api/                      Needs MongoDB. Written, not run here — see TESTING.md
│       ├── helpers.js            Harness: in-memory DB, fixtures, upload helper
│       ├── auth.test.js  materials.test.js  verification.test.js
│       ├── search-admin.test.js  seed.test.js
│
├── uploads/                      Uploaded files. Git-ignored, NEVER served statically
│   └── .gitkeep
│
├── client/                       React + Vite + TypeScript frontend
│   ├── package.json  vite.config.ts  tailwind.config.js  postcss.config.js
│   ├── tsconfig*.json            Strict mode, path alias @/
│   ├── index.html
│   └── src/
│       ├── main.tsx              Entry: query client, router, theme
│       ├── App.tsx               Routes and the role guard
│       ├── index.css             Design tokens (light and dark), focus rings, reduced motion
│       ├── lib/
│       │   ├── api.ts            The only place that talks to the API; ApiError
│       │   ├── types.ts          Shapes mirroring utils/serialize.js
│       │   ├── store.ts          Session, theme, browsing selection (Zustand)
│       │   └── utils.ts          cn(), formatting, pluralize
│       ├── hooks/useLiveUpdates.ts   SSE with an Authorization header, backoff
│       ├── components/
│       │   ├── ui/index.tsx      Button, Card, Field, Badge, VerifiedMark, EmptyState…
│       │   ├── MaterialCard.tsx  SubjectCard.tsx  SearchBox.tsx
│       ├── layouts/
│       │   ├── AppLayout.tsx     Student chrome, nav, notifications, theme
│       │   └── StaffLayout.tsx   Senior and admin chrome
│       └── pages/
│           ├── Landing.tsx  Auth.tsx  Status.tsx
│           ├── Dashboard.tsx  Setup.tsx  Browse.tsx
│           ├── Subject.tsx  Unit.tsx  Search.tsx
│           ├── Material.tsx  Upload.tsx  EditMaterial.tsx
│           ├── Saved.tsx  MyUploads.tsx  Profile.tsx  Settings.tsx  Notifications.tsx
│           ├── senior/   Dashboard  Queue  Review  History
│           └── admin/    Overview  Users  Catalogue  Moderation  Reports
│
└── Documentation
    README.md  SETUP_GUIDE.md  DATABASE_SETUP.md  DATABASE_SCHEMA.md
    API_DOCUMENTATION.md  SECURITY.md  SAMPLE_DATA.md  CHANGES.md
    FILE_STRUCTURE.md  TESTING.md  GITHUB_GUIDE.md  DEPLOYMENT.md
    TROUBLESHOOTING.md
```

---

## The files that matter most

If you read only five:

| File | Why |
| --- | --- |
| `config/constants.js` | The four categories, every status, every limit. Change a rule here and it changes everywhere. |
| `utils/academicPath.js` | Why a crafted request cannot file a material under the wrong unit. |
| `utils/verification.js` | The whole badge mechanism, including every concurrency guard. One implementation, shared by the API and the seed. |
| `utils/counts.js` | Why one verified note never certifies a whole subject. |
| `seeds/academics.js` | The catalogue, with a source on every record. Edit this to add a branch. |

---

## Not in the ZIP, by design

`node_modules/`, `client/node_modules/`, `client/dist/`, `.git/`, `.env`, real
uploads, logs, caches. `npm install` and `npm run client:install` recreate the
first two; the rest should never be distributed.

`uploads/.gitkeep` is included so the folder exists on extraction; the server
also creates it at startup if it is missing.
