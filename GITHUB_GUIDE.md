# Replacing V1 on GitHub, safely

Every command is PowerShell, and each block says which folder to be in.

**These are instructions for you, the repository owner.** Nothing in this
project pushes, merges or deploys anything on your behalf.

The approach: **a branch and a pull request, never a direct push to `main`.**
That way nothing is lost and everything is reversible.

---

## 0. Back up first

Before touching anything.

```powershell
Set-Location C:\dev
$stamp = Get-Date -Format "yyyy-MM-dd-HHmm"

# A complete copy of the working folder, including .git and uploads
Copy-Item -Path .\StudySphere -Destination ".\StudySphere-backup-$stamp" -Recurse

# The uploaded files on their own
Compress-Archive -Path .\StudySphere\uploads\* -DestinationPath ".\uploads-backup-$stamp.zip"
```

Back up the **database** too — `DATABASE_SETUP.md` has `mongodump`. The V2
scripts never touch the V1 database, but a backup before a big change is simply
good practice.

Confirm the backups exist before continuing:

```powershell
Get-ChildItem C:\dev -Filter "*backup*"
```

---

## 1. Clone a fresh copy to work in

Work in a clone, not in the folder you have been running from.

```powershell
Set-Location C:\dev
git clone https://github.com/TakshilShetty/StudySphere.git StudySphere-v2-work
Set-Location .\StudySphere-v2-work

git status          # should be clean
git log --oneline -5
```

---

## 2. Create a branch

```powershell
# in C:\dev\StudySphere-v2-work
git checkout -b v2-rebuild
git branch
```

The `*` should be on `v2-rebuild`. **Never work directly on `main`.**

---

## 3. Extract the ZIP somewhere separate

Do **not** extract it over the clone yet. Compare first.

```powershell
Set-Location C:\dev
Expand-Archive -Path .\StudySphere_V2_Complete_Project.zip -DestinationPath .\v2-extracted -Force
Get-ChildItem .\v2-extracted
```

---

## 4. Compare before replacing

```powershell
Set-Location C:\dev

# Files in V2 that do not exist in V1 (additions)
Compare-Object `
  (Get-ChildItem .\StudySphere-v2-work -Recurse -File | Where-Object FullName -notmatch 'node_modules|\.git\\') `
  (Get-ChildItem .\v2-extracted -Recurse -File) `
  -Property Name -PassThru | Where-Object SideIndicator -eq '=>' |
  Select-Object Name | Sort-Object Name
```

Then read `CHANGES.md` §"Obsolete files" for what V2 removes. Copying a folder
over another **leaves deleted files behind**, which is how a half-replaced
project ends up with two routers fighting over the same path.

---

## 5. Preserve what must not be overwritten

```powershell
Set-Location C:\dev\StudySphere-v2-work

# .git must survive — it is the repository itself
Test-Path .\.git

# Keep the old .env and uploads out of harm's way
if (Test-Path .\.env)     { Copy-Item .\.env    ..\v1-env-backup.txt }
if (Test-Path .\uploads)  { Copy-Item .\uploads ..\v1-uploads-backup -Recurse -Force }
```

**Do not reuse the old `.env`.** It points at the V1 database. Build a fresh one
in step 7.

---

## 6. Remove the obsolete files, then copy V2 in

Review each line before running it. These are the files from `CHANGES.md`.

```powershell
Set-Location C:\dev\StudySphere-v2-work

$obsolete = @(
  'controllers\resourceController.js','controllers\subjectController.js',
  'controllers\coverageController.js','controllers\bookmarkController.js',
  'controllers\reviewController.js','controllers\reportController.js',
  'controllers\notificationController.js',
  'routes\resourceRoutes.js','routes\subjectRoutes.js','routes\coverageRoutes.js',
  'routes\bookmarkRoutes.js','routes\reviewRoutes.js','routes\reportRoutes.js',
  'routes\notificationRoutes.js',
  'models\Resource.js','models\VerificationLog.js',
  'utils\migrate.js','utils\recommend.js','utils\reputation.js',
  'scripts\migrate.js','seed.js',
  'tests\api.test.js','tests\helpers.js'
)

# Dry run first — look at the list before deleting anything
$obsolete | Where-Object { Test-Path $_ }

# Then remove them
$obsolete | Where-Object { Test-Path $_ } | Remove-Item -Force

# The whole old frontend directory is replaced by client/
if (Test-Path .\frontend) { Remove-Item .\frontend -Recurse -Force }
```

Now copy V2 over:

```powershell
Copy-Item -Path ..\v2-extracted\* -Destination . -Recurse -Force

# .git must still be there
Test-Path .\.git
```

---

## 7. A fresh local configuration

```powershell
# in C:\dev\StudySphere-v2-work
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Edit `.env`: paste the secret into `JWT_SECRET`, set `MONGO_URI` to the **new**
`studysphere_v2` database, and set `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

Restore the old uploads only if you intend to keep serving those files. The V2
database has no records pointing at them, so they would be orphans — usually
you want a clean start:

```powershell
# only if you have a reason to
# Copy-Item ..\v1-uploads-backup\* .\uploads\ -Recurse -Force
```

---

## 8. Install, set up, and check it runs

```powershell
npm install
npm run client:install

npm run db:init
npm run seed:academics
npm run seed:admin
npm run create:senior

npm run test:unit        # should report: # pass 61
npm test                 # includes the database tests; see TESTING.md

npm run dev              # terminal 1
npm run client:dev       # terminal 2
```

Open <http://localhost:5173> and walk through `SETUP_GUIDE.md` §8 before
committing anything. **Do not commit a broken build.**

---

## 9. Review the diff

```powershell
# in C:\dev\StudySphere-v2-work
git status

# Confirm nothing secret is staged
git status --porcelain | Select-String -Pattern "\.env$|uploads/|node_modules"
```

That last command should print **nothing**. If `.env` appears, stop and check
`.gitignore`.

Belt and braces:

```powershell
git check-ignore -v .env
git check-ignore -v uploads\somefile.pdf
```

Both should report that `.gitignore` matched.

Read the changes:

```powershell
git diff --stat
git diff -- server.js
git diff -- package.json
```

---

## 10. Commit

```powershell
git add .
git status          # read the list one more time

git commit -m "V2: four categories, mandatory units, academic hierarchy, React client

- Categories reduced to exactly four; Important Questions removed
- Every material now belongs to a unit, question papers included
- Scheme/year/branch/semester/subject/unit hierarchy, seeded from the syllabus
- React + Vite + TypeScript client replaces the vanilla frontend
- Logout now revokes the token; JWT algorithm, issuer and audience pinned
- Badge withdrawn automatically when approved content changes
- Fresh database (studysphere_v2); V1 untouched

See CHANGES.md for the full list."
```

---

## 11. Push and open a pull request

```powershell
git push -u origin v2-rebuild
```

On GitHub: **Compare & pull request**, base `main`, compare `v2-rebuild`.

Worth putting in the description:

- a link to `CHANGES.md`
- that V2 uses a new database and does not migrate V1 data
- that reviewers need their own `.env`
- the test position from `TESTING.md`

Read the **Files changed** tab yourself before merging. Check especially that
`.env` is not there, no `node_modules`, and no real uploaded files.

---

## 12. Merge

Once you are happy, **Merge pull request** on GitHub, then locally:

```powershell
git checkout main
git pull origin main
git log --oneline -3
```

---

## 13. Rolling back

### Before pushing

```powershell
git reset --hard HEAD~1      # undo the last commit AND the changes
git reset --soft HEAD~1      # undo the commit, keep the changes staged
```

### After pushing, before merging

Just delete the branch. `main` never changed.

```powershell
git push origin --delete v2-rebuild
git branch -D v2-rebuild
```

### After merging

**Revert, do not force-push.** A revert is a new commit that undoes the merge
and keeps the history honest.

```powershell
git checkout main
git pull origin main
git log --oneline -5                    # find the merge commit hash
git revert -m 1 <merge-commit-hash>
git push origin main
```

`-m 1` means "keep the first parent", which is `main` as it was before.

**Avoid `git push --force` on `main`.** It rewrites history for everyone who
has cloned the repository, and it is how work gets lost permanently.

### If everything goes wrong

You still have the full copy from step 0:

```powershell
Get-ChildItem C:\dev -Filter "StudySphere-backup-*"
```

---

## A note on the old database

Nothing in this guide, and nothing in the V2 scripts, touches the V1 database.
V2 connects only to the database named in `EXPECTED_DB_NAME` and refuses to run
against anything else.

Keep the V1 database until you are certain you no longer need it. It costs
nothing to leave it sitting there.
