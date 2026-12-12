import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { certificateMeta, formatDate } from '../constants/rewards';
import { FIELD_ORDER, fittedSize, loadTemplate, valuesForCertificate } from './certificateTemplates';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Built-in design (used when an event has no custom design) ----------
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
  const { W: pageW, H: pageH } = pageSizeFor(template);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<style>
  @page { size: ${pageW}px ${pageH}px; margin: 0; }
  html, body { margin: 0; padding: 0; background: #fff; width: 100%; height: 100%; overflow: hidden; }
  svg { display: block; width: 100%; height: 100%; page-break-after: avoid; break-after: avoid; }
</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
  <image x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" href="${template.uri}" xlink:href="${template.uri}"/>
  ${texts}
</svg></body></html>`;
};

// Create a PDF of the certificate (custom design if the event has one) and open the
// share sheet (save to Files / Drive / WhatsApp...). Falls back to the built-in design
// if the custom design was deleted.
export async function shareCertificatePdf(cert) {
  let html = null;
  let size = { W: 842, H: 595 };
  if (cert.templateId) {
    try {
      const template = await loadTemplate(cert.templateId);
      html = templateCertificateHtml(template, valuesForCertificate(cert, template.fields));
      size = pageSizeFor(template);
    } catch (e) {
      console.warn('Custom certificate design unavailable, using the default design:', e?.message || e);
    }
  }
  if (!html) html = certificateHtml(cert);

  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html, width: size.W, height: size.H });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Save or share certificate' });
  } else {
    await Print.printAsync({ uri });
  }
}
