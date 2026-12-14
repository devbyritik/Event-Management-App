import { onAuthStateChanged, sendEmailVerification, signOut } from 'firebase/auth';
import { doc, getDoc, onSnapshot, updateDoc } from 'firebase/firestore';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { auth, db } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';
import { backfillEmailIndex, registerEmail } from '../lib/emailIndex';
import { hasSearchFields, nameSearchFields } from '../lib/userSearch';

// Firebase revokes every existing session when the password is reset or changed elsewhere
// (or the account is disabled / deleted). The cached session keeps working on this phone
// until its token is refreshed, so refresh it now and sign out if it was revoked — the user
// must then log in with the NEW password.
const REVOKED = ['auth/user-token-expired', 'auth/invalid-user-token', 'auth/user-disabled', 'auth/user-not-found'];
let checking = false;
async function verifySession() {
  const current = auth.currentUser;
  if (!current || checking) return;
  checking = true;
  try {
    await current.getIdToken(true);
  } catch (e) {
    if (REVOKED.includes(e?.code)) {
      await signOut(auth).catch(() => {});
      appAlert(
        'Please log in again',
        e.code === 'auth/user-disabled'
          ? 'This account has been disabled. Please contact your organisation admin.'
          : 'Your password was changed, so you have been signed out on this device. Log in with your new password.',
        [{ text: 'OK' }],
        { type: 'info' }
      );
    } // network errors etc.: keep the session, try again next time
  } finally {
    checking = false;
  }
}

const indexed = new Set();   // emails registered this session
let backfilled = false;      // System Admin backfill done this session
const searchFixed = new Set(); // profiles given people-search fields this session

const AuthContext = createContext();

// Builds the app's user object from the Firebase user + their Firestore profile.
const toUser = (firebaseUser, data) =>
  data ? { uid: firebaseUser.uid, ...data } : { uid: firebaseUser.uid, email: firebaseUser.email, role: 'user' };

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // Has the signed-in account clicked the link in its verification email?
  const [emailVerified, setEmailVerified] = useState(false);
  // uid of the account created by sign-up on this device in this session. Only that account
  // is asked to verify its email; logging in never asks (development phase: many test
  // accounts use made-up emails).
  const [signupUid, setSignupUid] = useState(null);

  // Listen to auth state, and while signed in keep a LIVE listener on the
  // user's profile — so when an admin changes someone's role or department,
  // the change shows up in the app immediately.
  useEffect(() => {
    let unsubscribeProfile = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }
      if (!firebaseUser) {
        setSignupUid(null);
        setUser(null);
        setLoading(false);
        return;
      }
      // Set a basic user IMMEDIATELY so the auth gate never sees "signed in but
      // user is null" while the Firestore profile is still loading (that race
      // used to bounce people back to the login screen on their first attempt).
      setUser((prev) => (prev?.uid === firebaseUser.uid ? prev : toUser(firebaseUser, null)));
      setEmailVerified(!!firebaseUser.emailVerified);
      verifySession();
      // Let "Forgot password?" find accounts with a real email (best effort).
      if (firebaseUser.email && !indexed.has(firebaseUser.email)) {
        indexed.add(firebaseUser.email);
        registerEmail(firebaseUser.email).catch((e) => console.warn('Email index write failed:', e?.code || e?.message));
      }
      unsubscribeProfile = onSnapshot(
        doc(db, 'users', firebaseUser.uid),
        (snap) => {
          const data = snap.exists() ? snap.data() : null;
          setUser(toUser(firebaseUser, data));
          // Older profiles: add the fields people-search uses (see lib/userSearch.js).
          if (data?.fullName && !hasSearchFields(data) && !searchFixed.has(firebaseUser.uid)) {
            searchFixed.add(firebaseUser.uid);
            updateDoc(doc(db, 'users', firebaseUser.uid), nameSearchFields(data.fullName))
              .catch((e) => console.warn('Search fields update failed:', e?.code));
          }
          setLoading(false);
          if (!backfilled && ['sysadmin', 'admin'].includes(data?.role)) {
            backfilled = true;
            backfillEmailIndex().catch((e) => console.warn('Email index backfill failed:', e?.code || e?.message));
          }
        },
        (error) => {
          console.error('Profile listener error:', error);
          setUser(toUser(firebaseUser, null));
          setLoading(false);
        }
      );
    });

    // Coming back to the app: check the session is still valid (password reset elsewhere).
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      verifySession();
      // They may have just clicked the verification link in their mail app.
      const current = auth.currentUser;
      if (current && !current.emailVerified) {
        current.reload().then(() => setEmailVerified(!!auth.currentUser?.emailVerified)).catch(() => {});
      }
    });

    return () => {
      unsubscribeAuth();
      appStateSub.remove();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, []);

  // Manual refresh (still used after sign-up / profile edits).
  const refreshUserData = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    const snap = await getDoc(doc(db, 'users', currentUser.uid));
    setUser(toUser(currentUser, snap.exists() ? snap.data() : null));
  }, []);

  // Reload the account from Firebase and report whether the email is now verified.
  const recheckEmailVerified = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return false;
    await current.reload();
    const ok = !!auth.currentUser?.emailVerified;
    if (ok) await auth.currentUser.getIdToken(true).catch(() => {}); // token now carries email_verified
    setEmailVerified(ok);
    return ok;
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }, []);

  // Called by the sign-up screen right after creating the account.
  const startSignupVerification = useCallback((uid) => setSignupUid(uid), []);

  // Only a fresh sign-up must verify its email before entering the app. Logging in skips it.
  // (To require it on every login later, use: !!user?.requiresEmailVerification && !emailVerified)
  const needsEmailVerification = !!user && signupUid === user.uid && !emailVerified;

  return (
    <AuthContext.Provider value={{ user, loading, refreshUserData, emailVerified, needsEmailVerification, recheckEmailVerified, resendVerificationEmail, startSignupVerification }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
