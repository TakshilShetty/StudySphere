# Database schema

Database: **`studysphere_v2`**. Thirteen collections. Every model lives in
`models/` and is registered once through `models/index.js`.

---

## Relationship diagram

```
                    ┌───────────┐
                    │  Scheme   │   2022 / 2025 — kept strictly separate
                    └─────┬─────┘
                          │ 1:N
                    ┌─────▼──────────┐
                    │ AcademicGroup  │   cycle | branch | cluster
                    └─────┬──────────┘
                          │ 1:N
                    ┌─────▼──────────────────────┐
                    │ Subject                    │
                    │  └── units[]  (embedded)   │   stable _id per unit
                    └─────┬──────────────────────┘
                          │ 1:N  (subject + unit)
   ┌──────────────────────▼──────────────────────┐
   │ Material                                    │
   │  file{} | externalLink{} | verification{}   │
   └──┬────────┬────────┬────────┬────────┬──────┘
      │        │        │        │        │
      │ 1:N    │ 1:N    │ 1:N    │ 1:N    │ 1:N
   ┌──▼──┐ ┌───▼───┐ ┌──▼───┐ ┌──▼───┐ ┌──▼──────────────────┐
   │Review│ │Bookmark│ │Report│ │View  │ │VerificationRecord  │
   └──┬──┘ └───┬───┘ └──┬───┘ │History│ │  (append-only)     │
      │        │        │     └──┬───┘ └──┬─────────────────┘
      └────────┴────────┴────────┴────────┘
                        │ N:1
                   ┌────▼─────┐
                   │   User   │  student | senior | admin
                   │ prefs{}  │──────┐
                   └────┬─────┘      │ preferences reference
                        │ 1:N        │ Scheme, AcademicGroup, Subject[]
             ┌──────────┴─────────┐
        ┌────▼─────┐      ┌───────▼────────┐
        │ AuditLog │      │ RevokedToken   │  TTL-expired
        └──────────┘      └────────────────┘
                          ┌────────────────┐
                          │ Notification   │  N:1 User, N:1 Material
                          └────────────────┘
```

**Why units are embedded rather than their own collection.** A unit has no life
apart from its subject, it is always read with the subject, and there are at
most about ten per subject. Embedding keeps "show me this subject and its units"
to a single read. Each embedded unit still has its own `_id`, which is what a
material references and what the seed preserves across re-runs.

**Why the academic path is denormalised onto each material.** Search and
listings need the subject name, unit number and group label on every row.
Copying them avoids a join per result. Renames in the admin panel update the
copies (`controllers/adminController.js`, `updateSubject`).

---

## Scheme

An academic regulation year. A 2022-scheme subject and its 2025 replacement are
separate records with separate course codes and are never merged.

| Field | Type | Notes |
| --- | --- | --- |
| `code` | String | **unique**. `2022`, `2025` |
| `name` | String | required |
| `description` | String | |
| `isCurrent` | Boolean | one scheme is the default for new selections |
| `sourceUrl` | String | where the scheme document came from |
| `key` | String | normalised `code`, indexed |

Indexes: `code` (unique), `key`, `{ isCurrent: -1, code: 1 }`.

---

## AcademicGroup

A first-year **cycle**, or a later-year **branch** or **cluster**.

| Field | Type | Notes |
| --- | --- | --- |
| `scheme` | ObjectId → Scheme | required |
| `kind` | String | `cycle` \| `branch` \| `cluster` |
| `code` | String | `CS`, `CV`, `C-CYCLE` |
| `label` | String | spelled out in full, so CS and CV can never be confused |
| `shortLabel` | String | `CS Cluster` |
| `yearsOfStudy` | [Number] | which years offer it |
| `semesters` | [Number] | |
| `isCatalogued` | Boolean | **false** when no verified subject list exists |
| `note` | String | shown to the user when `isCatalogued` is false |
| `sortOrder` | Number | |
| `slug`, `key` | String | |

Indexes: `{ scheme, key }` (unique), `{ scheme, kind, sortOrder }`, `slug`.

`isCatalogued: false` is what makes the platform say "no verified subject list
yet" rather than inventing a curriculum.

---

## Subject

| Field | Type | Notes |
| --- | --- | --- |
| `scheme` | ObjectId → Scheme | required |
| `group` | ObjectId → AcademicGroup | required |
| `yearOfStudy` | Number | 1–4, required |
| `semester` | Number\|null | null for first-year courses not tied to one |
| `name` | String | required |
| `code` | String | `IS233AI` |
| `electiveGroup` | String | `core`, `esc`, `plc`, `etc`, `kannada`, `basket`, `elective`, `aec` |
| `credits` | Number\|null | |
| `nameKey`, `acronym`, `slug` | String | derived on validate |
| `aliases` | [String] | extra search handles |
| **`units`** | [Unit] | embedded, see below |
| `materialCount` | Number | **derived**, recomputed by `utils/counts.js` |
| `verifiedCount` | Number | **derived**, genuine current-revision badges only |
| `source`, `sourceUrl` | String | provenance for the catalogue |
| `syllabusVerified` | Boolean | confirmed against an official syllabus |
| `note` | String | |
| `isActive` | Boolean | |

### Embedded Unit

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | **stable across reseeds** — materials reference it |
| `number` | Number | 1–50 |
| `name` | String | |
| `key` | String | `unit-4`; how the seed re-finds a unit |
| `titleVerified` | Boolean | false for a placeholder title |
| `materialCount`, `verifiedCount` | Number | derived |

Indexes: `{ scheme, group, semester, nameKey }` (unique), `{ scheme, group,
yearOfStudy, semester, electiveGroup }`, `nameKey`, `acronym`, `code`, `slug`.

`subject.findUnit(id)` returns a unit only if it belongs to that subject — the
check behind every rejected subject/unit mismatch.

---

## User

| Field | Type | Notes |
| --- | --- | --- |
| `name` | String | required |
| `email` | String | **unique**, lower-cased |
| `passwordHash` | String | bcrypt cost 12, `select: false` |
| `role` | String | `student` \| `senior` \| `admin`; never set from a request |
| `usn` | String | |
| **`preferences`** | Object | the saved academic default |
| `department`, `designation` | String | senior and admin only |
| `createdBy` | ObjectId → User | who provisioned this account |
| `recentSearches` | [String] | `select: false` |
| `reputation` | Number | |
| `isActive` | Boolean | |
| `passwordChangedAt` | Date | invalidates earlier tokens |
| `sessionsRevokedAt` | Date | forced logout cutoff |
| `lastLoginAt` | Date | |
| `failedLoginCount`, `lockedUntil` | — | `select: false`; brute-force lockout |

`preferences`: `{ scheme, yearOfStudy, group, semester, electives[], completedSetup, updatedAt }`.

`toJSON` strips `passwordHash`, `passwordChangedAt`, `sessionsRevokedAt`,
`recentSearches`, `failedLoginCount` and `lockedUntil`, so none of them can
escape through a serializer by accident.

`isTokenStale(iat)` returns true when a token predates a password change or a
forced logout.

Indexes: `email` (unique), `{ role, createdAt }`, `reputation`, `name`.

---

## Material

The central collection.

| Field | Type | Notes |
| --- | --- | --- |
| `title`, `description` | String | |
| `category` | String | one of the **four** values |
| `scheme`, `group`, `subject` | ObjectId | required |
| **`unit`** | ObjectId | **required for every category** |
| `schemeName` … `unitName` | String/Number | denormalised path |
| `yearOfStudy`, `semester` | Number | |
| `examSession` | String\|null | `2024-25`; distinct from `yearOfStudy` |
| `uploader`, `uploaderName` | ObjectId → User / String | |
| `file` | Object\|null | see below |
| `externalLink` | Object\|null | `{ url, provider, note }` |
| `tags` | [String] | |
| `sourceLabel`, `sourceUrl`, `licenceNote`, `isSample` | — | provenance |
| `moderationStatus` | String | `listed` \| `hidden` \| `removed` |
| `moderationNote`, `hiddenByReports` | — | |
| **`verificationStatus`** | String | `pending` \| `verified` \| `rejected` \| `changes_requested` \| `resubmitted` |
| **`verification`** | Object | see below |
| `revision` | Number | +1 on a material change |
| `resubmittedAt` | Date | |
| `quality` | Object | `{ checks, missing, score }` — completeness only |
| `searchText`, `searchTokens` | — | rebuilt on validate, `select: false` |
| `avgRating`, `reviewCount`, `bayesRating`, `downloadCount`, `viewCount`, `reportCount`, `score` | Number | derived |

`file`: `{ storedName, originalName, size, mimeType, kind, pageCount, hash }`.
`hash` is a SHA-256 of the bytes, used for exact-duplicate detection.

`verification`: `{ verifiedBy, verifiedByName, verifiedAt, reviewedBy,
reviewedAt, comment, record, verifiedRevision }`.

**A badge requires all four:** `verificationStatus === 'verified'`,
`verification.record` set, `verification.verifiedBy` set, and
`verification.verifiedRevision === revision`. `hasGenuineBadge()` on the model
and `serializeMaterial()` both enforce it; a client has no field that can set it.

A pre-validate hook refuses a material with neither a `file` nor an
`externalLink`.

Indexes: text index `material_text` (title 10, tags 6, subjectName 5, unitName
4, description 2), `{ subject, unit, category, moderationStatus }`,
`{ subject, moderationStatus, verificationStatus }`,
`{ moderationStatus, score }`, `{ moderationStatus, createdAt }`,
`{ moderationStatus, bayesRating, reviewCount }`,
`{ moderationStatus, downloadCount }`, `{ verificationStatus, createdAt }`,
`{ uploader, createdAt }`, `searchTokens`, `file.hash`,
`{ group, semester, category }`, `schemaVersion`, `verification.verifiedAt`.

---

## VerificationRecord — append-only

Every decision, permanently.

| Field | Type |
| --- | --- |
| `material` | ObjectId → Material |
| `actor`, `actorName`, `actorRole` | the senior, or the uploader for a resubmission |
| `action` | `verified` \| `rejected` \| `changes_requested` \| `resubmitted` \| `badge_invalidated` \| `reset` |
| `fromStatus`, `toStatus` | String |
| `comment` | String |
| `revision` | Number |
| `materialTitle`, `subjectName`, `unitNumber` | snapshot, so history reads correctly after a rename |

`findOneAndUpdate`, `updateOne`, `updateMany`, `deleteOne` and `deleteMany` all
throw at the model layer. The history cannot be rewritten, by anyone, which is
what makes a badge auditable.

Indexes: `{ material, createdAt }`, `{ actor, createdAt }`, `{ action, createdAt }`.

---

## The rest

| Collection | Purpose | Key constraint |
| --- | --- | --- |
| `Review` | rating 1–5 plus a comment | `{ material, user }` unique — a second review edits the first |
| `Bookmark` | saved materials | `{ user, material }` unique |
| `Report` | a flagged material | `{ material, reporter }` unique — so auto-hide counts people, not clicks |
| `Notification` | per-user messages | `{ user, readAt, createdAt }` |
| `ViewHistory` | continue-reading | `{ user, material }` unique |
| `AuditLog` | role changes, provisioning, moderation | `{ createdAt }`, `{ actor, createdAt }`, `{ action, createdAt }` |
| `RevokedToken` | logged-out token ids | `jti` unique; **TTL index** on `expiresAt` removes it once the token would have expired anyway |

---

## Deletion policy

Nothing destructive happens by default.

| Action | What actually happens |
| --- | --- |
| Student removes their material | `moderationStatus: 'removed'`. The record, its reviews and its history stay. |
| Admin removes a material | the same |
| Admin hides a material | `moderationStatus: 'hidden'`. Verification untouched; it reappears unchanged if listed again. |
| Admin deletes a unit | **refused** while it holds material (HTTP 409) |
| Reseeding the catalogue | a unit that left the catalogue is removed **only if empty** |
| Account deactivated | `isActive: false` and sessions ended; uploads stay |
| File replaced | the old file is unlinked from disk, the badge is withdrawn, revision +1 |

Partial-failure handling worth knowing about:

- An upload that fails validation **after** the file was written has the file
  deleted before the error is returned (`controllers/materialController.js`),
  so a rejected upload never leaves an orphan on disk.
- A verification decision writes the `VerificationRecord` **before** the badge
  fields, so a badge can never point at a decision that was not stored.
- The status change itself is a conditional update matching the current
  revision and status, so two seniors deciding simultaneously cannot both win.

---

## Keeping counts honest

`utils/counts.js` recomputes `materialCount` and `verifiedCount` for a subject
and each of its units from the materials themselves. It runs after every
upload, edit, decision, moderation change and removal.

The verified count matches only:

```javascript
{
  moderationStatus: 'listed',
  verificationStatus: 'verified',
  'verification.record': { $ne: null },
  'verification.verifiedBy': { $ne: null },
  $expr: { $eq: ['$verification.verifiedRevision', '$revision'] }
}
```

So a badge lost to a later edit stops being counted immediately, and one
verified note never certifies a whole subject.

`npm run db:validate` recomputes every count and reports whether any were wrong.
