// Inspects an uploaded file's actual bytes. The browser's MIME type and the file extension are
// only hints: a renamed .exe, a truncated PDF or a macro-enabled Office file is rejected here.

const fs = require('fs');
const { FILE_TYPES } = require('../config/constants');
const { AppError } = require('../middleware/errorHandler');

const bad = (message, errorCode = 'INVALID_FILE') => new AppError(message, 400, { errorCode, errors: { file: message } });

// ── PDF ──────────────────────────────────────────────────────────────────────
function inspectPdf(buf) {
  if (buf.length < 64) throw bad('This PDF is empty.', 'EMPTY_FILE');
  const text = buf.toString('latin1');
  const tail = text.slice(-2048);
  if (!tail.includes('%%EOF')) throw bad('This PDF looks incomplete or corrupted (it has no end marker). Try exporting it again.', 'CORRUPTED_FILE');
  if (/\/Encrypt\s*\d+\s+\d+\s+R|\/Encrypt\s*<</.test(text)) {
    throw bad('Password-protected PDFs can’t be shared, because other students wouldn’t be able to open them. Remove the password and upload again.', 'ENCRYPTED_FILE');
  }
  if (/\/(?:JavaScript|JS|Launch)\s*[(<[/\s]/.test(text)) {
    throw bad('PDFs that contain scripts or launch actions aren’t allowed for security reasons.', 'UNSAFE_FILE');
  }

  // Count page objects; PDFs that keep pages inside compressed object streams can't be counted cheaply.
  const pageObjects = (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
  let pageCount = pageObjects || null;
  if (!pageCount) {
    const counts = [...text.matchAll(/\/Type\s*\/Pages[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages/g)].map((m) => +(m[1] || m[2]));
    if (counts.length) pageCount = Math.max(...counts);
  }
  const usesObjectStreams = /\/ObjStm/.test(text);
  if (pageCount === 0 || (pageCount === null && !usesObjectStreams)) {
    throw bad('This PDF has no pages.', 'EMPTY_FILE');
  }
  return { kind: 'pdf', pageCount };
}

// ── DOCX / PPTX (zip containers) ─────────────────────────────────────────────
function zipEntryNames(buf) {
  // Find the End Of Central Directory record (signature PK\x05\x06) near the end of the file.
  const min = Math.max(0, buf.length - 65557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw bad('This file is damaged or incomplete.', 'CORRUPTED_FILE');
  const entries = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const names = [];
  for (let n = 0; n < entries && n < 5000; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw bad('This file is damaged or incomplete.', 'CORRUPTED_FILE');
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    names.push(buf.toString('utf8', p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return names;
}

function inspectOffice(buf) {
  const names = zipEntryNames(buf);
  if (!names.includes('[Content_Types].xml')) throw bad('This is not a valid Word or PowerPoint file.');
  if (names.some((n) => /vbaProject\.bin$|\/activeX\//i.test(n))) {
    throw bad('Files with macros or ActiveX controls aren’t allowed. Save it as a normal .docx / .pptx or a PDF.', 'UNSAFE_FILE');
  }
  if (names.includes('word/document.xml')) return { kind: 'docx', pageCount: null };
  if (names.includes('ppt/presentation.xml')) {
    const slides = names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length;
    if (!slides) throw bad('This presentation has no slides.', 'EMPTY_FILE');
    return { kind: 'pptx', pageCount: slides };
  }
  throw bad('Only PDF, Word (.docx) and PowerPoint (.pptx) files are supported.');
}

/** Reads the file and returns { kind, mime, ext, pageCount }. Throws a 400 AppError when it isn't acceptable. */
async function inspectFile(filePath) {
  const buf = await fs.promises.readFile(filePath);
  if (!buf.length) throw bad('This file is empty.', 'EMPTY_FILE');
  let info;
  if (buf.slice(0, 5).toString('latin1') === '%PDF-') info = inspectPdf(buf);
  else if (buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50) info = inspectOffice(buf);
  else throw bad('Unsupported or unsafe file. Upload a PDF, .docx or .pptx file.');
  return { ...info, mime: FILE_TYPES[info.kind].mime, ext: FILE_TYPES[info.kind].ext };
}

module.exports = { inspectFile, inspectPdf, inspectOffice };
