import { getAuth } from 'firebase/auth';
import { configureAuthEmulator } from './auth-local';
import { firebaseApp } from './firebase';

export const auth = getAuth(firebaseApp);
configureAuthEmulator(auth);
