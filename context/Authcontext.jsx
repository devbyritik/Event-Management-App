import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebaseConfig';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // --- Function to fetch the user's profile from Firestore ---
  const fetchUserData = async (firebaseUser) => {
    if (firebaseUser) {
      const docRef = doc(db, "users", firebaseUser.uid);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        setUser({ uid: firebaseUser.uid, ...docSnap.data() });
      } else {
        setUser(firebaseUser);
      }
    } else {
      setUser(null);
    }
  };

  // --- Effect to listen for authentication state changes ---
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      await fetchUserData(firebaseUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // --- The NEW function to manually refresh user data ---
  const refreshUserData = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (currentUser) {
      // Re-fetch the data from Firestore
      await fetchUserData(currentUser);
    }
  }, []);


  const value = {
    user,
    loading,
    refreshUserData, // <-- Now we provide the function to the rest of the app
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  return useContext(AuthContext);
};

