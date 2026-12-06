import { useRouter } from 'expo-router';
import type { User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { createContext, useCallback, useContext, useEffect, type ReactNode } from 'react';
import { markEventRead } from './api';
import { listenForPushOpen } from './device-push';
import type { NotificationEvent } from './domain';
import { db } from './firebase';
import { useUserEvents } from './replica';

const Feed = createContext<(ReturnType<typeof useUserEvents<NotificationEvent>> & {
  open: (event: NotificationEvent) => Promise<void>; unread: number;
}) | null>(null);

export function NotificationProvider({ user, children }: { user: User; children: ReactNode }) {
  const events = useUserEvents<NotificationEvent>(user.uid);
  const router = useRouter();
  const open = useCallback(async (event: NotificationEvent) => {
    if (event.recipientId !== user.uid || !/^[A-Za-z0-9_-]{1,128}$/.test(event.entityId)) return;
    if (!event.readAt) await markEventRead(user, event.id);
    if (event.kind === 'transaction_flagged' || event.kind === 'sms_received') {
      router.push({ pathname: '/entry/[id]', params: { id: event.entityId } });
    }
    else if (event.kind === 'summary_published') router.push({ pathname: '/summaries', params: { highlight: event.entityId } });
  }, [router, user]);

  useEffect(() => {
    let active = true;
    const stop = listenForPushOpen(id => {
      void getDoc(doc(db, 'users', user.uid, 'notifications', id)).then(async snapshot => {
        if (!active) return;
        if (!snapshot.exists()) { router.push('/notifications'); return; }
        await open({ ...snapshot.data(), id } as NotificationEvent);
      }).catch(() => { if (active) router.push('/notifications'); });
    });
    return () => { active = false; stop(); };
  }, [user.uid, router, open]);

  return <Feed.Provider value={{ ...events, open, unread: events.data?.filter(row => !row.readAt).length ?? 0 }}>{children}</Feed.Provider>;
}

export function useNotificationFeed() { return useContext(Feed); }
