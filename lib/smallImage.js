// lib/smallImage.js — makes a picture small before it is saved, without a loss people can see.
// Used for event posters, organisation logos and certificate designs (phones and website).
//   · never more pixels than the screens show
//   · compressed once, from the picked picture (every extra JPEG round loses quality)
//   · a PNG becomes a JPEG only when nothing in it is see-through and the JPEG is clearly smaller
import * as ImageManipulator from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { pngIsOpaque } from './pngAlpha';

const { JPEG, PNG } = ImageManipulator.SaveFormat;
const CHECK_SIDE = 256; // size of the copy that is checked for see-through parts

const plain = (base64) => String(base64 || '').replace(/^data:[^,]*,/, '');
export const sizeOf = (pic) => Math.floor(plain(pic.base64).length * 0.75); // bytes

// The resize step that fits w × h into maxW × maxH ([] when it already fits; never enlarges).
export function fitInto(w, h, maxW, maxH = maxW) {
  if (!(w > 0 && h > 0) || (w <= maxW && h <= maxH)) return [];
  return [{ resize: w / h >= maxW / maxH ? { width: maxW } : { height: maxH } }];
}

const save = (uri, actions, format, compress) => ImageManipulator.manipulateAsync(uri, actions, { format, compress, base64: true });

// JPEG, trying each quality in turn until it is at most `target` bytes. Gives back the last one tried.
export async function smallJpeg({ uri, width, height }, { maxW, maxH = maxW, qualities = [0.75], target = Infinity }) {
  const actions = fitInto(width, height, maxW, maxH);
  // JPEG has no transparency: browsers put see-through parts on white instead of black.
  if (Platform.OS === 'web' && width > 0 && height > 0) {
    const k = Math.min(1, maxW / width, maxH / height);
    // Rounded down a hair, so no white line can appear at an edge.
    const whole = (n) => Math.max(1, k < 1 ? Math.floor(n * k - 0.01) : n);
    actions.push({ extent: { backgroundColor: '#fff', width: whole(width), height: whole(height) } });
  }
  let out = null;
  for (const q of qualities) {
    out = await save(uri, actions, JPEG, q);
    if (sizeOf(out) <= target) break;
  }
  return out;
}

// True only when it is certain that nothing in the picture is see-through.
export async function isOpaque({ uri, width, height }) {
  try {
    const small = await save(uri, fitInto(width, height, CHECK_SIDE), PNG, 1);
    return pngIsOpaque(plain(small.base64));
  } catch {
    return false;
  }
}
