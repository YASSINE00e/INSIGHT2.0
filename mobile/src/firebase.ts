import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'demo-insight';
export const demoMode = projectId.startsWith('demo-');
export const smsSimulationEnabled = demoMode && process.env.EXPO_PUBLIC_SMS_SIMULATION === '1';
export const authEmulatorUrl = demoMode
  ? process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099'
  : null;
const apiUrl = process.env.EXPO_PUBLIC_API_URL || (demoMode ? 'http://127.0.0.1:8000' : '');
export const apiBase = apiUrl.replace(/\/$/, '');

export const firebaseApp = getApps().length ? getApp() : initializeApp({
  projectId,
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || (demoMode ? 'demo-key' : undefined),
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com`,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || undefined,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || undefined,
});

export const db = getFirestore(firebaseApp);
// Fast Refresh can reload this file without tearing down the Firebase instance.
const local = globalThis as typeof globalThis & { insightFirestoreEmulator?: boolean };
if (demoMode && !local.insightFirestoreEmulator) {
  const endpoint = process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const separator = endpoint.lastIndexOf(':');
  connectFirestoreEmulator(db, endpoint.slice(0, separator), Number(endpoint.slice(separator + 1)));
  local.insightFirestoreEmulator = true;
}
