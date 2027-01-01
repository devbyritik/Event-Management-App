// lib/orgLogo.js — an organisation's logo (printed on its events' ID cards, shown on its page).
//
// Picked from the gallery, cropped in the app's picture editor (lib/imageCrop.js: at most 512 px;
// transparent logos stay transparent PNGs, photo-like ones become small JPEGs)
// and uploaded to Storage at orgLogos/{orgId}_{timestamp}.png or .jpg — a new file every time, the old
// one is deleted. The organisation stores organizations.logoURL + organizations.logoPath.
// Only the System Admin and that organisation's Organisation Admin can change it
// (firestore.rules + storage.rules).
import { deleteField, doc, updateDoc } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref } from 'firebase/storage';
import { db, storage } from '../firebaseConfig';
import { pickAndCrop } from './imageCrop';
import { localImageKind, uploadLocalImage } from './profilePhoto';

// Choose a logo and crop it. Returns its local uri, or null when cancelled.
export const pickOrgLogo = () => pickAndCrop('logo');

export async function uploadOrgLogo(org, localUri) {
  const kind = await localImageKind(localUri);
  const path = `orgLogos/${org.id}_${Date.now()}.${kind}`;
  await uploadLocalImage(path, localUri, kind === 'jpg' ? 'image/jpeg' : 'image/png');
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
