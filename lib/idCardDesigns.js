// lib/idCardDesigns.js — the look of event ID cards (pure HTML / CSS, no app imports).
//
// 6 designs — 3 vertical (54 × 85.6 mm, a real CR80 card standing up) and 3 horizontal
// (85.6 × 54 mm) — and 8 colour themes. The event stores its choice:
//   events.idCardTemplate = design key, events.idCardColor = colour key.
// Every card shows the organisation's logo (organizations.logoURL), the event, the person's
// profile picture, name, department, role and a QR code.
//
// cardHtml(designKey, colorKey, data) → the card's HTML; CARD_CSS styles every design.
//   data = { name, dept, initials, roleLabel, roleColor, idNo, qr (inline SVG), photo,
//            event, date, org, orgInitials, logo, instituteId }

export const ID_DESIGNS = [
  { key: 'v-spectrum', orientation: 'vertical', name: 'Prism', desc: 'Arched header, role band' },
  { key: 'v-noir', orientation: 'vertical', name: 'Aura', desc: 'Colour card, white inner panel' },
  { key: 'v-wave', orientation: 'vertical', name: 'Lanyard', desc: 'Layered waves, hexagon photo' },
  { key: 'h-executive', orientation: 'horizontal', name: 'Executive', desc: 'Bold header, clean & formal' },
  { key: 'h-glass', orientation: 'horizontal', name: 'Slant', desc: 'Diagonal colour slab with QR' },
  { key: 'h-ticket', orientation: 'horizontal', name: 'Pass', desc: 'Event pass with QR stub' },
];

export const ID_COLORS = [
  { key: 'indigo', name: 'Indigo', a: '#4F46E5', b: '#7C3AED', c: '#EC4899', ink: '#1E1B4B' },
  { key: 'ocean', name: 'Ocean', a: '#0284C7', b: '#2563EB', c: '#22D3EE', ink: '#0C1E3E' },
  { key: 'emerald', name: 'Emerald', a: '#059669', b: '#0F766E', c: '#A3E635', ink: '#052E2B' },
  { key: 'sunset', name: 'Sunset', a: '#F97316', b: '#E11D48', c: '#FACC15', ink: '#431407' },
  { key: 'crimson', name: 'Crimson', a: '#BE123C', b: '#7F1D1D', c: '#FB7185', ink: '#3F0A14' },
  { key: 'royal', name: 'Royal', a: '#1E3A8A', b: '#6D28D9', c: '#F59E0B', ink: '#0F1535' },
  { key: 'rose', name: 'Rose', a: '#DB2777', b: '#9333EA', c: '#F9A8D4', ink: '#3B0A2A' },
  { key: 'midnight', name: 'Midnight', a: '#334155', b: '#0F172A', c: '#38BDF8', ink: '#020617' },
];

export const DEFAULT_ID_DESIGN = 'v-spectrum';
export const DEFAULT_ID_COLOR = 'indigo';
// Events saved with the earlier designs open with the closest new one.
const LEGACY = { aurora: 'v-spectrum', corporate: 'h-executive', festival: 'v-wave' };

export const designOf = (key) => ID_DESIGNS.find((d) => d.key === (LEGACY[key] || key)) || ID_DESIGNS[0];
export const colorOf = (key) => ID_COLORS.find((c) => c.key === key) || ID_COLORS[0];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// Long role names (EVENT CO-ORDINATOR) get tighter letter spacing so they fit.
const vars = (p, role, roleLabel) => [
  `--a:${p.a}`, `--b:${p.b}`, `--c:${p.c}`, `--ink:${p.ink}`, `--role:${role}`,
  `--rls:${String(roleLabel || '').length > 11 ? '0.22mm' : '0.6mm'}`,
  `--a12:${rgba(p.a, 0.12)}`, `--a25:${rgba(p.a, 0.25)}`, `--a55:${rgba(p.a, 0.55)}`,
  `--b55:${rgba(p.b, 0.55)}`, `--c45:${rgba(p.c, 0.45)}`,
].join(';');

const logoHtml = (d, cls = 'logo') => (d.logo
  ? `<div class="${cls}"><img src="${esc(d.logo)}"/></div>`
  : `<div class="${cls} mono">${esc(d.orgInitials || 'HF')}</div>`);
const photoHtml = (d) => (d.photo
  ? `<img src="${esc(d.photo)}"/>`
  : `<div class="ini">${esc(d.initials)}</div>`);
const deptHtml = (d) => (d.dept ? `<div class="dp">${esc(d.dept)}</div>` : '');

const idMeta = (d, extra = '') => `<div class="meta"><span>ID NO.</span><b>${esc(d.idNo)}</b>${extra}${d.instituteId ? `<span>${esc(d.instituteId)}</span>` : ''}</div>`;
const orgName = (d) => esc(d.org || 'HeckFest');

// Vertical · Prism — arched colour header (logo + organisation), round photo on the arch,
// full-width role band, QR footer.
function spectrum(d) {
  return `
  <div class="hdr"><i class="dots"></i><i class="sheen"></i>
    ${logoHtml(d)}
    <div class="org">${orgName(d)}</div>
    <div class="evt">${esc(d.event)}${d.date ? ` · ${esc(d.date)}` : ''}</div>
  </div>
  <div class="ph">${photoHtml(d)}</div>
  <div class="nm">${esc(d.name)}</div>
  ${deptHtml(d)}
  <div class="band">${esc(d.roleLabel)}</div>
  <div class="ft"><div class="qr">${d.qr}</div>${idMeta(d)}</div>
  <i class="ln"></i>`;
}

// Vertical · Aura — colour card; the details sit on a white inner panel with the photo on its edge.
function noir(d) {
  return `
  <i class="o1"></i><i class="o2"></i><i class="dots"></i>
  <div class="top">${logoHtml(d)}<div class="org">${orgName(d)}</div></div>
  <div class="evt">${esc(d.event)}${d.date ? ` · ${esc(d.date)}` : ''}</div>
  <div class="sheet">
    <div class="ph">${photoHtml(d)}</div>
    <div class="nm">${esc(d.name)}</div>
    ${deptHtml(d)}
    <div class="role">${esc(d.roleLabel)}</div>
    <div class="ft"><div class="qr">${d.qr}</div>${idMeta(d)}</div>
  </div>`;
}

function wave(d) {
  return `
  <div class="slot"></div>
  <svg class="waves" viewBox="0 0 200 130" preserveAspectRatio="none">
    <path d="M0 0H200V92C160 118 120 74 80 96C50 112 24 104 0 92Z" style="fill:var(--c)"/>
    <path d="M0 0H200V82C164 104 126 62 86 86C56 104 26 92 0 84Z" style="fill:var(--b)"/>
    <path d="M0 0H200V70C168 90 130 50 92 74C60 94 28 78 0 74Z" style="fill:var(--a)"/>
  </svg>
  <div class="top">${logoHtml(d)}<div class="org">${esc(d.org || 'HeckFest')}</div>
    <div class="evt">${esc(d.event)}</div>${d.date ? `<div class="date">${esc(d.date)}</div>` : ''}</div>
  <div class="hex"><div class="ph">${photoHtml(d)}</div></div>
  <div class="nm">${esc(d.name)}</div>
  ${deptHtml(d)}
  <div class="ribbon">${esc(d.roleLabel)}</div>
  <div class="ft">
    <div class="qr">${d.qr}</div>
    <div class="meta"><span>ID NO.</span><b>${esc(d.idNo)}</b>${d.instituteId ? `<span>${esc(d.instituteId)}</span>` : ''}</div>
  </div>`;
}

// Horizontal · Executive — colour header with logo + organisation, photo / details / QR below.
function executive(d) {
  return `
  <div class="hdr"><i class="dots"></i>${logoHtml(d)}
    <div class="tt"><div class="org">${orgName(d)}</div><div class="evt">${esc(d.event)}${d.date ? ` · ${esc(d.date)}` : ''}</div></div>
  </div>
  <div class="body">
    <div class="ph">${photoHtml(d)}</div>
    <div class="info"><div class="nm">${esc(d.name)}</div>${deptHtml(d)}<div class="role">${esc(d.roleLabel)}</div></div>
    <div class="qrbox"><div class="qr">${d.qr}</div><div class="idn">${esc(d.idNo)}</div></div>
  </div>
  <i class="foot"></i>`;
}

// Horizontal · Slant — white card with a diagonal colour slab holding the QR code.
function glass(d) {
  return `
  <i class="accent"></i>
  <div class="slab"><i class="dots"></i>
    <div class="qrw"><div class="scan">SCAN ME</div><div class="qr">${d.qr}</div><div class="idn">${esc(d.idNo)}</div></div>
  </div>
  <div class="main">
    <div class="top">${logoHtml(d)}<div class="org">${orgName(d)}</div></div>
    <div class="evt">${esc(d.event)}${d.date ? `<span>${esc(d.date)}</span>` : ''}</div>
    <div class="who">
      <div class="ph">${photoHtml(d)}</div>
      <div class="info"><div class="nm">${esc(d.name)}</div>${deptHtml(d)}<div class="role">${esc(d.roleLabel)}</div></div>
    </div>
  </div>
  <i class="foot"></i>`;
}

// Horizontal · Pass — event pass with a perforated QR stub.
function ticket(d) {
  return `
  <div class="main">
    <div class="band"><i class="b1"></i>${logoHtml(d)}<div class="org">${orgName(d)}</div><div class="tag">EVENT PASS</div></div>
    <div class="evt">${esc(d.event)}${d.date ? `<span>${esc(d.date)}</span>` : ''}</div>
    <div class="who">
      <div class="ph">${photoHtml(d)}</div>
      <div class="info"><div class="nm">${esc(d.name)}</div>${deptHtml(d)}<div class="role">${esc(d.roleLabel)}</div></div>
    </div>
  </div>
  <div class="stub">
    <div class="scan">SCAN AT ENTRY</div>
    <div class="qr">${d.qr}</div>
    <div class="idl">ID NO.</div><div class="idn">${esc(d.idNo)}</div>
    <div class="admit">ADMIT ONE</div>
  </div>`;
}

const BUILD = { 'v-spectrum': spectrum, 'v-noir': noir, 'v-wave': wave, 'h-executive': executive, 'h-glass': glass, 'h-ticket': ticket };

export function cardHtml(designKey, colorKey, data) {
  const design = designOf(designKey);
  const p = colorOf(colorKey);
  const o = design.orientation === 'horizontal' ? 'h' : 'v';
  return `<div class="idc ${o} ${design.key}" style="${vars(p, data.roleColor, data.roleLabel)}">${BUILD[design.key](data)}</div>`;
}

export const CARD_CSS = `
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: 'Segoe UI', Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif; }
.idc { position: relative; overflow: hidden; background: #fff; border-radius: 3.2mm; color: #0F172A; }
.idc.v { width: 54mm; height: 85.6mm; }
.idc.h { width: 85.6mm; height: 54mm; }
.idc i { position: absolute; display: block; pointer-events: none; }
.idc img { width: 100%; height: 100%; object-fit: cover; display: block; }
.idc .ini { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: #fff; font-weight: 900; font-size: 8mm;
  background: linear-gradient(135deg, var(--a), var(--b)); letter-spacing: 0.3mm; }
.idc .logo { width: 7mm; height: 7mm; border-radius: 1.8mm; background: #fff; overflow: hidden; flex: none; display: flex; align-items: center; justify-content: center;
  box-shadow: 0 0.6mm 1.6mm rgba(0,0,0,0.18); }
.idc .logo img { object-fit: contain; padding: 0.5mm; }
.idc .logo.mono { font-weight: 900; font-size: 2.6mm; color: var(--a); letter-spacing: 0.1mm; }
.idc .qr { background: #fff; border-radius: 1.4mm; padding: 0.8mm; flex: none; }
.idc .qr svg { display: block; }
.idc > *, .idc .body > *, .idc .main > *, .idc .info > * { flex-shrink: 0; }
.idc .nm { font-weight: 900; line-height: 1.12; letter-spacing: -0.1mm; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.idc .dp { line-height: 1.25; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.idc .meta { display: flex; flex-direction: column; min-width: 0; line-height: 1.35; }
.idc .meta span { font-size: 1.8mm; letter-spacing: 0.35mm; font-weight: 700; opacity: 0.7; }
.idc .meta b { font-size: 2.6mm; font-weight: 900; letter-spacing: 0.2mm; font-family: 'Roboto Mono', 'Courier New', monospace; }
/* Organisation name: the big title (up to 2 lines). Event name: small line under it. */
.idc .org { font-weight: 900; line-height: 1.12; letter-spacing: -0.05mm; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.idc .evt { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }

/* ========== Vertical · Prism ========== */
.v-spectrum { display: flex; flex-direction: column; align-items: center; text-align: center; }
.v-spectrum .hdr { position: relative; width: 100%; height: 36mm; flex: none; padding: 3.4mm 3.6mm 0; color: #fff; overflow: hidden;
  display: flex; flex-direction: column; align-items: center;
  background: linear-gradient(150deg, var(--a) 0%, var(--b) 100%); border-radius: 0 0 50% 50% / 0 0 7mm 7mm; }
.v-spectrum .dots { right: -2mm; top: -2mm; width: 22mm; height: 22mm;
  background-image: radial-gradient(rgba(255,255,255,0.22) 0.35mm, transparent 0.42mm); background-size: 2.4mm 2.4mm; }
.v-spectrum .sheen { left: -12mm; top: -10mm; width: 50mm; height: 22mm; border-radius: 50%; background: radial-gradient(ellipse, rgba(255,255,255,0.2), rgba(255,255,255,0) 70%); }
.v-spectrum .logo { position: relative; width: 8.5mm; height: 8.5mm; border-radius: 2.2mm; }
.v-spectrum .org { position: relative; font-size: 3.3mm; margin-top: 1.6mm; max-width: 47mm; }
.v-spectrum .evt { position: relative; margin-top: 1.3mm; font-size: 1.8mm; font-weight: 800; letter-spacing: 0.22mm; text-transform: uppercase;
  background: rgba(255,255,255,0.2); border: 0.2mm solid rgba(255,255,255,0.35); padding: 0.5mm 2mm; border-radius: 3mm; max-width: 46mm; }
.v-spectrum > .ph { position: relative; margin-top: -6.6mm; height: auto; width: auto; aspect-ratio: 1; flex: 0 1 22mm; min-height: 14mm; border-radius: 50%; overflow: hidden;
  border: 1mm solid #fff; box-shadow: 0 0 0 0.45mm var(--a), 0 1.4mm 3.4mm rgba(15,23,42,0.28); }
.v-spectrum .nm { font-size: 4.3mm; margin: 1.9mm 3.4mm 0; color: var(--ink); }
.v-spectrum .dp { font-size: 2.2mm; color: #64748B; margin: 0.6mm 3.4mm 0; }
.v-spectrum .band { position: relative; margin-top: 2mm; margin-bottom: 1.8mm; width: 100%; padding: 1.15mm 0; background: var(--role); color: #fff;
  font-size: 2.15mm; font-weight: 900; letter-spacing: var(--rls); box-shadow: inset 0 0.35mm 0 rgba(255,255,255,0.25), inset 0 -0.35mm 0 rgba(0,0,0,0.12); }
.v-spectrum .ft { flex-shrink: 0; margin-top: auto; margin-bottom: 3.6mm; width: 100%; display: flex; align-items: center; gap: 2.4mm; padding: 0 3.6mm; text-align: left; }
.v-spectrum .qr { width: 12.5mm; height: 12.5mm; box-shadow: 0 0 0 0.3mm var(--a25); }
.v-spectrum .meta { color: var(--ink); }
.v-spectrum .ln { left: 0; right: 0; bottom: 0; height: 1.5mm; background: linear-gradient(90deg, var(--a), var(--c), var(--b)); }

/* ========== Vertical · Aura ========== */
.v-noir { display: flex; flex-direction: column; padding: 3.4mm 3mm 3mm; color: #fff;
  background: linear-gradient(160deg, var(--a) 0%, var(--b) 100%); }
.v-noir .o1 { width: 44mm; height: 44mm; border-radius: 50%; right: -18mm; top: -20mm; background: radial-gradient(circle, rgba(255,255,255,0.3), rgba(255,255,255,0) 70%); }
.v-noir .o2 { width: 40mm; height: 40mm; border-radius: 50%; left: -18mm; top: 10mm; background: radial-gradient(circle, var(--c45), rgba(255,255,255,0) 70%); }
.v-noir .dots { right: 2mm; top: 14mm; width: 14mm; height: 10mm;
  background-image: radial-gradient(rgba(255,255,255,0.3) 0.32mm, transparent 0.4mm); background-size: 2.2mm 2.2mm; }
.v-noir .top { position: relative; display: flex; align-items: center; gap: 2mm; padding: 0 0.6mm; }
.v-noir .logo { width: 8.5mm; height: 8.5mm; border-radius: 2.2mm; }
.v-noir .org { flex: 1; min-width: 0; font-size: 3.2mm; color: #fff; }
.v-noir .evt { position: relative; margin: 1.4mm 0.6mm 0; font-size: 1.8mm; font-weight: 800; letter-spacing: 0.22mm; text-transform: uppercase; color: rgba(255,255,255,0.9); }
.v-noir .sheet { position: relative; margin-top: 10mm; flex: 1; min-height: 0; background: #fff; border-radius: 3.6mm; color: var(--ink);
  display: flex; flex-direction: column; align-items: center; text-align: center; padding: 0 2.8mm 2.6mm;
  box-shadow: 0 1.4mm 4mm rgba(0,0,0,0.22); }
.v-noir .sheet > .ph { margin-top: -9mm; height: auto; width: auto; aspect-ratio: 1; flex: 0 1 26mm; min-height: 15mm; border-radius: 50%; overflow: hidden;
  border: 1mm solid #fff; box-shadow: 0 0 0 0.45mm var(--a), 0 1.4mm 3mm rgba(15,23,42,0.25); background: #fff; }
.v-noir .nm { font-size: 4.2mm; margin-top: 1.8mm; color: var(--ink); }
.v-noir .dp { font-size: 2.1mm; color: #64748B; margin-top: 0.5mm; }
.v-noir .role { margin-top: 1.5mm; margin-bottom: 1.6mm; background: var(--role); color: #fff; font-size: 1.95mm; font-weight: 900; letter-spacing: var(--rls);
  padding: 0.7mm 2.8mm; border-radius: 5mm; }
.v-noir .ft { flex-shrink: 0; margin-top: auto; width: 100%; display: flex; align-items: center; gap: 2.2mm; padding-top: 1.8mm; text-align: left;
  border-top: 0.25mm dashed #CBD5E1; }
.v-noir .qr { width: 12mm; height: 12mm; padding: 0; }
.v-noir .meta { color: var(--ink); }

/* ========== Vertical · Lanyard (waves) ========== */
.v-wave { display: flex; flex-direction: column; align-items: center; text-align: center; }
.v-wave .slot { position: absolute; top: 2.2mm; left: 50%; width: 10mm; height: 1.9mm; margin-left: -5mm; border-radius: 1mm; background: rgba(255,255,255,0.85);
  box-shadow: inset 0 0.3mm 0.6mm rgba(0,0,0,0.35); z-index: 2; }
.v-wave .waves { position: absolute; left: 0; top: 0; width: 100%; height: 42mm; }
.v-wave .top { position: relative; display: flex; flex-direction: column; align-items: center; margin-top: 5.5mm; color: #fff; padding: 0 3mm; width: 100%; }
.v-wave .logo { width: 7mm; height: 7mm; border-radius: 50%; }
.v-wave .org { font-size: 3.1mm; margin-top: 1mm; max-width: 47mm; }
.v-wave .evt { font-size: 2mm; font-weight: 700; line-height: 1.2; margin-top: 0.8mm; max-width: 46mm; opacity: 0.95; letter-spacing: 0.15mm; }
.v-wave .date { font-size: 1.9mm; opacity: 0.9; margin-top: 0.4mm; font-weight: 600; }
.v-wave > .hex { position: relative; margin-top: 2mm; height: auto; width: auto; aspect-ratio: 20 / 22; flex: 0 1 22mm; min-height: 15mm; padding: 1mm;
  clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); background: linear-gradient(160deg, var(--c), var(--a), var(--b)); }
.v-wave .hex .ph { width: 100%; height: 100%; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); background: #fff; }
.v-wave .nm { font-size: 4.1mm; margin: 1.4mm 3mm 0; color: var(--ink); }
.v-wave .dp { font-size: 2.25mm; color: #475569; margin: 0.6mm 3mm 0; }
.v-wave .ribbon { margin-top: 1.4mm; margin-bottom: 1.8mm; width: 38mm; padding: 0.9mm 0; color: #fff; font-size: 2.2mm; font-weight: 900; letter-spacing: var(--rls); background: var(--role);
  clip-path: polygon(0 0, 100% 0, 94% 50%, 100% 100%, 0 100%, 6% 50%); }
.v-wave .ft { flex-shrink: 0; margin-top: auto; margin-bottom: 3.4mm; width: 100%; display: flex; align-items: center; justify-content: center; gap: 2.4mm; padding: 0 3.4mm; text-align: left; }
.v-wave .qr { width: 12.5mm; height: 12.5mm; box-shadow: 0 0 0 0.3mm var(--a25); }
.v-wave .meta { color: var(--ink); }

/* ========== Horizontal · Executive ========== */
.h-executive { display: flex; flex-direction: column; }
.h-executive .hdr { position: relative; overflow: hidden; height: 15.5mm; flex: none; padding: 0 4mm; display: flex; align-items: center; gap: 2.6mm; color: #fff;
  background: linear-gradient(110deg, var(--a) 0%, var(--b) 100%); }
.h-executive .dots { right: 0; top: 0; bottom: 0; width: 34mm;
  background-image: radial-gradient(rgba(255,255,255,0.2) 0.35mm, transparent 0.42mm); background-size: 2.4mm 2.4mm;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000); mask-image: linear-gradient(90deg, transparent, #000); }
.h-executive .logo { position: relative; width: 9.5mm; height: 9.5mm; border-radius: 2.4mm; }
.h-executive .tt { position: relative; flex: 1; min-width: 0; }
.h-executive .org { font-size: 3.5mm; }
.h-executive .evt { font-size: 1.85mm; font-weight: 700; letter-spacing: 0.25mm; text-transform: uppercase; opacity: 0.88; margin-top: 0.5mm; }
.h-executive .body { flex: 1; display: flex; align-items: center; gap: 3mm; padding: 2.4mm 4mm 3.6mm; min-height: 0;
  background: linear-gradient(180deg, #F8FAFC, #FFFFFF 40%); }
.h-executive .ph { width: 21mm; height: 25mm; border-radius: 2.4mm; overflow: hidden; flex: none; border: 0.7mm solid #fff;
  box-shadow: 0 0 0 0.4mm var(--a), 0 1.2mm 2.6mm rgba(15,23,42,0.22); }
.h-executive .info { flex: 1; min-width: 0; }
.h-executive .nm { font-size: 4.3mm; color: var(--ink); }
.h-executive .dp { font-size: 2.2mm; color: #64748B; margin-top: 0.6mm; }
.h-executive .role { display: inline-block; margin-top: 1.8mm; background: var(--role); color: #fff; font-size: 1.9mm; font-weight: 900;
  letter-spacing: var(--rls); padding: 0.75mm 2.4mm; border-radius: 1.2mm; }
.h-executive .qrbox { flex: none; display: flex; flex-direction: column; align-items: center; }
.h-executive .qr { width: 16mm; height: 16mm; box-shadow: 0 0 0 0.3mm var(--a25), 0 1mm 2mm rgba(15,23,42,0.1); }
.h-executive .idn { margin-top: 0.9mm; font-size: 1.65mm; font-weight: 800; color: var(--ink); white-space: nowrap; font-family: 'Roboto Mono', 'Courier New', monospace; }
.h-executive .foot { left: 0; right: 0; bottom: 0; height: 1.6mm; background: linear-gradient(90deg, var(--a), var(--c), var(--b)); }

/* ========== Horizontal · Slant ========== */
.h-glass { background: #fff; }
.h-glass .accent { right: 0; top: 0; bottom: 0; width: 38mm; background: var(--c); clip-path: polygon(26% 0, 33% 0, 7% 100%, 0 100%); opacity: 0.9; }
.h-glass .slab { position: absolute; right: 0; top: 0; bottom: 0; width: 33mm; color: #fff; overflow: hidden;
  background: linear-gradient(150deg, var(--a) 0%, var(--b) 100%); clip-path: polygon(30% 0, 100% 0, 100% 100%, 0 100%); }
.h-glass .slab .dots { right: 0; top: 0; width: 20mm; height: 16mm;
  background-image: radial-gradient(rgba(255,255,255,0.25) 0.32mm, transparent 0.4mm); background-size: 2.2mm 2.2mm; }
.h-glass .qrw { position: absolute; right: 3.4mm; top: 0; bottom: 0; width: 18mm; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.h-glass .scan { font-size: 1.45mm; font-weight: 900; letter-spacing: 0.4mm; opacity: 0.85; margin-bottom: 1.2mm; }
.h-glass .qr { width: 17mm; height: 17mm; box-shadow: 0 1mm 2.6mm rgba(0,0,0,0.25); }
.h-glass .idn { margin-top: 1.1mm; font-size: 1.55mm; font-weight: 800; white-space: nowrap; font-family: 'Roboto Mono', 'Courier New', monospace; }
.h-glass .main { position: absolute; left: 0; top: 0; bottom: 0; right: 30mm; padding: 3.4mm 2mm 4mm 3.6mm; display: flex; flex-direction: column; }
.h-glass .top { display: flex; align-items: center; gap: 2mm; }
.h-glass .logo { width: 8.5mm; height: 8.5mm; border-radius: 2.2mm; box-shadow: 0 0 0 0.25mm #E2E8F0, 0 0.6mm 1.6mm rgba(0,0,0,0.12); }
.h-glass .org { flex: 1; min-width: 0; font-size: 3.2mm; color: var(--ink); }
.h-glass .evt { margin-top: 1.2mm; font-size: 1.8mm; font-weight: 800; letter-spacing: 0.2mm; text-transform: uppercase; color: var(--a); }
.h-glass .evt span { color: #94A3B8; margin-left: 1.3mm; font-weight: 700; }
.h-glass .who { margin: auto 0 0; display: flex; align-items: center; gap: 2.4mm; max-width: 42.5mm; }
.h-glass .ph { width: 17mm; height: 20.5mm; border-radius: 2.4mm; overflow: hidden; flex: none; border: 0.6mm solid #fff;
  box-shadow: 0 0 0 0.45mm var(--a), 0 1mm 2.4mm rgba(15,23,42,0.2); }
.h-glass .info { flex: 1; min-width: 0; }
.h-glass .nm { font-size: 3.8mm; color: var(--ink); }
.h-glass .dp { font-size: 2.05mm; color: #64748B; margin-top: 0.4mm; }
.h-glass .role { display: inline-block; margin-top: 1.3mm; background: var(--role); color: #fff; font-size: 1.8mm; font-weight: 900;
  letter-spacing: var(--rls); padding: 0.65mm 2.2mm; border-radius: 1mm; }
.h-glass .foot { left: 0; bottom: 0; height: 1.5mm; width: 56mm; background: linear-gradient(90deg, var(--a), var(--c)); }

/* ========== Horizontal · Pass ========== */
.h-ticket { display: flex; background: #fff;
  -webkit-mask: radial-gradient(circle at 63mm 0, transparent 2.4mm, #000 2.5mm) top / 100% 51% no-repeat,
                radial-gradient(circle at 63mm 100%, transparent 2.4mm, #000 2.5mm) bottom / 100% 51% no-repeat;
          mask: radial-gradient(circle at 63mm 0, transparent 2.4mm, #000 2.5mm) top / 100% 51% no-repeat,
                radial-gradient(circle at 63mm 100%, transparent 2.4mm, #000 2.5mm) bottom / 100% 51% no-repeat; }
.h-ticket .main { position: relative; width: 63mm; flex: none; display: flex; flex-direction: column; border-right: 0.4mm dashed rgba(15,23,42,0.25);
  background: linear-gradient(180deg, #FFFFFF 55%, #F8FAFC); }
.h-ticket .band { position: relative; overflow: hidden; display: flex; align-items: center; gap: 2mm; padding: 2.4mm 4mm 2.4mm 3.4mm; color: #fff; min-height: 13mm;
  background: linear-gradient(110deg, var(--a), var(--b) 80%); }
.h-ticket .b1 { width: 26mm; height: 26mm; border-radius: 50%; right: 2mm; top: -14mm; background: radial-gradient(circle, rgba(255,255,255,0.28), rgba(255,255,255,0) 70%); }
.h-ticket .band .logo { position: relative; width: 8mm; height: 8mm; border-radius: 2mm; }
.h-ticket .band .org { position: relative; flex: 1; min-width: 0; font-size: 3.1mm; }
.h-ticket .tag { position: relative; flex: none; font-size: 1.5mm; font-weight: 900; letter-spacing: 0.45mm; padding: 0.5mm 1.4mm; border: 0.25mm solid rgba(255,255,255,0.75); border-radius: 1mm; }
.h-ticket .evt { padding: 1.8mm 3.4mm 0; font-size: 1.9mm; font-weight: 800; letter-spacing: 0.2mm; text-transform: uppercase; color: var(--a); }
.h-ticket .evt span { color: #94A3B8; margin-left: 1.4mm; font-weight: 700; }
.h-ticket .who { margin: auto 0; display: flex; align-items: center; gap: 2.6mm; padding: 1.4mm 3.4mm 2.4mm; }
.h-ticket .ph { width: 20mm; height: 23mm; border-radius: 2.4mm; overflow: hidden; flex: none; border: 0.6mm solid #fff;
  box-shadow: 0 0 0 0.45mm var(--a), 0 1mm 2.4mm rgba(15,23,42,0.2); }
.h-ticket .info { min-width: 0; }
.h-ticket .nm { font-size: 4mm; color: var(--ink); }
.h-ticket .dp { font-size: 2.1mm; color: #64748B; margin-top: 0.4mm; }
.h-ticket .role { display: inline-block; margin-top: 1.3mm; background: var(--role); color: #fff; font-size: 1.8mm; font-weight: 900; letter-spacing: var(--rls); padding: 0.65mm 2.2mm; border-radius: 1mm; }
.h-ticket .stub { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2mm 1.6mm; color: #fff; text-align: center;
  background: linear-gradient(180deg, var(--b), var(--ink)); }
.h-ticket .scan { font-size: 1.4mm; font-weight: 800; letter-spacing: 0.35mm; opacity: 0.75; margin-bottom: 1.2mm; }
.h-ticket .qr { width: 16.5mm; height: 16.5mm; }
.h-ticket .idl { margin-top: 1.4mm; font-size: 1.5mm; letter-spacing: 0.4mm; opacity: 0.7; font-weight: 700; }
.h-ticket .idn { font-size: 1.75mm; white-space: nowrap; font-weight: 900; font-family: 'Roboto Mono', 'Courier New', monospace; }
.h-ticket .admit { margin-top: 1.2mm; font-size: 1.6mm; font-weight: 900; letter-spacing: 0.55mm; color: var(--c); }
`;
