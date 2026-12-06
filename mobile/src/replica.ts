import { useCallback, useEffect, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from './firebase';

type Result<T> = { value: T; fromCache: boolean };
type Listen<T> = (update: (result: Result<T>) => void, fail: () => void) => () => void;

function useReplica<T>(key: string, listen: Listen<T>) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; result?: Result<T>; error?: string }>();
  const runKey = `${key}:${attempt}`;
  useEffect(() => {
    let active = true;
    const unsubscribe = listen(result => {
      if (active) setState({ key: runKey, result });
    }, () => {
      if (active) setState({ key: runKey, error: 'Could not load this data. Check your connection and retry.' });
    });
    return () => { active = false; unsubscribe(); };
  }, [runKey, listen]);
  const current = state?.key === runKey ? state : undefined;
  return {
    data: current?.result?.value, cached: current?.result?.fromCache ?? false,
    loading: !current, error: current?.error, retry: () => setAttempt(value => value + 1),
  };
}

export function useClientRows<T>(uid: string, name: 'transactions' | 'summaries') {
  const listen = useCallback<Listen<T[]>>((update, fail) => onSnapshot(
    query(collection(db, 'clients', uid, name), orderBy('createdAt', 'desc')),
    { includeMetadataChanges: true },
    snapshot => update({ value: snapshot.docs.map(row => ({ ...row.data(), id: row.id }) as T),
      fromCache: snapshot.metadata.fromCache }), fail,
  ), [uid, name]);
  return useReplica(`${uid}:${name}`, listen);
}

export function useClientEntry<T>(uid: string, id: string) {
  const listen = useCallback<Listen<T | null>>((update, fail) => {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      update({ value: null, fromCache: false });
      return () => {};
    }
    return onSnapshot(doc(db, 'clients', uid, 'transactions', id), { includeMetadataChanges: true },
      row => update({ value: row.exists() ? { ...row.data(), id: row.id } as T : null,
        fromCache: row.metadata.fromCache }), fail);
  }, [uid, id]);
  return useReplica(`${uid}:${id}`, listen);
}

export function useUserEvents<T>(uid: string) {
  const listen = useCallback<Listen<T[]>>((update, fail) => onSnapshot(
    query(collection(db, 'users', uid, 'notifications'), orderBy('createdAt', 'desc')),
    { includeMetadataChanges: true },
    snapshot => update({ value: snapshot.docs.map(row => ({ ...row.data(), id: row.id }) as T),
      fromCache: snapshot.metadata.fromCache }), fail,
  ), [uid]);
  return useReplica(`${uid}:notifications`, listen);
}
