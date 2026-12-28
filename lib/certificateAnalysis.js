// lib/certificateAnalysis.js — works out a certificate's layout from its text and pixels.
//
// Input : the words ML Kit read on the image (with their boxes) + the decoded pixels.
// Output: { fields, detected, notes }
//   fields   — where the name / team / position / date / event / institute are printed
//   detected — what is already written: title, organisation, event name, date, signatories
//   notes    — things the organiser should know before using the design
//
// How it works
//   1. Words are grouped into rows, in reading order.
//   2. Blanks are found: ruled lines, "_____" / "....." and wide gaps inside a sentence.
//   3. Each blank is named from the words around it ("certify that ___" → name,
//      "held on ___" → date, "secured ___ position" → position …). Lines above
//      "Principal", "Director" … are signature lines and are left alone.
//   4. A sample name / placeholder such as "[Your Name]" is covered with the background colour.
// No React Native imports here, so it can be tested with plain Node.

export class AnalysisError extends Error {}

const BLANK = '▁';
const MARKS = /^[_.\-–—…=~‗]{3,}$/;
const SIGN = /\b(signature|sign|signatory|principal|vice[- ]?principal|director|dean|hod|h\.o\.d|head|co-?ordinator|convenor|convener|secretary|president|chairman|chairperson|chancellor|registrar|organi[sz]er|founder|ceo|manager|incharge|in-charge|faculty|mentor|judge|trustee|owner)\b/i;
const ORG = /\b(college|university|institute|institution|school|academy|society|club|foundation|association|council|organi[sz]ation|polytechnic|vidyalaya|vishwavidyalaya|pvt|ltd|limited|technologies|solutions|trust|iit|nit)\b/i;
const ANCHOR = /\b(present\w*|award\w*|given|grant\w*|conferred|certif(?:y|ies|ied)|bestowed|honou?r\w*)\b.*\b(to|that|on|upon)\W*$/i;
const CERT_WORD = /(certif|award|present|participa|achiev|appreciat|merit|excellence|winner|name|congrat|recogni|honou?r|prize|\bwon\b|complet)/i;
// The next line starts like the rest of a sentence, so the line before it ended in a blank.
const CONTINUES = /^(held|on|organi[sz]ed|conducted|as|has|have|for|and|by|at|of|from|secur\w*|during|with|in|who|is|was)\b/i;
const NAME_PLACEHOLDER = /^\W*(?:(?:your|full|recipient'?s?|participant'?s?|student'?s?|candidate'?s?|winner'?s?|first|insert)\s+)*name(?:\s+(?:here|surname|last ?name))?\W*$/i;
const DATE_TEXT = /\b(\d{1,2}(?:st|nd|rd|th)?[\s,/.-]+(?:\d{1,2}|jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)[\s,/.-]+\d{2,4}|(?:jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})\b/i;
const BODY_WORD = /\b(for|the|in|of|has|have|is|was|and|participat\w*|certificate|event|held|successfully|this|with|his|her|their|on|at|by)\b/i;

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const textOf = (words) => words.map((w) => w.text).join(' ');
const clip = (s, n = 90) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const hex = (c) => `#${c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

// ---------- 1. Words → rows ----------
// words: [{ text, x, y, w, h }] in pixels of the decoded image.
function splitMarks(words) {
  const real = [];
  const marks = [];
  words.forEach((w) => {
    const t = String(w.text || '').trim();
    if (!t || w.w <= 0 || w.h <= 0) return;
    if (MARKS.test(t)) { marks.push({ x0: w.x, x1: w.x + w.w, y: w.y + w.h }); return; }
    // "that_____" read as one word: split it in proportion to its characters.
    const m = t.match(/^(.*?)([_.…]{4,}|_{2,})(.*)$/);
    if (m && (m[1] || m[3])) {
      const per = w.w / t.length;
      const a = w.x + per * m[1].length;
      const b = a + per * m[2].length;
      marks.push({ x0: a, x1: b, y: w.y + w.h });
      if (m[1]) real.push({ ...w, text: m[1], w: a - w.x });
      if (m[3]) real.push({ ...w, text: m[3], x: b, w: w.x + w.w - b });
      return;
    }
    real.push({ ...w, text: t });
  });
  return { real, marks };
}

// Font size of a word, from the height of its letters (its box is tight around the ink).
const ASC = /[A-Z0-9bdfhklt()[\]{}/|]/;
const DESC = /[gjpqy()[\]{}/|]/;
const emOf = (w) => {
  const a = ASC.test(w.text);
  const d = DESC.test(w.text);
  return w.h / (a && d ? 0.88 : a || d ? 0.68 : 0.47);
};

function buildRows(words) {
  const rows = [];
  [...words].sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2)).forEach((w) => {
    const c = w.y + w.h / 2;
    const row = rows.find((r) => Math.abs(r.c - c) < 0.5 * Math.min(Math.max(r.h, 1), w.h * 1.6)
      && w.h < r.h * 2.6 && w.h > r.h / 3.2);
    if (row) {
      row.words.push(w);
      row.c = median(row.words.map((x) => x.y + x.h / 2));
      row.h = median(row.words.map((x) => x.h));
    } else rows.push({ words: [w], c, h: w.h });
  });
  rows.forEach((r) => {
    r.words.sort((a, b) => a.x - b.x);
    r.font = median(r.words.map(emOf));
    r.top = Math.min(...r.words.map((w) => w.y));
    r.bottom = Math.max(...r.words.map((w) => w.y + w.h));
    r.base = median(r.words.map((w) => w.y + w.h - (DESC.test(w.text) ? 0.21 * emOf(w) : 0)));
    r.x0 = r.words[0].x;
    r.x1 = Math.max(...r.words.map((w) => w.x + w.w));
    r.text = textOf(r.words);
  });
  return rows.sort((a, b) => a.c - b.c);
}

// Pieces of a row that are far apart (e.g. two signature captions side by side).
function segments(row) {
  const out = [];
  row.words.forEach((w) => {
    const last = out[out.length - 1];
    if (last && w.x - last.x1 < row.h * 2) { last.words.push(w); last.x1 = w.x + w.w; }
    else out.push({ words: [w], x0: w.x, x1: w.x + w.w, row });
  });
  return out.map((s) => ({ ...s, text: textOf(s.words) }));
}

// Text that never overlaps horizontally is a separate column (e.g. a coloured sidebar with the
// club's name) and is read on its own.
function buildColumns(words) {
  const spans = [];
  buildRows(words).flatMap(segments).forEach((s) => {
    const hit = spans.filter((o) => s.x0 < o.x1 && s.x1 > o.x0);
    const all = [s, ...hit];
    hit.forEach((h) => spans.splice(spans.indexOf(h), 1));
    spans.push({ x0: Math.min(...all.map((o) => o.x0)), x1: Math.max(...all.map((o) => o.x1)), words: all.flatMap((o) => o.words) });
  });
  // Pieces of one sentence split by a blank share a baseline and a font size: same column.
  spans.forEach((c) => { c.rows = buildRows(c.words); });
  const joined = (a, b) => a.rows.some((x) => b.rows.some((y) => Math.abs(x.base - y.base) < x.font * 0.12 && Math.abs(x.font - y.font) < x.font * 0.12));
  for (let i = 0; i < spans.length; i += 1) {
    for (let j = i + 1; j < spans.length; j += 1) {
      if (joined(spans[i], spans[j])) {
        const [b] = spans.splice(j, 1);
        const a = spans[i];
        a.x0 = Math.min(a.x0, b.x0); a.x1 = Math.max(a.x1, b.x1); a.words = [...a.words, ...b.words];
        a.rows = buildRows(a.words);
        i = -1;
        break;
      }
    }
  }
  return spans.map((c) => {
    c.rows.forEach((row) => { row.col = c; });
    return c;
  });
}

// ---------- 2. Pixels ----------
function pixelTools({ data, width: W, height: H }) {
  const lum = new Uint8Array(W * H);
  for (let i = 0, p = 0; i < lum.length; i += 1, p += 4) lum[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;

  const region = (x0, y0, x1, y1) => ({
    x0: clamp(Math.round(x0), 0, W - 1), x1: clamp(Math.round(x1), 1, W), y0: clamp(Math.round(y0), 0, H - 1), y1: clamp(Math.round(y1), 1, H),
  });

  // Share of pixels that differ clearly from the region's own typical brightness.
  const ink = (...box) => {
    const r = region(...box);
    const v = [];
    for (let y = r.y0; y < r.y1; y += 1) for (let x = r.x0; x < r.x1; x += 2) v.push(lum[y * W + x]);
    if (!v.length) return 0;
    const m = median(v);
    return v.filter((l) => Math.abs(l - m) > 45).length / v.length;
  };

  // Background around a box: average colour and how much it varies.
  const surround = (x0, y0, x1, y1, pad) => {
    const r = region(x0 - pad, y0 - pad, x1 + pad, y1 + pad);
    const px = [];
    for (let y = r.y0; y < r.y1; y += 1) {
      for (let x = r.x0; x < r.x1; x += 1) {
        if (x >= x0 && x < x1 && y >= y0 && y < y1) continue;
        px.push((y * W + x) * 4);
      }
    }
    if (!px.length) return { color: [255, 255, 255], spread: 0 };
    const mid = [0, 1, 2].map((c) => median(px.map((p) => data[p + c])));
    const spread = Math.sqrt(px.reduce((s, p) => s + ((data[p] - mid[0]) ** 2 + (data[p + 1] - mid[1]) ** 2 + (data[p + 2] - mid[2]) ** 2) / 3, 0) / px.length);
    return { color: mid, spread };
  };

  // Colour of the letters inside the given word boxes.
  const inkColor = (words) => {
    const picked = [];
    words.slice(0, 14).forEach((w) => {
      const r = region(w.x, w.y, w.x + w.w, w.y + w.h);
      const px = [];
      for (let y = r.y0; y < r.y1; y += 1) for (let x = r.x0; x < r.x1; x += 1) px.push((y * W + x) * 4);
      if (px.length < 12) return;
      const bg = [0, 1, 2].map((c) => median(px.map((p) => data[p + c])));
      const far = px.map((p) => ({ p, d: Math.abs(data[p] - bg[0]) + Math.abs(data[p + 1] - bg[1]) + Math.abs(data[p + 2] - bg[2]) }))
        .sort((a, b) => b.d - a.d).slice(0, Math.max(3, Math.floor(px.length * 0.06)));
      far.forEach(({ p }) => picked.push(p));
    });
    if (!picked.length) return '#1E1B4B';
    return hex([0, 1, 2].map((c) => median(picked.map((p) => data[p + c]))));
  };

  // Thin horizontal lines (solid or finely dashed), ignoring borders and strokes of text.
  const lines = (words) => {
    const D = Math.max(3, Math.round(W * 0.005));
    const minLen = W * 0.06;
    const found = [];
    for (let y = Math.round(H * 0.06); y < H * 0.95; y += 1) {
      let start = -1; let last = -1; let hits = 0;
      const close = () => {
        const len = last - start + 1;
        if (start >= 0 && len >= minLen && len < W * 0.8 && hits / len >= 0.33 && start > W * 0.03 && last < W * 0.97) {
          const covered = words.reduce((s, w) => (y > w.y - 1 && y < w.y + w.h * 0.92 ? s + Math.max(0, Math.min(last, w.x + w.w) - Math.max(start, w.x)) : s), 0);
          if (covered < len * 0.3) found.push({ x0: start, x1: last, y });
        }
        start = -1; hits = 0;
      };
      for (let x = 0; x < W; x += 1) {
        const l = lum[y * W + x];
        const up = l - lum[Math.max(0, y - D) * W + x];
        const down = l - lum[Math.min(H - 1, y + D) * W + x];
        if ((up < -28 && down < -28) || (up > 28 && down > 28)) {
          if (start < 0) start = x;
          last = x; hits += 1;
        } else if (start >= 0 && x - last > 9) close();
      }
      close();
    }
    // Neighbouring pixel rows belong to the same line.
    const out = [];
    found.forEach((f) => {
      const same = out.find((o) => f.y - o.y <= 4 && Math.min(o.x1, f.x1) - Math.max(o.x0, f.x0) > 0.5 * Math.min(o.x1 - o.x0, f.x1 - f.x0));
      if (same) { same.x0 = Math.min(same.x0, f.x0); same.x1 = Math.max(same.x1, f.x1); same.y = f.y; } else out.push({ ...f, top: f.y });
    });
    return out.map((o) => ({ x0: o.x0, x1: o.x1, y: o.top }));
  };

  // Shrinks a word's box to the letters inside it (OCR boxes are often taller).
  const tighten = (w) => {
    const r = region(w.x, w.y, w.x + w.w, w.y + w.h);
    const v = [];
    for (let y = r.y0; y < r.y1; y += 1) for (let x = r.x0; x < r.x1; x += 1) v.push(lum[y * W + x]);
    if (!v.length) return w;
    const bg = median(v);
    let y0 = -1; let y1 = -1;
    for (let y = r.y0; y < r.y1; y += 1) {
      let n = 0;
      for (let x = r.x0; x < r.x1; x += 1) if (Math.abs(lum[y * W + x] - bg) > 50) n += 1;
      if (n >= 2) { if (y0 < 0) y0 = y; y1 = y + 1; }
    }
    if (y0 < 0) return w;
    // A dash or a piece of a dotted line misread as letters.
    if (y1 - y0 < W * 0.0065 && w.text.length <= 4) return null;
    return y1 - y0 > w.h * 0.4 ? { ...w, y: y0, h: y1 - y0 } : w;
  };

  // Is the space just above a baseline empty? (Not so on a patterned background.)
  const clearAbove = (x0, x1, base, em) => {
    const r = region(x0, base - em * 0.8, x1, base - em * 0.3);
    let busy = 0;
    for (let x = r.x0; x < r.x1; x += 1) {
      let lo = 255; let hi = 0;
      for (let y = r.y0; y < r.y1; y += 1) { const l = lum[y * W + x]; if (l < lo) lo = l; if (l > hi) hi = l; }
      if (hi - lo > 25) busy += 1;
    }
    return busy < (r.x1 - r.x0) * 0.2;
  };
  // How far a dotted / dashed / solid line runs to the right along a baseline.
  const trail = (x0, base, em) => {
    const r = region(x0, base - em * 0.2, W * 0.95, base + em * 0.2);
    let end = r.x0;
    for (let x = r.x0; x < r.x1 && x - end < em * 0.8; x += 1) {
      const col = [];
      for (let y = r.y0; y < r.y1; y += 1) col.push(lum[y * W + x]);
      if (Math.max(...col) - Math.min(...col) > 40) end = x;
    }
    return clearAbove(r.x0, end, base, em) ? end : r.x0;
  };

  // The same to the left: a blank at the start of a row.
  const lead = (x1, base, em) => {
    const r = region(W * 0.04, base - em * 0.2, x1, base + em * 0.2);
    let end = r.x1;
    for (let x = r.x1 - 1; x >= r.x0 && end - x < em * 0.8; x -= 1) {
      const col = [];
      for (let y = r.y0; y < r.y1; y += 1) col.push(lum[y * W + x]);
      if (Math.max(...col) - Math.min(...col) > 40) end = x;
    }
    return clearAbove(end, r.x1, base, em) ? end : r.x1;
  };

  return { ink, surround, inkColor, lines, tighten, trail, lead };
}

// ---------- 3. What does a blank stand for? ----------
// A caption printed under a line: "(Team Name)", "Date", "Name of Participant" …
function captionKind(text) {
  const t = text.toLowerCase().replace(/[^a-z/ ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(team|team name|name of (the )?team|group name)$/.test(t)) return { key: 'team' };
  if (/^(event|event name|name of (the )?(event|competition|activity)|competition|activity)$/.test(t)) return { key: 'event' };
  if (/^(position|place|rank|prize|position secured|position held)$/.test(t)) return { key: 'position', format: 'full' };
  if (/^(role|participated as)$/.test(t)) return { key: 'position', format: 'role' };
  if (/^(date|dated|event date|date of (the )?event|held on)$/.test(t)) return { key: 'date' };
  if (/^(college|school|institute|institution|university|organi[sz]ation)( name)?$|^name of (the )?(college|school|institute|institution)$/.test(t)) return { key: 'institute' };
  if (/^((full |recipient |participant |student |candidate |winner )?name|name of (the )?(participant|student|candidate|recipient|winner)|participant|recipient)$/.test(t)) return { key: 'name' };
  return null;
}

function classify(before, after) {
  const b = before.toLowerCase().replace(/\s+/g, ' ').trim();
  const a = after.toLowerCase().trim();
  if (/\bteam(?: name)?\W*$/.test(b) || (/^team\b/.test(a) && /\b(of|the|from)$/.test(b))
    || /\b(member of|part of|on behalf of)(?: the)?$/.test(b)) return { key: 'team' };
  if (/\b(roll|reg\w*|enrol\w*|id|class|year|sem\w*|branch|course|department|dept|phone|sl|sr|certificate)\b[\s.]*(no|number|id)?\W*$/.test(b)) return null;
  const label = /(^|\W)(event|team|date|name|college|school|institute|student|participant)( name)?\W*$/.test(b);
  if (/^(position|place|prize|rank)\b(?!\s*:)/.test(a) && !label && !/:$/.test(b)) return { key: 'position', format: 'ordinal' };
  if (/\b(as|as an?|as the|role|for being|for being an?|capacity of)\W*$/.test(b)) return { key: 'position', format: 'role' };
  if (/\b(secur\w+|won|winning|bagg\w+|achiev\w+|obtain\w+|stood|position|place|rank|prize|award)(?: the| a)?\W*$/.test(b)) return { key: 'position', format: 'full' };
  if (/\b(event|competition|contest|workshop|hackathon|activity)(?: name)?\W*$/.test(b) || /\bname of (?:the )?event\W*$/.test(b)) return { key: 'event' };
  if (/\b(college|institute|institution|school|university|organi[sz]ation)(?: name)?\W*$/.test(b)) return { key: 'institute' };
  if (/\b(conferred|bestowed) (?:up)?on\W*$/.test(b)) return { key: 'name' };
  if (/\b(date|dated|on|on the|dt)\W*$/.test(b)) return { key: 'date' };
  if (new RegExp(`from ${BLANK} to$`).test(b)) return null;
  if (/\b(recogni[sz]es?|honou?rs?|congratulates?|congratulations|commends?|felicitates?|appreciates?|thanks?)(?: to)?\W*$/.test(b)) return { key: 'name' };
  if (/\b(that|to|mr|ms|mrs|miss|shri|smt|kumari|km|dr|name|name of (?:the )?(?:participant|student|candidate|recipient))[\s./:\-()]*$/.test(b)) return { key: 'name' };
  if (/\b(of|from|studying at|representing)(?: the)?\W*$/.test(b)) return { key: 'institute' };
  if (/\b(in|at|for|titled|entitled)(?: the)?\W*$/.test(b)) return { key: 'event' };
  if (/^(who|has|have|had|is|was|son|daughter|s\/o|d\/o)\b/.test(a)) return { key: 'name' };
  return null;
}

// ---------- 4. Putting it together ----------
export function analyseCertificate({ words: rawWords, pixels }) {
  const W = pixels.width;
  const H = pixels.height;
  const { real: read, marks } = splitMarks(rawWords);
  if (read.length < 4 || !CERT_WORD.test(textOf(read))) {
    throw new AnalysisError('We could not read this as a certificate. Use a clear PNG or JPG of the certificate, with a solid (not transparent) background.');
  }
  const px = pixelTools(pixels);
  const real = read.map(px.tighten).filter(Boolean);
  const columns = buildColumns(real);
  const rows = columns.flatMap((c) => c.rows).sort((a, b) => a.c - b.c);
  // The column a blank belongs to: the one it overlaps, else the nearest.
  const columnOf = (s) => {
    const score = (c) => Math.min(c.x1, s.x1) - Math.max(c.x0, s.x0);
    return columns.reduce((best, c) => (score(c) > score(best) || (score(c) === score(best) && c.words.length > best.words.length) ? c : best));
  };
  const main = columns.reduce((a, b) => (b.words.length > a.words.length ? b : a));
  const mainRows = main.rows;
  const bodyFont = median(rows.filter((r) => r.words.length >= 3).map((r) => r.font)) || median(rows.map((r) => r.font));
  const segs = rows.flatMap(segments);
  const beside = (r, l) => r.words.some((w) => (w.x + w.w <= l.x0 + 4 || w.x >= l.x1 - 4)
    && Math.min(Math.abs(l.x0 - w.x - w.w), Math.abs(w.x - l.x1)) < r.h * 3);
  const nearRow = (l) => {
    const level = rows.filter((r) => l.y > r.top - r.h * 0.4 && l.y < r.bottom + r.h * 0.75);
    return level.find((r) => beside(r, l)) || level.find((r) => r.col === columnOf(l));
  };

  // --- Blanks: ruled lines first, then "____", then gaps in a sentence, then "Date:" + space ---
  const slots = [];
  const signatories = [];
  const captions = []; // first word of every caption that names a line
  const overlaps = (s) => slots.some((o) => Math.abs(o.y - s.y) < bodyFont * 1.2 && Math.min(o.x1, s.x1) - Math.max(o.x0, s.x0) > 0.3 * Math.min(o.x1 - o.x0, s.x1 - s.x0));
  const add = (s) => { if (s.x1 - s.x0 > W * 0.035 && !overlaps(s)) slots.push(s); };

  const captionUnder = (l) => segs.find((s) => {
    const c = (s.x0 + s.x1) / 2;
    const gap = s.row.top - l.y;
    return gap > -s.row.h * 0.3 && gap < s.row.h * 2.6 && c > l.x0 - W * 0.02 && c < l.x1 + W * 0.02
      && s.words.length <= 6 && s.x1 - s.x0 < (l.x1 - l.x0) * 1.5;
  });

  [...px.lines(real).map((l) => ({ ...l, rule: true })), ...marks].forEach((l) => {
    const row = nearRow(l);
    const inline = !!row && beside(row, l);
    const caption = inline ? null : captionUnder(l);
    if (caption && SIGN.test(caption.text) && l.y > H * 0.5) return; // signature line: leave alone
    const font = row ? row.font : bodyFont;
    const aboveHasWords = real.some((w) => w.y + w.h / 2 > l.y - font * 1.6 && w.y + w.h / 2 < l.y
      && Math.min(w.x + w.w, l.x1) - Math.max(w.x, l.x0) > w.w * 0.5);
    if (aboveHasWords) return; // underlined text
    if (l.rule && px.ink(l.x0, l.y - font * 1.3, l.x1, l.y - 4) > 0.03) return; // a signature or drawing sits on it
    const named = caption ? captionKind(caption.text) : null;
    if (named) captions.push(caption.words[0]);
    if (caption && !named && l.y > H * 0.72) return;
    add({ x0: l.x0, x1: l.x1, y: l.y, font, inline, row: inline ? row : null, rule: true, fixed: named });
  });

  rows.forEach((r) => {
    r.words.forEach((w, i) => {
      const next = r.words[i + 1];
      const x0 = w.x + w.w;
      const label = /[:]\s*[-]?$/.test(w.text);
      const free = (next ? next.x : W * 0.93) - x0;
      if (label && free > W * 0.08 && (!next || free > r.h * 2)) {
        add({ x0: x0 + r.h * 0.4, x1: Math.min(x0 + free - r.h * 0.3, x0 + W * 0.32), y: r.base, font: r.font, inline: true, row: r, gap: true, left: true });
        return;
      }
      if (next && next.x - x0 > Math.max(r.h * 2.6, W * 0.05)) {
        add({ x0: x0 + r.h * 0.3, x1: next.x - r.h * 0.3, y: r.base, font: r.font, inline: true, row: r, gap: true });
      }
    });
    // A blank at the end of the row: dots / a line the OCR did not report, or just empty space
    // after "certify that", "Mr./Ms." or "of team".
    const last = r.words[r.words.length - 1];
    const em = emOf(last);
    const dots = px.trail(r.x1 + em * 0.15, r.base, em);
    if (dots - r.x1 > W * 0.06) {
      add({ x0: r.x1 + em * 0.3, x1: dots, y: r.base, font: r.font, inline: true, row: r, gap: true });
      return;
    }
    // Empty space only counts when the sentence clearly goes on after it.
    const own = r.col.rows;
    const after = own[own.indexOf(r) + 1];
    const close = after && after.top - r.bottom < em * 3;
    const edge = Math.max(r.col.x1, W - Math.min(...own.filter((o) => o.words.length > 2).map((o) => o.x0), W));
    // A ruled line waiting just below is the blank, not the space beside the text.
    const lineBelow = slots.some((o) => !o.row && o.y > r.bottom && (!after || o.y < after.top) && Math.min(o.x1, r.col.x1) > Math.max(o.x0, r.col.x0));
    if (!lineBelow && edge - r.x1 > W * 0.12 && r.words.length > 1 && r.c < H * 0.8
      && /\b(that|mr|ms|mrs|(of|from|for) team|in the event|as an?)\W*$/i.test(r.text) && (!close || CONTINUES.test(after.text))) {
      add({ x0: r.x1 + em * 0.35, x1: edge, y: r.base, font: r.font, inline: true, row: r, gap: true, left: true });
    }
  });

  // "… of team" / [blank] "for taking part": the blank wrapped to the start of the next line.
  columns.forEach((col) => {
    const starts = col.rows.filter((o) => o.words.length > 1).map((o) => o.x0);
    const margin = Math.min(...starts);
    if (starts.filter((x) => x - margin < W * 0.012).length < 2) return; // not left aligned
    col.rows.forEach((r, i) => {
      const prev = col.rows[i - 1];
      if (prev && r.x0 - margin > W * 0.1 && r.top - prev.bottom < r.font * 3 && CONTINUES.test(r.text)
        && /\b(that|mr|ms|mrs|team|event|on|in|of|as an?)\W*$/i.test(prev.text)) {
        add({ x0: margin, x1: r.x0 - r.font * 0.3, y: r.base, font: r.font, inline: true, row: r, gap: true });
      }
    });
  });

  rows.forEach((r) => {
    const em = emOf(r.words[0]);
    const dots = px.lead(r.x0 - em * 0.15, r.base, em);
    if (r.x0 - dots > W * 0.06) add({ x0: dots, x1: r.x0 - em * 0.3, y: r.base, font: r.font, inline: true, row: r, gap: true });
  });

  // --- Reading order with the blanks in place ---
  const tokens = [
    ...rows.flatMap((r) => r.words.map((w) => ({ c: r.c, x: w.x, text: w.text, col: r.col }))),
    ...slots.map((s) => ({ c: s.row ? s.row.c : s.y - s.font * 0.4, x: s.x0, text: BLANK, slot: s, col: s.row ? s.row.col : columnOf(s).rows[0].col })),
  ].sort((a, b) => (Math.abs(a.c - b.c) < bodyFont * 0.35 ? a.x - b.x : a.c - b.c));

  const found = {};
  let unknown = 0;
  tokens.forEach((t) => {
    if (!t.slot) return;
    const s = t.slot;
    const own = tokens.filter((o) => o.col === t.col);
    const i = own.indexOf(t);
    const before = own.slice(Math.max(0, i - 7), i).map((o) => o.text).join(' ');
    const after = own.slice(i + 1, i + 5).map((o) => o.text).join(' ');
    const kind = s.fixed || classify(before, after);
    if (kind && !found[kind.key]) found[kind.key] = { ...s, ...kind };
    else if (!s.gap && s.y < H * 0.8) unknown += 1;
  });

  const color = px.inkColor(rows.filter((r) => Math.abs(r.font - bodyFont) < bodyFont * 0.4).flatMap((r) => r.words));
  const notes = [];
  const fields = {};

  const fromSlot = (s, scale = 1) => {
    const size = s.font * scale;
    const rowBase = s.row ? s.row.base : Infinity;
    const base = s.rule ? Math.min(s.y - size * 0.12, rowBase) : rowBase;
    return {
      enabled: true,
      x: (s.left ? s.x0 : (s.x0 + s.x1) / 2) / W,
      y: (base - size * 0.35) / H,
      size: clamp(size / W, 0.01, 0.07),
      maxW: ((s.x1 - s.x0) * 0.96) / W,
      align: s.left ? 'left' : 'center',
      color: s.row && s.row.words.length ? px.inkColor(s.row.words) : color,
      bold: true,
      italic: false,
      font: 'serif',
    };
  };

  // Cover text that is already printed (a sample name) with the background colour.
  const coverOf = (words, what) => {
    const x0 = Math.min(...words.map((w) => w.x));
    const x1 = Math.max(...words.map((w) => w.x + w.w));
    const y0 = Math.min(...words.map((w) => w.y));
    const y1 = Math.max(...words.map((w) => w.y + w.h));
    const pad = Math.max(3, (y1 - y0) * 0.12);
    const bg = px.surround(x0 - pad, y0 - pad, x1 + pad, y1 + pad, Math.max(3, Math.round(pad)));
    if (bg.spread > 22) {
      throw new AnalysisError(`This certificate already has a ${what} printed on a patterned background, so it can't be replaced cleanly. Please upload a blank copy with the ${what} left empty.`);
    }
    return {
      box: { x0, x1, y0, y1 },
      cover: { x: (x0 - pad) / W, y: (y0 - pad) / H, w: (x1 - x0 + pad * 2) / W, h: (y1 - y0 + pad * 2) / H, color: hex(bg.color) },
    };
  };
  // inline = { before, after }: neighbours on the same row, so the text stays between them.
  const overPrinted = (seg, what, inline) => {
    const { box, cover } = coverOf(seg.words, what);
    if (inline) {
      const em = median(seg.words.map(emOf));
      const right = inline.after ? inline.after.x - em * 0.3 : W * 0.94;
      const y = median(seg.words.map((w) => w.y + w.h - (DESC.test(w.text) ? 0.21 * emOf(w) : 0))) - em * 0.35;
      return {
        enabled: true, x: box.x0 / W, y: y / H, size: em / W, maxW: (right - box.x0) / W,
        align: 'left', color: px.inkColor(seg.words), bold: true, italic: false, font: 'serif', cover,
      };
    }
    const c = (box.x0 + box.x1) / 2;
    const size = clamp(median(seg.words.map(emOf)), W * 0.012, W * 0.07);
    return {
      enabled: true, x: c / W, y: (box.y0 + box.y1) / 2 / H, size: size / W,
      maxW: clamp((Math.min(c, W - c) * 2 - W * 0.16) / W, (box.x1 - box.x0) / W, 0.8),
      align: 'center', color: px.inkColor(seg.words), bold: true, italic: false, font: 'serif', cover,
    };
  };

  // --- Name ---
  const anchorAt = mainRows.map((r) => ANCHOR.test(r.text)).lastIndexOf(true);
  const anchor = anchorAt >= 0 ? mainRows[anchorAt] : null;
  const next = anchor ? mainRows[anchorAt + 1] : null;
  const placeholder = segs.find((s) => NAME_PLACEHOLDER.test(s.text) && !/:\s*$/.test(s.text) && s.row.c < H * 0.75
    && !captions.includes(s.words[0]) && !/^name$/i.test(s.text));
  const looksLikeName = next && next.words.length <= 5 && next.font > anchor.font * 1.15
    && !BODY_WORD.test(next.text) && !ORG.test(next.text) && /^[A-Za-z.'’\- ]+$/.test(next.text) && next.top - anchor.bottom < H * 0.2;
  let detectedName = '';

  if (placeholder) {
    fields.name = overPrinted(placeholder, 'name');
  } else if (found.name) {
    const s = found.name;
    fields.name = fromSlot(s, s.inline ? 1.1 : clamp((W * 0.038) / s.font, 1.1, 2.2));
  } else if (looksLikeName) {
    detectedName = clip(next.text, 60);
    fields.name = overPrinted({ words: next.words }, 'name');
    notes.push(`"${detectedName}" is printed where the name goes. It will be covered and replaced with each person's name.`);
  } else {
    // An empty band: under "presented to", otherwise the biggest one in the middle of the page.
    const bands = [];
    mainRows.forEach((r, i) => {
      const nx = mainRows[i + 1];
      const h = (nx ? nx.top : H * 0.8) - r.bottom;
      const mid = r.bottom + h / 2;
      if (h > bodyFont * 1.3 && mid > H * 0.25 && mid < H * 0.7) bands.push({ top: r.bottom, h, anchor: r === anchor });
    });
    const band = bands.find((b) => b.anchor) || bands.sort((a, b) => b.h - a.h)[0];
    if (!band) throw new AnalysisError('We could not find an empty space for the name. Please upload a blank certificate with space left for the name.');
    if (!band.anchor) notes.push('We guessed where the name goes from the empty space. Please check the preview carefully.');
    const size = clamp(Math.min(band.h * 0.55, W * 0.045), W * 0.016, W * 0.055);
    // Follow the certificate's own alignment: several rows starting at the same x = left aligned.
    const ref = anchor || mainRows[0];
    const middle = (o) => (o.x0 + o.x1) / 2;
    const others = mainRows.filter((o) => o !== ref && o.words.length > 1);
    const left = others.filter((o) => Math.abs(o.x0 - ref.x0) < W * 0.012).length
      > others.filter((o) => Math.abs(middle(o) - middle(ref)) < W * 0.012).length;
    const x = left ? ref.x0 : middle(ref);
    fields.name = {
      enabled: true, x: x / W,
      y: (band.top + Math.min(band.h / 2, size * 1.6)) / H, size: size / W,
      maxW: clamp((left ? W * 0.94 - x : Math.min(x, W - x) * 1.75) / W, 0.2, 0.7), align: left ? 'left' : 'center', color, bold: true, italic: false, font: 'serif',
    };
  }
  // Team events without their own team blank: "Riya Sharma (Team Alpha)".
  fields.name.teamInline = true;

  // --- The other fields ---
  ['team', 'date', 'event', 'institute', 'position'].forEach((key) => {
    if (found[key]) fields[key] = { ...fromSlot(found[key]), ...(found[key].format ? { format: found[key].format } : {}) };
  });
  const bracket = { event: /^\W*[[<{(]+\s*event(?: name)?\s*[\]>})]+\W*$/i, team: /^\W*[[<{(]+\s*team(?: name)?\s*[\]>})]+\W*$/i, date: /^\W*([[<{(]+\s*date\s*[\]>})]+|dd\W?mm\W?yy(yy)?)\W*$/i };
  Object.entries(bracket).forEach(([key, re]) => {
    if (fields[key]) return;
    // Look at runs of 1–2 words so "[Event Name]" inside a sentence is found too.
    rows.some((r) => r.words.some((w, i) => [1, 2].some((n) => {
      const run = r.words.slice(i, i + n);
      if (run.length < n || !re.test(textOf(run))) return false;
      const beside = i > 0 || r.words[i + n];
      fields[key] = overPrinted({ words: run }, key, beside ? { after: r.words[i + n] } : null);
      return true;
    })));
  });
  ['team', 'date', 'event', 'institute', 'position'].forEach((key) => { if (!fields[key]) fields[key] = { enabled: false }; });

  if (unknown) notes.push(`${unknown} blank${unknown !== 1 ? 's' : ''} could not be identified and will stay empty.`);

  // --- What is already written ---
  const lower = segs.filter((s) => s.row.c > H * 0.55);
  lower.filter((s) => SIGN.test(s.text) && s.words.length <= 6 && s.row.font <= bodyFont * 1.5).forEach((s) => {
    const t = clip(s.text, 50);
    if (signatories.length < 5 && !signatories.includes(t)) signatories.push(t);
  });
  const full = tokens.map((t) => t.text).join(' ');
  const eventMatch = full.match(/\b(?:participat\w+|taking part|competed|volunteer\w*|position|place|prize)\s+(?:in|at)\s+(?:the\s+)?(?:event\s+)?["“']?(?!(?:held|organi[sz]ed|conducted|event|on|at|by|as)\b)(.{3,60}?)["”']?(?=\s+(?:held|organi[sz]ed|conducted|on|at|by|during|hosted|and|date)\b|[.,]|$)/i);
  const eventName = eventMatch && !eventMatch[1].includes(BLANK) && !fields.event.enabled ? clip(eventMatch[1], 60) : '';
  const detected = {
    title: clip(rows.find((r) => /\bcertificate\b/i.test(r.text) && r.c < H * 0.5)?.text, 60),
    organisation: clip(rows.find((r) => ORG.test(r.text) && r.c < H * 0.4)?.text || rows.find((r) => ORG.test(r.text) && r.words.length <= 9)?.text),
    eventName,
    date: fields.date.enabled ? '' : clip((full.match(DATE_TEXT) || [])[0], 40),
    signatories,
  };
  return { fields, detected, notes };
}
