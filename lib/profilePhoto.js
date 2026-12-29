// lib/profilePhoto.js — the user's profile picture (shown on the profile, the dashboard and on
// event ID cards).
//
// Picked from the gallery (square crop), resized to 512 px JPEG and uploaded to Storage at
// profilePictures/{uid}_{timestamp}.jpg — a NEW file for every upload, so every new picture has
// its own download link (no cache tricks needed) — and the previous file is deleted.
// The profile stores users.photoURL (the exact download link) + users.photoPath.
// See storage.rules / firestore.rules.
import { deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref } from 'firebase/storage';
import { File } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { auth, db, storage } from '../firebaseConfig';

const SIDE = 512;

// Links saved by an earlier version had "&v=<time>" added — Firebase may refuse such links,
// so it is removed before the picture is loaded.
export const cleanPhotoUrl = (url) => (typeof url === 'string' && url ? url.replace(/[&?]v=\d+$/, '') : null);

// Returns the local uri of the chosen (cropped, resized) picture, or null when cancelled.
export async function pickProfilePhoto() {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  if (Platform.OS === 'web') {
    // Browsers have no crop screen: keep the middle square.
    const side = Math.min(a.width, a.height);
    const square = await ImageManipulator.manipulateAsync(
      a.uri,
      [{ crop: { originX: Math.round((a.width - side) / 2), originY: Math.round((a.height - side) / 2), width: side, height: side } }, { resize: { width: SIDE, height: SIDE } }],
      { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG },
    );
    return square.uri;
  }
  const out = await ImageManipulator.manipulateAsync(
    a.uri,
    [{ resize: (a.width || SIDE) >= (a.height || SIDE) ? { height: SIDE } : { width: SIDE } }],
    { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
  );
  return out.uri;
}

// Old files of this user (the previous upload, and the fixed name used by the first version).
async function deleteOld(uid, paths) {
  await Promise.all([...new Set(paths.filter(Boolean))].map((p) => deleteObject(ref(storage, p)).catch(() => {})));
}

// Reads the picked picture's bytes straight from the phone's storage (expo-file-system).
// (Expo's fetch() cannot read file:// paths on the phone — it returned the text
// "File not found", which was then uploaded instead of the picture.)
async function readLocalBytes(uri) {
  let bytes;
  if (Platform.OS === 'web') {
    bytes = new Uint8Array(await (await fetch(uri)).arrayBuffer()); // blob: / data: address of the picked file
  } else {
    const file = new File(uri);
    if (!file.exists) throw new Error('Could not read the selected picture. Please try again.');
    bytes = new Uint8Array(await file.arrayBuffer());
  }
  // Must really be a JPEG / PNG — never upload an error message / empty file as the picture.
  const jpeg = bytes[0] === 0xFF && bytes[1] === 0xD8;
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47;
  if (bytes.length < 64 || !(jpeg || png)) throw new Error('Could not read the selected picture. Please try again.');
  return bytes;
}

// Uploads the bytes with Firebase Storage's REST endpoint (the same one the Firebase SDK uses),
// signed in as the user, so storage.rules still apply. This avoids React Native Blobs, which the
// Firebase SDK cannot build an upload from reliably on the phone.
async function putBytes(path, bytes, contentType) {
  const current = auth.currentUser;
  if (!current) throw Object.assign(new Error('Not signed in'), { code: 'storage/unauthenticated' });
  const token = await current.getIdToken();
  const bucket = storage.app.options.storageBucket;
  const res = await fetch(
    `https://firebasestorage.googleapis.com/v0/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(path)}`,
    { method: 'POST', headers: { Authorization: `Firebase ${token}`, 'Content-Type': contentType }, body: bytes },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    console.warn('Profile picture upload failed:', res.status, text);
    throw Object.assign(new Error(`Upload failed (${res.status})`), {
      code: res.status === 401 || res.status === 403 ? 'storage/unauthorized' : 'storage/unknown',
    });
  }
  const meta = await res.json().catch(() => ({}));
  if (meta.size != null && Number(meta.size) !== bytes.length) {
    console.warn('Profile picture upload size mismatch:', meta.size, bytes.length);
    throw new Error('Could not read the selected picture. Please try again.');
  }
}

// Uploads a picture from the phone to Storage at `path` (also used for organisation logos).
export async function uploadLocalImage(path, localUri, contentType) {
  const bytes = await readLocalBytes(localUri);
  await putBytes(path, bytes, contentType);
}

export async function uploadProfilePhoto(user, localUri) {
  const uid = user.uid;
  const path = `profilePictures/${uid}_${Date.now()}.jpg`;
  await uploadLocalImage(path, localUri, 'image/jpeg');
  const r = ref(storage, path);
  const url = await getDownloadURL(r);
  await updateDoc(doc(db, 'users', uid), { photoURL: url, photoPath: path, photoUpdatedAt: serverTimestamp() });
  await deleteOld(uid, [user.photoPath !== path ? user.photoPath : null, `profilePictures/${uid}.jpg`]);
  return url;
}

export async function removeProfilePhoto(user) {
  await updateDoc(doc(db, 'users', user.uid), { photoURL: deleteField(), photoPath: deleteField(), photoUpdatedAt: serverTimestamp() });
  await deleteOld(user.uid, [user.photoPath, `profilePictures/${user.uid}.jpg`]);
}
