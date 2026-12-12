// lib/emailIndex.js — "does an account exist for this email?" without exposing profiles.
//
// Before login nobody can read the users collection, so "Forgot password?" can't look a
// user up there. Instead every account with a REAL email inbox has an entry
//   emailIndex/{lower-case email} = { updatedAt }
// that contains nothing else (no name, phone or uid). Anyone may check whether one exists
// (get only, no listing); only the account itself or an admin can create it.
//
// Entries are written when an admin creates an account, and every time a user signs in
// (so accounts created before this feature, e.g. in the Firebase console, register
// themselves on their next login). A System Admin's session also fills in any missing ones.
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebaseConfig';

const FAKE_DOMAIN = '@techfest.app'; // Institute-ID logins: no real inbox

export const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

export const isValidEmail = (email) => /^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/.test(normalizeEmail(email));

// A real, reachable inbox (not the made-up address behind an Institute ID).
export const isRealInbox = (email) => isValidEmail(email) && !normalizeEmail(email).endsWith(FAKE_DOMAIN);

const ref = (email) => doc(db, 'emailIndex', normalizeEmail(email));

export async function emailHasAccount(email) {
  const snap = await getDoc(ref(email));
  return snap.exists();
}

export async function registerEmail(email) {
  if (!isRealInbox(email)) return;
  await setDoc(ref(email), { updatedAt: serverTimestamp() });
}

// System Admin only: make sure every existing account with a real email is indexed.
export async function backfillEmailIndex() {
  const snap = await getDocs(collection(db, 'users'));
  const emails = [...new Set(snap.docs.map((d) => normalizeEmail(d.data().email)).filter(isRealInbox))];
  await Promise.all(emails.map(async (e) => {
    try {
      if (!(await getDoc(ref(e))).exists()) await registerEmail(e);
    } catch (err) {
      console.warn('Email index backfill failed for one account:', err?.code || err?.message);
    }
  }));
}

// Common misspellings of popular email domains → suggestion.
const DOMAIN_FIXES = {
  'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com',
  'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com', 'gmail.in': 'gmail.com', 'yahoo.con': 'yahoo.com', 'yaho.com': 'yahoo.com',
  'hotmail.con': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'outlook.con': 'outlook.com', 'outlok.com': 'outlook.com',
};

// Validation message for a new account's login email, or null when it looks like a real inbox.
// (Whether the inbox really exists is proven by the verification email sent after sign-up.)
export const emailProblem = (email) => {
  const e = normalizeEmail(email);
  if (!e) return 'Enter your email address';
  if (!e.includes('@')) return 'Enter a real email address, e.g. name@gmail.com (an Institute ID is not accepted)';
  if (!isValidEmail(e)) return 'Enter a valid email address, e.g. name@gmail.com';
  if (e.endsWith(FAKE_DOMAIN)) return 'Enter a real email inbox that you can open';
  const domain = e.split('@')[1];
  if (DOMAIN_FIXES[domain]) return `Did you mean ${e.split('@')[0]}@${DOMAIN_FIXES[domain]}?`;
  return null;
};
