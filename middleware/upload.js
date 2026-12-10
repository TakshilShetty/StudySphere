const fs = require('fs');
const path = require('path');
const upload = require('../config/multer');
const { AppError } = require('./errorHandler');
const { sha256File } = require('../utils/duplicateCheck');
const { inspectFile } = require('../utils/fileInspect');

// Multer decodes filenames as latin1; recover UTF-8 names (e.g. "नोट्स.pdf") when possible.
function readableName(name) {
  const fixed = Buffer.from(name, 'latin1').toString('utf8');
  const best = fixed.includes('�') ? name : fixed;
  return best.replace(/[\\/\0]/g, '_').slice(0, 200);
}

/**
 * Accepts ONE document in the multipart field `fieldName`.
 * After multer's size limit and extension check, the file's real bytes are inspected
 * (utils/fileInspect.js): a renamed .exe, an empty or truncated PDF, a password-protected or
 * scripted PDF, or a macro-enabled Office file is rejected. The stored file gets a random name
 * with the extension of its detected type. Sets req.file, req.fileInfo and req.fileHash.
 * If anything later fails, errorHandler deletes the file.
 */
function uploadDocument(fieldName = 'file', { required = true } = {}) {
  const single = upload.single(fieldName);

  return (req, res, next) => {
    single(req, res, async (err) => {
      if (err) return next(err);
      if (!req.file) {
        if (!required) return next();
        return next(new AppError('Please choose a file to upload', 400, { errors: { file: 'A PDF, .docx or .pptx file is required' } }));
      }
      try {
        const info = await inspectFile(req.file.path);
        const finalPath = path.join(path.dirname(req.file.path), path.basename(req.file.filename, '.upload') + info.ext);
        await fs.promises.rename(req.file.path, finalPath);
        req.file.path = finalPath;
        req.file.filename = path.basename(finalPath);
        req.file.originalname = readableName(req.file.originalname);
        req.fileInfo = info;
        req.fileHash = await sha256File(req.file.path);
        next();
      } catch (e) {
        next(e);
      }
    });
  };
}

// Backwards-compatible name used by older routes.
const uploadPdf = uploadDocument;

module.exports = { uploadDocument, uploadPdf };
