// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getFirestore, initializeFirestore } from "firebase/firestore";
import { Platform } from "react-native";
import { getAuth } from "firebase/auth";
import { getStorage } from "firebase/storage";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
// Values come from .env (see .env.example). Expo only inlines EXPO_PUBLIC_* vars,
// and only when referenced as process.env.EXPO_PUBLIC_NAME (no destructuring).
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const missing = Object.entries(firebaseConfig)
  .filter(([key, value]) => !value && key !== 'measurementId')
  .map(([key]) => key);
if (missing.length) {
  throw new Error(`Missing Firebase config in .env: ${missing.join(', ')}. Copy .env.example to .env and fill it in.`);
}

// Initialize Firebase
const app = initializeApp(firebaseConfig);
// const analytics = getAnalytics(app);

// Initialize Cloud Firestore and get a reference to the service.
// On Android / iOS, React Native's networking can't read a streamed HTTP response while it is
// still open, so Firestore's default real-time channel delivers changes late (often only after
// the app restarts). Long-polling mode keeps a request open that the server answers the moment
// something changes — real push updates for onSnapshot, no timers in the app.
// (initializeFirestore can only run once; on a fast-refresh reload reuse the instance.)
let db;
try {
  db = Platform.OS === 'web'
    ? getFirestore(app)
    : initializeFirestore(app, { experimentalForceLongPolling: true });
} catch {
  db = getFirestore(app);
}

// Initialize Firebase Authentication and get a reference to the service
const auth = getAuth(app);
const storage = getStorage(app);

// Export the instances to be used in other parts of the app
export { db, auth, storage, firebaseConfig };

// module.exports = { firebaseConfig };