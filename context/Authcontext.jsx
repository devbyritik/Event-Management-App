import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { auth, db } from '../firebaseConfig';

const AuthContext = createContext();

// Builds the app's user object from the Firebase user + their Firestore profile.
const toUser = (firebaseUser, data) =>
  data ? { uid: firebaseUser.uid, ...data } : { uid: firebaseUser.uid, email: firebaseUser.email, role: 'user' };

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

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
        setUser(null);
        setLoading(false);
        return;
      }
      // Set a basic user IMMEDIATELY so the auth gate never sees "signed in but
      // user is null" while the Firestore profile is still loading (that race
      // used to bounce people back to the login screen on their first attempt).
      setUser((prev) => (prev?.uid === firebaseUser.uid ? prev : toUser(firebaseUser, null)));
      unsubscribeProfile = onSnapshot(
        doc(db, 'users', firebaseUser.uid),
        (snap) => {
          setUser(toUser(firebaseUser, snap.exists() ? snap.data() : null));
          setLoading(false);
        },
        (error) => {
          console.error('Profile listener error:', error);
          setUser(toUser(firebaseUser, null));
          setLoading(false);
        }
      );
    });

    return () => {
      unsubscribeAuth();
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

  return (
    <AuthContext.Provider value={{ user, loading, refreshUserData }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
