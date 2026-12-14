// lib/userSearch.js — find people by name or email (for starting a conversation).
//
// Firestore has no full-text search, so every profile stores:
//   nameLower       → "ritik kamwal"
//   searchPrefixes  → every prefix of every word of the name, lower-case:
//                     ["r","ri","rit","riti","ritik","k","ka","kam", …]
// Typing "kam" then finds "Ritik Kamwal" with ONE array-contains query (no index needed).
// Profiles get these fields at sign-up / account creation / name change, and on their next
// login (older accounts). Until then they are still found by a case-matched name query
// and by email.
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../firebaseConfig';

const MAX_WORD_PREFIX = 15;

export const nameSearchFields = (fullName) => {
  const nameLower = String(fullName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const prefixes = new Set();
  nameLower.split(' ').filter(Boolean).forEach((word) => {
    for (let i = 1; i <= Math.min(word.length, MAX_WORD_PREFIX); i += 1) prefixes.add(word.slice(0, i));
  });
  return { nameLower, searchPrefixes: [...prefixes].slice(0, 60) };
};

// Does the profile already have up-to-date search fields?
export const hasSearchFields = (profile) => {
  if (!profile?.fullName) return true;
  const { nameLower } = nameSearchFields(profile.fullName);
  return profile.nameLower === nameLower && Array.isArray(profile.searchPrefixes);
};

const titleCase = (s) => s.replace(/\b\w/g, (c) => c.toUpperCase());

// Search people. Returns up to `max` public profile summaries, best matches first.
export async function searchPeople(term, { excludeUid, max = 15 } = {}) {
  const t = String(term || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!t) return [];
  const words = t.split(' ');
  const col = collection(db, 'users');
  const firstWord = words[0].slice(0, MAX_WORD_PREFIX);

  const queries = [
    // 1. any word of the name starts with the first typed word
    query(col, where('searchPrefixes', 'array-contains', firstWord), limit(25)),
    // 2. older profiles without search fields: name starts with the text (Title Case)
    query(col, where('fullName', '>=', titleCase(t)), where('fullName', '<=', `${titleCase(t)}`), limit(10)),
  ];
  // 3. email
  if (t.length >= 3 && !t.includes(' ')) {
    queries.push(query(col, where('email', '>=', t), where('email', '<=', `${t}`), limit(10)));
  }

  const snaps = await Promise.all(queries.map((q) => getDocs(q).catch(() => null)));
  const byId = new Map();
  snaps.forEach((snap) => snap?.docs.forEach((d) => byId.set(d.id, { id: d.id, ...d.data() })));

  const score = (u) => {
    const name = (u.nameLower || String(u.fullName || '').toLowerCase());
    const email = String(u.email || '').toLowerCase();
    if (name === t) return 0;
    if (name.startsWith(t)) return 1;
    if (name.split(' ').some((w) => w.startsWith(t))) return 2;
    if (email.startsWith(t)) return 3;
    return 4;
  };

  return [...byId.values()]
    .filter((u) => u.id !== excludeUid)
    // every typed word must match the start of some word of the name, or the email
    .filter((u) => {
      const nameWords = (u.nameLower || String(u.fullName || '').toLowerCase()).split(' ');
      const email = String(u.email || '').toLowerCase();
      return words.every((w) => nameWords.some((nw) => nw.startsWith(w))) || email.startsWith(t);
    })
    .sort((a, b) => score(a) - score(b) || String(a.fullName || '').localeCompare(String(b.fullName || '')))
    .slice(0, max)
    .map(personSummary);
}

// What we keep about a person in search results, recents and conversations.
export const personSummary = (u) => ({
  uid: u.uid || u.id,
  name: u.fullName || u.name || 'User',
  role: u.role || 'user',
  orgName: u.orgName || '',
  department: u.department || '',
});
