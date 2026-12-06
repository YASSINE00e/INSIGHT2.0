import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth } from './auth-instance';
import { db } from './firebase';
import { disableDevicePush } from './device-push';
import { clearAutoCapture } from './sms-auto';

type Session =
  | { state: 'loading' }
  | { state: 'signed-out' }
  | { state: 'client'; user: User; name: string }
  | { state: 'blocked' | 'error'; message: string };

const AuthContext = createContext<(Session & {
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => void;
}) | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stopProfile: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, user => {
      stopProfile?.();
      if (!user) {
        setSession({ state: 'signed-out' });
        return;
      }
      setSession({ state: 'loading' });
      stopProfile = onSnapshot(doc(db, 'users', user.uid), { includeMetadataChanges: true }, snapshot => {
        const profile = snapshot.data();
        if (profile?.id === user.uid && profile.role === 'client') {
          setSession({ state: 'client', user, name: profile.displayName || user.email || 'Client' });
        } else if (snapshot.metadata.fromCache) {
          setSession({ state: 'error', message: 'Waiting for Firebase to verify your role. Check your connection.' });
        } else {
          setSession({ state: 'blocked', message: profile?.role === 'accountant'
            ? 'This account belongs to an accountant. Use the accountant web app.'
            : 'Your client profile has not been set up. Contact your accountant.' });
        }
      }, () => setSession({ state: 'error', message: 'Could not load your client profile. Check your connection and retry.' }));
    });
    return () => { stopAuth(); stopProfile?.(); };
  }, [attempt]);

  return <AuthContext.Provider value={{
    ...session,
    login: async (email, password) => { await signInWithEmailAndPassword(auth, email.trim(), password); },
    logout: async () => {
      if (auth.currentUser) await Promise.allSettled([clearAutoCapture(auth.currentUser.uid), disableDevicePush(auth.currentUser)]);
      await signOut(auth);
    },
    retry: () => { setSession({ state: 'loading' }); setAttempt(value => value + 1); },
  }}>{children}</AuthContext.Provider>;
}

export function useSession() {
  const session = useContext(AuthContext);
  if (!session) throw new Error('AuthProvider is missing');
  return session;
}

export function authMessage(error: unknown): string {
  const code = (error as { code?: string })?.code;
  if (code === 'auth/network-request-failed') return 'Cannot reach Firebase. Check your connection and try again.';
  if (code === 'auth/too-many-requests') return 'Too many attempts. Wait a moment before trying again.';
  if (code === 'auth/invalid-email') return 'Enter a valid email address.';
  return 'Sign-in failed. Check your email and password.';
}
