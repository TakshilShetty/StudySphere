# API reference

Base URL `/api`. Everything speaks JSON except file preview and download.

**Success**

```json
{ "success": true, "message": "optional", "data": { } }
```

**Failure**

```json
{ "success": false, "message": "Human readable", "errors": { "field": "why" } }
```

Internal details never reach the client: stack traces, driver messages and file
paths are logged server-side only.

## Authentication

Send `Authorization: Bearer <token>`. On every protected request the server
verifies the signature, algorithm, expiry, issuer and audience, checks the
token id against the revocation list, loads the account, and **reads the role
from the database**. Editing a token or sending a `role` field changes nothing.

| Mark | Meaning |
| --- | --- |
| — | public |
| 🔒 | signed in |
| 🛡️ | Senior Verifier |
| ⚙️ | administrator |
| 👤 | owner or administrator |

Rate limits: 600 requests / 15 min overall; 10 / 15 min on credential routes;
30 uploads / hour; 120 searches / minute.

---

## Auth

### `POST /auth/register`

```json
{ "name": "A Student", "email": "a@example.com", "password": "Str0ng-Passphrase!", "usn": "1RV24CS000" }
```

`201` → `{ user, token }`. **The role is always `student`.** A `role` or
`reputation` field in the body is ignored.

Password rules: at least 10 characters, at most 128, three of the four
character classes, and not an obvious choice. `400` with `errors.password`.

### `POST /auth/login`

```json
{ "email": "a@example.com", "password": "…", "portal": "senior" }
```

`portal: "senior"` only changes the error when the account is not a senior
(`403`). It grants nothing.

`200` → `{ user, token }`. `401` for a wrong password **or** an unknown email,
with identical wording, so accounts cannot be enumerated. `429` after 8 failed
attempts (locked 15 minutes). `403` if deactivated.

### `POST /auth/logout` 🔒

Revokes the presented token by id. It stops working immediately.

### `POST /auth/logout-all` 🔒

Ends every session for the account.

### `GET /auth/me` 🔒 · `PATCH /auth/me` 🔒

`PATCH` accepts `name` and `usn` only. `role`, `reputation`, `isActive` and
every verification field are absent from the allow-list.

### `PUT /auth/preferences` 🔒

```json
{ "schemeId": "…", "yearOfStudy": 2, "groupId": "…", "semester": 3, "electives": ["…"] }
```

The semester must belong to the year (`400`), and each elective must be a real
non-core subject (`400`).

### `POST /auth/change-password` 🔒

```json
{ "currentPassword": "…", "newPassword": "…" }
```

Requires the current password (`401` if wrong). Stamps `passwordChangedAt`, so
every earlier token stops working, and returns a fresh token so the caller is
not logged out by their own change.

---

## Academics

### `GET /academics/bootstrap`

Schemes, years with their semesters, the four categories, elective families.

### `GET /academics/groups?schemeId=&yearOfStudy=&kind=`

First year returns cycles; later years return branches and clusters.

### `GET /academics/subjects?groupId=&yearOfStudy=&semester=&schemeId=&electiveGroup=`

`groupId` is required (`400` without it).

```json
{
  "group": { },
  "catalogueAvailable": false,
  "catalogueNote": "No verified subject list has been added for this branch yet.",
  "subjects": [],
  "electives": []
}
```

`catalogueAvailable: false` is how an uncatalogued combination reports itself.
No curriculum is ever invented to fill the gap.

### `GET /academics/subjects/:id`

The subject with every unit, each carrying `materialCount`, `verifiedCount` and
`titleVerified`.

### `GET /academics/subjects/:id/units/:unitId`

`404` if the unit does not belong to that subject. Returns **all four**
categories with counts, including zeros.

### `GET /academics/my-subjects` 🔒

The saved academic default: core subjects plus only the electives this student
chose.

---

## Materials

### `GET /materials?subjectId=&unitId=&groupId=&category=&verifiedOnly=&sort=&page=&limit=`

`sort`: `relevance` (default, trust score) \| `rating` \| `reviews` \|
`newest` \| `downloads` \| `verified`.

Rejected and removed material never appears. Under
`REQUIRE_VERIFICATION_TO_PUBLISH=true`, only verified material is listed.

### `GET /materials/:id`

Adds `related`, `myReview`, `isBookmarked`, and `verificationHistory` — the
history only for the uploader and staff. `404` if the viewer may not see it
(not `403`, so the existence of hidden material is not disclosed).

### `GET /materials/upload-checklist`

The pre-submit checklist, the four categories, the size limit and accepted
types.

### `POST /materials/check-duplicate` 🔒

```json
{ "title": "…", "subjectId": "…", "unitId": "…", "category": "notes" }
```

Title-similarity warnings before the file is sent.

### `POST /materials` 🔒 — `multipart/form-data`

Fields: `title`\*, `description`, `category`\*, `subjectId`\*, `unitId`\*,
`examSession`, `tags`, `file`\*.

The whole academic path is re-validated from stored ids. Refused with `400`:

- no `unitId` — **a unit is mandatory for every category**
- a unit that belongs to a different subject
- a category outside the four
- a file whose **bytes** are not a real PDF, DOCX or PPTX

`409` when the identical file already exists in that unit. `413` over the size
limit.

Always created `pending`, revision 1, no badge. A `verificationStatus` field in
the body is ignored.

A file written before a later validation failure is deleted before the error
returns, so a rejected upload leaves nothing on disk.

### `PATCH /materials/:id` 👤 — JSON or multipart

Accepts `title`, `description`, `category`, `subjectId`, `unitId`,
`examSession`, `tags`, and optionally a replacement `file`.

**Badge consequences.** If the material was verified and the change is material
(file, title, unit or category), the badge is withdrawn, `revision` increases,
status returns to `pending`, and a `badge_invalidated` record is written. The
response says so. Editing only the description or tags leaves the badge alone.

`403` if the caller is neither the owner nor an administrator.

### `DELETE /materials/:id` 👤

Soft removal (`moderationStatus: 'removed'`). History is kept.

### `GET /materials/:id/preview` · `GET /materials/:id/download`

Streams the file after checking visibility. `inline` for preview, `attachment`
for download, `X-Content-Type-Options: nosniff`, sanitised filename. `410` if
the record exists but the file is missing from disk. `400` for an
external-link-only entry.

Uploads are **not** served statically. There is no URL that reaches the folder.

### `GET /materials/mine?status=` 🔒

The caller's own uploads, including pending and rejected, with reviewer
feedback and per-status counts.

---

## Engagement

| Endpoint | Notes |
| --- | --- |
| `GET /materials/:id/reviews` | public |
| `POST /materials/:id/reviews` 🔒 | `{ rating: 1–5, comment }`. One per user; a repeat edits it. `403` on your own upload. |
| `DELETE /materials/:id/reviews` 🔒 | removes the caller's review |
| `POST /materials/:id/bookmark` 🔒 | toggles |
| `GET /bookmarks` 🔒 | |
| `POST /materials/:id/report` 🔒 | `{ reason, details }`. `409` if already reported by this user. Auto-hides past the threshold. |
| `GET /notifications` 🔒 | with `unread` |
| `POST /notifications/read` 🔒 | `{ id }` or `{}` for all |

---

## Search

### `GET /search?q=&category=&verifiedOnly=&sort=&subjectId=&unitId=&page=`

Understands abbreviations, unit numbers, category words and single-word typos.

```json
{
  "query": "DSA Unit 4",
  "interpreted": { "unitNumber": 4, "category": null, "semester": null, "expandedTerms": ["dsa","data","structures"] },
  "didYouMean": null,
  "materials": [],
  "categoryCounts": [],
  "pagination": { }
}
```

Explicit filters always beat anything inferred from the text. Visibility applies
to results, facet counts and suggestions alike.

### `GET /search/suggest?q=`

Subject and unit suggestions. Only catalogued subjects are suggested.

---

## Senior portal 🛡️

Every route requires a real senior account; the role is read from the database.

| Endpoint | Notes |
| --- | --- |
| `GET /senior/dashboard` | queue sizes, this reviewer's decisions, longest wait |
| `GET /senior/queue?status=&page=` | `pending` \| `resubmitted` \| `changes_requested` \| `verified` \| `rejected` |
| `GET /senior/materials/:id` | document, path, uploader, revision, full history, `canDecide` |
| `GET /senior/history` | this reviewer's decisions |

### `POST /senior/materials/:id/decision` 🛡️

```json
{ "decision": "verify", "comment": "Accurate and complete.", "revision": 1 }
```

`decision`: `verify` \| `reject` \| `request_changes`. A comment of at least 10
characters is required for the latter two.

Guards, in order:

| Condition | Status |
| --- | --- |
| reviewing your own upload | `403` |
| `revision` missing | `400` |
| `revision` is not the current one | `409` with `currentRevision` |
| the same decision already recorded for this revision | `409` |
| another reviewer won the race | `409` |

The last is a conditional update matched on revision **and** current status, so
exactly one of two simultaneous decisions succeeds.

On success: a `VerificationRecord` is written **first**, then the badge fields;
counts are recomputed; the uploader is notified; the change is pushed over SSE.

This endpoint and the sample-data seed share one implementation
(`utils/verification.js`), so a demonstration badge is produced by exactly the
same workflow as a real one.

---

## Administration ⚙️

| Endpoint | Notes |
| --- | --- |
| `GET /admin/overview` | counts by role, material and verification state |
| `GET /admin/users?role=&q=` | |
| `POST /admin/seniors` | `{ name, email, password, department, designation }` — the only in-app way to create a senior |
| `PATCH /admin/users/:id` | `role`, `isActive`, `department`, `designation`. **You cannot demote or deactivate yourself** (`400`), and the last active administrator cannot be demoted. A role change ends that account's sessions. |
| `POST /admin/subjects` | requires at least one unit |
| `PATCH /admin/subjects/:id` | renaming updates the copies on every material; removing a unit that holds material is refused (`409`) |
| `GET /admin/reports` · `PATCH /admin/reports/:id` | `{ action: "resolve" \| "dismiss", note }` — the reporter is notified |
| `PATCH /admin/materials/:id/moderation` | `{ status: "listed" \| "hidden" \| "removed", note }`. Independent of verification. |
| `GET /admin/audit` | role changes, provisioning, moderation, decisions |
| `GET /admin/verification-history` | every decision platform-wide |

---

## Live updates

### `GET /events` 🔒 — `text/event-stream`

One stream per signed-in browser. EventSource cannot send an Authorization
header, so the client reads it with `fetch` (`client/src/hooks/useLiveUpdates.ts`).

```
data: {"kind":"verification_changed","materialId":"…","subjectId":"…","unitId":"…","status":"verified","at":"…"}

data: {"kind":"notification","type":"material_verified","title":"…"}
```

A comment every 25 seconds keeps proxies from closing an idle stream; the client
reconnects with a capped backoff. This is what makes an already-open student
dashboard update when a senior acts in a different session.

---

## Status codes

| Code | Meaning here |
| --- | --- |
| `400` | validation, including a subject/unit mismatch or a missing unit |
| `401` | not signed in, or the session has ended |
| `403` | signed in, but not permitted (wrong role, not the owner, self-review) |
| `404` | not found, **or** found but not visible to this viewer |
| `409` | duplicate, stale revision, or a lost race |
| `410` | the record exists but its file is gone from disk |
| `413` | file too large |
| `429` | rate limited |
| `500` | unexpected; details are logged, not returned |
