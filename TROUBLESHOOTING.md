# Troubleshooting

Grouped by where the problem shows up. Each entry: the message, the cause, the fix.

---

## Node and npm

### `'node' is not recognized as the name of a cmdlet`

Node is not installed, or PowerShell has not picked up the PATH change.

**Close every PowerShell window and open a new one.** The installer edits PATH,
and open shells do not see it. Then `node --version`. If it still fails,
reinstall from <https://nodejs.org> and tick "Add to PATH".

### `npm install` fails with `EPERM: operation not permitted`

Something is holding the files: OneDrive sync, an antivirus scan, or a running
`npm run dev`.

```powershell
# Stop any running server (Ctrl+C), then
Remove-Item -Recurse -Force node_modules
Remove-Item -Force package-lock.json   # only if the error persists
npm install
```

Move the project out of a OneDrive-synced folder. `C:\dev\` is a good home.

### `npm ERR! code ERESOLVE`

A peer-dependency conflict, usually after editing `package.json`.

```powershell
npm install --legacy-peer-deps
```

If that is needed, something is genuinely mismatched. Check which package by
reading the error above the suggestion.

### `Error: Cannot find module 'express'`

Dependencies are not installed, or you are in the wrong folder.

```powershell
Get-Location          # should be the project root
Test-Path .\node_modules
npm install
```

For client errors, run `npm run client:install` — the client has its own
`node_modules`.

---

## Database

### `MONGO_URI is not set`

There is no `.env`, or it has no `MONGO_URI` line.

```powershell
Test-Path .\.env
Copy-Item .env.example .env    # then edit it
```

### `Refusing to continue: connected to database "test" but EXPECTED_DB_NAME is "studysphere_v2"`

Working as intended — this guard is what stops a script touching the wrong
database.

Your connection string has no database name. Add `/studysphere_v2` before the
`?`:

```
mongodb+srv://user:pass@cluster.mongodb.net/studysphere_v2?retryWrites=true&w=majority
```

### `MongoServerError: bad auth : authentication failed`

Wrong username or password, or an unencoded special character.

1. Check them in Atlas under **Database Access**.
2. If the password contains `@ : / ? # [ ] %`, percent-encode it:

```powershell
node -e "console.log(encodeURIComponent('YourPasswordHere'))"
```

3. Confirm the user has `readWrite` on `studysphere_v2`.

### `MongooseServerSelectionError: connect ECONNREFUSED 127.0.0.1:27017`

Local MongoDB is not running.

```powershell
Get-Service MongoDB
Start-Service MongoDB            # PowerShell as Administrator
Set-Service MongoDB -StartupType Automatic
```

### Connection hangs, then times out (local)

`localhost` resolved to IPv6 `::1`, MongoDB listens on IPv4.

Use `mongodb://127.0.0.1:27017/studysphere_v2` rather than `localhost`.

### `MongooseServerSelectionError` with Atlas

Your IP is not allowed, usually because it changed.

Atlas → **Network Access** → **Add Current IP Address**. Also check you are not
on a network that blocks outbound 27017; try a phone hotspot to confirm.

### The database does not appear in Compass

Expected until something is written. MongoDB creates a database lazily.

```powershell
npm run db:init         # creates the collections; now it appears
```

### `npm run seed:academics` says "The catalogue is empty"

Wrong script order.

```powershell
npm run db:init
npm run seed:academics
```

### `npm run seed:materials` says "No administrator exists"

Correct order:

```powershell
npm run seed:admin
npm run create:senior
npm run seed:materials
```

Materials are attributed to real accounts and reviewed by a real senior, so the
accounts must exist first.

---

## Authentication

### `JWT_SECRET is missing or too weak`

The secret is absent, under 32 characters, or still the placeholder.

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Paste it into `.env` as `JWT_SECRET=` and restart.

### `npm run seed:admin` → "No password supplied"

Deliberate: there is no default administrator password anywhere.

Set `ADMIN_PASSWORD` in `.env`, or run the command in a terminal where you can
type one. At least 10 characters with three of: upper case, lower case, digits,
symbols.

### Signed out constantly

Possible causes:

1. `JWT_SECRET` changed — every existing token became invalid. Expected; sign
   in again.
2. The server restarted with a different `.env`.
3. The browser blocks `localStorage` (private mode, strict privacy settings).
4. You used "Sign out everywhere" on another device.

### `Email or password is incorrect`, but they are right

- Check the email for a typo; it is case-insensitive but must otherwise match.
- Your account may be deactivated — ask an administrator.
- After 8 failed attempts the account locks for 15 minutes.

### Senior sign-in says "This portal is for Senior Verifier accounts"

The account is a student. Senior accounts are created by an administrator:

```powershell
npm run create:senior
```

or **Admin → Users → New Senior Verifier**. Public registration can never
produce one.

---

## Ports and servers

### `Error: listen EADDRINUSE: address already in use :::5000`

Something is on port 5000, usually a server you did not stop.

```powershell
# Find it
Get-NetTCPConnection -LocalPort 5000 | Select-Object OwningProcess
Get-Process -Id <OwningProcess>

# Stop it
Stop-Process -Id <OwningProcess> -Force
```

Or change `PORT=5001` in `.env` — but then update the Vite proxy target in
`client/vite.config.ts` to match.

### Port 5173 in use

Vite picks the next free port and prints it. Use the URL it printed.

### The client loads but every request fails

The API is not running, or the proxy target is wrong.

1. Is `npm run dev` running in another terminal?
2. Does <http://localhost:5000/api/health> return `{"status":"ok"}`?
3. Does the `proxy` target in `client/vite.config.ts` match your `PORT`?

### CORS errors in the browser console

You are serving the client from an origin the API does not allow.

For development, use the Vite dev server (port 5173) — it proxies `/api`, so
there is no CORS at all. If you must use another origin, add it to
`CORS_ORIGIN` in `.env` and restart the API.

---

## Uploads

### "That file is not a valid PDF, Word (.docx) or PowerPoint (.pptx) document"

The file's **contents** are not what its name claims. The check reads the bytes
deliberately.

Common causes: a renamed file, a corrupted download, or a `.doc` (old format)
renamed to `.docx`. Open it, then re-save as a real PDF or `.docx`.

### "This file is really a PDF but was named .docx"

Rename it with the correct extension and upload again.

### `413` / "That file is larger than the 20 MB limit"

Compress it, or raise `MAX_FILE_SIZE_MB` in `.env` and restart.

Behind Nginx, also raise `client_max_body_size` — otherwise the proxy rejects
it before Express sees it.

### "This exact file is already uploaded to this unit"

Content-hash duplicate detection. The same bytes already exist there. If it
genuinely belongs in another unit or category, change that first.

### Downloads return `410 Gone`

The database record exists but the file is missing from disk.

In production this nearly always means **ephemeral storage**: the host wiped
the folder on deploy or restart. See `DEPLOYMENT.md`.

Locally, check `UPLOAD_DIR` points where you think:

```powershell
node -e "require('dotenv').config(); console.log(require('./config/constants').UPLOAD.DIR)"
```

---

## Verification

### "You cannot review your own upload"

Working as intended. Another Senior Verifier must review it.

### "This submission changed while you were reviewing it"

The uploader edited it after you opened the review page. Click **Reload the
current version** and decide on what is actually there now.

### "Another reviewer acted on this submission first"

Two seniors decided at the same moment. One succeeded. Reload the queue.

### A badge disappeared after an edit

Working as intended. Changing the file, title, unit or category of approved
material withdraws the badge and re-queues it as a new revision. Editing only
the description or tags does not.

### A subject shows fewer verified than expected

The verified count only includes badges on the **current** revision. A material
edited since approval stops counting until it is reviewed again.

```powershell
npm run db:validate      # reports badges attached to an older revision
```

---

## Frontend

### Blank page, console says `Failed to fetch dynamically imported module`

A stale build. Hard-refresh with **Ctrl + Shift + R**, or:

```powershell
Remove-Item -Recurse -Force client\dist
npm run client:build
```

### `tsc` errors about unused variables

`noUnusedLocals` and `noUnusedParameters` are on deliberately. Remove the
unused import or variable; do not switch the flags off.

### Tailwind classes do nothing

The file is outside the `content` globs in `client/tailwind.config.js`. It
scans `./index.html` and `./src/**/*.{ts,tsx}`. Restart the dev server after
editing that config.

### Dark mode does not stick

The theme is in `localStorage` under `studysphere.theme`. Private browsing and
strict privacy settings block it. "Match my device" still works, since it reads
the system preference.

### The dashboard does not update when a senior verifies something

Server-sent events are not reaching the browser.

1. Is the API running?
2. In DevTools → Network, is `/api/events` open and pending (not failed)?
3. Behind a proxy, buffering must be off for that path — `DEPLOYMENT.md` has
   the Nginx block.
4. Some serverless hosts do not support long-lived responses at all. Refreshing
   the page still shows the correct data.

---

## Tests

### `npm test` hangs or fails downloading MongoDB

`mongodb-memory-server` downloads a binary on first use. If your network blocks
it, point the tests at a scratch database instead:

```powershell
$env:TEST_MONGO_URI="mongodb://127.0.0.1:27017/studysphere_v2_test"
npm run test:api
```

That database is dropped at the end. **Never point it at `studysphere_v2`.**

Unit tests need no database and always work:

```powershell
npm run test:unit
```

---

## Still stuck

```powershell
node --version
npm --version
Get-Location
Test-Path .\.env
npm run db:validate
```

`db:validate` is read-only and prints the connected database name, the
collection counts, the index state and any integrity problems — without ever
printing a credential. It is the fastest way to see what the server actually
sees.
