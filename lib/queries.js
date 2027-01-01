// lib/queries.js — "Report a problem": queries people send to the System Admins.
//
//   userQueries/{id}            the query, its status and the messages.
//                               Read by the person who sent it and by System Admins, nobody else.
//   userQueries/{id}/shots/{n}  its screenshots (small JPEGs kept in Firestore, so the same rules
//                               protect them), n = 0 to 2
//   queryNotes/{id}             the System Admins' own priority and note: the sender can't read it
//   queryState/{uid}            when this person last sent one (the rules refuse a flood)
import Constants from 'expo-constants';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { isOpen, LIMITS } from '../constants/queryTopics';
import { toDate } from '../constants/rewards';
import { isSysAdmin, normalizeRole } from '../constants/roles';
import { auth, db } from '../firebaseConfig';

const COL = 'userQueries';
const NOTES = 'queryNotes';
const GAP_MS = 30 * 1000; // must match firestore.rules
const MAX_SHOT = 700000; // characters of one saved screenshot (a Firestore document holds 1 MB)

const rowOf = (d) => ({ id: d.id, ...d.data() });
const time = (v) => toDate(v)?.getTime() || Date.now(); // just sent: the server's time isn't here yet
const newest = (a, b) => time(b.createdAt) - time(a.createdAt);
const failed = (what) => (e) => { if (auth.currentUser) console.warn(`${what}:`, e?.code || e?.message); };

// ---------- reading ----------
export function useMyQueries(uid) {
  const [state, setState] = useState({ uid: null, items: [], error: '' });
  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(query(collection(db, COL), where('uid', '==', uid)),
      (snap) => setState({ uid, items: snap.docs.map(rowOf).sort(newest), error: '' }),
      (e) => { failed('My queries')(e); setState({ uid, items: [], error: queryErrorText(e) }); });
  }, [uid]);
  const loaded = !!uid && state.uid === uid;
  return { items: loaded ? state.items : [], loaded, error: loaded ? state.error : '' };
}

// The number on the menu: new queries for a System Admin, unread answers for everyone else.
export function useQueryCount(user) {
  const uid = user?.uid || '';
  const sys = isSysAdmin(user?.role);
  const key = uid ? `${uid}:${sys}` : '';
  const [state, setState] = useState({ key: '', n: 0 });
  useEffect(() => {
    if (!key) return undefined;
    const q = sys ? query(collection(db, COL), where('status', '==', 'new'), limit(100)) : query(collection(db, COL), where('uid', '==', uid));
    return onSnapshot(q, (snap) => setState({ key, n: sys ? snap.size : snap.docs.filter((d) => d.data().userUnread).length }), failed('Query count'));
  }, [key, uid, sys]);
  return state.key === key ? state.n : 0;
}

// Everything for the System Admin: the latest `size`, plus every open one however old,
// with the admins' priority added.
export function useAllQueries(active, size) {
  const [latest, setLatest] = useState(null);
  const [open, setOpen] = useState([]);
  const [notes, setNotes] = useState({});
  const [error, setError] = useState('');
  useEffect(() => {
    if (!active) return undefined;
    const col = collection(db, COL);
    return onSnapshot(query(col, orderBy('createdAt', 'desc'), limit(size)),
      (s) => { setLatest({ rows: s.docs.map(rowOf), full: s.size === size }); setError(''); },
      (e) => { failed('Queries')(e); setLatest({ rows: [], full: false }); setError(queryErrorText(e)); });
  }, [active, size]);
  useEffect(() => {
    if (!active) return undefined;
    const a = onSnapshot(query(collection(db, COL), where('status', 'in', ['new', 'progress'])), (s) => setOpen(s.docs.map(rowOf)), failed('Open queries'));
    const b = onSnapshot(collection(db, NOTES), (s) => setNotes(Object.fromEntries(s.docs.map((d) => [d.id, d.data()]))), failed('Query notes'));
    return () => { a(); b(); };
  }, [active]);
  const items = useMemo(() => {
    const byId = new Map([...open, ...(latest?.rows || [])].map((q) => [q.id, q]));
    return [...byId.values()].map((q) => ({ ...q, priority: notes[q.id]?.priority || 'normal' })).sort(newest);
  }, [latest, open, notes]);
  return { items, loading: active && !latest, error, hasMore: !!latest?.full };
}

export function useQueryItem(id, sys) {
  const [state, setState] = useState({ id: '', item: null, note: null, shots: null });
  useEffect(() => {
    if (!id) return undefined;
    const put = (patch) => setState((s) => ({ ...(s.id === id ? s : { item: null, note: null, shots: null, loaded: false }), id, ...patch }));
    const unsubs = [onSnapshot(doc(db, COL, id), (d) => put({ item: d.exists() ? rowOf(d) : null, loaded: true }), (e) => { failed('Query')(e); put({ item: null, loaded: true }); })];
    if (sys) unsubs.push(onSnapshot(doc(db, NOTES, id), (d) => put({ note: d.exists() ? d.data() : {} }), failed('Query note')));
    return () => unsubs.forEach((u) => u());
  }, [id, sys]);

  const has = state.id === id && state.item ? state.item.shots || 0 : 0;
  useEffect(() => {
    if (!has) return undefined;
    let live = true;
    getDocs(collection(db, COL, id, 'shots'))
      .then((s) => { if (live) setState((x) => (x.id === id ? { ...x, shots: s.docs.map((d) => d.data().image) } : x)); })
      .catch((e) => { failed('Screenshots')(e); if (live) setState((x) => (x.id === id ? { ...x, shots: [] } : x)); });
    return () => { live = false; };
  }, [id, has]);

  const mine = state.id === id;
  return { item: mine ? state.item : null, note: mine ? state.note : null, shots: mine ? state.shots : null, loading: !mine || !state.loaded };
}

// ---------- screenshots ----------
// Chosen from the gallery and made small enough to save. Returns data: addresses.
export async function pickScreenshots(room) {
  if (room < 1) return [];
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, allowsMultipleSelection: true, selectionLimit: room, quality: 1 });
  if (res.canceled) return [];
  const out = [];
  for (const a of (res.assets || []).slice(0, room)) {
    let image = '';
    // The third value: small enough to stop there. Text in the picture must stay readable.
    for (const [side, compress, enough] of [[1600, 0.7, 300000], [1600, 0.6, MAX_SHOT], [1280, 0.55, MAX_SHOT], [960, 0.45, MAX_SHOT]]) {
      const big = Math.max(a.width || 0, a.height || 0) > side;
      const r = await ImageManipulator.manipulateAsync(a.uri, big ? [{ resize: a.width >= a.height ? { width: side } : { height: side } }] : [], { compress, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      image = `data:image/jpeg;base64,${String(r.base64 || '').replace(/^data:[^,]*,/, '')}`;
      if (image.length <= enough) break;
    }
    if (image.length < 200 || image.length > MAX_SHOT) throw Object.assign(new Error('Too big'), { code: 'query/picture' });
    out.push(image);
  }
  return out;
}

// ---------- sending ----------
// "Chrome 140 on Windows" / "Android 15": what the admin needs to find a problem.
function deviceText() {
  if (Platform.OS !== 'web') return `${Platform.OS === 'ios' ? 'iPhone, iOS' : `${Platform.constants?.Brand || ''} ${Platform.constants?.Model || ''}, Android`.trim()} ${Platform.OS === 'ios' ? Platform.Version : Platform.constants?.Release || Platform.Version}`.slice(0, 120);
  const ua = navigator.userAgent;
  const b = [['Edge', /Edg\w*\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Samsung Internet', /SamsungBrowser\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+).*Safari/]].find(([, re]) => re.test(ua));
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return `${b ? `${b[0]} ${ua.match(b[1])[1]}` : 'Browser'}${os ? ` on ${os}` : ''}, ${window.innerWidth}×${window.innerHeight}`.slice(0, 120);
}

const clean = (s) => String(s || '').trim();

export async function sendQuery(user, { category, sub, text, event, shots = [] }, mine) {
  if (mine.filter(isOpen).length >= LIMITS.open) throw Object.assign(new Error('Too many open'), { code: 'query/limit' });
  const ref = doc(collection(db, COL));
  const state = doc(db, 'queryState', user.uid);
  // A transaction needs the server, so this fails (instead of waiting for ever) without internet.
  await runTransaction(db, async (tx) => {
    const last = (await tx.get(state)).data()?.lastAt;
    if (last && Date.now() - toDate(last).getTime() < GAP_MS && Date.now() >= toDate(last).getTime()) throw Object.assign(new Error('Too fast'), { code: 'query/fast' });
    tx.set(state, { lastAt: serverTimestamp() });
    tx.set(ref, {
      uid: user.uid, name: user.fullName || '', email: user.email || '', role: normalizeRole(user.role),
      orgId: user.orgId || '', orgName: user.orgName || '', department: user.department || '',
      category, sub, text: clean(text).slice(0, LIMITS.text),
      eventId: event?.id || '', eventTitle: clean(event?.title).slice(0, 120),
      shots: shots.length, platform: Platform.OS === 'web' ? 'website' : 'app', device: deviceText(), appVersion: String(Constants.expoConfig?.version || ''),
      status: 'new', messages: [], userUnread: false, reopened: 0, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    shots.forEach((image, i) => tx.set(doc(db, COL, ref.id, 'shots', String(i)), { image }));
  });
  return ref.id;
}

export const markAnswerRead = (id) => updateDoc(doc(db, COL, id), { userUnread: false }).catch(failed('Mark as read'));

// Adds a message to the newest version of the query (someone else may have just written too).
const write = (id, change) => runTransaction(db, async (tx) => {
  const ref = doc(db, COL, id);
  const q = (await tx.get(ref)).data();
  if (!q) throw Object.assign(new Error('Gone'), { code: 'query/gone' });
  tx.update(ref, { ...change(q), updatedAt: serverTimestamp() });
});
const message = (from, text) => ({ from, text: clean(text).slice(0, LIMITS.message), at: Timestamp.now() });

// The sender answers, or reopens a finished query.
export const writeAgain = (id, text) => write(id, (q) => ({
  messages: [...(q.messages || []), message('user', text)], userUnread: false,
  ...(isOpen(q) ? null : { status: 'new', reopened: (q.reopened || 0) + 1 }),
}));

// A System Admin answers and / or changes the status.
export const answerQuery = (id, { text, status }) => write(id, (q) => ({
  status: status || (q.status === 'new' ? 'progress' : q.status), userUnread: true,
  ...(clean(text) ? { messages: [...(q.messages || []), message('admin', text)] } : null),
}));

export const saveQueryNote = (id, { priority, note }) => setDoc(doc(db, NOTES, id), { priority: priority || 'normal', note: clean(note).slice(0, LIMITS.note), updatedAt: serverTimestamp() });

export async function deleteQuery(q, sys) {
  const batch = writeBatch(db);
  for (let i = 0; i < (q.shots || 0); i++) batch.delete(doc(db, COL, q.id, 'shots', String(i)));
  batch.delete(doc(db, COL, q.id));
  await batch.commit();
  if (sys) await deleteDoc(doc(db, NOTES, q.id)).catch(failed('Delete note'));
}

export const queryErrorText = (e) => {
  const code = String(e?.code || '');
  if (code === 'query/limit') return `You already have ${LIMITS.open} open queries. Please wait for an answer, or add to one of them.`;
  if (code === 'query/fast') return 'You just sent a query. Please wait half a minute before sending another.';
  if (code === 'query/gone') return 'This query was deleted.';
  if (code === 'query/picture') return 'This picture can’t be added. Choose a smaller JPG or PNG.';
  if (code.endsWith('permission-denied')) return 'Not allowed. If this is a new feature for your app, the updated firestore.rules must be published in Firebase console first.';
  return 'Please check your connection and try again.';
};
