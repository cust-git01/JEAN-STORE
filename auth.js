import { auth, db, googleProvider } from "./firebase-config.js";
import {
  signInWithPopup, signInWithRedirect, getRedirectResult,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  doc, getDoc, setDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

export async function loginGoogle() {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    await ensureProfile(result.user);
    location.replace("./dashboard.html");
    return result.user;
  } catch (error) {
    // Pada browser mobile que bloqueia popup, tenta o fluxo redirect.
    if (["auth/popup-blocked", "auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(error.code)) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw error;
  }
}

export async function handleGoogleRedirect() {
  const result = await getRedirectResult(auth);
  if (result?.user) await ensureProfile(result.user);
  return result?.user || null;
}

async function ensureProfile(user) {
  const ref = doc(db, "profiles", user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, {
      displayName: user.displayName || "Customer",
      email: user.email || "",
      photoURL: user.photoURL || "",
      role: "customer",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }
}

export function observeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function getUserProfile(user) {
  if (!user) return null;
  const snap = await getDoc(doc(db, "profiles", user.uid));
  return snap.exists() ? snap.data() : null;
}

export async function logoutUser() {
  await signOut(auth);
  location.replace("./login.html");
}
