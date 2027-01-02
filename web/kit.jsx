// Building blocks of the website (web only — the phone app never renders these).
// Plain HTML elements styled by web/site.css, drawn from the logo's arch pattern.
import { createPortal } from 'react-dom';
import { Stack, router } from 'expo-router';
import { useEffect, useId, useRef, useState } from 'react';
import { toRenderableUri } from '../components/FeaturedEventCard';
import { initialsOf } from '../components/ProfilePhoto';
import { categoryOf } from '../constants/eventMeta';
import { toDate } from '../constants/rewards';
import { cleanPhotoUrl } from '../lib/profilePhoto';

export const SITE = 'Festangan';

const PATHS = {
  home: 'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6.5 6.5 0 0 1 3.5 5.5',
  chat: 'M4 5h16v11H9l-5 4z',
  award: 'M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM8.500 13 7 21l5-3 5 3-1.500-8',
  trophy: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 20h8',
  bell: 'M6 10a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20h4',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  inbox: 'M4 13 6 5h12l2 8v6H4zM4 13h5l1 3h4l1-3h5',
  shield: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4',
  building: 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3',
  brush: 'M4 20c4 0 5-2 5-4a2.500 2.500 0 0 0-5 0c0 2-1 3-1 3M9 13 19 3l2 2-10 10',
  search: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500 21 21',
  plus: 'M12 5v14M5 12h14',
  pin: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  download: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  upload: 'M12 16V5M7 9l5-5 5 5M4 20h16',
  share: 'M12 15V4M8 7l4-4 4 4M5 12v8h14v-8',
  check: 'M5 12l5 5 9-10',
  x: 'M6 6l12 12M18 6 6 18',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2',
  ticket: 'M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v10',
  userplus: 'M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2.5 21a7.5 7.5 0 0 1 14-3.700M19 8v6M16 11h6',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  star: 'M12 4l2.500 5 5.500.8-4 3.900 1 5.500-5-2.700-5 2.700 1-5.500-4-3.900L9.500 9z',
  card: 'M3 5h18v14H3zM7 10h4v5H7zM14 10h4M14 14h4',
  filter: 'M4 6h16M7 12h10M10 18h4',
  chev: 'M9 5l7 7-7 7',
  back: 'M15 5l-7 7 7 7',
  send: 'M4 12 20 4l-5 16-3-7z',
  phone: 'M7 3h10v18H7zM11 18h2',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  out: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.3-1 .8-1 1.700M12 16.500v.5',
  mail: 'M3 6h18v13H3zM3 7l9 7 9-7',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  rotate: 'M20 12a8 8 0 1 1-2.500-5.800M20 3v5h-5',
  flip: 'M12 3v18M9 7 4 17h5zM15 7l5 10h-5z',
  minus: 'M5 12h14',
  reset: 'M4 12a8 8 0 1 0 2.500-5.800M4 3v5h5',
  nav: 'M4 11 20 4l-7 16-2-7z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  reply: 'M10 8 5 12l5 4M5 12h9a5 5 0 0 1 5 5v2',
  pinned: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7',
  mute: 'M6 10a6 6 0 0 1 9-5M18 10c0 6 2 7 2 7H7M4 4l16 16M10 20h4',
  print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  key: 'M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h9M18 12v3',
};
export function Icon({ n, s = 20, c = 'currentColor', w = 1.8 }) {
  return (
    <svg aria-hidden="true" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={n === 'more' ? 3 : w} strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}>
      <path d={PATHS[n] || PATHS.star} />
    </svg>
  );
}

// ---------- Logo and arch pattern ----------
const arch = (x, y) => `M${x * 63} ${y * 63 + 56}v-28a28 28 0 0 1 56 0v28h-18v-22a10 10 0 0 0-20 0v22z`;
const LOGO = [['#FF705A', [[0, 0], [3, 0], [1, 2], [0, 3]]], ['#FFA090', [[1, 0], [0, 1], [2, 2], [0, 4]]], ['#E04A33', [[2, 0], [0, 2]]]];
export function Logo({ s = 32 }) {
  return (
    <svg aria-hidden="true" width={Math.round((s * 245) / 308)} height={s} viewBox="0 0 245 308" style={{ flex: 'none' }}>
      {LOGO.map(([c, g]) => <path key={c} fill={c} d={g.map(([x, y]) => arch(x, y)).join('')} />)}
    </svg>
  );
}

const PALETTES = [
  ['#FF705A', '#FF8D7A', '#E04A33', '#FFB3A5'], ['#4F46E5', '#6D65F0', '#3730A3', '#A5A0FA'],
  ['#0B7A5A', '#1B9471', '#07583F', '#7FD1B6'], ['#E8930C', '#F5AE3D', '#B96F00', '#FFD58F'],
  ['#7A2E8E', '#9646AB', '#571C67', '#D59AE3'], ['#0B6FA4', '#2A8CC0', '#074D74', '#8CCBEA'],
];
const CATEGORY_PALETTE = { Hackathon: 0, Technical: 1, Sports: 2, Workshop: 3, Cultural: 4, Seminar: 5 };
const hash = (t) => { let h = 7; for (const ch of String(t || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };

// Same seed → same pattern, every time.
function randomFrom(start) {
  let r = start;
  return () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; };
}

export function Art({ seed = 'x', pal, cols = 10, rows = 5 }) {
  const rnd = randomFrom(hash(seed) || 1);
  const [bg, ...tones] = PALETTES[pal ?? hash(seed) % PALETTES.length];
  const d = ['', '', ''];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const k = [0, 0, 1, 1, 2, null, null][Math.floor(rnd() * 7)];
    if (k !== null) d[k] += arch(x, y);
  }
  return (
    <svg aria-hidden="true" className="w-art" viewBox={`0 0 ${cols * 63 - 7} ${rows * 63 - 7}`} preserveAspectRatio="xMidYMid slice">
      <rect width="100%" height="100%" fill={bg} />
      {tones.map((c, i) => <path key={c} fill={c} d={d[i]} />)}
    </svg>
  );
}

// The event's own poster, or the arch pattern when it has none (or it can't be loaded).
export function Poster({ event, height, className = '', children, cols, rows }) {
  const [failed, setFailed] = useState('');
  const src = toRenderableUri(event?.image);
  const show = src && failed !== src && !/placehold\.co/.test(src);
  return (
    <div className={`w-poster ${className}`} style={height ? { height } : undefined}>
      {show
        ? <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} />
        : <Art seed={event?.id || event?.title} pal={CATEGORY_PALETTE[event?.category]} cols={cols} rows={rows} />}
      {children}
    </div>
  );
}

// ---------- Text helpers ----------
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayText = (v) => { const d = toDate(v); return d ? d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Date to be announced'; };
export const timeText = (v) => { const d = toDate(v); return d ? d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : ''; };
export const whenText = (v) => [dayText(v), timeText(v)].filter(Boolean).join(', ');
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;

// ---------- Links and buttons ----------
export function go(e, href) {
  if (!href || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
  e.preventDefault();
  router.push(href);
}
export function A({ href, onClick, children, ...rest }) {
  return <a href={href} onClick={(e) => { onClick?.(e); go(e, href); }} {...rest}>{children}</a>;
}
export function Btn({ children, kind = 'p', icon, href, onClick, busy, disabled, full, big, small, label, type = 'button', ...rest }) {
  const cls = `w-btn w-btn-${kind}${full ? ' w-full' : ''}${big ? ' w-big' : ''}${small ? ' w-small' : ''}${children ? '' : ' w-iconbtn'}`;
  const inner = <>{busy ? <span className="w-spin" /> : icon ? <Icon n={icon} s={18} /> : null}{children ? <span>{children}</span> : null}</>;
  if (href && !disabled) return <A href={href} className={cls} aria-label={label} {...rest}>{inner}</A>;
  return <button type={type} className={cls} onClick={onClick} disabled={disabled || busy} aria-label={label} aria-busy={busy || undefined} {...rest}>{inner}</button>;
}
export const TextLink = ({ href, children }) => <A href={href} className="w-link">{children}</A>;

// ---------- Small pieces ----------
export const Chip = ({ children, tone = '', icon }) => <span className={`w-chip ${tone ? `w-${tone}` : ''}`}>{icon ? <Icon n={icon} s={14} /> : null}{children}</span>;
export function Avatar({ name, photo, size = 40 }) {
  const [failed, setFailed] = useState('');
  const url = cleanPhotoUrl(photo) || (/^(blob|data):/.test(photo || '') ? photo : null);
  const box = { width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.36)) };
  if (url && failed !== url) return <img className="w-av" src={url} alt="" style={box} onError={() => setFailed(url)} />;
  return <span aria-hidden="true" className={`w-av w-av${hash(name) % 6}`} style={box}>{initialsOf(name || 'User')}</span>;
}
export function Person({ name, note, sub, photo, size = 40, right }) {
  return (
    <div className="w-person">
      <Avatar name={name} photo={photo} size={size} />
      <div className="w-grow"><div className="w-strong w-cut">{name}{note ? ` ${note}` : null}</div>{sub ? <div className="w-sub w-cut">{sub}</div> : null}</div>
      {right}
    </div>
  );
}
export const Meta = ({ icon, children, strong }) => (children ? <div className={`w-meta${strong ? ' w-ink' : ''}`}><Icon n={icon} s={16} /><span>{children}</span></div> : null);
export function Card({ title, action, children, className = '', ...rest }) {
  return (
    <section className={`w-card ${className}`} {...rest}>
      {title ? <div className="w-cardhead"><h2>{title}</h2>{action}</div> : null}
      {children}
    </section>
  );
}
export const Row = ({ children, gap = 12, className = '', style }) => <div className={`w-row ${className}`} style={{ gap, ...style }}>{children}</div>;
export const Col = ({ children, gap = 20, className = '' }) => <div className={`w-col ${className}`} style={{ gap }}>{children}</div>;
export const Grid = ({ children, min = 280, gap = 20, fit }) => <div className="w-grid" style={{ gap, gridTemplateColumns: `repeat(auto-${fit ? 'fit' : 'fill'},minmax(min(${min}px,100%),1fr))` }}>{children}</div>;
export const Split = ({ main, side, sideFirst }) => <div className={`w-split${sideFirst ? ' w-sidefirst' : ''}`}><div className="w-main">{main}</div><div className="w-side">{side}</div></div>;
export function Tabs({ options, value, onChange }) {
  return (
    <div className="w-tabs" role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
          {o.count !== undefined && o.count !== null ? <span className={`w-count${o.alert && o.count ? ' w-alert' : ''}`}>{o.count > 99 ? '99+' : o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
export function Seg({ options, value, onChange, disabled }) {
  return (
    <div className="w-seg" role="group">
      {options.map((o) => <button key={String(o.value)} type="button" aria-pressed={value === o.value} disabled={disabled} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}
export function Search({ value, onChange, placeholder, onSubmit, autoFocus }) {
  return (
    <form className="w-search" role="search" onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}>
      <Icon n="search" s={18} />
      <input type="search" aria-label={placeholder} placeholder={placeholder} value={value} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />
    </form>
  );
}
export function Field({ label, hint, error, icon, children, as, options, right, ...rest }) {
  const id = useId();
  const cls = `w-input${error ? ' w-bad' : ''}`;
  return (
    <div className="w-field">
      {label ? <label htmlFor={id}>{label}</label> : null}
      {children || (as === 'textarea' ? <textarea id={id} className={cls} {...rest} />
        : as === 'select' ? <select id={id} className={cls} {...rest}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
          : <div className={cls}>{icon ? <Icon n={icon} s={18} /> : null}<input id={id} {...rest} />{right}</div>)}
      {error ? <span className="w-err" role="alert">{error}</span> : hint ? <span className="w-sub">{hint}</span> : null}
    </div>
  );
}
export const Toggle = ({ on, onChange, label, disabled }) => (
  <button type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} className="w-toggle" onClick={() => onChange(!on)}><span><i /></span></button>
);
// `visible`: how many rows show at once; the rest scroll inside the table, under its headings.
export function Table({ cols, rows, onRow, empty, visible, label }) {
  const box = useRef(null);
  const [max, setMax] = useState(null);
  const [more, setMore] = useState(false); // rows still hidden below
  const long = !!visible && rows.length > visible;
  const check = () => { const b = box.current; if (b) setMore(b.scrollHeight - b.scrollTop - b.clientHeight > 4); };
  useEffect(() => {
    if (!long) return undefined;
    const table = box.current.querySelector('table');
    const measure = () => {
      const next = table.tBodies[0].rows[visible];
      setMax(Math.floor(next.getBoundingClientRect().top - table.getBoundingClientRect().top) + 1);
      check();
    };
    const ob = new ResizeObserver(measure); // rows get taller when the window is narrow
    ob.observe(table); ob.observe(box.current);
    return () => ob.disconnect();
  }, [long, visible, rows.length]);
  if (!rows.length) return empty || null;
  const scroll = long ? { ref: box, tabIndex: 0, role: 'region', 'aria-label': label, onScroll: check, style: { maxHeight: max ? `min(${max}px, 75vh)` : undefined } } : null;
  return (
    <div className={`w-tablewrap${long ? ' w-tablescroll' : ''}`} {...scroll}>
      <table className="w-table">
        <thead><tr>{cols.map((c, i) => <th key={i} scope="col" style={{ width: c.w }}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={`${onRow ? 'w-click' : ''}${r.mine ? ' w-mine' : ''}`} onClick={onRow ? () => onRow(r) : undefined}>
              {r.cells.map((c, i) => <td key={i} data-label={cols[i].label}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {long ? <div aria-hidden="true" className="w-tablefade" style={{ opacity: more ? 1 : 0 }} /> : null}
    </div>
  );
}
export const Loading = ({ text }) => <div className="w-loading"><span className="w-spin w-spinbig" />{text ? <p>{text}</p> : null}</div>;
export const Empty = ({ icon = 'inbox', title, text, children }) => (
  <div className="w-empty"><span className="w-emptyicon"><Icon n={icon} s={28} /></span><h3>{title}</h3>{text ? <p>{text}</p> : null}{children}</div>
);
export const Note = ({ tone = 'warn', icon = 'clock', children }) => <div className={`w-note w-${tone}`}><Icon n={icon} s={18} /><div>{children}</div></div>;

// A centred pop-up (Esc or a click outside closes it).
export function Popup({ title, sub, onClose, children, actions, wide }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return createPortal(
    <div className="w-popwrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={`w-pop${wide ? ' w-popwide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="w-cardhead"><div><h2>{title}</h2>{sub ? <p className="w-sub">{sub}</p> : null}</div><Btn kind="n" icon="x" label="Close" onClick={onClose} /></div>
        <div className="w-popbody">{children}</div>
        {actions ? <div className="w-popactions">{actions}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
// A small menu opened by a "…" button.
export function Menu({ label = 'More', actions, icon = 'more' }) {
  const [open, setOpen] = useState(false);
  const list = actions.filter(Boolean);
  if (!list.length) return null;
  return (
    <span className="w-menu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="w-btn w-btn-n w-iconbtn" aria-label={label} aria-expanded={open} onClick={(e) => { e.preventDefault(); setOpen(!open); }}><Icon n={icon} s={18} /></button>
      {open ? (
        <span className="w-menulist">
          {list.map((a) => <button key={a.key || a.label} type="button" className={a.destructive ? 'w-danger' : ''} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.preventDefault(); setOpen(false); a.onPress(); }}>{a.label}</button>)}
        </span>
      ) : null}
    </span>
  );
}

// ---------- Page buttons ----------
// const [shown, pager] = usePages(items, 5) → the items of the open page, and the props for <Pager>.
export function usePages(items, size, resetKey) {
  const [at, setAt] = useState({ page: 1, key: resetKey });
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = at.key === resetKey ? Math.min(at.page, pages) : 1; // the list can get shorter, or be another list
  const from = (page - 1) * size;
  const shown = items.slice(from, from + size);
  return [shown, { page, pages, from, count: shown.length, total: items.length, onPage: (n) => setAt({ page: n, key: resetKey }) }];
}
// Shown only when there is more than one page. Many pages: 1 … 4 5 6 … 12
export function Pager({ page, pages, from, count, total, onPage, label = 'Pages' }) {
  if (pages < 2) return null;
  const list = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => pages <= 7 || n === 1 || n === pages || Math.abs(n - page) <= 1);
  return (
    <nav className="w-pager" aria-label={label}>
      <span className="w-sub" aria-live="polite">{from + 1} to {from + count} of {total}</span>
      <div>
        <button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => onPage(page - 1)}><Icon n="back" s={18} /></button>
        {list.map((n, i) => [
          i && n - list[i - 1] > 1 ? <span key={`gap${n}`} className="w-pagegap">…</span> : null,
          <button key={n} type="button" aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>{n}</button>,
        ])}
        <button type="button" aria-label="Next page" disabled={page === pages} onClick={() => onPage(page + 1)}><Icon n="chev" s={18} /></button>
      </div>
    </nav>
  );
}

// ---------- Page ----------
// One page: browser-tab title, heading row, then the content in a centred column.
// `stick` (usually the filters) keeps the heading and itself in place while the rest scrolls below;
// on phones only `stick` stays, to leave room for the content. `stickTitle` keeps just the heading, on phones too.
export function Page({ title, tabTitle, sub, actions, back, children, narrow, bare, stick, stickTitle }) {
  const head = title ? (
    <div className="w-pagehead">
      <div className="w-grow"><h1>{title}</h1>{sub ? <p>{sub}</p> : null}</div>
      {actions ? <Row>{actions}</Row> : null}
    </div>
  ) : null;
  const backLink = back ? <A href={back.href} className="w-back" onClick={back.onClick}><Icon n="back" s={16} />{back.label}</A> : null;
  return (
    <div className="w-scroll">
      <Stack.Screen options={{ headerShown: false, title: `${tabTitle || title || SITE} · ${SITE}` }} />
      <main className={`w-page${narrow ? ' w-narrow' : ''}${bare ? ' w-bare' : ''}`}>
        {stick || stickTitle ? <div className={`w-stickhead${stickTitle ? ' w-sticktitle' : ''}`}>{backLink}{head}{stick}</div> : <>{backLink}{head}</>}
        {children}
      </main>
    </div>
  );
}

// ---------- Event card (Home, Discover) ----------
export function EventCard({ event, now }) {
  const start = toDate(event.startDate);
  const live = !!start && start.getTime() <= now;
  const fee = Number(event.fee) || 0;
  return (
    <A href={`/event/${event.id}`} className="w-evcard">
      <Poster event={event} height={160}>
        {start ? <span className="w-date"><b>{MONTHS[start.getMonth()]}</b><strong>{start.getDate()}</strong></span> : null}
        <span className="w-evtag">{live ? <Chip tone="red">Live now</Chip> : event.isFeatured ? <Chip icon="star">Featured</Chip> : null}</span>
      </Poster>
      <div className="w-evbody">
        <h3>{event.title}</h3>
        <Meta icon="clock">{live ? 'Happening now' : whenText(event.startDate)}</Meta>
        <Meta icon="pin">{event.location}</Meta>
        <Meta icon={event.orgId ? 'building' : 'globe'}>{event.orgName || 'Open event'}</Meta>
        <div className="w-evfoot">
          <span>{[categoryOf(event.category)?.label, event.activityPlan?.length ? plural(event.activityPlan.length, 'activity', 'activities') : event.type === 'Team' ? 'Team' : 'Solo'].filter(Boolean).join(', ')}</span>
          <strong className={fee > 0 ? '' : 'w-free'}>{fee > 0 ? `₹${fee}` : 'Free'}</strong>
        </div>
      </div>
    </A>
  );
}
