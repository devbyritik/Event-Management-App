// A table as a printable PDF (A4, sideways). Phones: made by the system and opened in the share
// sheet. Website: drawn by the browser and downloaded (see lib/webFiles.js).
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const esc = (v) => String(v ?? '')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Roboto, "Segoe UI", "Noto Sans", "Noto Sans Devanagari", Arial, sans-serif; color: #1F1A3D; font-size: 10.5px; line-height: 1.4; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h1 { font-size: 18px; line-height: 1.25; overflow-wrap: anywhere; } .sub { color: #5B5678; font-size: 11.5px; margin: 2px 0 10px; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th { background: #4F46E5; color: #fff; text-align: left; font-size: 10.5px; } th, td { padding: 6px 7px; vertical-align: top; overflow-wrap: anywhere; }
td { border-bottom: 1px solid #DCD5EF; } tr { page-break-inside: avoid; break-inside: avoid; } .b { font-weight: 700; } .done { color: #047857; font-weight: 700; } .wait { color: #B45309; font-weight: 700; }`;

// columns: [{ key, label, width (share of the page), bold }]. A cell is text, or { text, tone: 'done' | 'wait' }.
const colsOf = (columns) => {
  const total = columns.reduce((n, c) => n + c.width, 0);
  return `<colgroup>${columns.map((c) => `<col style="width:${((c.width / total) * 100).toFixed(2)}%"/>`).join('')}</colgroup>`;
};
const headOf = (columns) => `<tr>${columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr>`;
const rowOf = (columns, row) => `<tr>${columns.map((c) => {
  const v = row[c.key];
  const cell = v && typeof v === 'object' ? v : { text: v };
  return `<td class="${cell.tone || (c.bold ? 'b' : '')}">${esc(cell.text).replace(/\n/g, '<br/>')}</td>`;
}).join('')}</tr>`;
const titleOf = ({ title, subtitle }) => `<h1>${esc(title)}</h1><div class="sub">${esc(subtitle)}</div>`;

// Phones: the system cuts the pages. The heading row and the blank first / last rows repeat on
// every page, which also gives each page its top and bottom margin.
export function listHtml({ title, subtitle, columns, rows }) {
  const gap = `<tr><td colspan="${columns.length}" style="height:26px;border:0;padding:0"></td></tr>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>@page { size: A4 landscape; margin: 0; } ${CSS}
body { padding: 0 30px; } thead { display: table-header-group; } tfoot { display: table-footer-group; }
</style></head><body><div style="padding-top:26px">${titleOf({ title, subtitle })}</div>
<table style="margin-top:-26px">${colsOf(columns)}<thead>${gap}${headOf(columns)}</thead><tfoot>${gap}</tfoot><tbody>${rows.map((r) => rowOf(columns, r)).join('')}</tbody></table></body></html>`;
}

// Website: measure the rows once, then fill page after page.
const PAGE = { w: 1122, h: 793, pad: 34 }; // A4 sideways at 96 dpi
async function webPages({ title, subtitle, columns, rows }) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-9999px;top:0;width:${PAGE.w}px;height:${PAGE.h}px;border:0;visibility:hidden`;
  const body = (html) => `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${CSS}</style></head><body style="padding:0 ${PAGE.pad}px">${html}</body></html>`;
  try {
    await new Promise((resolve) => {
      frame.onload = resolve;
      frame.srcdoc = body(`<div id="t">${titleOf({ title, subtitle })}</div><table>${colsOf(columns)}<thead>${headOf(columns)}</thead><tbody>${rows.map((r) => rowOf(columns, r)).join('')}</tbody></table>`);
      document.body.appendChild(frame);
    });
    const page = frame.contentDocument;
    const tall = (el) => el.getBoundingClientRect().height;
    const top = tall(page.getElementById('t')) + 12;
    const head = tall(page.querySelector('thead tr'));
    const heights = [...page.querySelectorAll('tbody tr')].map(tall);
    const space = PAGE.h - PAGE.pad * 2 - 22 - head; // 22: the page number
    const pages = [[]];
    let used = top;
    heights.forEach((h, i) => {
      if (used + h > space && pages[pages.length - 1].length) { pages.push([]); used = 0; }
      pages[pages.length - 1].push(rows[i]);
      used += h;
    });
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${CSS}
.page { position: relative; width: ${PAGE.w}px; height: ${PAGE.h}px; padding: ${PAGE.pad}px; overflow: hidden; background: #fff; } .no { position: absolute; right: ${PAGE.pad}px; bottom: 16px; color: #6B6785; font-size: 10px; }
</style></head><body>${pages.map((list, i) => `<div class="page">${i ? '' : titleOf({ title, subtitle })}<table>${colsOf(columns)}<thead>${headOf(columns)}</thead><tbody>${list.map((r) => rowOf(columns, r)).join('')}</tbody></table><div class="no">Page ${i + 1} of ${pages.length}</div></div>`).join('')}</body></html>`;
  } finally {
    frame.remove();
  }
}

export async function exportListPdf({ fileName, ...all }) {
  // A column nobody has anything in only takes room.
  const list = { ...all, columns: all.columns.filter((c) => all.rows.some((r) => r[c.key])) };
  const name = `${fileName}.pdf`;
  if (Platform.OS === 'web') {
    const { htmlToPdf, saveBlob } = require('./webFiles');
    saveBlob(await htmlToPdf(await webPages(list), { widthMm: 297, heightMm: 210, select: '.page', scale: 2 }), name);
    return;
  }
  const { uri, base64 } = await Print.printToFileAsync({ html: listHtml(list), width: 842, height: 595, base64: true });
  if (!(await Sharing.isAvailableAsync())) throw new Error('sharing-unavailable');
  // A copy in the app's own cache folder: the share sheet may not read the file where printing leaves it.
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(base64, { encoding: 'base64' });
  try { new File(uri).delete(); } catch { /* temporary print file: fine to leave */ }
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `Export ${name}` });
}
