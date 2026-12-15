// Konfigurasi Firebase Web App JEAN STORE.
// Firebase Web API key memang digunakan di frontend. Keamanan data tetap wajib
// ditegakkan melalui Firestore Security Rules.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB3b90Q93kTuccoxhYGp-DgWVSKczVwnNE",
  authDomain: "jean-store-fcd63.firebaseapp.com",
  projectId: "jean-store-fcd63",
  storageBucket: "jean-store-fcd63.firebasestorage.app",
  messagingSenderId: "897296312679",
  appId: "1:897296312679:web:c10c9a9740ef09dd6ae7c2",
  measurementId: "G-G7609V40DZ"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);
