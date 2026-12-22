// lib/orgLogo.js — an organisation's logo (printed on its events' ID cards, shown on its page).
//
// Picked from the gallery, resized to at most 512 px (PNG, so transparent logos stay transparent)
// and uploaded to Storage at orgLogos/{orgId}_{timestamp}.png — a new file every time, the old
// one is deleted. The organisation stores organizations.logoURL + organizations.logoPath.
// Only the System Admin and that organisation's Organisation Admin can change it
// (firestore.rules + storage.rules).
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { deleteField, doc, updateDoc } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref } from 'firebase/storage';
import { db, storage } from '../firebaseConfig';
import { uploadLocalImage } from './profilePhoto';

const MAX = 512;

// Local uri of the chosen logo, or null when cancelled.
export async function pickOrgLogo() {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  const w = a.width || MAX;
  const h = a.height || MAX;
  const actions = Math.max(w, h) > MAX ? [{ resize: w >= h ? { width: MAX } : { height: MAX } }] : [];
  const out = await ImageManipulator.manipulateAsync(a.uri, actions, { format: ImageManipulator.SaveFormat.PNG });
  return out.uri;
}

export async function uploadOrgLogo(org, localUri) {
  const path = `orgLogos/${org.id}_${Date.now()}.png`;
  await uploadLocalImage(path, localUri, 'image/png');
  const url = await getDownloadURL(ref(storage, path));
  await updateDoc(doc(db, 'organizations', org.id), { logoURL: url, logoPath: path });
  if (org.logoPath && org.logoPath !== path) await deleteObject(ref(storage, org.logoPath)).catch(() => {});
  return url;
}

export async function removeOrgLogo(org) {
  await updateDoc(doc(db, 'organizations', org.id), { logoURL: deleteField(), logoPath: deleteField() });
  if (org.logoPath) await deleteObject(ref(storage, org.logoPath)).catch(() => {});
}

// Friendly message for a failed upload.
export const logoErrorText = (e) => {
  const code = String(e?.code || '');
  if (code.startsWith('storage/unauthorized')) return 'Logo storage refused the upload. Publish the updated storage.rules in Firebase console → Storage → Rules.';
  if (code === 'permission-denied' || code === 'firestore/permission-denied') return 'The organisation could not be saved. Publish the updated firestore.rules in Firebase console → Firestore → Rules.';
  if (/selected picture/.test(String(e?.message || ''))) return e.message;
  return 'Could not upload the logo. Check your connection and try again.';
};
