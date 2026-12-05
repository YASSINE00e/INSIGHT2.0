import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-insight';
export const demoMode = projectId.startsWith('demo-');
export const apiBase = (import.meta.env.VITE_API_URL || (demoMode ? 'http://localhost:8000' : '')).replace(/\/$/, '');
const app = getApps().length ? getApp() : initializeApp({
  projectId,
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || (demoMode ? 'demo-key' : undefined),
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com`,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || undefined,
});

export const auth = getAuth(app);
export const db = getFirestore(app);
const hot = globalThis as typeof globalThis & { insightAccountantEmulator?: boolean };
if (demoMode && !hot.insightAccountantEmulator) {
  if (!auth.emulatorConfig) connectAuthEmulator(auth, import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099', { disableWarnings: true });
  const endpoint = import.meta.env.VITE_FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const separator = endpoint.lastIndexOf(':');
  connectFirestoreEmulator(db, endpoint.slice(0, separator), Number(endpoint.slice(separator + 1)));
  hot.insightAccountantEmulator = true;
}
