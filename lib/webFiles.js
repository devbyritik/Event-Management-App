// lib/webFiles.js — files on the WEBSITE only (downloads, PDFs, pictures). Never loaded on phones:
// it is only required inside `Platform.OS === 'web'` branches.

const PX_PER_MM = 96 / 25.4;
const PT_PER_PX = 72 / 96;

// Loads a script from public/ once, when it is first needed.
const scripts = {};
export function loadScript(src) {
  if (!scripts[src]) {
    scripts[src] = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = () => resolve();
      el.onerror = () => { delete scripts[src]; el.remove(); reject(new Error('Could not load a part of the website. Check your connection and try again.')); };
      document.head.appendChild(el);
    });
  }
  return scripts[src];
}

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const toBytes = (base64) => {
  const bin = atob(String(base64).replace(/^data:[^,]*,/, '').replace(/\s/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
};

export const saveBase64 = (base64, name, type) => saveBlob(new Blob([toBytes(base64)], { type }), name);

// Phone browsers: the share sheet. Computers (or when sharing is refused): a download.
// → 'shared' | 'saved' | 'cancelled'
export async function shareOrSave(blob, name, title) {
  const file = new File([blob], name, { type: blob.type });
  const phone = window.matchMedia?.('(pointer: coarse)').matches;
  if (phone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  saveBlob(blob, name);
  return 'saved';
}

export const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('Could not open the picture.'));
  img.src = src;
});

export function drawToCanvas(img, width, height, background = '#ffffff') {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const jpegBytes = (canvas, quality) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? b.arrayBuffer().then((x) => resolve(new Uint8Array(x)), reject) : reject(new Error('The picture could not be made.'))), 'image/jpeg', quality);
});

// ---------- PDF writer: one full-page picture per page ----------
// pages: [{ jpeg: Uint8Array, w, h (pixels), W, H (points) }]
export function buildPdf(pages) {
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let length = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); length += b.length; };
  const obj = (n, write) => { offsets[n] = length; put(`${n} 0 obj\n`); write(); put('\nendobj\n'); };
  const n = (v) => Number(v.toFixed(3));

  put('%PDF-1.4\n');
  put(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`));
  pages.forEach((p, i) => {
    const id = 3 + i * 3;
    const draw = `q ${n(p.W)} 0 0 ${n(p.H)} 0 0 cm /P Do Q`;
    obj(id, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(p.W)} ${n(p.H)}] /Resources << /XObject << /P ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`));
    obj(id + 1, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    obj(id + 2, () => {
      put(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      put(p.jpeg);
      put('\nendstream');
    });
  });
  const start = length;
  const count = 3 + pages.length * 3;
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let i = 1; i < count; i += 1) put(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

export async function canvasPage(canvas, W, H, quality = 0.93) {
  return { jpeg: await jpegBytes(canvas, quality), w: canvas.width, h: canvas.height, W, H };
}

// ---------- HTML → PDF ----------
// Draws our own print pages (ID cards, the built-in certificate) in the browser. Every picture
// in the HTML must already be a data: URI. `select` picks the element of each page.
export async function htmlToPdf(html, { widthMm, heightMm, select, scale = 3 }) {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const css = [...parsed.querySelectorAll('style')].map((s) => s.textContent).join('\n');
  const w = widthMm * PX_PER_MM;
  const h = heightMm * PX_PER_MM;
  const nodes = select ? [...parsed.querySelectorAll(select)] : [parsed.body.firstElementChild];
  const xml = new XMLSerializer();
  const pages = [];
  for (const node of nodes) {
    const style = parsed.createElement('style');
    style.textContent = css;
    const body = parsed.createElement('body');
    body.setAttribute('style', `margin:0;padding:0;width:${w}px;height:${h}px;overflow:hidden;background:#fff;`);
    body.append(style, node.cloneNode(true));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">${xml.serializeToString(body)}</foreignObject></svg>`;
    const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    let img = await loadImage(src);
    // Safari reports the picture as ready before the photos inside it are: draw, wait, load again.
    if (/^((?!chrome|android).)*safari/i.test(navigator.userAgent)) {
      drawToCanvas(img, w * scale, h * scale);
      await new Promise((r) => setTimeout(r, 250));
      img = await loadImage(src);
    }
    pages.push(await canvasPage(drawToCanvas(img, w * scale, h * scale), w * PT_PER_PX, h * PT_PER_PX));
  }
  if (!pages.length) throw new Error('The PDF came out empty. Please try again.');
  return buildPdf(pages);
}
