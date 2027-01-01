// lib/pngAlpha.js — does a PNG have see-through parts? Only for small pictures (lib/smallImage.js).
// Answers true only when every pixel is solid; anything unexpected counts as "not solid", and the
// picture then simply stays a PNG.
const LEN = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_X = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_X = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function table(lengths) {
  const count = new Uint16Array(16);
  const symbol = new Uint16Array(lengths.length);
  lengths.forEach((l) => { count[l] += 1; });
  count[0] = 0;
  const at = new Uint16Array(16);
  for (let i = 1; i < 15; i += 1) at[i + 1] = at[i] + count[i];
  lengths.forEach((l, i) => { if (l) { symbol[at[l]] = i; at[l] += 1; } });
  return { count, symbol };
}

// Unpacks deflate data into exactly `size` bytes.
function inflate(src, size) {
  const out = new Uint8Array(size);
  let n = 0;
  let pos = 0;
  let hold = 0;
  let held = 0;
  const bits = (need) => {
    while (held < need) {
      if (pos >= src.length) throw new Error('short');
      hold |= src[pos] << held; pos += 1; held += 8;
    }
    const v = hold & ((1 << need) - 1);
    hold >>>= need; held -= need;
    return v;
  };
  const read = ({ count, symbol }) => {
    let code = 0; let first = 0; let index = 0;
    for (let l = 1; l < 16; l += 1) {
      code |= bits(1);
      if (code - count[l] < first) return symbol[index + code - first];
      index += count[l]; first = (first + count[l]) << 1; code <<= 1;
    }
    throw new Error('code');
  };
  const put = (b) => { if (n >= size) throw new Error('long'); out[n] = b; n += 1; };

  let last = 0;
  while (!last) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      hold = 0; held = 0;
      const len = src[pos] | (src[pos + 1] << 8);
      pos += 4;
      if (pos + len > src.length) throw new Error('short');
      for (let i = 0; i < len; i += 1) put(src[pos + i]);
      pos += len;
    } else if (type < 3) {
      let codes; let dists;
      if (type === 1) {
        codes = table(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
        dists = table(Array(30).fill(5));
      } else {
        const nc = bits(5) + 257; const nd = bits(5) + 1; const nl = bits(4) + 4;
        const first = Array(19).fill(0);
        for (let i = 0; i < nl; i += 1) first[ORDER[i]] = bits(3);
        const t = table(first);
        const all = [];
        while (all.length < nc + nd) {
          const s = read(t);
          if (s < 16) all.push(s);
          else {
            const v = s === 16 ? all[all.length - 1] : 0;
            const times = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
            for (let i = 0; i < times; i += 1) all.push(v);
          }
        }
        codes = table(all.slice(0, nc));
        dists = table(all.slice(nc, nc + nd));
      }
      for (;;) {
        const s = read(codes);
        if (s === 256) break;
        if (s < 256) put(s);
        else {
          const len = LEN[s - 257] + bits(LEN_X[s - 257]);
          const d = read(dists);
          const back = DIST[d] + bits(DIST_X[d]);
          if (!(back <= n)) throw new Error('distance');
          for (let i = 0; i < len; i += 1) put(out[n - back]);
        }
      }
    } else throw new Error('type');
  }
  if (n !== size) throw new Error('short');
  return out;
}

export function pngIsOpaque(base64) {
  try {
    const bin = atob(base64);
    const b = Uint8Array.from({ length: bin.length }, (_, i) => bin.charCodeAt(i));
    const int = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    if (int(0) !== 0x89504E47) return false;
    const w = int(16); const h = int(20);
    const depth = b[24]; const type = b[25]; const interlaced = b[28];
    const parts = [];
    for (let i = 8; i + 8 <= b.length;) {
      const len = int(i);
      const name = bin.slice(i + 4, i + 8);
      if (name === 'tRNS') return false;
      if (name === 'IDAT') parts.push(b.subarray(i + 8, i + 8 + len));
      i += 12 + len;
    }
    if (!parts.length) return false;
    if (type === 0 || type === 2 || type === 3) return true; // these kinds have no alpha channel
    if (depth !== 8 || interlaced || (type !== 4 && type !== 6)) return false;

    const data = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let at = 0;
    parts.forEach((p) => { data.set(p, at); at += p.length; });
    const bpp = type === 6 ? 4 : 2;
    const row = w * bpp;
    const raw = inflate(data.subarray(2), (row + 1) * h); // 2 = the zlib header

    // Only the alpha byte of each pixel is rebuilt: PNG filters never mix the channels.
    let up = new Uint8Array(w);
    for (let y = 0; y < h; y += 1) {
      const start = y * (row + 1);
      const filter = raw[start];
      const line = new Uint8Array(w);
      for (let x = 0; x < w; x += 1) {
        const a = x ? line[x - 1] : 0;
        const c = x ? up[x - 1] : 0;
        const u = up[x];
        let add = 0;
        if (filter === 1) add = a;
        else if (filter === 2) add = u;
        else if (filter === 3) add = (a + u) >> 1;
        else if (filter === 4) {
          const p = a + u - c;
          const pa = Math.abs(p - a); const pu = Math.abs(p - u); const pc = Math.abs(p - c);
          add = pa <= pu && pa <= pc ? a : pu <= pc ? u : c;
        } else if (filter) return false;
        line[x] = raw[start + 1 + x * bpp + bpp - 1] + add;
        if (line[x] !== 255) return false;
      }
      up = line;
    }
    return true;
  } catch {
    return false;
  }
}
