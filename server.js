'use strict';
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const morgan = require('morgan');

const connectDB = require('./config/db');
const { getJwtSecret, UPLOAD } = require('./config/constants');
const { sanitizeInput } = require('./middleware/validate');
const { apiLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const isProd = process.env.NODE_ENV === 'production';
const corsOrigins = (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) {
  app.set('trust proxy', /^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY);
}

/* ── Security headers ──────────────────────────────────────────────────────
 * The built client ships hashed asset files and no inline script, so script-src
 * stays 'self'. PDFs are previewed from same-origin blob URLs.
 * ─────────────────────────────────────────────────────────────────────────── */
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'worker-src': ["'self'", 'blob:'],              // PDF.js renders in a worker
        'style-src': ["'self'", "'unsafe-inline'"],      // Tailwind injects a style element
        'font-src': ["'self'", 'data:'],
        'img-src': ["'self'", 'data:', 'blob:'],
        'frame-src': ["'self'", 'blob:'],
        'object-src': ["'none'"],
        'connect-src': ["'self'", ...corsOrigins],
        'frame-ancestors': ["'self'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'upgrade-insecure-requests': isProd ? [] : null,
      },
    },
    crossOriginResourcePolicy: { policy: corsOrigins.length ? 'cross-origin' : 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

// CORS is applied to the API only, and only for origins named in .env.
if (corsOrigins.length) {
  app.use('/api', cors({
    origin: corsOrigins,
    credentials: false, // the client sends a bearer token, not cookies
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  }));
}

app.use(compression());
if (process.env.NODE_ENV !== 'test') app.use(morgan(isProd ? 'combined' : 'dev'));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(sanitizeInput);

/* ── API ──────────────────────────────────────────────────────────────────── */
app.get('/api/health', (req, res) => res.json({
  success: true, status: 'ok', version: '2.0.0', time: new Date().toISOString(),
}));

app.use('/api', apiLimiter);
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/academics', require('./routes/academicsRoutes'));
app.use('/api/materials', require('./routes/materialRoutes'));
app.use('/api/search', require('./routes/searchRoutes'));
app.use('/api/dashboard', require('./routes/dashboardRoutes'));
app.use('/api/senior', require('./routes/seniorRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/events', require('./routes/eventRoutes'));
app.use('/api', require('./routes/engagementRoutes'));
app.use('/api', notFound); // unknown /api paths answer with JSON, not HTML

/* ── Built client ─────────────────────────────────────────────────────────
 * Uploaded files are deliberately NOT served statically. They are reachable
 * only through /api/materials/:id/preview and /download, which check
 * visibility, ownership and moderation first.
 * ───────────────────────────────────────────────────────────────────────── */
const CLIENT_DIR = path.join(__dirname, 'client', 'dist');
if (fs.existsSync(path.join(CLIENT_DIR, 'index.html'))) {
  app.use(express.static(CLIENT_DIR, { maxAge: isProd ? '1h' : 0, index: false }));
  // Single-page app: any non-API path returns index.html so client routing works.
  app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(CLIENT_DIR, 'index.html')));
}

app.use(notFound);
app.use(errorHandler);

/* ── Start ────────────────────────────────────────────────────────────────── */
async function start() {
  getJwtSecret(); // fail fast rather than booting with a weak secret
  await connectDB();

  const port = Number(process.env.PORT) || 5000;
  const server = app.listen(port, () => {
    console.log(`\nStudySphere V2 API  →  http://localhost:${port}`);
    console.log(`Uploads folder      →  ${UPLOAD.DIR}`);
    if (fs.existsSync(path.join(CLIENT_DIR, 'index.html'))) {
      console.log(`Web app             →  http://localhost:${port}`);
      console.log(`Senior portal       →  http://localhost:${port}/senior/login`);
    } else {
      console.log('Web app             →  not built yet. Run: npm run client:dev (http://localhost:5173)');
    }
    console.log('');
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down...`);
    server.close(async () => {
      await require('mongoose').connection.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (reason) => console.error('Unhandled rejection:', reason));

if (require.main === module) {
  start().catch((err) => {
    console.error(`\nCould not start StudySphere V2:\n  ${err.message}\n`);
    process.exit(1);
  });
}

module.exports = app;
