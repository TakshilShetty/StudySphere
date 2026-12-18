# Setup guide — Windows, VS Code and PowerShell

From an empty folder to a running site. Every command is meant to be pasted
into **PowerShell**, and each one says which folder you should be in.

If something fails, `TROUBLESHOOTING.md` has the common causes.

---

## 1. Install the tools

### Node.js

1. Go to <https://nodejs.org> and download the **LTS** installer.
2. Run it and accept the defaults.
3. **Close every PowerShell window and open a new one** — the installer edits
   your PATH, and open windows do not see the change.
4. Check it:

```powershell
node --version
npm --version
```

You want `v18` or higher. `v20` or `v22` is ideal.

### Visual Studio Code

Download from <https://code.visualstudio.com> and install. Useful extensions,
though none are required: ESLint, Tailwind CSS IntelliSense, MongoDB for VS Code.

---

## 2. Put the project somewhere sensible

Avoid OneDrive-synced folders: the sync client locks files while `npm install`
is writing thousands of them, which causes confusing errors.

```powershell
# A plain local folder
New-Item -ItemType Directory -Force -Path C:\dev
Set-Location C:\dev
```

Extract `StudySphere_V2_Complete_Project.zip` here, so you end up with
`C:\dev\StudySphere_V2_Complete_Project`.

```powershell
Set-Location C:\dev\StudySphere_V2_Complete_Project
Get-ChildItem
```

You should see `server.js`, `package.json`, `client`, `models`, `scripts` and
the documentation files.

Open the folder in VS Code:

```powershell
code .
```

In VS Code, open a terminal with **Ctrl + `** (the backtick key). Make sure it
says **PowerShell** in the dropdown on the right of the terminal panel.

---

## 3. Install the dependencies

```powershell
# in C:\dev\StudySphere_V2_Complete_Project
npm install
```

This takes a minute or two and creates `node_modules`. Then the client:

```powershell
npm run client:install
```

Expected: a line like `added 148 packages`. Warnings about deprecated
sub-dependencies are normal and can be ignored.

---

## 4. Set up MongoDB

Pick **one** path. `DATABASE_SETUP.md` covers both in full detail.

- **Atlas** (cloud, nothing to install): easiest if you have internet and want
  it to work from any machine.
- **Local Community Server**: better if you want it offline or you prefer
  everything on your own machine.

Come back here once you have a connection string that ends in
`/studysphere_v2`.

---

## 5. Create your `.env`

```powershell
# in the project folder
Copy-Item .env.example .env
```

Generate a signing secret:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Open `.env` in VS Code and set three things:

```ini
MONGO_URI=mongodb://127.0.0.1:27017/studysphere_v2
JWT_SECRET=<paste the long hex string you just generated>
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=<a strong password you choose>
```

Notes:

- `.env` is listed in `.gitignore`. It must never be committed.
- `ADMIN_PASSWORD` is read **once**, by `npm run seed:admin`. Clear that line
  afterwards.
- `EXPECTED_DB_NAME` is a safety rail: every setup script refuses to run if the
  connection string points at a database with a different name. That is what
  stops a stray `MONGO_URI` from touching your V1 data. Leave it alone.

---

## 6. Create the database and fill the catalogue

Run these **in order**.

```powershell
npm run db:init
```

Creates the collections and indexes. Safe to re-run.

```powershell
npm run seed:academics
```

Loads the schemes, cycles, branches, clusters, subjects and units. Also safe to
re-run: unit identifiers are preserved, so existing uploads never lose their
parent unit.

```powershell
npm run seed:admin
```

Creates your administrator from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. There is no
default password anywhere in this project.

```powershell
npm run create:senior
```

Prompts for a Senior Verifier's name, email and password. This is the only way
a senior account comes into existence besides the admin panel — public
registration can never produce one.

Optional demonstration data:

```powershell
npm run seed:materials
```

Check everything landed:

```powershell
npm run db:validate
```

---

## 7. Run it

Two terminals. In VS Code, click the **+** in the terminal panel for a second one.

**Terminal 1 — the API:**

```powershell
npm run dev
```

Expected:

```
MongoDB connected: 127.0.0.1/studysphere_v2
StudySphere V2 API  →  http://localhost:5000
```

**Terminal 2 — the client:**

```powershell
npm run client:dev
```

Expected:

```
VITE ready
➜  Local:   http://localhost:5173/
```

Open <http://localhost:5173>.

Leave both running while you work. `npm run dev` restarts the API when you edit
a backend file; Vite hot-reloads the client.

---

## 8. First walk through

1. **Register a student** at `/register`.
2. **Academic setup** appears next. Choose 2022 Scheme → Second Year →
   Computer Science and Engineering → Semester 3, tick any electives, save.
3. **Your dashboard** now lists the Semester 3 CS subjects.
4. **Open a subject**, then a unit. All four categories are shown, including
   the ones at zero.
5. **Upload** something. It appears immediately, marked *Pending review*.
6. **Sign out**, then sign in at `/senior/login` with the Senior Verifier you
   created.
7. **Review the submission**. Verify it, or request changes with a reason.
8. **Sign back in as the student.** The badge, or the feedback, is there.

To see live updating: keep the student dashboard open in one browser and the
senior portal in another (or a private window). Verify something as the senior
and watch the student's counts update without a reload.

---

## 9. Restarting later

Nothing needs reinstalling. Open the folder and run the two commands again:

```powershell
Set-Location C:\dev\StudySphere_V2_Complete_Project
npm run dev          # terminal 1
npm run client:dev   # terminal 2
```

If you used **local MongoDB**, make sure its Windows service is running:

```powershell
Get-Service MongoDB
Start-Service MongoDB    # if it is stopped (run PowerShell as Administrator)
```

Atlas needs nothing: it is always on.

Stop a server with **Ctrl + C** in its terminal.

---

## 10. Adding real academic data

The seeded catalogue is deliberately conservative. To improve it:

1. Sign in as your administrator.
2. Go to **Admin → Catalogue**.
3. Choose a scheme, year and branch.
4. Open a subject and replace the placeholder unit titles ("Unit 1", "Unit 2")
   with the real titles from the official syllabus. Saving marks them confirmed
   and the "placeholder" flag disappears.
5. A unit that already holds material cannot be deleted — that is deliberate,
   so an upload is never orphaned.

For a branch with no catalogue at all (fourth year, Civil, Mechanical, ISE,
EEE), add its subjects from the official syllabus rather than guessing. The
platform shows an explicit "no verified subject list yet" message until you do.
