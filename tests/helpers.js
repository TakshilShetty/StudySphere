// Test helpers: in-memory MongoDB, the Express app, and generators for real PDF / DOCX bytes.
const os = require('os');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-uploads-'));
process.env.REQUIRE_APPROVAL = 'false';

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongo;
async function startDb() {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'studysphere-test' });
  const app = require('../server');
  // Build indexes up front so text/unique indexes exist before the first query.
  for (const name of mongoose.modelNames()) await mongoose.model(name).init();
  return app;
}
async function stopDb() {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
  fs.rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true });
}

/** A small but structurally valid PDF with `pages` pages. Options produce broken variants. */
function makePdf(title, { pages = 1, encrypt = false, javascript = false, truncate = false, salt = crypto.randomBytes(6).toString('hex') } = {}) {
  const esc = (s) => String(s).replace(/[\\()]/g, '\\$&');
  const objs = [];
  const pageIds = [];
  objs.push('<< /Type /Catalog /Pages 2 0 R' + (javascript ? ' /OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >>' : '') + ' >>');
  objs.push(null); // pages placeholder
  for (let i = 0; i < pages; i++) {
    const content = `BT /F1 18 Tf 50 780 Td (${esc(title)} p${i + 1} ${salt}) Tj ET`;
    objs.push(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
    const contentId = objs.length;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${'FONT'} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(objs.length);
  }
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontId = objs.length;
  objs[1] = `<< /Type /Pages /Kids [${pageIds.map((p) => `${p} 0 R`).join(' ')}] /Count ${pages} >>`;
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${body.replace('FONT', fontId)}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R${encrypt ? ' /Encrypt 99 0 R' : ''} >>\nstartxref\n${xref}\n%%EOF\n`;
  let buf = Buffer.from(out, 'latin1');
  if (truncate) buf = buf.slice(0, Math.floor(buf.length * 0.6));
  return buf;
}

/** Minimal zip writer (stored entries) for building .docx / .pptx test files. */
function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = Buffer.from(content);
    const nameBuf = Buffer.from(name);
    const crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const makeDocx = (text, { macro = false } = {}) =>
  makeZip({
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'word/document.xml': `<w:document><w:body><w:p><w:r><w:t>${text} ${crypto.randomBytes(4).toString('hex')}</w:t></w:r></w:p></w:body></w:document>`,
    ...(macro ? { 'word/vbaProject.bin': 'MACRO' } : {}),
  });

module.exports = { startDb, stopDb, makePdf, makeDocx, makeZip };
