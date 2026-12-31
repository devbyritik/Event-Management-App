// The numbers behind the picture editor (components/ImageCropper.jsx). No UI in here.
//
// The crop frame always sits in the middle of the stage; the picture moves, zooms and turns under it.
//   pic   = { w, h }          the picture's own pixels
//   view  = { W, H,           the stage, on the screen
//             fw, fh,         the crop frame, on the screen
//             s,              zoom: screen pixels for one picture pixel
//             x, y,           how far the picture's centre is from the stage's centre
//             rot,            quarter turns clockwise (0-3), applied before …
//             flip }          … the mirror (left-right as seen on the screen)
// The picture always covers the frame, so a crop never contains empty parts.
const PAD = 22; // room around the frame for its corner handles
const MIN_FRAME = 56;
const MIN_PIXELS = 64; // a crop is never smaller than this many picture pixels (unless the picture is)

const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), Math.max(lo, hi));

// The picture's size as it stands on the screen (sides swapped by a quarter turn).
export const turned = (pic, rot) => (rot % 2 ? { w: pic.h, h: pic.w } : { w: pic.w, h: pic.h });

const minPixels = (t) => Math.min(MIN_PIXELS, t.w, t.h);
const room = (v) => ({ w: Math.max(MIN_FRAME, v.W - PAD * 2), h: Math.max(MIN_FRAME, v.H - PAD * 2) });

export function zoomRange(pic, v) {
  const t = turned(pic, v.rot);
  const min = Math.max(v.fw / t.w, v.fh / t.h);
  return { min, max: Math.max(min, Math.min(v.fw, v.fh) / minPixels(t)) };
}

// Keeps the zoom in range and the frame covered.
function settle(pic, v) {
  const t = turned(pic, v.rot);
  const { min, max } = zoomRange(pic, v);
  const s = clamp(v.s, min, max);
  const k = s / v.s;
  const mx = Math.max(0, (t.w * s - v.fw) / 2);
  const my = Math.max(0, (t.h * s - v.fh) / 2);
  return { ...v, s, x: clamp(v.x * k, -mx, mx), y: clamp(v.y * k, -my, my) };
}

// The biggest frame of this shape (width / height; null = the picture's own shape), picture centred.
export function withShape(pic, v, ratio) {
  const t = turned(pic, v.rot);
  const r = ratio || t.w / t.h;
  const max = room(v);
  const fw = Math.max(1, Math.min(max.w, max.h * r));
  const fh = Math.max(1, fw / r);
  return { ...v, fw, fh, s: Math.max(fw / t.w, fh / t.h), x: 0, y: 0 };
}

export const startView = (pic, W, H, ratio) => withShape(pic, { W, H, rot: 0, flip: false }, ratio);

// Scales everything together so the frame fills the stage again. The crop itself stays the same.
export function refit(v) {
  const max = room(v);
  const k = Math.min(max.w / v.fw, max.h / v.fh);
  return { ...v, fw: v.fw * k, fh: v.fh * k, s: v.s * k, x: v.x * k, y: v.y * k };
}

export const resizeStage = (v, W, H) => refit({ ...v, W, H });

export const pan = (pic, v, dx, dy) => settle(pic, { ...v, x: v.x + dx, y: v.y + dy });

// Zoom by `factor`, keeping the point (px, py) — measured from the stage's centre — where it is.
export function zoomBy(pic, v, factor, px = 0, py = 0) {
  const { min, max } = zoomRange(pic, v);
  const s = clamp(v.s * factor, min, max);
  const k = s / v.s;
  return settle(pic, { ...v, s, x: px - (px - v.x) * k, y: py - (py - v.y) * k });
}

// The zoom slider, 0 to 1 (each step feels the same at every zoom level).
export function zoomLevel(pic, v) {
  const { min, max } = zoomRange(pic, v);
  return max / min < 1.001 ? 0 : clamp(Math.log(v.s / min) / Math.log(max / min), 0, 1);
}
export function setZoomLevel(pic, v, level) {
  const { min, max } = zoomRange(pic, v);
  return zoomBy(pic, v, (min * (max / min) ** clamp(level, 0, 1)) / v.s);
}

// A quarter turn clockwise, as seen on the screen.
export function rotate(pic, v) {
  const next = { ...v, rot: (v.rot + (v.flip ? 3 : 1)) % 4, fw: v.fh, fh: v.fw, x: -v.y, y: v.x };
  return settle(pic, refit(next));
}

export const mirror = (v) => ({ ...v, flip: !v.flip, x: -v.x });

// A corner handle was dragged: the frame gets this size (it grows and shrinks around its centre).
export function setFrame(pic, v, fw, fh) {
  const t = turned(pic, v.rot);
  const max = room(v);
  const least = Math.max(MIN_FRAME, minPixels(t) * v.s);
  const w = clamp(fw, Math.min(least, t.w * v.s), Math.min(max.w, t.w * v.s));
  const h = clamp(fh, Math.min(least, t.h * v.s), Math.min(max.h, t.h * v.s));
  return settle(pic, { ...v, fw: w, fh: h });
}

// The steps for expo-image-manipulator. side: the longest side of the result (never enlarged),
// or with `exact` a square of exactly that size.
export function cropActions(pic, v, { side, exact }) {
  const t = turned(pic, v.rot);
  let width = clamp(Math.round(v.fw / v.s), 1, t.w);
  let height = clamp(Math.round(v.fh / v.s), 1, t.h);
  if (exact) { width = Math.min(width, height); height = width; }
  const originX = clamp(Math.round(t.w / 2 - (v.fw / 2 + v.x) / v.s), 0, t.w - width);
  const originY = clamp(Math.round(t.h / 2 - (v.fh / 2 + v.y) / v.s), 0, t.h - height);
  const out = [];
  if (v.rot) out.push({ rotate: v.rot * 90 });
  if (v.flip) out.push({ flip: 'horizontal' });
  if (originX || originY || width !== t.w || height !== t.h) out.push({ crop: { originX, originY, width, height } });
  if (exact) out.push({ resize: { width: side, height: side } });
  else if (Math.max(width, height) > side) out.push({ resize: width >= height ? { width: side } : { height: side } });
  return out;
}
