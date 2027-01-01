// lib/imageCrop.js — choose a picture and edit it (crop, zoom, rotate, flip) before it is uploaded.
// The editor itself is <ImageCropHost />, mounted once in the root layout.
//
//   pickAndCrop('photo')  profile picture: a square, shown in a circle  → 512 px JPEG
//   pickAndCrop('logo')   organisation logo: any shape, at most 512 px. Simple and see-through logos
//                         stay PNG; a solid, photo-like logo is saved as a much smaller JPEG
//   → Promise of the edited picture's local uri, or null when cancelled.
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { cropActions } from './cropMath';
import { fitInto, isOpaque, sizeOf, smallJpeg } from './smallImage';

const { JPEG, PNG } = ImageManipulator.SaveFormat;
const LOGO_OK = 60 * 1024; // bytes: a PNG logo up to this size is kept as it is
const WORK_SIDE = 2048; // the picture is edited at this size at most, so big camera photos stay fast

export const KINDS = {
  photo: { title: 'Edit profile picture', ratio: 1, round: true, side: 512, exact: true, format: JPEG, compress: 0.75 },
  logo: { title: 'Edit logo', ratio: null, round: false, side: 512, exact: false, format: PNG, compress: 1 },
};

let request = null;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(request));

export function subscribeCrop(fn) {
  listeners.add(fn);
  fn(request);
  return () => listeners.delete(fn);
}

// The gallery / file window. null = cancelled.
export async function pickPicture() {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
  return (!res.canceled && res.assets?.[0]) || null;
}

export async function pickAndCrop(kind) {
  const asset = await pickPicture();
  if (!asset) return null;
  request?.resolve(null);
  return new Promise((resolve) => {
    const mine = { id: Date.now(), kind, asset, resolve: (uri) => { if (request === mine) { request = null; emit(); } resolve(uri); } };
    request = mine;
    emit();
  });
}

// A working copy: upright (camera photos carry their rotation separately) and not too big.
export async function preparePicture(kind, asset) {
  const { format } = KINDS[kind];
  const big = Math.max(asset.width || 0, asset.height || 0) > WORK_SIDE;
  let pic = await ImageManipulator.manipulateAsync(asset.uri, big ? [{ resize: asset.width >= asset.height ? { width: WORK_SIDE } : { height: WORK_SIDE } }] : [], { format: PNG === format || Platform.OS === 'web' ? PNG : JPEG, compress: 0.95 });
  // JPEG has no transparency: put a see-through picture on white instead of black (browsers only).
  if (Platform.OS === 'web' && format === JPEG) {
    pic = await ImageManipulator.manipulateAsync(pic.uri, [{ extent: { backgroundColor: '#fff', width: pic.width, height: pic.height } }], { format: JPEG, compress: 0.95 });
  }
  if (!(pic.width > 0 && pic.height > 0)) throw new Error('Empty picture');
  return { uri: pic.uri, w: pic.width, h: pic.height };
}

export async function savePicture(kind, pic, view) {
  const { format, compress, side, exact } = KINDS[kind];
  const out = await ImageManipulator.manipulateAsync(pic.uri, cropActions(pic, view, { side, exact }), { format, compress, base64: kind === 'logo' });
  return kind === 'logo' ? smallLogo(out) : out.uri;
}

async function smallLogo(png) {
  const size = sizeOf(png);
  if (size <= LOGO_OK) return png.uri;
  if (await isOpaque(png)) {
    const jpg = await smallJpeg(png, { maxW: 512, qualities: [0.85] });
    if (sizeOf(jpg) < size * 0.7) return jpg.uri;
  }
  // A detailed see-through logo: fewer pixels. Logos are shown at 84 px at most, so even
  // 256 px is sharp on the sharpest screens.
  let best = png;
  for (const side of [384, 256]) {
    const less = await ImageManipulator.manipulateAsync(png.uri, fitInto(png.width, png.height, side), { format: PNG, compress: 1, base64: true });
    if (sizeOf(less) < sizeOf(best)) best = less;
    if (sizeOf(best) <= LOGO_OK * 2) break;
  }
  return best.uri;
}
