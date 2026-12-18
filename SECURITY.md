# Security

What was reviewed, what was changed, what was tested, and what is still open.

**No claim of absolute security is made.** This is a student project reviewed
by one person in an isolated environment, not an audited production system.

---

## The three things people confuse

This trips up almost everyone, so it is first.

| | What it is | Where it lives | What it proves |
| --- | --- | --- | --- |
| **Browser-visible configuration** | `VITE_*` variables, the API base path | compiled **into the JavaScript bundle**, readable by anyone | nothing |
| **A private server secret** | `JWT_SECRET`, `MONGO_URI` | `.env` on the server only, never sent to a browser | the server signed this token |
| **A valid user session** | a JWT the server issued and can verify | the user's browser | **this specific account is signed in** |

Consequences built into this project:

- **An API key alone never authenticates anyone.** There is no "API key"
  concept. The only credential is a session token the server signed.
- **Changing a value in localStorage grants nothing.** The token is signed; a
  modified one fails verification. The client's idea of its own role is used
  only to decide which menu items to draw.
- **The role is never read from the token.** `middleware/auth.js` loads the
  account from the database on every request. A token forged with
  `{"role":"admin"}` is still that user's role, or invalid.

---

## Findings from the V1 review, and what was done

V1 was already reasonably careful; most of these are hardening rather than
exploitable holes.

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| 1 | Logout was client-side only; the token stayed valid until expiry. A token copied before logout kept working. | **High** | **Fixed.** Each token carries a unique `jti`; logout records it in `RevokedToken` and `authenticate()` refuses it. A TTL index removes the entry once the token would have expired anyway. |
| 2 | JWT verification did not pin the algorithm, issuer or audience. | **Medium** | **Fixed.** `jwt.verify` now pins `algorithms: ['HS256']`, `issuer` and `audience`. An `alg: none` token is rejected (test in `tests/api/auth.test.js`). |
| 3 | No forced logout. An administrator could not end a compromised session. | **Medium** | **Fixed.** `sessionsRevokedAt` on the user; a role change or deactivation sets it, and `isTokenStale()` refuses earlier tokens. |
| 4 | Password policy was length-only, so `password123` was accepted. | **Medium** | **Fixed.** 10–128 characters, three of four character classes, and a common-password list. |
| 5 | No brute-force lockout. | **Medium** | **Fixed.** 8 failures locks an account for 15 minutes, on top of the per-IP rate limit. |
| 6 | Question papers could be uploaded with no unit, so material could sit outside the hierarchy. | **Medium** | **Fixed by design.** `unit` is `required` on the model and re-validated against the subject's own units. |
| 7 | Upload trusted the client-supplied subject/unit pair. | **Medium** | **Fixed.** `utils/academicPath.js` re-resolves the whole path from stored ids on every create and edit. |
| 8 | A senior could review their own upload. | **Medium** | **Fixed.** Refused in `utils/verification.js` and the control is disabled in the UI. |
| 9 | Two seniors acting at once could both succeed; a stale approval could land on changed content. | **Medium** | **Fixed.** The decision names the revision the reviewer saw; the status change is a conditional update matched on revision and current status. |
| 10 | Changing an approved file left the badge in place. | **High** (trust) | **Fixed.** A material change after approval withdraws the badge, increments the revision and re-queues it. |
| 11 | Verification history could be edited through the model. | **Medium** | **Fixed.** Update and delete hooks throw on `VerificationRecord`. |
| 12 | No audit trail for role changes or moderation. | **Low** | **Fixed.** `AuditLog`, readable at `/api/admin/audit`. |
| 13 | `.env.example` shipped a working default admin password. | **Medium** | **Fixed.** `ADMIN_PASSWORD` is empty and `seed:admin` refuses to invent one. |
| 14 | Error responses could leak driver text. | **Low** | **Fixed.** `middleware/errorHandler.js` maps everything to safe messages; details are logged only. |
| 15 | `path.basename` does not treat `\` as a separator on POSIX, so a Windows-style `..\..\.env` survived as a literal filename. | **Low** | **Fixed during this build.** Both separators are normalised and a stored name must match `^[A-Za-z0-9_-]+\.[A-Za-z0-9]+$`. Found by `tests/unit/security.test.js`. |

---

## Controls in place

### Authentication

- bcrypt, cost factor 12.
- `passwordHash` is `select: false` and stripped in `toJSON`.
- Tokens: HS256, pinned algorithm, issuer and audience, 7-day default expiry.
- Revocation by token id on logout; cutoff timestamps for password change and
  forced logout.
- Identical response for an unknown email and a wrong password.
- 10 attempts per IP per 15 minutes, plus per-account lockout.

### Authorisation

Checked on **every** protected endpoint, in this order: signed in → role (from
the database) → ownership → object visibility.

- `requireRole('senior')` guards the whole senior router; `requireRole('admin')`
  the admin router.
- Ownership is checked for edit, replace and delete.
- `404`, not `403`, for material the viewer may not see, so hidden material is
  not disclosed by its status code.
- An administrator cannot demote or deactivate themselves, and the last active
  administrator cannot be demoted.

### Mass assignment

Every write pulls fields through `pick(body, [...])` with an explicit allow-list.
`role`, `reputation`, `isActive`, `verificationStatus`, `verification.*`,
`score` and the counts appear in no allow-list anywhere. Tested in
`tests/unit/security.test.js` and `tests/api/auth.test.js`.

### Injection

- **NoSQL**: `sanitizeInput` strips keys beginning with `$` and replaces dots,
  recursively, on body, params and query. `{"email":{"$gt":""}}` becomes
  `{"email":{}}`.
- **XSS**: user text goes through `stripTags` before storage; React escapes on
  render; CSP keeps `script-src` at `'self'` with no inline script.
- **Regex**: user input in a `RegExp` is escaped by `escapeRegex`.
- **ObjectId**: validated before reaching the database.

### Headers and CORS

Helmet with an explicit CSP: `default-src 'self'`, `script-src 'self'`,
`object-src 'none'`, `frame-ancestors 'self'`, `base-uri 'self'`,
`form-action 'self'`. `worker-src` allows `blob:` for PDF.js.

CORS applies to `/api` only, with an explicit origin list from `.env` and
`credentials: false`.

### CSRF

The API accepts credentials **only** in an `Authorization` header, never a
cookie. A cross-site form submission cannot attach that header, so classic CSRF
does not apply. If cookie auth is ever added, CSRF tokens become mandatory.

### Uploads

- Extension and declared MIME are a first gate only.
- The authoritative check reads the **bytes**: `%PDF-` for PDF, the ZIP magic
  plus an inspection of the container for DOCX and PPTX. A renamed executable is
  rejected (verified).
- Stored under a random 24-byte name with a neutral extension; the uploader's
  filename is never used on disk.
- Size limit `MAX_FILE_SIZE_MB` (default 20), one file, bounded fields.
- Path traversal: only the final path segment is used, both separators are
  normalised, the name must match a strict pattern, and the resolved path must
  still be inside `UPLOAD_DIR`.
- **Files are never served statically.** There is no route that reaches the
  folder; both preview and download check visibility first.
- SHA-256 of every file, so an exact duplicate is caught.

**Malware scanning is not implemented.** For anything beyond coursework, scan on
upload with ClamAV or a hosted service before the file becomes downloadable.
This project accepts PDF, DOCX and PPTX, all of which can carry active content.

### Secrets

- `.env` is in `.gitignore`; `.env.example` holds placeholders only.
- No default password for any account.
- `getJwtSecret()` refuses to boot on a missing, short or placeholder secret.
- Secrets are never logged; `db:validate` prints the database name, never the
  connection string.

**Rotating `JWT_SECRET`** invalidates every session at once — the correct
response to a suspected leak:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
# replace JWT_SECRET in .env, restart the server
```

For a single compromised account, deactivate it in the admin panel; that sets
`sessionsRevokedAt` and ends its sessions immediately.

---

## Dependencies

11 runtime packages, all mainstream and current at build time: express,
mongoose, bcryptjs, jsonwebtoken, multer, helmet, cors, compression, morgan,
dotenv, express-rate-limit.

```powershell
npm audit
npm --prefix client audit
npm outdated
```

`npm audit` is advisory. Read what a finding actually says before acting: a
high-severity advisory in a build-only dependency is usually not reachable at
runtime, and `npm audit fix --force` can break the project.

---

## How the defensive testing was done

Against local, isolated fixtures only. Nothing was run against any live or
third-party system, and no production data was involved.

| Check | Result |
| --- | --- |
| Register with `role: "admin"` in the body | role is `student` |
| `PATCH /auth/me` with `role`, `reputation`, `isActive` | ignored |
| Forged `alg: none` token | `401` |
| Token with a flipped signature byte | `401` |
| Token after logout | `401` |
| Token issued before a password change | `401` |
| Student calling `/api/senior/*` | `403` |
| Student calling `/api/admin/subjects` | `403` |
| Senior verifying their own upload | `403` |
| Stale revision approval | `409` |
| Two seniors deciding at once | exactly one `200`, one `409` |
| Editing someone else's material | `403` |
| Upload with no `unitId` | `400` |
| Unit from a different subject | `400` |
| Renamed executable as `.pdf` | `400` |
| Client-supplied `verificationStatus: "verified"` | ignored; stays `pending` |
| `{"email":{"$gt":""}}` at login | treated as a value, not an operator |
| `GET /uploads/<storedName>` and variants | not served |
| `../../server.js` as a stored name | refused |

**Status of these checks:** the unit-level ones
(`tests/unit/security.test.js`, 18 assertions) **were executed and pass**. The
HTTP-level ones are written in `tests/api/` but **were not executed during this
build**, because the sandbox could not download the MongoDB binary that the
test harness needs. Run `npm test` on your machine to execute them. See
`TESTING.md` — nothing is reported here as passing that was not actually run.

---

## Known limitations

1. **No malware scanning.** See above.
2. **The database-backed tests are unverified by the author.** They are written
   and should pass; they have not been observed to.
3. **Rate limiting is in-process.** Behind more than one server instance it
   counts per instance. Use a shared store (Redis) in that case.
4. **No email verification.** Anyone can register with any address. Set
   `SENIOR_EMAIL_DOMAINS` to restrict at least senior accounts.
5. **No password reset flow.** Deliberate: a reset flow needs email delivery,
   which this project does not have, and a half-built one is a liability. An
   administrator can create a replacement account meanwhile.
6. **No 2FA.**
7. **PDF preview renders in an iframe** from a same-origin blob URL. CSP keeps
   `object-src 'none'` and scripts at `'self'`, but a browser PDF engine is a
   large attack surface. Scanning on upload is the real mitigation.
8. **Audit logs are not tamper-proof.** An administrator with database access
   could alter them. Ship them off-host if that matters.
9. **Account enumeration via registration.** Login does not leak, but
   registration returns `409` for an existing email. Removing that would make
   the form much worse; the trade-off is deliberate.
10. **The catalogue is partly unverified.** A security-adjacent integrity point
    rather than a vulnerability: unit titles are placeholders and some course
    codes come from circulation rather than an official syllabus. Every record
    carries `source` and `syllabusVerified` so this is visible rather than
    hidden. See `SAMPLE_DATA.md`.
