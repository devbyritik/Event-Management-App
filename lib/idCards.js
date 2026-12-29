// lib/idCards.js — event ID cards for participants, volunteers and teachers.
//
// Every card shows the organisation's logo (organizations.logoURL), the event, the person's
// profile picture (users.photoURL), name, department, role and a QR code.
// 6 designs — 3 vertical, 3 horizontal — in 8 colour themes (lib/idCardDesigns.js); the
// Organisation Admin, or a teacher they allow, picks them per event (events.idCardTemplate /
// idCardColor / idCardEditors — see lib/eventCrew.js).
//
// The cards are plain HTML/CSS: the same HTML is shown in the app preview (WebView) and printed
// to PDF (expo-print), so what you see is exactly what you get.
//   • one card  → a PDF the size of a real ID card (CR80: 54 × 85.6 mm, standing or lying)
//   • all cards → A4 sheets (9 vertical or 8 horizontal cards per page), ready to print and cut
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import QRCode from 'qrcode';
import { Platform } from 'react-native';
import { toDate } from '../constants/rewards';
import {
  CARD_CSS, DEFAULT_ID_COLOR, ID_COLORS, ID_DESIGNS, cardHtml, colorOf, designOf,
} from './idCardDesigns';
import { buildParticipantRows } from './participants';
import { cleanPhotoUrl } from './profilePhoto';

export { ID_COLORS, ID_DESIGNS, colorOf, designOf };
export const templateOf = (event) => designOf(event?.idCardTemplate).key;
export const colorKeyOf = (event) => colorOf(event?.idCardColor || DEFAULT_ID_COLOR).key;

export const ID_ROLES = {
  participant: { label: 'PARTICIPANT', color: '#2563EB', soft: '#DBEAFE' },
  volunteer: { label: 'EVENT CO-ORDINATOR', color: '#16A34A', soft: '#DCFCE7' },
  teacher: { label: 'TEACHER', color: '#7C3AED', soft: '#EDE9FE' },
};

// Initials without titles: "Dr. Asha Verma" → "AV".
const initials = (name) => {
  const all = String(name || '?').trim().split(/\s+/).filter(Boolean);
  const p = all.filter((w) => !/^(dr|mr|mrs|ms|miss|prof|er)\.?$/i.test(w));
  if (!p.length) p.push(...all);
  return ((p[0]?.[0] || '?') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
};

// QR code as an inline SVG (no network, works in the preview and in the PDF).
export function qrSvg(text, color = '#0F172A') {
  const qr = QRCode.create(String(text), { errorCorrectionLevel: 'M' });
  const { size, data } = qr.modules;
  let d = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (data[y * size + x]) d += `M${x + 1} ${y + 1}h1v1h-1z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size + 2} ${size + 2}" shape-rendering="crispEdges" width="100%" height="100%"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="${color}"/></svg>`;
}

// What the QR code holds: who this card belongs to, for which event and in which role.
export const idPayload = (event, person) => `HECKFEST-ID:1:${event.id}:${person.uid || person.key}:${person.role}`;
export const idNumber = (event, person) => `HF-${String(event.id).slice(0, 4)}-${String(person.uid || person.key).replace(/[^A-Za-z0-9]/g, '').slice(-6)}`.toUpperCase();

// ---------- People who get a card ----------
// Participants (team members included) from the registrations, Teachers / Volunteers from the
// event team. Someone who is both on the team and registered gets their team role.
export function buildIdPeople(event, registrations, profiles) {
  const people = [];
  const seen = new Set();
  (event?.staff || []).forEach((s) => {
    if (!s?.uid || seen.has(s.uid)) return;
    seen.add(s.uid);
    const p = profiles[s.uid] || {};
    people.push({
      key: `staff_${s.uid}`, uid: s.uid, role: s.kind === 'teacher' ? 'teacher' : 'volunteer',
      name: p.fullName || s.name || 'Member', department: p.department || s.department || '',
      instituteId: p.instituteId || '', orgName: p.orgName || event.orgName || '', photoURL: cleanPhotoUrl(p.photoURL) || '', team: '',
    });
  });
  buildParticipantRows(registrations, [], profiles).forEach((r) => {
    if (r.uid && seen.has(r.uid)) return;
    if (r.uid) seen.add(r.uid);
    const p = (r.uid && profiles[r.uid]) || {};
    people.push({
      key: r.key, uid: r.uid || null, role: 'participant',
      name: r.name || 'Participant', department: p.department || '', instituteId: p.instituteId || '',
      orgName: p.orgName || '', photoURL: cleanPhotoUrl(p.photoURL) || '', team: r.team || '',
    });
  });
  const order = { teacher: 0, volunteer: 1, participant: 2 };
  return people.sort((a, b) => order[a.role] - order[b.role] || a.name.localeCompare(b.name));
}

// ---------- Card HTML ----------
const eventDate = (event) => {
  const s = toDate(event.startDate);
  const e = toDate(event.endDate);
  if (!s) return '';
  const f = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  if (!e || e.toDateString() === s.toDateString()) return f(s);
  const sameMonth = s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear();
  if (sameMonth) return `${s.getDate()}–${f(e)}`; // 23–24 Dec 2026
  const short = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return s.getFullYear() === e.getFullYear() ? `${short(s)} – ${f(e)}` : `${f(s)} – ${f(e)}`;
};

const orgInitials = (name) => {
  const w = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/)
    .filter((x) => x && !/^(of|the|and|for|govt|government|&)$/i.test(x));
  return (w.slice(0, 2).map((x) => x[0]).join('') || 'HF').toUpperCase();
};

// org = { name, logoURL } of the event's organisation (logo may be an embedded data URI).
function cardBody(design, color, event, person, org) {
  const role = ID_ROLES[person.role] || ID_ROLES.participant;
  const orgName = org?.name || event.orgName || person.orgName || '';
  return cardHtml(design, color, {
    name: person.name,
    dept: [person.department, person.team ? `Team ${person.team}` : ''].filter(Boolean).join(' · '),
    initials: initials(person.name),
    roleLabel: role.label,
    roleColor: role.color,
    idNo: idNumber(event, person),
    qr: qrSvg(idPayload(event, person)),
    photo: person.photo || person.photoURL || null,
    event: event.title || 'Event',
    date: eventDate(event),
    org: orgName,
    orgInitials: orgInitials(orgName),
    logo: org?.logo || org?.logoURL || null,
    instituteId: person.instituteId || '',
  });
}

// One card, centred, scaled for the in-app preview.
export function idCardPreviewHtml(design, color, event, person, org, zoom) {
  const horizontal = designOf(design).orientation === 'horizontal';
  const z = zoom || (horizontal ? 1.02 : 1.5);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"/>
<style>${CARD_CSS}
html, body { background: transparent; height: 100%; }
.wrap { min-height: 100%; display: flex; align-items: center; justify-content: center; }
.zoom { zoom: ${z}; }
.idc { box-shadow: 0 2mm 6mm rgba(15,23,42,0.25); }
</style></head><body><div class="wrap"><div class="zoom">${cardBody(design, color, event, person, org)}</div></div></body></html>`;
}

// PDF pages: one real-size card, or A4 sheets (9 vertical / 8 horizontal cards each).
function pdfHtml(design, color, event, people, org, sheet) {
  const horizontal = designOf(design).orientation === 'horizontal';
  const [w, h] = horizontal ? ['85.6mm', '54mm'] : ['54mm', '85.6mm'];
  if (!sheet) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${CARD_CSS}
@page { size: ${w} ${h}; margin: 0; } .idc { border-radius: 0; }
</style></head><body>${cardBody(design, color, event, people[0], org)}</body></html>`;
  }
  const per = horizontal ? 8 : 9;
  const grid = horizontal
    ? 'padding: 14mm 14mm; grid-template-columns: repeat(2, 85.6mm); grid-auto-rows: 54mm; gap: 8mm 10.8mm;'
    : 'padding: 10mm 16mm; grid-template-columns: repeat(3, 54mm); grid-auto-rows: 85.6mm; gap: 6mm 9mm;';
  const pages = [];
  for (let i = 0; i < people.length; i += per) pages.push(people.slice(i, i + per));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${CARD_CSS}
@page { size: A4; margin: 0; }
.page { width: 210mm; height: 297mm; ${grid} display: grid; align-content: start; page-break-after: always; }
.page:last-child { page-break-after: auto; }
.idc { box-shadow: 0 0 0 0.2mm #E2E8F0; }
</style></head><body>${pages.map((p) => `<div class="page">${p.map((x) => cardBody(design, color, event, x, org)).join('')}</div>`).join('')}</body></html>`;
}

// Profile pictures are embedded in the PDF (so printing never waits for the network).
async function asDataUri(url) {
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  } catch {
    return url;
  }
}

// Make the PDF and open the share sheet (save to Files / Drive, WhatsApp, print…).
export async function shareIdCards({ design, color, event, org, people, sheet = false }) {
  if (!people.length) return;
  const [withPhotos, logo] = await Promise.all([
    Promise.all(people.map(async (p) => (p.photoURL ? { ...p, photo: await asDataUri(p.photoURL) } : p))),
    org?.logoURL ? asDataUri(org.logoURL) : null,
  ]);
  const html = pdfHtml(design, color, event, withPhotos, { ...org, logo }, sheet);
  if (Platform.OS === 'web') {
    const { htmlToPdf, shareOrSave } = require('./webFiles');
    const lying = designOf(design).orientation === 'horizontal';
    const clean = (t) => String(t || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    const pdf = await htmlToPdf(html, sheet
      ? { widthMm: 210, heightMm: 297, select: '.page', scale: 3 }
      : { widthMm: lying ? 85.6 : 54, heightMm: lying ? 54 : 85.6, scale: 6 });
    await shareOrSave(pdf, `${sheet ? `id-cards-${clean(event?.title) || 'event'}` : `id-card-${clean(people[0].name) || 'person'}`}.pdf`, 'ID cards');
    return;
  }
  // Sizes in points (1 pt = 1/72 in): card 54 × 85.6 mm (153 × 243), A4 595 × 842.
  const horizontal = designOf(design).orientation === 'horizontal';
  const card = horizontal ? { width: 243, height: 153 } : { width: 153, height: 243 };
  const { uri, base64 } = await Print.printToFileAsync({ html, base64: true, ...(sheet ? { width: 595, height: 842 } : card) });
  if (!(await Sharing.isAvailableAsync())) {
    await Print.printAsync({ uri });
    return;
  }
  // Share a copy in the app's own cache folder: the share sheet may not read the file where
  // printing leaves it ("Not allowed to read file under given URL"). Same as the other exports.
  const safe = (t) => String(t || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const name = `${sheet ? `id-cards-${safe(event?.title) || 'event'}` : `id-card-${safe(people[0].name) || 'person'}`}.pdf`;
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(base64, { encoding: 'base64' });
  try { new File(uri).delete(); } catch { /* temporary print file: fine to leave */ }
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: sheet ? 'ID cards' : `ID card · ${people[0].name}` });
}
