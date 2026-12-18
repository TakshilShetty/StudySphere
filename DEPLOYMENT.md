# Deployment

Four things must be hosted: the **API**, the **client**, the **database** and
the **uploaded files**. The fourth is the one people forget, and it is the one
that breaks.

---

## The uploads problem, first

Most beginner-friendly hosts give you an **ephemeral filesystem**: it is wiped
on every deploy, restart and sleep/wake cycle. Platforms that do this include
Render's free tier, Railway without a volume, Heroku and Vercel's serverless
functions.

On those, `uploads/` disappears, every material keeps its database record, and
the API returns `410 Gone` for a file that no longer exists. The site looks
fine until somebody clicks Download.

**Three options:**

| Option | How | Suits |
| --- | --- | --- |
| **Persistent disk** | Render Disk, Railway Volume, a VPS folder. Mount it and set `UPLOAD_DIR` to the mount path. | Simplest. Good up to a few GB. |
| **Object storage** | S3, Cloudflare R2, Backblaze B2. Requires code changes in `middleware/upload.js` and the streaming helpers. | Scales; survives anything. |
| **One VPS** | Everything on one machine with a normal filesystem. | Full control, more to maintain. |

Whatever you choose, **the database backup and the uploads backup must be taken
together**. Restoring one without the other leaves broken records or orphan files.

---

## Option A — one server (simplest)

Express serves both the API and the built client, so there is one origin, no
CORS, and one thing to deploy.

```powershell
npm install
npm run client:install
npm run build          # builds client/dist
npm start
```

`server.js` serves `client/dist` when it exists, and sends `index.html` for any
non-API path so client-side routing works on a refresh.

### Environment

```ini
NODE_ENV=production
PORT=5000
MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net/studysphere_v2
EXPECTED_DB_NAME=studysphere_v2
JWT_SECRET=<64 hex characters, generated on the server, never reused from development>
CORS_ORIGIN=
TRUST_PROXY=1
UPLOAD_DIR=/data/uploads
MAX_FILE_SIZE_MB=20
```

`CORS_ORIGIN` is **empty** here — same origin, so no CORS is needed and none
should be allowed.

`TRUST_PROXY=1` matters behind any reverse proxy: without it every request
looks like it comes from the proxy, and rate limiting applies globally instead
of per client.

### Keeping it running

```bash
npm install -g pm2
pm2 start server.js --name studysphere
pm2 save
pm2 startup          # follow the printed instruction
pm2 logs studysphere
```

---

## Option B — split hosting

Client on a static host (Vercel, Netlify, Cloudflare Pages), API elsewhere.

**Client build:** command `npm run build`, output `client/dist`.

If the API is on another origin, point the client at it. Add to
`client/vite.config.ts`:

```ts
define: { __API_BASE__: JSON.stringify(process.env.VITE_API_BASE || '') }
```

and prefix requests in `client/src/lib/api.ts`. By default it calls `/api`
relative to its own origin, which only works when they share one.

**On the API**, list the client's origin:

```ini
CORS_ORIGIN=https://studysphere.example.com
```

Comma-separate several. Never use `*`.

**Note:** server-sent events (`/api/events`) need a host that allows long-lived
HTTP responses. Most serverless platforms do not, and live updating will fall
back to nothing. The site still works; counts just will not refresh by
themselves.

---

## Nginx in front

```nginx
server {
    listen 443 ssl http2;
    server_name studysphere.example.com;

    ssl_certificate     /etc/letsencrypt/live/studysphere.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/studysphere.example.com/privkey.pem;

    client_max_body_size 25M;   # must exceed MAX_FILE_SIZE_MB, or uploads 413

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Server-sent events need buffering off and a long timeout
    location /api/events {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Connection '';
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 24h;
    }
}

server {
    listen 80;
    server_name studysphere.example.com;
    return 301 https://$host$request_uri;
}
```

Certificates: `sudo certbot --nginx -d studysphere.example.com`.

---

## The database in production

Use Atlas unless you have a reason not to.

- **M0 (free)** is fine for a class project. No automated backups, so run
  `mongodump` on a schedule yourself.
- **M10 or above** gives automated backups and point-in-time recovery.

Either way:

- a dedicated database user with `readWrite` on `studysphere_v2` only, never
  `atlasAdmin`
- network access restricted to your server's IP, not `0.0.0.0/0`
- a password you did not use in development

---

## First deployment, step by step

```bash
# On the server
git clone <your repository>
cd StudySphere
npm install --omit=dev
npm run client:install
npm run build

# Configuration — generate the secret ON THE SERVER
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
nano .env

# Make sure the uploads path exists and is writable
mkdir -p /data/uploads
chown -R $USER /data/uploads

# Database
npm run db:init
npm run seed:academics
npm run seed:admin        # set ADMIN_PASSWORD first, then clear the line
npm run db:validate

# Start
pm2 start server.js --name studysphere
```

Then sign in, change the administrator password, and **remove `ADMIN_PASSWORD`
from `.env`**.

Do **not** run `npm run seed:materials` in production unless you want the
demonstration data visible to real users.

---

## Before you call it live

- [ ] `JWT_SECRET` is new, 64 hex characters, generated on the server
- [ ] `.env` is not in the repository (`git check-ignore -v .env`)
- [ ] `NODE_ENV=production`
- [ ] `MONGO_URI` ends in `/studysphere_v2`
- [ ] The database user has `readWrite` on that database only
- [ ] Atlas network access is restricted to the server's IP
- [ ] `UPLOAD_DIR` points at **persistent** storage
- [ ] `TRUST_PROXY=1` if behind a proxy
- [ ] `CORS_ORIGIN` empty for single-origin, or an explicit list
- [ ] HTTPS, with HTTP redirected
- [ ] `client_max_body_size` above `MAX_FILE_SIZE_MB`
- [ ] `npm run db:validate` reports no problems
- [ ] The administrator password has been changed from the bootstrap value
- [ ] `ADMIN_PASSWORD` cleared from `.env`
- [ ] At least one Senior Verifier exists
- [ ] Backups scheduled for **both** the database and `uploads/`
- [ ] A restore has been tested at least once
- [ ] `/api/health` returns `{"status":"ok"}`

---

## Updating a running deployment

```bash
cd StudySphere
git pull
npm install --omit=dev
npm run client:install
npm run build
npm run db:init           # creates any new indexes; safe to re-run
npm run db:validate
pm2 restart studysphere
```

Always back up before an update. `db:init` only adds what is missing, but a
backup costs nothing.

---

## Monitoring

```bash
pm2 logs studysphere --lines 100
pm2 monit
curl https://studysphere.example.com/api/health
```

Worth watching: repeated `401`s (someone probing), `413`s (the proxy body limit
is too low), `410`s (**uploads have been lost — check your storage is
persistent**), and `429`s (either an attack or limits set too tight).
