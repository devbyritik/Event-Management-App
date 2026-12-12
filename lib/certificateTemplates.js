// lib/certificateTemplates.js — custom certificate designs (PNG / JPG only).
//
// A design ("template") is an image uploaded by a Head / Organisation Admin / System Admin,
// plus the positions where the participant's details are printed:
//   name      — participant's name (always shown)
//   position  — "1st Place" / "2nd Place" / "3rd Place", or the participant text
//   date      — event date
//   event     — event name (optional)
// Positions are stored as fractions of the image (0..1), so they work at any size.
//
// Storage (no Firebase Storage needed): Firestore
//   certificateTemplates/{id}              — name, owner, organisation, size, fields, thumbnail
//   certificateTemplates/{id}/chunks/{n}   — the image itself, base64, split into ≤700 KB pieces
// Designs are reusable: everyone in the same organisation can use them for any event.
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import {
  collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, where, writeBatch,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { POSITION_META, formatDate } from '../constants/rewards';
import { canCreateEvents, isOrgAdmin, isSysAdmin } from '../constants/roles';
import { db } from '../firebaseConfig';

export const MAX_CHUNKS = 8;
const CHUNK_CHARS = 700000;
const MAX_BASE64 = CHUNK_CHARS * 6; // ~3 MB image
const MIN_WIDTH = 800;

export const FIELD_ORDER = ['name', 'position', 'date', 'event'];

export const FIELD_META = {
  name: { label: 'Name', icon: 'person', sample: 'Riya Sharma', required: true },
  position: { label: 'Position', icon: 'trophy', sample: '1st Place' },
  date: { label: 'Date', icon: 'calendar', sample: '12 Dec 2026' },
  event: { label: 'Event name', icon: 'flag', sample: 'CodeStorm 2026' },
};

export const TEXT_COLORS = ['#0F172A', '#1E1B4B', '#4F46E5', '#B7791F', '#B91C1C', '#047857', '#FFFFFF', '#64748B'];

// Sensible starting layout for a landscape certificate.
export const defaultFields = () => ({
  name: { enabled: true, x: 0.5, y: 0.5, size: 0.05, maxW: 0.7, color: '#1E1B4B', align: 'center', bold: true, italic: false, font: 'serif' },
  position: { enabled: true, x: 0.5, y: 0.62, size: 0.03, maxW: 0.5, color: '#B7791F', align: 'center', bold: true, italic: false, font: 'sans', participantText: 'Participation' },
  date: { enabled: true, x: 0.25, y: 0.84, size: 0.022, maxW: 0.3, color: '#334155', align: 'center', bold: false, italic: false, font: 'sans' },
  event: { enabled: false, x: 0.5, y: 0.4, size: 0.032, maxW: 0.7, color: '#4F46E5', align: 'center', bold: true, italic: false, font: 'sans' },
});

// Fill in anything missing (older / partial designs).
export const normalizeFields = (fields = {}) => {
  const base = defaultFields();
  const out = {};
  FIELD_ORDER.forEach((k) => { out[k] = { ...base[k], ...(fields[k] || {}) }; });
  out.name.enabled = true;
  return out;
};

// The text printed in each field for a certificate.
export const valuesForCertificate = (cert, fields) => ({
  name: cert.recipientName || 'Participant',
  position: cert.position && POSITION_META[cert.position]
    ? POSITION_META[cert.position].label
    : (fields?.position?.participantText ?? 'Participation'),
  date: formatDate(cert.eventEndDate || cert.eventStartDate || cert.issuedAt),
  event: cert.eventName || '',
});

export const sampleValues = (fields, asWinner) => ({
  name: FIELD_META.name.sample,
  position: asWinner ? FIELD_META.position.sample : (fields?.position?.participantText ?? 'Participation'),
  date: FIELD_META.date.sample,
  event: FIELD_META.event.sample,
});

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
  const longSide = Math.max(asset.width || 0, asset.height || 0);
  // Try progressively smaller / more compressed versions until it fits.
  const attempts = [
    { side: 2000, format: isPng ? 'png' : 'jpeg', compress: 0.9 },
    { side: 1600, format: isPng ? 'png' : 'jpeg', compress: 0.85 },
    { side: 1800, format: 'jpeg', compress: 0.85 },
    { side: 1500, format: 'jpeg', compress: 0.75 },
    { side: 1200, format: 'jpeg', compress: 0.7 },
  ];
  let result = null;
  let format = 'jpeg';
  for (const a of attempts) {
    const actions = [];
    if (longSide > a.side) {
      actions.push({ resize: (asset.width || 0) >= (asset.height || 0) ? { width: a.side } : { height: a.side } });
    }
    const r = await ImageManipulator.manipulateAsync(asset.uri, actions, {
      compress: a.compress,
      format: a.format === 'png' ? ImageManipulator.SaveFormat.PNG : ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    if (r.base64 && r.base64.length <= MAX_BASE64) { result = r; format = a.format; break; }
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
    base64: result.base64,
    mime,
    width: result.width,
    height: result.height,
    uri: `data:${mime};base64,${result.base64}`,
    thumb: `data:image/jpeg;base64,${thumb.base64}`,
  };
}

// ---------- Saving / deleting ----------
// image = result of pickTemplateImage() (or null to keep the existing image when editing)
export async function saveTemplate({ id, name, fields, image, user, existing }) {
  const ref = id ? doc(db, 'certificateTemplates', id) : doc(collection(db, 'certificateTemplates'));
  const batch = writeBatch(db);
  const clean = normalizeFields(fields);

  const data = {
    name: name.trim(),
    fields: clean,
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

export async function deleteTemplate(t) {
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
  if (!snap.exists()) throw new TemplateError('This certificate design is no longer available.');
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
