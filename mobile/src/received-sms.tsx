import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { errorMessage } from './api';
import type { NotificationEvent, Transaction } from './domain';
import { IncomingSmsBanner } from './incoming-sms-banner';
import { useNotificationFeed } from './notifications';
import { useClientEntry } from './replica';

export function ReceivedSms({ uid }: { uid: string }) {
  const feed = useNotificationFeed();
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [foreground, setForeground] = useState(() => AppState.currentState === null || AppState.currentState === 'active');
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => listener.remove();
  }, []);

  const dismiss = useCallback((id: string) => setDismissed(previous => new Set(previous).add(id)), []);
  const event = !feed?.cached && feed?.data?.find(item =>
    item.kind === 'sms_received' && item.recipientId === uid && !item.readAt && !dismissed.has(item.id));
  if (!foreground || !feed || !event) return null;
  return <SmsPreview key={event.id} uid={uid} event={event} open={feed.open} dismiss={dismiss} />;
}

function SmsPreview({ uid, event, open, dismiss }: {
  uid: string; event: NotificationEvent; open: (event: NotificationEvent) => Promise<void>; dismiss: (id: string) => void;
}) {
  const entry = useClientEntry<Transaction>(uid, event.entityId);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState('');
  const onDismiss = useCallback(() => dismiss(event.id), [dismiss, event.id]);
  const raw = entry.data?.clientId === uid ? entry.data.rawSource : undefined;

  useEffect(() => {
    if (!entry.loading && !entry.cached && raw?.kind !== 'sms') onDismiss();
  }, [entry.loading, entry.cached, raw?.kind, onDismiss]);

  async function review() {
    if (reviewing) return;
    setReviewing(true);
    setError('');
    try { await open(event); onDismiss(); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setReviewing(false); }
  }

  return raw?.kind === 'sms' ? <IncomingSmsBanner message={raw.text} onDismiss={onDismiss}
    reviewing={reviewing} error={error} onReview={() => void review()} /> : null;
}
