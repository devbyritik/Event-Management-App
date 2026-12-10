import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { certificateMeta, formatDate } from '../constants/rewards';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

// Create a PDF of the certificate and open the share sheet (save to Files / Drive / WhatsApp...).
export async function shareCertificatePdf(cert) {
  const html = certificateHtml(cert);
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html, width: 842, height: 595 });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Save or share certificate' });
  } else {
    await Print.printAsync({ uri });
  }
}
