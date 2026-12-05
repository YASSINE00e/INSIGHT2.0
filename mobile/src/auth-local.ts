import { connectAuthEmulator, type Auth } from 'firebase/auth';
import { authEmulatorUrl } from './firebase';

export function configureAuthEmulator(auth: Auth) {
  if (authEmulatorUrl && !auth.emulatorConfig) {
    connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
  }
}
