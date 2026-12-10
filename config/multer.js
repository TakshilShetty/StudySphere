const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { UPLOAD, FILE_TYPES } = require('./constants');
const { AppError } = require('../middleware/errorHandler');

// Make sure the upload folder exists before the first request.
fs.mkdirSync(UPLOAD.DIR, { recursive: true });

const ALLOWED_EXT = new Set(Object.values(FILE_TYPES).map((t) => t.ext));
const ALLOWED_MIME = new Set([...Object.values(FILE_TYPES).map((t) => t.mime), 'application/octet-stream']);

// Files are stored under random names, so user-supplied filenames can never cause path traversal
// or overwrite another file. The original name is kept in MongoDB only. The final extension is set
// from the file's real content after inspection (middleware/upload.js).
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD.DIR),
  filename: (req, file, cb) => cb(null, `${crypto.randomBytes(16).toString('hex')}.upload`),
});

// First gate only (cheap): extension + declared type. The real check is on the bytes.
function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ALLOWED_EXT.has(ext) && ALLOWED_MIME.has(file.mimetype)) return cb(null, true);
  cb(new AppError('Only PDF, Word (.docx) and PowerPoint (.pptx) files are allowed', 400, { errors: { file: 'Unsupported file type' } }));
}

module.exports = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: UPLOAD.MAX_BYTES,
    files: 1,
    fields: 20,
    fieldSize: 20 * 1024,
    parts: 25,
  },
});
