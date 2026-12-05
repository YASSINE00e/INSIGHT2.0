import { useSession } from '@/auth';
import type { Transaction } from '@/domain';
import { EntryCard } from '@/entry-card';
import { useClientRows } from '@/replica';
import { Body, Button, Card, Loading, Notice, Page, SectionTitle } from '@/ui';

export default function Feedback() {
  const session = useSession();
  if (session.state !== 'client') return null;
  return <FeedbackList key={session.user.uid} uid={session.user.uid} />;
}

function FeedbackList({ uid }: { uid: string }) {
  const entries = useClientRows<Transaction>(uid, 'transactions');
  const flagged = entries.data?.filter(entry => entry.status === 'flagged');
  return <Page label="INSIGHT / Correspondence" title="Accountant feedback"
    subtitle="Open a returned transaction to see the comment and correct the entry.">
    {entries.loading ? <Loading label="Checking for feedback…" /> : null}
    {entries.cached ? <Notice tone="info">Showing cached feedback while waiting for Firebase.</Notice> : null}
    {entries.error ? <Card><Notice tone="error">{entries.error}</Notice><Button label="Retry" onPress={entries.retry} /></Card> : null}
    {flagged?.length === 0 ? <Card><SectionTitle>No corrections requested</SectionTitle>
      <Body>Entries flagged by your accountant will appear here with their comments.</Body></Card> : null}
    {flagged?.map(entry => <EntryCard key={entry.id} entry={entry} showComment />)}
  </Page>;
}
