'use strict';
const fs = require('fs');
const crypto = require('crypto');

/**
 * Confirms a file really is what its name claims, by reading its bytes.
 * An attacker renaming "payload.exe" to "notes.pdf" is rejected here, because
 * the extension is never trusted.
 */

const SIGNATURES = {
  pdf: Buffer.from('%PDF-'),
  zip: Buffer.from([0x50, 0x4b, 0x03, 0x04]), // docx and pptx are ZIP containers
};

/** Reads the first `length` bytes without loading the whole file. */
async function readHead(filePath, length = 8) {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/** Streams the file to compute its SHA-256, used for exact-duplicate detection. */
function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/** Looks inside a ZIP container for the member that identifies Word vs PowerPoint. */
async function zipKind(filePath) {
  const size = (await fs.promises.stat(filePath)).size;
  const window = Math.min(size, 64 * 1024);
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(window);
    await handle.read(buffer, 0, window, 0);
    const text = buffer.toString('latin1');
    if (text.includes('word/document.xml') || text.includes('word/')) return 'docx';
    if (text.includes('ppt/presentation.xml') || text.includes('ppt/')) return 'pptx';
    if (text.includes('xl/workbook.xml')) return 'xlsx'; // recognised so it can be refused clearly
    return null;
  } finally {
    await handle.close();
  }
}

/** Counts PDF pages from the page objects. Returns null when it cannot be read. */
async function pdfPageCount(filePath) {
  try {
    const size = (await fs.promises.stat(filePath)).size;
    const window = Math.min(size, 4 * 1024 * 1024);
    const handle = await fs.promises.open(filePath, 'r');
    let text;
    try {
      const buffer = Buffer.alloc(window);
      await handle.read(buffer, 0, window, 0);
      text = buffer.toString('latin1');
    } finally {
      await handle.close();
    }
    const countMatch = text.match(/\/Type\s*\/Pages[\s\S]{0,200}?\/Count\s+(\d+)/);
    if (countMatch) return Number(countMatch[1]);
    const pages = text.match(/\/Type\s*\/Page[^s]/g);
    return pages ? pages.length : null;
  } catch {
    return null;
  }
}

/**
 * Full inspection of an uploaded file.
 * @returns {{kind:string, mimeType:string, hash:string, size:number, pageCount:number|null}}
 * @throws {Error} when the content does not match an accepted type
 */
async function inspectUpload(filePath, declaredExt = '') {
  const stat = await fs.promises.stat(filePath);
  if (!stat.size) throw new Error('That file is empty');

  const head = await readHead(filePath, 8);
  let kind = null;

  if (head.subarray(0, 5).equals(SIGNATURES.pdf)) {
    kind = 'pdf';
  } else if (head.subarray(0, 4).equals(SIGNATURES.zip)) {
    const inner = await zipKind(filePath);
    if (inner === 'xlsx') throw new Error('Spreadsheets are not accepted. Upload a PDF, Word or PowerPoint file.');
    if (!inner) throw new Error('That file looks like a ZIP archive, not a Word or PowerPoint document');
    kind = inner;
  } else {
    throw new Error('That file is not a valid PDF, Word (.docx) or PowerPoint (.pptx) document');
  }

  // The real type wins, but a mismatch with the claimed extension is worth refusing:
  // it is almost always a mistake, and silently accepting it confuses downloads.
  const ext = String(declaredExt || '').toLowerCase().replace(/^\./, '');
  if (ext && ext !== kind) {
    throw new Error(`This file is really a ${kind.toUpperCase()} but was named .${ext}. Please upload it with the correct extension.`);
  }

  const MIME = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  };

  return {
    kind,
    mimeType: MIME[kind],
    hash: await hashFile(filePath),
    size: stat.size,
    pageCount: kind === 'pdf' ? await pdfPageCount(filePath) : null,
  };
}

module.exports = { inspectUpload, hashFile, readHead, pdfPageCount };
