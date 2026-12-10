

import { initializeApp } from "firebase/app";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Firebase est optionnel : sans configuration, le site fonctionne et `app` vaut null.
const isConfigured = Object.values(firebaseConfig).every((value) => typeof value === "string" && value !== "");

export const app = isConfigured ? initializeApp(firebaseConfig) : null;

// L'analytique n'existe que dans un navigateur et seulement si un identifiant de mesure est fourni :
// chargée à la demande pour ne pas casser les tests ni le rendu hors navigateur.
export async function loadAnalytics() {
  const measurementId = import.meta.env.VITE_FIREBASE_MEASUREMENT_ID;
  if (!app || !measurementId || typeof window === "undefined") return null;
  const { getAnalytics, isSupported } = await import("firebase/analytics");
  return (await isSupported()) ? getAnalytics(app) : null;
}
