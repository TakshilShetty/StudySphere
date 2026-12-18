'use strict';
const fs = require('fs');
const path = require('path');
const multer = require('../config/multer');
const { UPLOAD } = require('../config/constants');
const { inspectUpload } = require('../utils/fileInspect');
const { AppError, asyncHandler } = require('./errorHandler');

/** Removes a temporary upload, ignoring a file that is already gone. */
async function discard(filePath) {
  if (!filePath) return;
  try { await fs.promises.unlink(filePath); } catch { /* already removed */ }
}

/** Multer wrapper that turns its errors into AppError with a clear message. */
function receiveFile(field = 'file') {
  const handler = multer.single(field);
  return (req, res, next) => handler(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new AppError(`That file is larger than the ${UPLOAD.MAX_MB} MB limit`, 413, { errors: { file: 'File too large' } }));
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return next(new AppError('Please attach exactly one file', 400, { errors: { file: 'One file only' } }));
    }
    next(err);
  });
}

/**
 * Verifies the uploaded bytes, renames the temp file to its real extension and
 * puts the result on req.fileInfo. A file that fails inspection is deleted
 * before the request continues, so rejected content is never left on disk.
 */
const verifyFile = asyncHandler(async (req, res, next) => {
  if (!req.file) return next();

  const declaredExt = path.extname(req.file.originalname || '').toLowerCase().replace(/^\./, '');
  let info;
  try {
    info = await inspectUpload(req.file.path, declaredExt);
  } catch (err) {
    await discard(req.file.path);
    throw new AppError(err.message, 400, { errors: { file: err.message } });
  }

  const storedName = `${path.basename(req.file.path, '.part')}.${info.kind}`;
  const finalPath = path.join(UPLOAD.DIR, storedName);
  await fs.promises.rename(req.file.path, finalPath);

  req.fileInfo = {
    storedName,
    originalName: path.basename(req.file.originalname || `upload.${info.kind}`).slice(0, 255),
    size: info.size,
    mimeType: info.mimeType,
    kind: info.kind,
    pageCount: info.pageCount,
    hash: info.hash,
    absolutePath: finalPath,
  };
  next();
});

/** Resolves a stored name to an absolute path, refusing anything outside UPLOAD_DIR. */
function resolveStoredPath(storedName = '') {
  // Treat both separators, so a Windows-style path cannot survive as a literal
  // filename on POSIX (or the reverse). Only the final segment is ever used.
  const base = path.basename(String(storedName).replace(/\\/g, '/'));
  // Belt and braces: a stored name is always [hex].[kind], so anything else is refused.
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(base)) {
    throw new AppError('That file could not be found', 404);
  }
  const resolved = path.resolve(UPLOAD.DIR, base);
  const root = path.resolve(UPLOAD.DIR) + path.sep;
  if (!resolved.startsWith(root)) throw new AppError('That file could not be found', 404);
  return resolved;
}

module.exports = { receiveFile, verifyFile, discard, resolveStoredPath };
