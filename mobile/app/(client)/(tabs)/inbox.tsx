import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useSession } from '@/auth';
import type { Transaction } from '@/domain';
import { EntryCard } from '@/entry-card';
import { useNotificationFeed } from '@/notifications';
import { useClientRows } from '@/replica';
import { Body, Button, Card, Chip, Loading, Notice, Page, Row, SectionTitle } from '@/ui';

export default function Inbox() {
  const session = useSession();
  if (session.state !== 'client') return null;
  return <ClientInbox key={session.user.uid} uid={session.user.uid} name={session.name} logout={session.logout} />;
}

function ClientInbox({ uid, name, logout }: { uid: string; name: string; logout: () => Promise<void> }) {
  const router = useRouter();
  const unread = useNotificationFeed()?.unread ?? 0;
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const inbox = useClientRows<Transaction>(uid, 'transactions');
  const count = inbox.data?.filter(row => row.status === 'pending_client' || row.status === 'flagged').length ?? 0;

  async function signOut() {
    setSigningOut(true);
    setLogoutError('');
    try { await logout(); }
    catch { setLogoutError('Could not sign out. Try again.'); }
    finally { setSigningOut(false); }
  }

  return <Page label="INSIGHT / Inbox" title="Transaction inbox" subtitle={`Welcome, ${name}. Check each capture before it moves forward.`}>
    <Button label={unread ? `Notifications (${unread} unread)` : 'Notifications'} variant="secondary" onPress={() => router.push('/notifications')} />
    {inbox.loading ? <Loading label="Getting your transactions…" /> : null}
    {inbox.cached ? <Notice tone="info">Showing cached data while waiting for Firebase.</Notice> : null}
    {inbox.error ? <Card><Notice tone="error">{inbox.error}</Notice><Button label="Retry" onPress={inbox.retry} /></Card> : null}
    {inbox.data ? <Row><Chip label={`${count} to review`} tone={count ? 'warning' : 'success'} />
      <Chip label={`${inbox.data.length} captured`} /></Row> : null}
    {inbox.data?.length === 0 ? <Card><SectionTitle>No transactions yet</SectionTitle>
      <Body>Capture a bank SMS or upload a receipt to add a transaction to your inbox.</Body></Card> : null}
    {inbox.data?.map(entry => <EntryCard entry={entry} key={entry.id} />)}
    {logoutError ? <Notice tone="error">{logoutError}</Notice> : null}
    <Button label="Sign out" variant="secondary" busy={signingOut} onPress={() => void signOut()} />
  </Page>;
}
