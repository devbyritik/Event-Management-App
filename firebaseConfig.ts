// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getStorage } from "firebase/storage";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDYuwUUO3vKjvtnLxDBKzeZz6ITMT91Fp8",
  authDomain: "hackcarnival.firebaseapp.com",
  projectId: "hackcarnival",
  storageBucket: "hackcarnival.firebasestorage.app",
  messagingSenderId: "657635882696",
  appId: "1:657635882696:web:010771147633abd16297fd",
  measurementId: "G-FZT6P7WC2C"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
// const analytics = getAnalytics(app);

// Initialize Cloud Firestore and get a reference to the service
const db = getFirestore(app);

// Initialize Firebase Authentication and get a reference to the service
const auth = getAuth(app);
const storage = getStorage(app);

// Export the instances to be used in other parts of the app
export { db, auth, storage };

// module.exports = { firebaseConfig };