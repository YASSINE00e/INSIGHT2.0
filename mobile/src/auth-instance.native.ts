import AsyncStorage from '@react-native-async-storage/async-storage';
import * as firebaseAuth from 'firebase/auth';
import type { Auth, Persistence } from 'firebase/auth';
import { configureAuthEmulator } from './auth-local';
import { firebaseApp } from './firebase';

const local = globalThis as typeof globalThis & { insightNativeAuth?: Auth };
// The JS SDK exposes this function only from Metro's React Native entry;
// firebase/auth's public declaration points TypeScript at the browser types.
const { getReactNativePersistence } = firebaseAuth as typeof firebaseAuth & {
  getReactNativePersistence: (storage: typeof AsyncStorage) => Persistence;
};
export const auth = local.insightNativeAuth ??= firebaseAuth.initializeAuth(firebaseApp, {
  persistence: getReactNativePersistence(AsyncStorage),
});
configureAuthEmulator(auth);
