# Database setup

Two paths: **MongoDB Atlas** (cloud) or **local Community Server**. Pick one.
Both end with a connection string ending in `/studysphere_v2`.

> **The V1 database is never touched.** Every script in this project connects
> with `EXPECTED_DB_NAME` enforced and refuses to run if the database name does
> not match, so a mistyped connection string stops rather than writing to the
> wrong place.

---

## Path A — MongoDB Atlas

### A1. Account and cluster

1. Sign up at <https://www.mongodb.com/cloud/atlas/register>.
2. Create a **project** (any name, e.g. `studysphere`).
3. **Build a Database** → choose the free **M0** tier → pick a region near you
   → **Create**.

### A2. A least-privilege database user

Atlas has two separate kinds of login. Keep them apart:

- Your **Atlas account** signs you into the website.
- A **database user** is what the application authenticates with.

Create a database user:

1. **Security → Database Access → Add New Database User**.
2. Authentication Method: **Password**.
3. Username: `studysphere_app` (not your own name).
4. Password: click **Autogenerate Secure Password** and copy it somewhere safe.
5. Database User Privileges: **Specific Privileges** → `readWrite` on database
   `studysphere_v2`. Do not grant `atlasAdmin`; the application never needs it.
6. **Add User**.

### A3. Restrict network access

1. **Security → Network Access → Add IP Address**.
2. Choose **Add Current IP Address**.
3. Avoid `0.0.0.0/0` ("allow from anywhere"). If your home IP changes often,
   re-add the current one rather than opening it to the internet.

### A4. The connection string

1. **Database → Connect → Drivers**, driver **Node.js**.
2. Copy the string. It looks like:

```
mongodb+srv://studysphere_app:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority
```

3. Replace `<password>` with the real password.
4. **Insert the database name before the `?`**:

```
mongodb+srv://studysphere_app:PASSWORD@cluster0.xxxxx.mongodb.net/studysphere_v2?retryWrites=true&w=majority
```

That `/studysphere_v2` is what decides which database you get. Without it you
land in `test`, and the setup scripts will refuse to run.

### A5. Percent-encode a password with special characters

If the password contains `@ : / ? # [ ] %` it must be encoded, or the string
parses wrongly. Generate the encoded form:

```powershell
node -e "console.log(encodeURIComponent('PasteYourPasswordHere'))"
```

Use the output in place of the raw password. Common replacements:

| Character | Encoded |
| --- | --- |
| `@` | `%40` |
| `:` | `%3A` |
| `/` | `%2F` |
| `#` | `%23` |
| `?` | `%3F` |
| `%` | `%25` |

### A6. Put it in `.env` and test

```ini
MONGO_URI=mongodb+srv://studysphere_app:PASSWORD@cluster0.xxxxx.mongodb.net/studysphere_v2?retryWrites=true&w=majority
EXPECTED_DB_NAME=studysphere_v2
```

```powershell
npm run db:init
```

A successful run prints the host and database name without ever printing the
password.

---

## Path B — Local MongoDB Community Server

### B1. Install

1. <https://www.mongodb.com/try/download/community>, pick **Windows**,
   package **msi**.
2. Run the installer. On the service screen keep **"Install MongoD as a
   Service"** ticked, as **Network Service User**.
3. Keep **"Install MongoDB Compass"** ticked. Compass is the graphical client.

### B2. Check the service is running

```powershell
Get-Service MongoDB
```

`Status` should be `Running`. If it is `Stopped`, open PowerShell **as
Administrator**:

```powershell
Start-Service MongoDB
Set-Service MongoDB -StartupType Automatic
```

### B3. Connection string

```ini
MONGO_URI=mongodb://127.0.0.1:27017/studysphere_v2
EXPECTED_DB_NAME=studysphere_v2
```

Use `127.0.0.1` rather than `localhost`: on some Windows setups `localhost`
resolves to IPv6 `::1` first, MongoDB listens on IPv4 only, and the connection
hangs for ten seconds before failing.

### B4. Is a replica set needed?

**No.** This project uses no multi-document transactions and no change streams,
so a standalone `mongod` is enough.

If you later add transactions, a single-node replica set is the minimum. Stop
the service, add to `C:\Program Files\MongoDB\Server\<version>\bin\mongod.cfg`:

```yaml
replication:
  replSetName: rs0
```

restart the service, then run once:

```powershell
mongosh --eval "rs.initiate()"
```

and change the connection string to
`mongodb://127.0.0.1:27017/studysphere_v2?replicaSet=rs0`.

---

## When the database and collections actually appear

This surprises people, so it is worth stating plainly:

- MongoDB creates a **database** lazily. Until something is written, it does not
  exist and will not show in Compass.
- `npm run db:init` creates the **collections and indexes** explicitly, so the
  database appears at that point even though it holds no documents.
- `npm run seed:academics` puts the first real **documents** in.

So the order you see things is: nothing → empty collections after `db:init` →
subjects and units after `seed:academics`.

---

## Confirming you are on the right database

Without printing any credentials:

```powershell
node -e "require('dotenv').config(); const u=process.env.MONGO_URI; console.log('database:', (u.split('/').pop()||'').split('?')[0])"
```

That prints only the database name. Or run `npm run db:validate`, which prints
the connected database name at the top.

---

## The scripts, and the order they go in

| Command | What it does | Needs first |
| --- | --- | --- |
| `npm run db:init` | Creates collections and indexes | `.env` |
| `npm run seed:academics` | Schemes, branches, subjects, units | `db:init` |
| `npm run seed:admin` | The first administrator | `db:init` |
| `npm run create:senior` | A Senior Verifier | an administrator |
| `npm run seed:materials` | Optional demo materials and decisions | catalogue + accounts |
| `npm run db:validate` | Read-only health check | anything |
| `npm run db:reset` | **Deletes all V2 data** (development only) | — |

Accounts must exist before `seed:materials`, because every seeded material is
attributed to a real account and every demonstration badge is produced by a
real senior account going through the real review workflow.

### `db:reset` safety

Three independent guards, all of which must pass:

1. `NODE_ENV` must not be `production`
2. the connected database name must equal `EXPECTED_DB_NAME`
3. you must type the database name at an interactive prompt

It is never run automatically by any other script, and it does **not** delete
uploaded files.

---

## Inspecting the data

### Compass

1. Open Compass, paste your connection string, **Connect**.
2. Pick `studysphere_v2` in the left sidebar.
3. Useful collections: `subjects` (units live inside each subject document),
   `materials`, `verificationrecords`.

### mongosh, read-only checks

```powershell
mongosh "mongodb://127.0.0.1:27017/studysphere_v2"
```

```javascript
db.getCollectionNames()
db.subjects.countDocuments()
db.subjects.findOne({ code: 'IS233AI' }, { name: 1, units: 1 })
db.materials.countDocuments({ verificationStatus: 'verified' })

// Every badge must have a decision behind it. This should return 0.
db.materials.countDocuments({
  verificationStatus: 'verified',
  $or: [{ 'verification.record': null }, { 'verification.verifiedBy': null }]
})

db.materials.getIndexes()
```

---

## Where files live, and how they relate to the database

MongoDB stores **metadata only**. The uploaded file itself is written to the
folder named by `UPLOAD_DIR` (default `./uploads`) under a random name such as
`9f3c…b1.pdf`.

A `materials` document holds:

```javascript
file: {
  storedName: '9f3c...b1.pdf',          // the name on disk
  originalName: 'OS Unit 3 notes.pdf',  // what the uploader called it
  size: 482133,
  mimeType: 'application/pdf',
  kind: 'pdf',
  pageCount: 12,
  hash: '7b1e...'                        // SHA-256, used to spot duplicates
}
```

The original filename is never used on disk, so a crafted name cannot escape
the folder or overwrite another file.

**A backup of the database alone is not a complete backup.** You need both the
database and the uploads folder, taken at roughly the same time. Restoring one
without the other leaves records pointing at missing files, or orphan files
nothing refers to.

---

## Backup and restore

### Local, with the database tools

Install the MongoDB Database Tools if `mongodump` is not on your PATH:
<https://www.mongodb.com/try/download/database-tools>

```powershell
# Back up the database
mongodump --uri="mongodb://127.0.0.1:27017/studysphere_v2" --out=C:\backups\studysphere\2026-12-18

# Back up the files at the same time
Compress-Archive -Path .\uploads\* -DestinationPath C:\backups\studysphere\2026-12-18\uploads.zip
```

### Restore

```powershell
mongorestore --uri="mongodb://127.0.0.1:27017" --nsFrom="studysphere_v2.*" --nsTo="studysphere_v2.*" C:\backups\studysphere\2026-12-18
Expand-Archive -Path C:\backups\studysphere\2026-12-18\uploads.zip -DestinationPath .\uploads -Force
```

Add `--drop` to `mongorestore` to replace existing collections rather than
merging into them. Be sure that is what you want.

### Atlas

Atlas takes automated snapshots on paid tiers. On the free M0 tier it does not,
so use `mongodump` against the Atlas connection string on the same schedule you
back up `uploads/`.

### How uploads survive a restart or a deployment

Locally, the `uploads` folder sits next to the code and survives everything
except deleting it.

In production this is the detail most often got wrong: many hosts give you an
**ephemeral** filesystem that is wiped on every deploy and restart. A material
would then point at a file that no longer exists, and the API returns
`410 Gone`. `DEPLOYMENT.md` covers the options — a mounted persistent disk, or
object storage such as S3.
