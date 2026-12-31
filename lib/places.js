// Place search + map helpers for event venues. Free, no API key, no billing.
//
// SEARCH (typing a place name) — "smart" search, because free map data does not know every
// local place under its full official name:
//   1. Sources: Photon (OpenStreetMap, made for search-as-you-type) + the phone's own address
//      finder (Google on Android, Apple on iOS); the keyboard's Search button also asks
//      Nominatim (OpenStreetMap's main search).
//   2. Relevance: results must contain the DISTINCTIVE words of what was typed (e.g. "DPG" in
//      "DPG Institute of Technology & Management") — places that only share common words like
//      "Institute", "Technology", "College" are dropped. Short forms count ("LPU" = Lovely
//      Professional University), and old/new city names match (Gurgaon = Gurugram …).
//   3. Fallback: if the full name finds nothing, search again with just the distinctive words
//      and show those as "Closest match" (e.g. "DPG Degree College, Sector 34, Gurugram").
//   4. Typed coordinates ("28.5450, 77.1926") and pasted Google Maps links (incl. short
//      maps.app.goo.gl share links) go straight to that point.
// ADDRESS of the point under the pin: Photon → the phone's address finder → Nominatim.
// MAP: Leaflet, embedded in the app (lib/vendor/leaflet.js — no CDN), drawn in a WebView.
//   Map images come from Esri World Street Map → OpenStreetMap → Esri Topographic, switching
//   automatically when one can't be reached; offline / crashed maps recover by themselves.
//
// An event's pinned venue is stored on the event as
//   geo: { lat: number, lng: number, address: string }
// next to the free-text `location` (e.g. "Main Auditorium, Block A").
import * as Location from 'expo-location';
import { Linking, Platform } from 'react-native';
import { LEAFLET_CSS, LEAFLET_JS } from './vendor/leaflet';

const PHOTON = 'https://photon.komoot.io';
const NOMINATIM = 'https://nominatim.openstreetmap.org';
// Nominatim asks apps to identify themselves (generic app name, no personal data).
// (Browsers send their own User-Agent and refuse a custom one.)
const NOMINATIM_HEADERS = Platform.OS === 'web' ? { 'Accept-Language': 'en' } : { 'User-Agent': 'HeckFest-EventApp/1.0 (event venue search)', 'Accept-Language': 'en' };

// Centre of India: used only when the phone's location is unknown.
export const DEFAULT_CENTER = { lat: 22.5937, lng: 78.9629, zoom: 5 };

const valid = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
const uniq = (arr) => arr.filter((v, i) => v && arr.indexOf(v) === i);
export const formatCoords = (lat, lng) => `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
export const hasGeo = (event) => valid(event?.geo?.lat, event?.geo?.lng);

// hay: every address part (for matching), not only the 4 shown.
const makePlace = (id, lat, lng, name, detail, hay = '') => ({
  id, lat, lng,
  name: name || 'Pinned location',
  detail: detail || '',
  address: uniq([name, detail]).join(', ') || formatCoords(lat, lng),
  hay: `${name || ''} ${detail || ''} ${hay}`,
});

// What is stored for a chosen place (events.geo, organizations.geo).
export const toGeo = (p) => ({ lat: p.lat, lng: p.lng, address: String(p.address || '').slice(0, 300) });

// Distance in metres.
export function metres(a, b) {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

const abortError = () => Object.assign(new Error('aborted'), { name: 'AbortError' });

// ---------- Matching what was typed ----------
// Words that many places share — they don't identify a place on their own.
const GENERIC = new Set(('the of and for in at a an to by on near opp opposite '
  + 'institute institution institutions technology technological management college colleges university '
  + 'school schools engineering science sciences academy centre center campus international public national '
  + 'group studies research education educational polytechnic ltd pvt private limited foundation trust society '
  + 'hall auditorium building block road marg street lane india govt government senior secondary higher '
  + 'degree professional global memorial new old main city sector phase').split(' '));
// Old / new / alternate names of Indian cities and states.
const ALIASES = {
  gurgaon: 'gurugram', bangalore: 'bengaluru', bombay: 'mumbai', calcutta: 'kolkata', madras: 'chennai',
  allahabad: 'prayagraj', pondicherry: 'puducherry', trivandrum: 'thiruvananthapuram', banaras: 'varanasi',
  benaras: 'varanasi', benares: 'varanasi', orissa: 'odisha', baroda: 'vadodara', mysore: 'mysuru',
  cochin: 'kochi', mangalore: 'mangaluru', belgaum: 'belagavi', calicut: 'kozhikode', simla: 'shimla',
  poona: 'pune', hubli: 'hubballi', vizag: 'visakhapatnam', noida: 'noida', ncr: 'delhi', newdelhi: 'delhi',
};
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9ऀ-ॿ]+/g, ' ').trim();
const words = (s) => norm(s).split(' ').filter(Boolean).map((w) => ALIASES[w] || w);
const keyWords = (q) => uniq(words(q).filter((w) => !GENERIC.has(w) && (w.length >= 2 || /\d/.test(w))));
const acronym = (s) => words(s).filter((w) => !['of', 'and', 'the', 'for', 'in', 'at', 'a', 'an'].includes(w)).map((w) => w[0]).join('');

// 0 = not this place · 1..2 = how well the name matches (2 = every typed word is in the name).
function matchScore(q, p) {
  const key = keyWords(q);
  const hayWords = words(p.hay);
  const nameWords = words(p.name);
  const nameAcr = acronym(p.name);
  const has = (list, w) => list.some((x) => x === w || (w.length >= 3 && x.startsWith(w)));
  const keyHit = (w) => has(hayWords, w) || (w.length >= 2 && nameAcr.startsWith(w) && w.length >= Math.min(3, nameAcr.length));
  if (key.length) {
    const hits = key.filter(keyHit);
    const inName = key.some((w) => has(nameWords, w) || nameAcr.startsWith(w));
    if (!inName || hits.length / key.length < 0.6) return 0;
  }
  const all = uniq(words(q).filter((w) => w.length >= 2 && !['of', 'and', 'the', 'for', 'in', 'at', 'an'].includes(w)));
  if (!all.length) return 1;
  // A short form ("IIT") also covers the words it stands for.
  const viaAcronym = all.filter((w) => !GENERIC.has(w) && w.length >= 2 && nameAcr.startsWith(w));
  const covered = all.filter((w) => has(nameWords, w) || has(hayWords, w) || viaAcronym.includes(w)
    || (viaAcronym.length && GENERIC.has(w) && viaAcronym.some((a) => a.includes(w[0]))));
  return 1 + covered.length / all.length;
}

// ---------- Registered organisations with a saved location ----------
// An organisation as a place to pin: its own name, then the saved address.
export function orgPlace(org, myOrgId = '') {
  const saved = String(org.geo.address || '');
  const detail = saved.toLowerCase().startsWith(org.name.toLowerCase()) ? saved.slice(org.name.length).replace(/^[\s,]+/, '') : saved;
  return { ...makePlace(`org-${org.id}`, org.geo.lat, org.geo.lng, org.name, detail), source: 'org', mine: !!myOrgId && org.id === myOrgId, org: { id: org.id, name: org.name } };
}

// Those whose name or short name ("DPGITM") matches what was typed, my own organisation first.
export function searchOrgs(text, orgs, myOrgId = '') {
  const q = norm(text);
  if (q.length < 2) return [];
  const special = keyWords(text).length > 0; // "college" alone would match every college
  return (orgs || [])
    .filter((o) => hasGeo(o) && o.name)
    .filter((o) => {
      const names = [o.name, o.shortName].filter(Boolean);
      if (names.some((n) => norm(n).startsWith(q))) return true;
      if (!special) return o.id === myOrgId && ` ${norm(o.name)}`.includes(` ${q}`);
      const all = names.join(' ');
      return matchScore(text, { name: all, hay: `${all} ${o.city || ''}` }) >= 1.5;
    })
    .map((o) => orgPlace(o, myOrgId))
    .sort((a, b) => Number(b.mine) - Number(a.mine))
    .slice(0, 5);
}

// Common endings of college short forms: "DPGITM" → "DPG", "XYZIET" → "XYZ".
const ACRONYM_ENDINGS = ['itm', 'imt', 'iet', 'cet', 'cem', 'ite', 'ims', 'it', 'im', 'ce', 'ec', 'u', 'c'];

// Other ways to ask, when the full name finds nothing: just the distinctive words, a short form
// without its common ending, then the first two words.
function queryVariants(q) {
  const key = keyWords(q);
  const raw = norm(q).split(' ').filter(Boolean);
  const stripped = key.map((w) => {
    if (w.length < 4 || w.length > 9 || /\d/.test(w)) return w;
    const end = ACRONYM_ENDINGS.find((e) => w.endsWith(e) && w.length - e.length >= 2);
    return end ? w.slice(0, -end.length) : w;
  });
  const out = [];
  [q, key.join(' '), stripped.join(' '), raw.slice(0, 2).join(' ')].forEach((v) => {
    const t = v.trim();
    if (t.length >= 2 && !out.some((x) => norm(x) === norm(t))) out.push(t);
  });
  return out;
}

// ---------- Photon ----------
function photonPlace(f, i) {
  const p = f.properties || {};
  const [lng, lat] = f.geometry?.coordinates || [];
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const name = p.name || street || p.city || p.state || '';
  const parts = uniq([street, p.locality, p.district, p.city, p.county, p.state, p.country]).filter((x) => x !== name);
  return makePlace(`p${p.osm_type || ''}${p.osm_id || i}`, lat, lng, name, parts.slice(0, 4).join(', '), parts.join(' '));
}

// When Photon is busy or unreachable, skip it for a minute (searches use Nominatim instead).
let photonDownUntil = 0;
const photonDown = () => Date.now() < photonDownUntil;

async function photonSearch(q, near, signal) {
  if (photonDown()) throw new Error('Photon unavailable');
  const params = new URLSearchParams({ q, limit: '10', lang: 'en' });
  if (near && valid(near.lat, near.lng)) {
    params.set('lat', String(near.lat));
    params.set('lon', String(near.lng));
  }
  let res;
  try {
    res = await withTimeout(fetch(`${PHOTON}/api/?${params}`, { signal }), 8000);
  } catch (e) {
    if (e?.name !== 'AbortError') photonDownUntil = Date.now() + 60000;
    throw e;
  }
  if (!res.ok) {
    if (res.status === 429 || res.status >= 500) photonDownUntil = Date.now() + 60000;
    throw new Error(`Photon ${res.status}`);
  }
  const json = await res.json();
  return (json.features || []).map(photonPlace).filter((p) => valid(p.lat, p.lng));
}

// ---------- Nominatim (only on an explicit search, never while typing — its usage policy) ----------
let lastNominatim = 0;
function nominatimPlace(r, i) {
  const lat = Number(r.lat);
  const lng = Number(r.lon);
  const parts = String(r.display_name || '').split(',').map((s) => s.trim()).filter(Boolean);
  const name = r.name || parts[0] || '';
  const rest = parts.filter((x) => x !== name);
  return makePlace(`n${r.osm_type || ''}${r.osm_id || i}`, lat, lng, name, rest.slice(0, 4).join(', '), rest.join(' '));
}

async function nominatimSearch(q, near, signal) {
  const wait = 1100 - (Date.now() - lastNominatim);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  if (signal?.aborted) throw abortError();
  lastNominatim = Date.now();
  const params = new URLSearchParams({ q, format: 'jsonv2', limit: '10', addressdetails: '0' });
  if (near && valid(near.lat, near.lng)) {
    // Prefer (not limit to) the area around the user.
    const d = 1.5;
    params.set('viewbox', `${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`);
  }
  const res = await fetch(`${NOMINATIM}/search?${params}`, { signal, headers: NOMINATIM_HEADERS });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const json = await res.json();
  return (Array.isArray(json) ? json : []).map(nominatimPlace).filter((p) => valid(p.lat, p.lng));
}

// ---------- The phone's own geocoder (Google on Android, Apple on iOS) ----------
function deviceAddress(a) {
  if (!a) return { name: '', detail: '', all: '' };
  const street = [a.streetNumber, a.street].filter(Boolean).join(' ');
  const name = a.name && !/^\d+$/.test(a.name) ? a.name : street || a.district || a.city || '';
  const parts = uniq([street, a.district, a.city, a.subregion, a.region, a.country]).filter((x) => x !== name);
  return { name, detail: parts.slice(0, 4).join(', '), all: [a.formattedAddress, ...parts].filter(Boolean).join(' ') };
}

// Results are labelled with what was typed (the phone's finder only returns a point).
async function deviceSearch(q) {
  if (Platform.OS === 'web') return [];
  const hits = await withTimeout(Location.geocodeAsync(q), 8000);
  const out = [];
  for (const [i, h] of (hits || []).slice(0, 2).entries()) {
    if (!valid(h.latitude, h.longitude)) continue;
    let detail = formatCoords(h.latitude, h.longitude);
    let all = '';
    try {
      const [a] = await withTimeout(Location.reverseGeocodeAsync({ latitude: h.latitude, longitude: h.longitude }), 5000);
      const d = deviceAddress(a);
      detail = uniq([d.name, d.detail]).join(', ') || detail;
      all = d.all;
    } catch {
      // keep the coordinates
    }
    const p = makePlace(`d${i}-${h.latitude.toFixed(5)},${h.longitude.toFixed(5)}`, h.latitude, h.longitude, q.slice(0, 80), detail, all);
    out.push({ ...p, source: 'phone' });
  }
  return out;
}

// ---------- Coordinates and Google Maps links ----------
function pointFromText(s) {
  const m = s.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/)
    || s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/) // exact place in Google Maps links
    || s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/)
    || s.match(/[?&](?:q|query|ll|destination|center)=(-?\d{1,2}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return valid(lat, lng) ? { lat, lng } : null;
}

function placeNameFromLink(url) {
  const m = url.match(/\/maps\/place\/([^/@?]+)/) || url.match(/[?&]q=([^&]+)/);
  if (!m) return '';
  const name = decodeURIComponent(m[1].replace(/\+/g, ' ')).split(',')[0].trim();
  return pointFromText(name) ? '' : name;
}

// "28.5450, 77.1926" · "28.5450 77.1926" · Google Maps links containing the coordinates.
export function parseCoordinates(text) {
  const s = String(text || '').trim();
  const pt = pointFromText(s);
  if (!pt) return null;
  const name = /^https?:/i.test(s) ? placeNameFromLink(s) : '';
  return makePlace(`c${pt.lat},${pt.lng}`, pt.lat, pt.lng, name || 'Coordinates', formatCoords(pt.lat, pt.lng));
}

const MAPS_LINK = /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)/i;

// A pasted Google Maps share link (short links are opened to find the real address).
async function placeFromMapsLink(text, signal) {
  const s = String(text || '').trim();
  if (!MAPS_LINK.test(s)) return null;
  const direct = parseCoordinates(s);
  if (direct) return direct;
  try {
    const res = await withTimeout(fetch(s, { signal, redirect: 'follow' }), 10000);
    const finalUrl = res.url || '';
    const fromUrl = parseCoordinates(finalUrl);
    if (fromUrl) return fromUrl;
    const body = await res.text();
    const pt = pointFromText(body.slice(0, 200000));
    if (pt) return makePlace(`c${pt.lat},${pt.lng}`, pt.lat, pt.lng, placeNameFromLink(finalUrl) || 'Google Maps place', formatCoords(pt.lat, pt.lng));
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
  }
  if (Platform.OS === 'web') {
    // Browsers may not open short Google links for us, only read the long ones.
    throw new Error('This short Google Maps link can’t be read on the website. Open it, then copy the long address from the browser’s address bar and paste that Google Maps link here.');
  }
  throw new Error('That Google Maps link could not be opened. In Google Maps, tap Share → Copy link, and paste it again.');
}

// ---------- Search ----------
// Each found place carries the text it was found with (`via`). Places found with the full text
// are scored against it; places found with a shorter variant are scored against that variant and
// marked "similar" (shown as "Closest match"). Best first: match quality, then places within
// ~60 km of the user, then each service's own importance order.
function rank(q, list, near) {
  const scored = [];
  list.forEach((p, order) => {
    let score;
    let similar = false;
    if (p.source === 'phone') score = 1.5;
    else if (p.via === q) {
      score = matchScore(q, p);
      similar = score > 0 && score < 1.75;
    } else {
      score = Math.min(matchScore(p.via, p), 1.6);
      similar = true;
    }
    if (score <= 0) return;
    if (scored.some((x) => metres(x, p) < 60 || (norm(x.name) === norm(p.name) && metres(x, p) < 400))) return;
    scored.push({ ...p, score, similar, order });
  });
  const far = (p) => (near && valid(near.lat, near.lng) && metres(near, p) > 60000 ? 1 : 0);
  return scored
    .sort((a, b) => (b.score - a.score) || (far(a) - far(b)) || (a.order - b.order))
    .map(({ order, ...p }) => p);
}

async function smartSearch(text, { near, signal, thorough }) {
  const q = String(text || '').trim();
  const link = await placeFromMapsLink(q, signal);
  if (link) return [link];
  const coords = parseCoordinates(q);
  if (coords) return [coords];
  if (q.length < 2) return [];

  // The phone's own finder runs alongside (it often knows local places that the map data doesn't).
  const phone = deviceSearch(q).catch(() => []);
  const found = [];
  let anyAnswer = false;
  let nominatimCalls = 0;
  const maxNominatim = thorough ? 3 : 2;
  const variants = queryVariants(q);
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    const tag = (list) => list.map((p) => ({ ...p, via: v }));
    // Nominatim first when searching thoroughly (its order follows how important a place is).
    const sources = [];
    const useNominatim = (thorough || photonDown()) && nominatimCalls < maxNominatim;
    if (useNominatim) { nominatimCalls++; sources.push(nominatimSearch(v, near, signal)); }
    if (!photonDown() || !useNominatim) sources.push(photonSearch(v, near, signal));
    let settled = await Promise.allSettled(sources);
    if (signal?.aborted) throw abortError();
    // Photon failed just now → ask Nominatim instead.
    if (settled.every((r) => r.status === 'rejected') && !useNominatim && nominatimCalls < maxNominatim) {
      nominatimCalls++;
      settled = await Promise.allSettled([nominatimSearch(v, near, signal)]);
      if (signal?.aborted) throw abortError();
    }
    settled.forEach((r) => {
      if (r.status === 'fulfilled') { anyAnswer = true; found.push(...tag(r.value)); }
    });
    // Stop once the full text matched well, or a shorter variant found something.
    const ranked = rank(q, found, near);
    if (ranked.some((p) => !p.similar) || (i > 0 && ranked.length)) break;
  }
  const phoneHits = await phone;
  if (signal?.aborted) throw abortError();
  const ranked = rank(q, [...found, ...phoneHits.map((p) => ({ ...p, via: q }))], near);
  if (!ranked.length && !anyAnswer && !phoneHits.length) throw new Error('Search is not available right now.');
  return ranked.slice(0, 10);
}

// Quick search while typing (no Nominatim). `near` ({ lat, lng }) ranks nearby places first.
export function searchPlaces(text, { near, signal } = {}) {
  return smartSearch(text, { near, signal, thorough: false });
}

// Thorough search (keyboard "Search" button): every service.
export function searchPlacesEverywhere(text, { near, signal } = {}) {
  return smartSearch(text, { near, signal, thorough: true });
}

// Kinds of map features that are not a "place" to hold an event at (roads, areas, borders).
const NOT_A_PLACE = new Set(['highway', 'place', 'boundary', 'landuse', 'natural', 'waterway', 'route', 'power']);
const AT_POINT = 35; // metres — a named place this close to the pin is "the place under the pin"
const insideExtent = (f, lat, lng) => {
  const [w, n, e, s] = f.properties?.extent || [];
  return [w, n, e, s].every(Number.isFinite) && lng >= Math.min(w, e) && lng <= Math.max(w, e) && lat >= Math.min(s, n) && lat <= Math.max(s, n);
};
const extentArea = (f) => {
  const [w, n, e, s] = f.properties?.extent || [];
  return [w, n, e, s].every(Number.isFinite) ? Math.abs(e - w) * Math.abs(n - s) : 0;
};
const CAMPUS = new Set(['university', 'college', 'school']);
// Map items too small to name a venue after.
const TRIVIAL = new Set(['drinking_water', 'bench', 'waste_basket', 'waste_disposal', 'recycling', 'toilets', 'atm',
  'vending_machine', 'post_box', 'telephone', 'fountain', 'shelter', 'bicycle_parking', 'parking', 'parking_entrance',
  'parking_space', 'motorcycle_parking', 'entrance', 'tree', 'street_lamp', 'bollard', 'gate', 'charging_station',
  'clock', 'water_point', 'hydrant', 'fire_hydrant', 'traffic_signals', 'crossing', 'bus_stop', 'barrier', 'manhole']);

// From Photon's features around a point → the named place AT the point (the smallest building /
// campus containing it, else a named place within a few metres), with the campus it is in.
// Falls back to the nearest feature (usually the street address).
export function placeAtPoint(features, lat, lng) {
  const list = (features || []).filter((f) => Array.isArray(f.geometry?.coordinates));
  if (!list.length) return null;
  const named = list
    .filter((f) => f.properties?.name && !NOT_A_PLACE.has(f.properties.osm_key) && !TRIVIAL.has(f.properties.osm_value))
    .map((f, i) => {
      const pl = photonPlace(f, i);
      const inside = insideExtent(f, lat, lng);
      return { f, pl, inside, area: extentArea(f), dist: inside ? 0 : metres({ lat, lng }, pl) };
    })
    .filter((c) => c.dist <= AT_POINT)
    .sort((a, b) => a.dist - b.dist || a.area - b.area);
  if (!named.length) return { ...photonPlace(list[0], 0), lat, lng };
  const best = named[0];
  // In a building inside a campus → mention the campus too ("Dogra Hall · IIT Delhi").
  const campus = named.find((c) => c !== best && c.inside && CAMPUS.has(c.f.properties.osm_value) && c.pl.name !== best.pl.name);
  const detail = uniq([campus?.pl.name, best.pl.detail]).join(', ');
  return { ...makePlace(best.pl.id, lat, lng, best.pl.name, detail, `${best.pl.hay} ${campus?.pl.hay || ''}`), lat, lng };
}

// Address of the point under the map's pin (never throws: falls back to the coordinates).
export async function reverseGeocode(lat, lng, { signal } = {}) {
  try {
    const res = await withTimeout(fetch(`${PHOTON}/reverse?lat=${lat}&lon=${lng}&lang=en&limit=10&radius=0.08`, { signal }), 8000);
    if (res.ok) {
      const p = placeAtPoint((await res.json()).features, lat, lng);
      if (p) return p;
    }
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
  }
  // Nominatim next: it knows place names (buildings, stations, schools). Max 1 request a second.
  try {
    const wait = 1100 - (Date.now() - lastNominatim);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (signal?.aborted) throw abortError();
    lastNominatim = Date.now();
    const res = await withTimeout(fetch(`${NOMINATIM}/reverse?lat=${lat}&lon=${lng}&format=jsonv2&zoom=18&addressdetails=1`, { signal, headers: NOMINATIM_HEADERS }), 8000);
    if (res.ok) {
      const r = await res.json();
      if (r && r.display_name) {
        const p = { ...nominatimPlace(r, 0), lat, lng };
        // Landed on a tiny map item (water cooler, bench, ATM …)? Name the building / campus / road instead.
        if (TRIVIAL.has(r.type) || TRIVIAL.has(r.category)) {
          const a = r.address || {};
          const name = a.university || a.college || a.school || a.hospital || a.building || a.club
            || a.leisure || a.office || a.road || a.neighbourhood || a.suburb || '';
          const detail = uniq([a.road, a.neighbourhood, a.suburb, a.city || a.town || a.village, a.state]).filter((x) => x !== name).slice(0, 4).join(', ');
          if (name) return makePlace(p.id, lat, lng, name, detail, p.hay);
        }
        return p;
      }
    }
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
  }
  // Last: the phone's own address finder (street address).
  if (Platform.OS !== 'web') {
    try {
      const [a] = await withTimeout(Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }), 6000);
      if (signal?.aborted) throw abortError();
      const d = deviceAddress(a);
      if (d.name || d.detail) return makePlace('rev-device', lat, lng, d.name, d.detail);
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
    }
  }
  return makePlace('rev-coords', lat, lng, 'Pinned location', formatCoords(lat, lng));
}

// ---------- Well-known place at a point (used for "Use my current location") ----------
// Kinds of places an event is usually held at. Photon ORs these filters.
const NOTABLE_TAGS = [
  'amenity:university', 'amenity:college', 'amenity:school', 'amenity:hospital',
  'amenity:community_centre', 'amenity:conference_centre', 'amenity:events_venue',
  'amenity:arts_centre', 'amenity:theatre', 'leisure:stadium', 'leisure:sports_centre',
  'tourism:hotel', 'tourism:museum',
];
// Small head start for bigger institutions over a department / building next to them (metres).
const NOTABLE_PENALTY = { university: 0, college: 40, school: 60 };
const NOTABLE_RADIUS = 250; // metres — a well-known place this close counts as "here"
const ORG_RADIUS = 450; // metres — a bit further for registered organisations
const SEARCH_RADIUS_KM = 1;

// Short forms of a name: "DPG Institute of Technology and Management" → dpgitm, ditm;
// "Indian Institute of Technology Delhi" → iitd, iit.
const STOP = ['of', 'and', 'the', 'for', 'in', 'at', 'a', 'an'];
function shortForms(s) {
  const w = words(s).filter((x) => !STOP.includes(x));
  if (w.length < 2) return [];
  const forms = [
    w.map((x) => x[0]).join(''),
    w.map((x, i) => (i === 0 && x.length <= 4 ? x : x[0])).join(''),
    w.map((x) => (x.length <= 3 ? x : x[0])).join(''),
  ];
  // Without a trailing place name ("… Delhi" → iit).
  forms.push(...forms.map((f) => f.slice(0, -1)));
  return uniq(forms.filter((f) => f.length >= 3));
}
// A word of one name that is a short form of the other name.
const shortFormMatch = (a, b) => {
  const forms = shortForms(b);
  return words(a).some((t) => t.length >= 3 && forms.includes(t));
};

// Does a registered organisation's name match a place's name? Full names or short forms
// ("DPGITM" ↔ "DPG Institute of Technology and Management"), in either direction.
export function orgMatchesPlace(orgName, place) {
  if (!orgName || !place?.name) return false;
  const placeLike = { name: place.name, hay: `${place.name} ${place.hay || ''}` };
  const orgLike = { name: orgName, hay: orgName };
  // Names made only of common words ("Government College") must match fully.
  const need = keyWords(orgName).length ? 1.6 : 1.99;
  return matchScore(orgName, placeLike) >= need
    || (keyWords(place.name).length > 0 && matchScore(place.name, orgLike) >= 1.6)
    || shortFormMatch(orgName, place.name) || shortFormMatch(place.name, orgName);
}

// → { ...place, source: 'org', org } when a REGISTERED organisation is at this point,
//   { ...place, source: 'notable' } for another well-known place (college, hospital, stadium …),
//   null when there is nothing notable nearby (then show the normal address).
// The place keeps the given coordinates (the pin stays where the phone is).
export async function notablePlaceAt(lat, lng, { orgs = [], signal } = {}) {
  let candidates = [];
  try {
    const params = new URLSearchParams({ lat: String(lat), lon: String(lng), radius: String(SEARCH_RADIUS_KM), limit: '20', lang: 'en' });
    NOTABLE_TAGS.forEach((t) => params.append('osm_tag', t));
    const res = await withTimeout(fetch(`${PHOTON}/reverse?${params}`, { signal }), 8000);
    if (res.ok) {
      candidates = ((await res.json()).features || [])
        .filter((f) => f.properties?.name)
        .map((f, i) => {
          const pl = photonPlace(f, i);
          // Inside the campus / building outline → distance 0, however big the campus is.
          const [w, n, e, s] = f.properties.extent || [];
          const inside = [w, n, e, s].every(Number.isFinite) && lng >= Math.min(w, e) && lng <= Math.max(w, e) && lat >= Math.min(s, n) && lat <= Math.max(s, n);
          return { ...pl, kind: f.properties.osm_value || '', dist: inside ? 0 : metres({ lat, lng }, pl) };
        })
        .filter((c) => valid(c.lat, c.lng) && c.dist <= ORG_RADIUS)
        .sort((a, b) => a.dist - b.dist);
    }
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
  }

  const named = (orgs || []).filter((o) => o?.name);
  if (named.length) {
    for (const c of candidates) {
      const org = named.find((o) => orgMatchesPlace(o.name, c));
      if (org) {
        return { ...makePlace(`org-${org.id}`, lat, lng, org.name, c.detail, c.hay), source: 'org', org: { id: org.id, name: org.name } };
      }
    }
  }
  candidates = candidates.filter((c) => c.dist <= NOTABLE_RADIUS);
  if (!candidates.length) return null;
  const best = [...candidates].sort((a, b) => (a.dist + (NOTABLE_PENALTY[a.kind] ?? 80)) - (b.dist + (NOTABLE_PENALTY[b.kind] ?? 80)))[0];
  return { ...makePlace(best.id, lat, lng, best.name, best.detail, best.hay), source: 'notable' };
}

// ---------- The phone's current location ----------
// → { status: 'ok', lat, lng, accuracy } | { status: 'denied' | 'off' | 'unavailable' }
// quick: answer fast from the last known position if there is one (used on open).
export async function getCurrentLocation({ ask = true } = {}) {
  if (Platform.OS === 'web') {
    if (!ask || typeof navigator === 'undefined' || !navigator.geolocation) return { status: 'unavailable' };
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => resolve({ status: 'ok', lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }),
        (e) => resolve(e?.code === 1 ? { status: 'denied', canAskAgain: false } : { status: 'unavailable' }),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
      );
    });
  }
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== 'granted' && ask && perm.canAskAgain !== false) perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return { status: 'denied', canAskAgain: perm.canAskAgain !== false };

    let on = await Location.hasServicesEnabledAsync();
    if (!on && Platform.OS === 'android' && ask) {
      // Shows Android's "Turn on location?" dialog.
      try { await Location.enableNetworkProviderAsync(); on = await Location.hasServicesEnabledAsync(); } catch { /* user said no */ }
    }
    if (!on) return { status: 'off' };

    try {
      const pos = await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 12000);
      return { status: 'ok', lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
    } catch {
      const last = await Location.getLastKnownPositionAsync();
      if (last?.coords) return { status: 'ok', lat: last.coords.latitude, lng: last.coords.longitude, accuracy: last.coords.accuracy };
      return { status: 'unavailable' };
    }
  } catch {
    return { status: 'unavailable' };
  }
}

// Fast first guess (no prompt, no waiting for GPS) so the map can start near the user.
export async function getLastKnownLocation() {
  if (Platform.OS === 'web') return null;
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== 'granted') return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 });
    return last?.coords ? { lat: last.coords.latitude, lng: last.coords.longitude, accuracy: last.coords.accuracy } : null;
  } catch {
    return null;
  }
}

// ---------- Opening other apps ----------
// Turn-by-turn directions in Google Maps (app if installed, else the browser).
export function openDirections(geo) {
  return Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${geo.lat},${geo.lng}`);
}

// Google Maps' own search, for places the free map data doesn't know.
export const googleMapsSearch = (text) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`;

// The pinned place in the phone's own maps app.
export function openInMaps(geo, label = '') {
  const name = encodeURIComponent(label || geo.address || 'Event venue');
  const url = Platform.select({
    ios: `http://maps.apple.com/?ll=${geo.lat},${geo.lng}&q=${name}`,
    android: `geo:${geo.lat},${geo.lng}?q=${geo.lat},${geo.lng}(${name})`,
    default: `https://www.openstreetmap.org/?mlat=${geo.lat}&mlon=${geo.lng}#map=17/${geo.lat}/${geo.lng}`,
  });
  return Linking.openURL(url).catch(() => openDirections(geo));
}

// ---------- The map page shown inside the WebView ----------
const PIN_SVG = '<svg width="36" height="48" viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg">'
  + '<path d="M12 1C5.9 1 1 5.9 1 12c0 8.4 11 19 11 19s11-10.6 11-19C23 5.9 18.1 1 12 1z" fill="#4F46E5" stroke="#fff" stroke-width="2"/>'
  + '<circle cx="12" cy="12" r="4.2" fill="#fff"/></svg>';

// Map image providers, tried in order (all free, no key).
const TILE_PROVIDERS = [
  { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', max: 17, attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors' },
  { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19, attribution: '&copy; OpenStreetMap contributors' },
  { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', max: 17, attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors' },
];

// mode 'picker':  draggable map with a fixed pin in the middle. Posts { type:'move', lat, lng, zoom }
//                 after every move. RN calls window.setView(lat, lng, zoom) and
//                 window.showMe(lat, lng, accuracy) (blue "you are here" dot).
// mode 'preview': fixed map with a pin on { lat, lng } (no touch).
// Both post: 'ready', 'tiles' (first map image shown), 'offline' (no provider reachable), 'online'.
export function mapHtml({ lat, lng, zoom = 16, mode = 'preview' }) {
  const picker = mode === 'picker';
  const la = valid(lat, lng) ? Number(lat) : DEFAULT_CENTER.lat;
  const ln = valid(lat, lng) ? Number(lng) : DEFAULT_CENTER.lng;
  const opts = picker
    ? '{ zoomControl: false, attributionControl: false, zoomSnap: 0.5, inertia: true }'
    : '{ zoomControl: false, attributionControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false }';
  return `<!DOCTYPE html><html><head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"/>
<style>${LEAFLET_CSS}</style>
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #E9EEF6; }
  .leaflet-container { background: #E9EEF6; font-family: -apple-system, Roboto, sans-serif; }
  /* Credits (Leaflet / Esri / OpenStreetMap…) are hidden from the map UI on request. */
  .leaflet-control-attribution, .leaflet-control-container .leaflet-bottom { display: none !important; }
  #pin { position: absolute; left: 50%; top: 50%; width: 36px; height: 48px; margin: -48px 0 0 -18px; z-index: 1000; pointer-events: none; transition: transform .15s; }
  #pin.up { transform: translateY(-10px); }
  #shadow { position: absolute; left: 50%; top: 50%; width: 12px; height: 5px; margin: -2px 0 0 -6px; border-radius: 50%; background: rgba(15,23,42,.35); z-index: 999; pointer-events: none; }
  .me { width: 16px; height: 16px; border-radius: 50%; background: #2563EB; border: 3px solid #fff; box-shadow: 0 0 0 2px rgba(37,99,235,.35), 0 1px 4px rgba(0,0,0,.3); box-sizing: border-box; }
</style></head><body>
<div id="map"></div>
${picker ? `<div id="shadow"></div><div id="pin">${PIN_SVG}</div>` : ''}
<script>${LEAFLET_JS}</script>
<script>
(function () {
  function post(m) { try { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(m)); } catch (e) {} }
  window.onerror = function (msg) { post({ type: 'jserror', message: String(msg) }); };
  if (!window.L) { post({ type: 'offline' }); return; }

  var map = L.map('map', ${opts}).setView([${la}, ${ln}], ${Number(zoom)});
  var providers = ${JSON.stringify(TILE_PROVIDERS)};
  var layer = null, index = 0, loaded = 0, failed = 0, anyLoaded = false, offline = false;

  function useProvider(i) {
    if (layer) map.removeLayer(layer);
    index = i; loaded = 0; failed = 0;
    var p = providers[i];
    layer = L.tileLayer(p.url, { maxZoom: 19, maxNativeZoom: p.max, attribution: p.attribution, crossOrigin: false, keepBuffer: 3, updateWhenIdle: false });
    layer.on('tileload', function () {
      loaded++;
      if (!anyLoaded) { anyLoaded = true; post({ type: 'tiles' }); }
      if (offline) { offline = false; post({ type: 'online' }); }
    });
    layer.on('tileerror', function (e) {
      failed++;
      // One retry for a single failed image (flaky network).
      var t = e.tile;
      if (t && !t.dataset.retried && loaded > 0) {
        t.dataset.retried = '1';
        setTimeout(function () { t.src = e.url + (e.url.indexOf('?') < 0 ? '?' : '&') + 'r=' + Date.now(); }, 1200);
        return;
      }
      if (loaded === 0 && failed >= 4) {
        if (index < providers.length - 1) useProvider(index + 1);
        else if (!offline) { offline = true; post({ type: 'offline' }); }
      }
    });
    layer.addTo(map);
  }
  useProvider(0);

  // Try again from the first provider (network back / Retry button).
  window.retryTiles = function () { offline = false; anyLoaded = false; useProvider(0); };
  window.addEventListener('online', function () { if (offline || loaded === 0) window.retryTiles(); });
  // The WebView can be laid out after the page starts: keep the map sized to it.
  window.addEventListener('resize', function () { map.invalidateSize(); });
  setTimeout(function () { map.invalidateSize(); }, 300);

  var me = null, meRing = null;
  window.showMe = function (la, ln, acc) {
    var ll = [la, ln];
    if (!me) {
      meRing = L.circle(ll, { radius: Math.max(acc || 0, 10), color: '#2563EB', weight: 1, fillColor: '#3B82F6', fillOpacity: 0.12, interactive: false }).addTo(map);
      me = L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }), interactive: false, keyboard: false }).addTo(map);
    } else {
      me.setLatLng(ll); meRing.setLatLng(ll); meRing.setRadius(Math.max(acc || 0, 10));
    }
  };
  ${picker ? `
  var pin = document.getElementById('pin');
  // Was this move made by the user's finger (drag / pinch / double-tap)? Moves made by the app
  // (going to a search result) or by a resize (keyboard closing) are not, and must not
  // replace the chosen place's name.
  var el = map.getContainer();
  var fingers = 0, lastTouch = 0, userMove = false;
  function touched() { lastTouch = Date.now(); }
  el.addEventListener('touchstart', function (e) { fingers = e.touches.length; touched(); }, { passive: true });
  el.addEventListener('touchmove', touched, { passive: true });
  el.addEventListener('touchend', function (e) { fingers = e.touches.length; touched(); }, { passive: true });
  el.addEventListener('touchcancel', function (e) { fingers = e.touches.length; }, { passive: true });
  el.addEventListener('mousedown', touched);
  el.addEventListener('wheel', touched, { passive: true });
  map.on('movestart', function () {
    userMove = fingers > 0 || Date.now() - lastTouch < 450;
    pin.className = 'up';
    post({ type: 'movestart', user: userMove });
  });
  map.on('moveend', function () {
    pin.className = '';
    var c = map.getCenter();
    post({ type: 'move', lat: c.lat, lng: c.lng, zoom: map.getZoom(), user: userMove });
    userMove = false;
  });
  window.setView = function (la, ln, z) {
    map.setView([la, ln], z || Math.max(map.getZoom(), 16), { animate: true });
  };
  ` : `
  L.marker([${la}, ${ln}], { icon: L.divIcon({ className: '', html: '${PIN_SVG}', iconSize: [36, 48], iconAnchor: [18, 48] }), interactive: false, keyboard: false }).addTo(map);
  `}
  post({ type: 'ready' });
})();
</script></body></html>`;
}

// WebView source: a base URL gives the map page a proper https origin (sent as the referrer,
// which the OpenStreetMap servers require).
export const mapSource = (html) => ({ html, baseUrl: 'https://heckfest.app/' });
