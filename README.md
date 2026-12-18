# StudySphere V2

An academic resource platform for engineering students. Notes, short notes,
previous year questions and solved questions, filed by **year → branch or cycle
→ semester → subject → unit → category**, with a Senior Verifier review step
before anything carries a badge.

This is a **separate project** from StudySphere V1. It uses its own database
(`studysphere_v2`), its own upload folder and its own credentials. Nothing here
touches the V1 database or its files.

---

## What changed from V1

| | V1 | V2 |
| --- | --- | --- |
| Categories | 5 (Full Notes, Short Notes, PYQ, Solved Paper, Important Questions) | **Exactly 4**: Notes, Short Notes, Previous Year Questions, Solved Questions |
| Unit | Optional for question papers | **Mandatory for every material** |
| Hierarchy | University → Course → Semester | Scheme → Year → Cycle/Branch/Cluster → Semester → Subject → Unit |
| Catalogue | Created implicitly by uploads | **Seeded from the syllabus before any upload exists** |
| Frontend | Vanilla HTML/CSS/JS | React 18 + Vite + TypeScript + Tailwind |
| Logout | Token stayed valid until expiry | **Revoked immediately** by token id |
| Live updates | None | Server-sent events; an open dashboard updates when a senior acts elsewhere |

`CHANGES.md` has the full list, file by file.

---

## Architecture

```
Browser  ──►  React 18 + Vite client (client/)
                 │  bearer token in localStorage, TanStack Query cache
                 ▼
              Express 4 API (routes/ → controllers/ → models/)
                 │  JWT verified and role re-read from the database per request
                 ▼
              MongoDB 6+ via Mongoose 8   (database: studysphere_v2)
                 │
                 └──► uploads/  — files on disk, never served statically
```

Uploaded files are reachable only through `/api/materials/:id/preview` and
`/download`, which check visibility, ownership and moderation first.

---

## Prerequisites

- **Node.js 18 or newer** (20 LTS recommended) — <https://nodejs.org>
- **MongoDB**, either a free Atlas cluster or MongoDB Community Server locally
- **Windows users**: PowerShell. `SETUP_GUIDE.md` walks through it from an empty folder.

Check what you have:

```powershell
node --version
npm --version
```

---

## Quick start

```powershell
# 1. Install
npm install
npm run client:install

# 2. Configure
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
#    paste that into JWT_SECRET in .env, and set MONGO_URI and ADMIN_PASSWORD

# 3. Create the database, then fill the catalogue
npm run db:init
npm run seed:academics

# 4. Create the first administrator, then a Senior Verifier
npm run seed:admin
npm run create:senior

# 5. Optional demonstration data
npm run seed:materials

# 6. Run it
npm run dev              # API on http://localhost:5000
npm run client:dev       # client on http://localhost:5173
```

Open <http://localhost:5173>. The Vite dev server proxies `/api` to port 5000,
so there is no CORS to configure while developing.

**Order matters.** `seed:academics` needs the database to exist, `create:senior`
needs an administrator, and `seed:materials` needs both a catalogue and accounts
to attribute uploads to. Each script says what to run next.

### Single-port production mode

```powershell
npm run build            # builds the client into client/dist
npm start                # Express serves the API and the built client on :5000
```

---

## URLs

| Path | Who |
| --- | --- |
| `/` | Public landing page |
| `/login`, `/register` | Students |
| `/senior/login` | Senior Verifiers (separate portal) |
| `/dashboard` | Signed-in students — subjects first |
| `/senior` | Senior Verifier portal |
| `/admin` | Administration |
| `/api/health` | Liveness check |

---

## The four categories

1. **Notes**
2. **Short Notes**
3. **Previous Year Questions**
4. **Solved Questions**

Defined once in `config/constants.js` and used everywhere: units, upload, edit,
filters, search, counts, seeds and backend validation. A unit page always shows
all four, including the ones at zero.

A file format (PDF, DOCX, PPTX) is **not** a category. Every material belongs to
exactly one unit, question papers included.

---

## What "Senior Verified" means

A badge appears only when **all** of these hold:

- `verificationStatus` is `verified`
- a `VerificationRecord` exists for that decision
- a real senior account is recorded as the verifier
- the approved revision equals the material's **current** revision

Change the file, the title, the unit or the category after approval and the
badge is withdrawn automatically; the material returns to the queue as a new
revision. The server computes this; a client cannot ask for a badge.

Automated quality checks cover **completeness only** — a title, a description, a
readable file. They never assess academic accuracy and never grant a badge.

---

## Documentation

| File | What it covers |
| --- | --- |
| `SETUP_GUIDE.md` | Windows and VS Code, from an empty folder |
| `DATABASE_SETUP.md` | Atlas and local MongoDB, scripts, backup, restore |
| `DATABASE_SCHEMA.md` | Collections, fields, indexes, relationships |
| `API_DOCUMENTATION.md` | Every endpoint, body, response and permission |
| `SECURITY.md` | Controls, the V1 review, fixes and residual limitations |
| `SAMPLE_DATA.md` | Catalogue coverage, sources, rights and gaps |
| `CHANGES.md` | What was added, replaced, kept and retired |
| `FILE_STRUCTURE.md` | What each directory and important file is for |
| `TESTING.md` | What was run, what passed, and what was not run |
| `GITHUB_GUIDE.md` | Branch, compare, replace and roll back safely |
| `DEPLOYMENT.md` | Hosting the API, client, database and uploads |
| `TROUBLESHOOTING.md` | Common Windows, database and port problems |

---

## Honest notes

- **Unit titles are placeholders** for most subjects. The 2025 scheme document
  gave unit *counts* but not titles. Units are seeded as "Unit 1" … "Unit 5" and
  flagged `titleVerified: false`; the UI marks them and an administrator can fill
  in the real titles from `/admin/catalogue`. See `SAMPLE_DATA.md`.
- **Previous Year Questions are external links only.** No generated question set
  is presented as a genuine past paper, because that would be a lie. Real papers
  are linked at their source.
- **Fourth year has no catalogue.** No reliable source was available, so those
  branches exist in the selection path but return an explicit "no verified
  subject list yet" message rather than an invented curriculum.
- **The database-backed tests were not executed by the author of this build.**
  `TESTING.md` records exactly what was and was not run, and why.
