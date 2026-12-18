'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { UPLOAD, FILE_TYPES } = require('./constants');
const { AppError } = require('../middleware/errorHandler');

fs.mkdirSync(UPLOAD.DIR, { recursive: true });

const ALLOWED_EXT = new Set(Object.values(FILE_TYPES).map((t) => t.ext));
const ALLOWED_MIME = new Set([...Object.values(FILE_TYPES).map((t) => t.mime), 'application/octet-stream']);

/**
 * Every upload is written under a random name with a neutral extension. The
 * filename sent by the browser is never used on disk, so "../../server.js" or
 * a duplicate name cannot escape the folder or overwrite anything. The original
 * name is kept in MongoDB for display only.
 */
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD.DIR),
  filename: (req, file, cb) => cb(null, `${crypto.randomBytes(24).toString('hex')}.part`),
});

/** Cheap first gate. The authoritative check reads the file's bytes afterwards. */
function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ALLOWED_EXT.has(ext) && ALLOWED_MIME.has(file.mimetype)) return cb(null, true);
  cb(new AppError('Only PDF, Word (.docx) and PowerPoint (.pptx) files are allowed', 400, {
    errors: { file: 'Unsupported file type' },
  }));
}

module.exports = multer({
  storage,
  fileFilter,
  limits: { fileSize: UPLOAD.MAX_BYTES, files: 1, fields: 25, fieldSize: 32 * 1024, parts: 30 },
});
