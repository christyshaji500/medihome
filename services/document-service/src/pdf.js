/**
 * PDF rendering with pdfkit. Each document gets a header, a QR code that opens the public
 * verification page, and a footer with the signature fingerprint.
 */
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');

const INK = '#0F2A2E';
const MUTED = '#5B6E6A';
const LINE = '#D9E1DD';
const ACCENT = '#1E7A6B';

const money = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const dateTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '-');

async function render({ title, docNo, hospital, verifyUrl, fingerprint, issuedBy }, draw) {
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `${title} ${docNo}`, Author: hospital?.name || 'Medihome' } });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  // Header
  doc.rect(0, 0, doc.page.width, 78).fill(INK);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20).text('medihome', 48, 24);
  doc.font('Helvetica').fontSize(9).fillColor('#C9D6D2').text(`${hospital?.name || 'Medihome Hospital'}${hospital?.city ? `, ${hospital.city}` : ''}${hospital?.phone ? `  ·  ${hospital.phone}` : ''}`, 48, 50);
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#FFFFFF').text(title, 300, 26, { width: doc.page.width - 348, align: 'right' });
  doc.font('Helvetica').fontSize(9).fillColor('#C9D6D2').text(docNo, 300, 46, { width: doc.page.width - 348, align: 'right' });
  doc.fillColor(INK).moveDown(0);
  doc.y = 100;

  await draw(doc, { INK, MUTED, LINE, ACCENT, money, date, dateTime, table: (rows, cols) => table(doc, rows, cols), kv: (pairs) => kv(doc, pairs), section: (t) => section(doc, t) });

  // Verification footer with QR
  const qr = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 180, color: { dark: INK } });
  const y = Math.max(doc.y + 24, doc.page.height - 170);
  if (y > doc.page.height - 170) doc.addPage();
  const fy = doc.page.height - 160;
  doc.moveTo(48, fy).lineTo(doc.page.width - 48, fy).strokeColor(LINE).stroke();
  doc.image(qr, 48, fy + 14, { width: 86 });
  doc.font('Helvetica-Bold').fontSize(9).fillColor(INK).text('Digitally signed document', 148, fy + 18);
  doc.font('Helvetica').fontSize(8).fillColor(MUTED)
    .text(`Scan the QR code or open ${verifyUrl} to check this document is genuine and unchanged.`, 148, fy + 32, { width: 360 })
    .text(`Signed by ${issuedBy || 'Medihome'} on ${dateTime(new Date())}`, 148, fy + 58)
    .text(`Signature fingerprint: ${fingerprint}`, 148, fy + 70, { width: 360 });
  doc.end();
  return done;
}

function section(doc, title) {
  doc.moveDown(0.6);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(ACCENT).text(title);
  doc.moveDown(0.3);
  doc.font('Helvetica').fontSize(10).fillColor(INK);
}

/** Two-column key/value block. */
function kv(doc, pairs) {
  const startY = doc.y;
  const colW = (doc.page.width - 96) / 2;
  pairs.forEach(([k, v], i) => {
    const x = 48 + (i % 2) * colW;
    const y = startY + Math.floor(i / 2) * 30;
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(k, x, y, { width: colW - 10 });
    doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(String(v ?? '-'), x, y + 10, { width: colW - 10 });
  });
  doc.y = startY + Math.ceil(pairs.length / 2) * 30 + 4;
  doc.x = 48;
}

/** Simple table: cols = [{ label, key|value(row), width, align }] */
function table(doc, rows, cols) {
  const total = doc.page.width - 96;
  const widths = cols.map((c) => c.width || total / cols.length);
  let y = doc.y + 4;
  doc.rect(48, y, total, 20).fill('#F2F5F3');
  let x = 48;
  cols.forEach((c, i) => {
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(MUTED).text(c.label, x + 6, y + 6, { width: widths[i] - 12, align: c.align || 'left' });
    x += widths[i];
  });
  y += 22;
  rows.forEach((r) => {
    x = 48;
    const heights = cols.map((c, i) => doc.heightOfString(String(c.value ? c.value(r) : r[c.key] ?? ''), { width: widths[i] - 12, fontSize: 9.5 }));
    const h = Math.max(18, ...heights) + 6;
    if (y + h > doc.page.height - 180) { doc.addPage(); y = 60; }
    cols.forEach((c, i) => {
      doc.font(c.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).fillColor(c.color ? c.color(r) : INK)
        .text(String(c.value ? c.value(r) : r[c.key] ?? ''), x + 6, y + 4, { width: widths[i] - 12, align: c.align || 'left' });
      x += widths[i];
    });
    y += h;
    doc.moveTo(48, y).lineTo(48 + total, y).strokeColor(LINE).lineWidth(0.5).stroke();
  });
  doc.y = y + 6;
  doc.x = 48;
}

module.exports = { render, money, date, dateTime };
