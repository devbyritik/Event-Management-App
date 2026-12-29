import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { certificateMeta, formatDate } from '../constants/rewards';
import { FIELD_ORDER, fittedSize, loadTemplate, valuesForCertificate } from './certificateTemplates';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Built-in design ----------
// Only for certificates issued before every event needed its own design.
export const certificateHtml = (cert) => {
  const m = certificateMeta(cert);
  const achievement = cert.position
    ? `for securing <b>${esc(m.label)}</b> in`
    : 'for successfully participating in';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<style>
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Georgia, 'Times New Roman', serif; color: #0F172A; }
  .page { width: 297mm; height: 210mm; padding: 12mm; background: #F5F6FB; }
  .frame { height: 100%; border: 3px solid #1E1B4B; padding: 6mm; background: #fff; position: relative; }
  .inner { height: 100%; border: 1px solid #C7D2FE; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 10mm 18mm; }
  .brand { font-family: Helvetica, Arial, sans-serif; letter-spacing: 8px; font-weight: 800; color: #4F46E5; font-size: 14px; }
  .medal { font-size: 54px; margin: 6mm 0 2mm; }
  h1 { font-size: 40px; margin: 0; color: #1E1B4B; font-weight: normal; letter-spacing: 1px; }
  .sub { font-family: Helvetica, Arial, sans-serif; color: #64748B; font-size: 13px; letter-spacing: 3px; margin-top: 4mm; text-transform: uppercase; }
  .name { font-size: 38px; margin: 6mm 0 2mm; color: #0F172A; border-bottom: 2px solid #F97316; padding: 0 10mm 2mm; font-style: italic; }
  .text { font-size: 17px; color: #334155; line-height: 1.6; max-width: 200mm; }
  .event { font-size: 24px; color: #4F46E5; font-weight: bold; margin-top: 2mm; }
  .pill { display: inline-block; margin-top: 4mm; padding: 2mm 6mm; border-radius: 20px; background: ${m.bg}; color: ${m.color}; font-family: Helvetica, Arial, sans-serif; font-weight: 800; font-size: 13px; letter-spacing: 2px; }
  .footer { width: 100%; display: flex; justify-content: space-between; margin-top: 10mm; font-family: Helvetica, Arial, sans-serif; font-size: 12px; color: #475569; }
  .sig { border-top: 1px solid #94A3B8; padding-top: 2mm; min-width: 60mm; }
  .id { position: absolute; bottom: 4mm; right: 8mm; font-family: monospace; font-size: 9px; color: #94A3B8; }
</style></head><body><div class="page"><div class="frame"><div class="inner">
  <div class="brand">HECKFEST</div>
  <div class="medal">${m.medal}</div>
  <h1>${esc(m.title)}</h1>
  <div class="sub">This certificate is proudly presented to</div>
  <div class="name">${esc(cert.recipientName || 'Participant')}</div>
  <div class="text">${achievement}</div>
  <div class="event">${esc(cert.eventName)}</div>
  ${cert.teamName ? `<div class="text">as part of team <b>${esc(cert.teamName)}</b></div>` : ''}
  <div class="pill">${esc(cert.position ? m.label.toUpperCase() : 'PARTICIPANT')} · ${esc(cert.points || 0)} POINTS</div>
  <div class="footer">
    <div class="sig">Date: ${esc(formatDate(cert.issuedAt || cert.eventEndDate))}</div>
    <div class="sig">${esc(cert.issuedByName || cert.organizerName || 'Organising Committee')}<br/>Issued by</div>
  </div>
  <div class="id">Certificate ID: ${esc(cert.id)}</div>
</div></div></div></body></html>`;
};

// ---------- Custom design ----------
const cssFont = (font) => (font === 'serif' ? "Georgia, 'Times New Roman', serif" : "Helvetica, Arial, sans-serif");

// Page size in px for a design: landscape → 842 wide, portrait → 595 wide (A4 proportions).
export const pageSizeFor = (template) => {
  const W = template.width >= template.height ? 842 : 595;
  const H = Math.round((W * template.height) / template.width);
  return { W, H };
};

// Drawn as one SVG in the design's own pixel coordinates, scaled to the full page width —
// so the layout is identical on every device and print engine, whatever the page size.
export const templateCertificateHtml = (template, values) => {
  const W = template.width;
  const H = template.height;
  const anchor = { left: 'start', center: 'middle', right: 'end' };
  const texts = FIELD_ORDER.map((key) => {
    const f = template.fields[key];
    const text = values[key];
    if (!f || !f.enabled || !text) return '';
    const size = fittedSize(text, f, W);
    return `<text x="${(f.x * W).toFixed(1)}" y="${(f.y * H).toFixed(1)}" font-size="${size.toFixed(1)}" `
      + `fill="${esc(f.color)}" text-anchor="${anchor[f.align] || 'middle'}" dominant-baseline="central" `
      + `font-weight="${f.bold ? 700 : 400}" font-style="${f.italic ? 'italic' : 'normal'}" `
      + `font-family="${esc(cssFont(f.font))}">${esc(text)}</text>`;
  }).join('');
  // Sample text on the design (e.g. "[Your Name]") is covered before printing over it.
  const covers = FIELD_ORDER.map((key) => {
    const f = template.fields[key];
    if (!f?.enabled || !f.cover) return '';
    const c = f.cover;
    return `<rect x="${(c.x * W).toFixed(1)}" y="${(c.y * H).toFixed(1)}" width="${(c.w * W).toFixed(1)}" height="${(c.h * H).toFixed(1)}" fill="${esc(c.color)}"/>`;
  }).join('');
  const { W: pageW, H: pageH } = pageSizeFor(template);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<style>
  @page { size: ${pageW}px ${pageH}px; margin: 0; }
  html, body { margin: 0; padding: 0; background: #fff; width: 100%; height: 100%; overflow: hidden; }
  svg { display: block; width: 100%; height: 100%; page-break-after: avoid; break-after: avoid; }
</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
  <image x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" href="${template.uri}" xlink:href="${template.uri}"/>
  ${covers}${texts}
</svg></body></html>`;
};

// ---------- Making, saving and sharing the PDF ----------
const PDF_TIMEOUT_MS = 60000;

const withTimeout = (promise, ms, message) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(message)), ms);
  promise.then(
    (v) => { clearTimeout(timer); resolve(v); },
    (e) => { clearTimeout(timer); reject(e); },
  );
});

const safeName = (s) => String(s || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export const certificateFileName = (cert) => {
  const parts = ['Certificate', safeName(cert.eventName), safeName(cert.recipientName)].filter(Boolean);
  return `${parts.join('_')}.pdf`;
};

// Website: the same certificate as a PDF file. A design is drawn directly (picture, covers, texts),
// exactly like templateCertificateHtml above; the built-in design is drawn from its HTML.
async function webCertificatePdf(cert) {
  const { buildPdf, canvasPage, drawToCanvas, htmlToPdf, loadImage } = require('./webFiles');
  let template = null;
  if (cert.templateId) {
    try {
      template = await loadTemplate(cert.templateId);
    } catch (e) {
      if (!e?.missing) throw e;
    }
  }
  if (!template) return htmlToPdf(certificateHtml(cert), { widthMm: 297, heightMm: 210, scale: 2.5 });

  const { width: W, height: H, fields } = template;
  const values = valuesForCertificate(cert, fields);
  const k = Math.max(1, 2400 / Math.max(W, H)); // small designs: still print sharp names
  const canvas = drawToCanvas(await loadImage(template.uri), W * k, H * k);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / W, canvas.height / H);
  FIELD_ORDER.forEach((key) => {
    const c = fields[key]?.enabled && fields[key].cover;
    if (!c) return;
    ctx.fillStyle = c.color;
    ctx.fillRect(c.x * W, c.y * H, c.w * W, c.h * H);
  });
  FIELD_ORDER.forEach((key) => {
    const f = fields[key];
    const text = values[key];
    if (!f?.enabled || !text) return;
    ctx.font = `${f.italic ? 'italic ' : ''}${f.bold ? 700 : 400} ${fittedSize(text, f, W)}px ${cssFont(f.font)}`;
    ctx.fillStyle = f.color;
    ctx.textAlign = ['left', 'right'].includes(f.align) ? f.align : 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, f.x * W, f.y * H);
  });
  const { W: pageW, H: pageH } = pageSizeFor(template);
  return buildPdf([await canvasPage(canvas, pageW, pageH)]);
}

async function certificateHtmlAndSize(cert) {
  if (cert.templateId) {
    try {
      const template = await loadTemplate(cert.templateId);
      return { html: templateCertificateHtml(template, valuesForCertificate(cert, template.fields)), size: pageSizeFor(template) };
    } catch (e) {
      // Only an old certificate whose design was deleted uses the built-in design.
      // Anything else (e.g. no connection) is an error, never a different-looking certificate.
      if (!e?.missing) throw e;
    }
  }
  return { html: certificateHtml(cert), size: { W: 842, H: 595 } };
}

// Makes the PDF and returns its contents as base64. The print module's own temp file is
// not read back: in Expo Go the app has no permission to read it ("missing read permission").
async function createCertificatePdf(cert) {
  const { html, size } = await certificateHtmlAndSize(cert);
  const { base64 } = await withTimeout(
    Print.printToFileAsync({ html, width: size.W, height: size.H, base64: true }),
    PDF_TIMEOUT_MS,
    'Creating the PDF took too long. Please try again.',
  );
  if (!base64) throw new Error('The PDF came out empty. Please try again.');
  return base64;
}

// Writes the PDF into the app's own cache folder (needed for the share sheet / iPhone).
async function pdfInCache(cert, base64) {
  const file = new File(Paths.cache, certificateFileName(cert));
  if (file.exists) file.delete();
  file.create();
  await file.write(base64, { encoding: 'base64' });
  return file;
}

// The folder picked on Android, remembered until the app restarts.
let saveFolder = null;

const isCancel = (e) => /cancel/i.test(String(e?.message || e));

// "Download": saves the PDF on the phone.
// Android: into a folder the user picks once (e.g. Downloads), then opens it.
// iPhone: the share sheet, where "Save to Files" saves it.
// Web: a normal file download.
// Returns { saved: true, folder?, fileName } or { saved: false } when the user cancelled.
export async function downloadCertificatePdf(cert) {
  if (Platform.OS === 'web') {
    const pdf = await webCertificatePdf(cert);
    require('./webFiles').saveBlob(pdf, certificateFileName(cert));
    return { saved: true };
  }
  const base64 = await createCertificatePdf(cert);
  const fileName = certificateFileName(cert);

  if (Platform.OS !== 'android') {
    const pdf = await pdfInCache(cert, base64);
    await Sharing.shareAsync(pdf.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Save certificate' });
    return { saved: true, fileName };
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    if (!saveFolder) {
      try {
        saveFolder = await Directory.pickDirectoryAsync();
      } catch (e) {
        if (isCancel(e)) return { saved: false };
        throw e;
      }
    }
    try {
      const out = saveFolder.createFile(fileName, 'application/pdf');
      await out.write(base64, { encoding: 'base64' });
      return { saved: true, folder: decodeURIComponent(saveFolder.uri).split(/[:/]/).filter(Boolean).pop(), fileName, file: out };
    } catch (e) {
      // Folder no longer allowed (or removed): ask for a folder again, once.
      saveFolder = null;
      if (attempt === 1) throw e;
    }
  }
  return { saved: false };
}

// Opens a saved certificate in the phone's PDF viewer (Android).
export async function openSavedPdf(file) {
  await file.preview();
}

// "Share": the share sheet (WhatsApp, Drive, email…).
export async function shareCertificatePdf(cert) {
  if (Platform.OS === 'web') {
    const pdf = await webCertificatePdf(cert);
    await require('./webFiles').shareOrSave(pdf, certificateFileName(cert), 'Certificate');
    return;
  }
  const pdf = await pdfInCache(cert, await createCertificatePdf(cert));
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(pdf.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Share certificate' });
  } else {
    await Print.printAsync({ uri: pdf.uri });
  }
}
