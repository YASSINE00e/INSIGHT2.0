import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { auth, db } from './firebase';

type Session = { kind: 'checking' } | { kind: 'signed-out' } | { kind: 'accountant'; user: User; name: string }
  | { kind: 'blocked' | 'unavailable'; message: string };
type SessionValue = Session & { login(email: string, password: string): Promise<void>; logout(): Promise<void>; retry(): void };
const Context = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ kind: 'checking' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let disposeProfile: (() => void) | undefined;
    const disposeAuth = onAuthStateChanged(auth, user => {
      disposeProfile?.();
      if (!user) { setSession({ kind: 'signed-out' }); return; }
      setSession({ kind: 'checking' });
      disposeProfile = onSnapshot(doc(db, 'users', user.uid), { includeMetadataChanges: true }, snapshot => {
        const profile = snapshot.data();
        if (profile?.id === user.uid && profile.role === 'accountant') {
          setSession({ kind: 'accountant', user, name: profile.displayName || user.email || 'Accountant' });
        } else if (snapshot.metadata.fromCache) {
          setSession({ kind: 'unavailable', message: 'Waiting for Firebase to verify your role. Check your connection.' });
        } else {
          setSession({ kind: 'blocked', message: profile?.role === 'client'
            ? 'This account is a client account. Open the INSIGHT client app instead.'
            : 'This account has not been set up as an accountant.' });
        }
      }, () => setSession({ kind: 'unavailable', message: 'Could not verify your accountant profile. Check your connection.' }));
    }, () => setSession({ kind: 'unavailable', message: 'Could not restore your sign-in.' }));
    return () => { disposeAuth(); disposeProfile?.(); };
  }, [attempt]);

  return <Context.Provider value={{ ...session,
    login: async (email, password) => { await signInWithEmailAndPassword(auth, email.trim(), password); },
    logout: () => signOut(auth),
    retry: () => { setSession({ kind: 'checking' }); setAttempt(value => value + 1); },
  }}>{children}</Context.Provider>;
}

export function useSession() {
  const value = useContext(Context);
  if (!value) throw new Error('SessionProvider is missing');
  return value;
}
