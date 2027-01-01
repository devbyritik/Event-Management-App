// lib/certificateTemplates.js — certificate designs (PNG / JPG only).
//
// A design ("template") is an image uploaded by a Head / Organisation Admin / System Admin.
// The app reads it on the phone (lib/certificateOcr.js + lib/certificateAnalysis.js) and works out
// by itself where these are printed — nothing is placed by hand:
//   name · team · position · date · event · institute   (only those the certificate has space for)
// Positions are stored as fractions of the image (0..1), so they work at any size.
// auto: true marks these designs; older ones (placed by hand) still work as before.
//
// Storage (no Firebase Storage needed): Firestore
//   certificateTemplates/{id}              — name, owner, organisation, size, fields, thumbnail
//   certificateTemplates/{id}/chunks/{n}   — the image itself, base64, split into ≤700 KB pieces
// Designs are reusable: everyone in the same organisation can use them for any event.
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import {
  collection, doc, getDoc, getDocs, limit, onSnapshot, query, serverTimestamp, where, writeBatch,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { POSITION_META, formatDate, toDate } from '../constants/rewards';
import { canCreateEvents, isOrgAdmin, isSysAdmin } from '../constants/roles';
import { db } from '../firebaseConfig';
import { fitInto, isOpaque } from './smallImage';

export const MAX_CHUNKS = 8;
const CHUNK_CHARS = 700000;
const MAX_BASE64 = CHUNK_CHARS * 6; // ~3 MB image
const MIN_WIDTH = 800;

export const FIELD_ORDER = ['name', 'team', 'position', 'date', 'event', 'institute'];

export const FIELD_META = {
  name: { label: 'Name', icon: 'person' },
  team: { label: 'Team name', icon: 'people' },
  position: { label: 'Position / role', icon: 'trophy' },
  date: { label: 'Event date', icon: 'calendar' },
  event: { label: 'Event name', icon: 'flag' },
  institute: { label: 'College / organisation', icon: 'school' },
};

// Values used by older designs for anything they did not store.
const defaultFields = () => ({
  name: { enabled: true, x: 0.5, y: 0.5, size: 0.05, maxW: 0.7, color: '#1E1B4B', align: 'center', bold: true, italic: false, font: 'serif' },
  team: { enabled: false },
  position: { enabled: true, x: 0.5, y: 0.62, size: 0.03, maxW: 0.5, color: '#B7791F', align: 'center', bold: true, italic: false, font: 'sans', participantText: 'Participation' },
  date: { enabled: true, x: 0.25, y: 0.84, size: 0.022, maxW: 0.3, color: '#334155', align: 'center', bold: false, italic: false, font: 'sans' },
  event: { enabled: false, x: 0.5, y: 0.4, size: 0.032, maxW: 0.7, color: '#4F46E5', align: 'center', bold: true, italic: false, font: 'sans' },
  institute: { enabled: false },
});

// Fill in anything missing (older / partial designs).
export const normalizeFields = (fields = {}) => {
  const base = defaultFields();
  const out = {};
  FIELD_ORDER.forEach((k) => { out[k] = { ...base[k], ...(fields[k] || {}) }; });
  out.name.enabled = true;
  return out;
};

const COORDINATOR_TEXT = 'Event Co-ordinator';

// "secured ___ position" → 1st · "Position: ___" → 1st Place · "as a ___" → 1st Place Winner / Participant.
// Blanks that only make sense for winners stay empty on everyone else's certificate.
const positionText = (cert, f) => {
  const place = cert.position && POSITION_META[cert.position] ? POSITION_META[cert.position].label : '';
  const coordinator = cert.type === 'coordinator';
  if (f?.format === 'ordinal') return place.split(' ')[0];
  if (f?.format === 'full') return place;
  if (f?.format === 'role') return place ? `${place} Winner` : coordinator ? COORDINATOR_TEXT : 'Participant';
  return place || (coordinator ? COORDINATOR_TEXT : f?.participantText ?? 'Participation');
};

const bareTeam = (team) => String(team || '').replace(/^team\s+/i, '').trim() || String(team || '');

// The text printed in each field for a certificate.
// Team events: the team goes in its own blank; if the certificate has none, it follows the
// person's name — "Riya Sharma (Team Alpha)". Solo events print just the person's name.
export const valuesForCertificate = (cert, fields) => {
  const name = cert.recipientName || 'Participant';
  const inline = cert.teamName && fields?.name?.teamInline && !fields?.team?.enabled;
  return {
    name: inline ? `${name} (Team ${bareTeam(cert.teamName)})` : name,
    team: cert.teamName ? bareTeam(cert.teamName) : '',
    position: positionText(cert, fields?.position),
    date: formatDate(cert.eventEndDate || cert.eventStartDate || cert.issuedAt),
    event: cert.eventName || '',
    institute: cert.recipientOrgName || '',
  };
};

// Example certificates for previews: kind = 'winner' | 'participation' | 'coordinator'.
export const sampleCertificate = (kind, { team = false, event } = {}) => ({
  type: kind,
  position: kind === 'winner' ? 1 : null,
  recipientName: 'Riya Sharma',
  recipientOrgName: 'City Engineering College',
  teamName: team && kind !== 'coordinator' ? 'Alpha Coders' : null,
  eventName: event?.title || 'CodeStorm 2026',
  eventStartDate: event?.startDate || new Date(),
  eventEndDate: event?.endDate || null,
});

// ---------- Does this design suit this event? ----------
const wordsOf = (s) => String(s || '').toLowerCase().match(/[a-z0-9]+/g) || [];
const sameName = (a, b) => {
  const x = wordsOf(a);
  const y = new Set(wordsOf(b));
  return x.length > 0 && x.filter((w) => y.has(w)).length / Math.min(x.length, y.size || 1) >= 0.5;
};

// Things to check before publishing, in plain words.
// slot = 'single' | 'winner' | 'participation' | 'coordinator'
export const designWarnings = (template, { event, slot, isTeamEvent }) => {
  const f = normalizeFields(template.fields);
  const d = template.detected || {};
  const out = [];
  if (d.eventName && event?.title && !sameName(d.eventName, event.title)) {
    out.push(`The certificate says “${d.eventName}”, but this event is “${event.title}”.`);
  }
  if (event?.activityName && !f.event.enabled && !(d.eventName && sameName(d.eventName, event.activityName))) {
    out.push(`There is no space for the event name, so the activity “${event.activityName}” will not be printed.`);
  }
  const printed = d.date ? new Date(d.date.replace(/(\d)(st|nd|rd|th)/i, '$1')) : null;
  const start = toDate(event?.startDate);
  const end = toDate(event?.endDate) || start;
  if (/[a-z]/i.test(d.date || '') && start && printed && !isNaN(printed.getTime())) {
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    if (day(printed) < day(start) || day(printed) > day(end)) out.push(`The certificate is dated ${d.date}, which is not the date of this event.`);
  }
  if ((slot === 'winner' || slot === 'single') && !f.position.enabled) {
    out.push('There is no space for the position, so 1st / 2nd / 3rd will not be printed.');
  }
  // One design for everyone: blanks that only fit some of the people.
  if (slot === 'single' && ['ordinal', 'full'].includes(f.position.format)) {
    out.push('The position blank is only for winners. It will stay empty for participants and co-ordinators, so separate designs may look better.');
  }
  if (slot === 'single' && isTeamEvent && f.team.enabled) {
    out.push('Co-ordinators have no team, so the team blank will stay empty on their certificates.');
  }
  if (isTeamEvent && slot !== 'coordinator' && !f.team.enabled) {
    out.push(f.name.teamInline
      ? 'There is no separate space for the team, so it is printed after the name.'
      : 'This older design does not print team names. Upload the certificate again to include them.');
  }
  if (!isTeamEvent && f.team.enabled) out.push('This is a solo event, so the team blank will stay empty.');
  return out;
};

// Shrink long text so it stays inside the field's max width (approximate glyph widths).
export const fittedSize = (text, f, canvasW) => {
  const base = f.size * canvasW;
  const avg = f.bold ? 0.6 : 0.55;
  const textW = String(text || '').length * avg * base;
  const maxW = (f.maxW || 0.8) * canvasW;
  return textW > maxW && textW > 0 ? Math.max(6, base * (maxW / textW)) : base;
};

// Horizontal box for a field (same maths for the on-screen preview and the PDF).
export const fieldBox = (f, W) => {
  if (f.align === 'left') return { left: f.x * W, width: Math.max(1, (1 - f.x) * W) };
  if (f.align === 'right') return { left: 0, width: Math.max(1, f.x * W) };
  const half = Math.max(0.01, Math.min(f.x, 1 - f.x)) * W;
  return { left: f.x * W - half, width: half * 2 };
};

// ---------- Permissions (mirror firestore.rules) ----------
export const canManageDesigns = (user) => !!user && canCreateEvents(user.role) && (isSysAdmin(user.role) || !!user.orgId);

export const canEditTemplate = (user, t) => {
  if (!user || !t) return false;
  if (isSysAdmin(user.role) || t.ownerId === user.uid) return true;
  return isOrgAdmin(user.role) && !!user.orgId && t.orgId === user.orgId;
};

// ---------- Picking & preparing an image ----------
export class TemplateError extends Error {}

const isPngOrJpg = (asset) => {
  const mime = String(asset.mimeType || '').toLowerCase();
  if (mime) return mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/jpg';
  const name = String(asset.fileName || asset.uri || '').toLowerCase().split('?')[0];
  return /\.(png|jpe?g)$/.test(name);
};

// Opens the gallery and returns a compressed design image ready to save, or null if cancelled.
export async function pickTemplateImage() {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new TemplateError('Allow photo access to upload a certificate design.');

  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0];

  if (!isPngOrJpg(asset)) throw new TemplateError('Only PNG or JPG images are accepted. Please export your certificate design as PNG or JPG and try again.');
  if (asset.width && asset.width < MIN_WIDTH && asset.height < MIN_WIDTH) {
    throw new TemplateError(`This image is too small (${asset.width}×${asset.height}). Use a design at least ${MIN_WIDTH}px wide so the certificate prints sharply.`);
  }

  const isPng = String(asset.mimeType || asset.fileName || asset.uri).toLowerCase().includes('png');
  // A PNG with see-through parts stays a PNG. Any other design is saved as a PNG or a JPEG,
  // whichever is smaller (a PNG of a photo-like design can be 10 times bigger).
  const keepPng = isPng && !(await isOpaque(asset));
  const PNG_2000 = { side: 2000, format: 'png', compress: 1 };
  const attempts = [
    ...(keepPng ? [PNG_2000, { side: 1600, format: 'png', compress: 1 }] : []),
    { side: 2000, format: 'jpeg', compress: 0.82 }, // stays sharp on A4 paper
    { side: 1800, format: 'jpeg', compress: 0.8 },
    { side: 1500, format: 'jpeg', compress: 0.75 },
    { side: 1200, format: 'jpeg', compress: 0.7 },
  ];
  const make = (a) => ImageManipulator.manipulateAsync(asset.uri, fitInto(asset.width || 0, asset.height || 0, a.side), {
    compress: a.compress,
    format: a.format === 'png' ? ImageManipulator.SaveFormat.PNG : ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
  let result = null;
  let format = 'jpeg';
  for (const a of attempts) {
    const r = await make(a);
    if (r.base64 && r.base64.length <= MAX_BASE64) { result = r; format = a.format; break; }
  }
  if (isPng && !keepPng) {
    const png = await make(PNG_2000);
    if (png.base64 && png.base64.length <= Math.min(MAX_BASE64, result?.base64.length ?? Infinity)) { result = png; format = 'png'; }
  }
  if (!result) throw new TemplateError('This image is too large even after compression. Please use a simpler or smaller design.');

  const thumbSide = 480;
  const thumb = await ImageManipulator.manipulateAsync(
    asset.uri,
    [{ resize: result.width >= result.height ? { width: thumbSide } : { height: thumbSide } }],
    { compress: 0.6, format: ImageManipulator.SaveFormat.JPEG, base64: true },
  );

  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  return {
    sourceUri: asset.uri,
    base64: result.base64,
    mime,
    width: result.width,
    height: result.height,
    uri: `data:${mime};base64,${result.base64}`,
    thumb: `data:image/jpeg;base64,${thumb.base64}`,
  };
}

// ---------- Saving / deleting ----------
// image = result of pickTemplateImage(); fields / detected = result of readCertificate(image)
export async function saveTemplate({ id, name, fields, detected, image, user, existing }) {
  const ref = id ? doc(db, 'certificateTemplates', id) : doc(collection(db, 'certificateTemplates'));
  const batch = writeBatch(db);
  const clean = normalizeFields(fields);

  const data = {
    name: name.trim(),
    fields: clean,
    detected: detected || null,
    auto: true,
    updatedAt: serverTimestamp(),
  };

  if (image) {
    const chunks = [];
    for (let i = 0; i < image.base64.length; i += CHUNK_CHARS) chunks.push(image.base64.slice(i, i + CHUNK_CHARS));
    if (chunks.length > MAX_CHUNKS) throw new TemplateError('This image is too large.');
    Object.assign(data, {
      mime: image.mime,
      width: image.width,
      height: image.height,
      thumb: image.thumb,
      chunkCount: chunks.length,
      imageVersion: (existing?.imageVersion || 0) + 1,
    });
    chunks.forEach((c, i) => batch.set(doc(ref, 'chunks', String(i)), { index: i, data: c }));
    // Remove leftover pieces of a previous, bigger image.
    for (let i = chunks.length; i < (existing?.chunkCount || 0); i += 1) batch.delete(doc(ref, 'chunks', String(i)));
  }

  if (id) {
    batch.update(ref, data);
  } else {
    batch.set(ref, {
      ...data,
      ownerId: user.uid,
      ownerName: user.fullName || '',
      orgId: user.orgId || '',
      orgName: user.orgName || '',
      createdAt: serverTimestamp(),
    });
  }
  await batch.commit();
  cache.delete(ref.id);
  return ref.id;
}

// Certificates are drawn from their design, so a design that has been used can't be deleted.
export async function isTemplateInUse(id) {
  const snap = await getDocs(query(collection(db, 'certificates'), where('templateId', '==', id), limit(1)));
  return !snap.empty;
}

export async function deleteTemplate(t) {
  if (await isTemplateInUse(t.id)) {
    throw new TemplateError('This design is used by certificates that have already been issued, so it must be kept.');
  }
  const ref = doc(db, 'certificateTemplates', t.id);
  const batch = writeBatch(db);
  for (let i = 0; i < (t.chunkCount || 0); i += 1) batch.delete(doc(ref, 'chunks', String(i)));
  batch.delete(ref);
  await batch.commit();
  cache.delete(t.id);
}

// ---------- Loading ----------
const cache = new Map(); // id → { version, template }

// Full design with its image as a data URI: { id, name, width, height, fields, uri, ... }
export async function loadTemplate(id) {
  const snap = await getDoc(doc(db, 'certificateTemplates', id));
  if (!snap.exists()) {
    const gone = new TemplateError('This certificate design is no longer available.');
    gone.missing = true;
    throw gone;
  }
  const meta = { id: snap.id, ...snap.data() };
  const hit = cache.get(id);
  if (hit && hit.version === meta.imageVersion) return { ...hit.template, ...meta, fields: normalizeFields(meta.fields), uri: hit.template.uri };

  const chunkSnap = await getDocs(collection(db, 'certificateTemplates', id, 'chunks'));
  const parts = chunkSnap.docs.map((d) => d.data()).sort((a, b) => a.index - b.index);
  if (parts.length < (meta.chunkCount || 1)) throw new TemplateError('This certificate design is incomplete. Please upload it again.');
  const base64 = parts.slice(0, meta.chunkCount).map((p) => p.data).join('');
  const template = { ...meta, fields: normalizeFields(meta.fields), uri: `data:${meta.mime || 'image/jpeg'};base64,${base64}` };
  cache.set(id, { version: meta.imageVersion, template });
  return template;
}

// Live list of designs this user can use: their organisation's designs
// (System Admins without an organisation: their own designs).
export function useTemplates(user) {
  const uid = user?.uid;
  const orgId = user?.orgId || '';
  const [state, setState] = useState({ key: null, items: [], error: null });
  const key = uid ? `${uid}:${orgId}` : null;

  useEffect(() => {
    if (!uid) return undefined;
    const col = collection(db, 'certificateTemplates');
    const q = orgId ? query(col, where('orgId', '==', orgId)) : query(col, where('ownerId', '==', uid));
    return onSnapshot(q, (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.updatedAt?.toMillis?.() || Date.now()) - (a.updatedAt?.toMillis?.() || Date.now()));
      setState({ key: `${uid}:${orgId}`, items, error: null });
    }, (error) => {
      console.error('Templates error:', error);
      setState({ key: `${uid}:${orgId}`, items: [], error });
    });
  }, [uid, orgId]);

  const ready = state.key === key;
  return { items: ready ? state.items : [], loading: !!uid && !ready, error: ready ? state.error : null };
}

// ---------- "Upload new design" from the Publish Results screen ----------
// The designer saves the new design id here; the results screen picks it up on focus.
let pendingPick = null;
export const setPendingPick = (pick) => { pendingPick = pick; };
export const takePendingPick = () => { const p = pendingPick; pendingPick = null; return p; };
