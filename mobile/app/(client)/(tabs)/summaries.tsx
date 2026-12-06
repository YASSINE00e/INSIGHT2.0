import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import type { User } from 'firebase/auth';
import { acknowledgeSummary, errorMessage } from '@/api';
import { useSession } from '@/auth';
import type { Summary } from '@/domain';
import { useClientRows } from '@/replica';
import { Body, Button, Card, Chip, EmptyState, IconBadge, Loading, Notice, Page, Row, SectionTitle } from '@/ui';

export default function Summaries() {
  const session = useSession();
  if (session.state !== 'client') return null;
  return <SummaryList key={session.user.uid} user={session.user} />;
}

function SummaryList({ user }: { user: User }) {
  const summaries = useClientRows<Summary>(user.uid, 'summaries');
  const { highlight } = useLocalSearchParams<{ highlight?: string }>();
  const rows = highlight ? [...(summaries.data ?? [])].sort((a, b) => Number(b.id === highlight) - Number(a.id === highlight)) : summaries.data;
  return <Page label="Correspondence" title="Summaries"
    subtitle="Read the reports and recommendations your accountant has sent you.">
    {summaries.loading ? <Loading label="Loading summaries…" /> : null}
    {summaries.cached ? <Notice tone="info">Showing cached summaries while waiting for Firebase.</Notice> : null}
    {summaries.error ? <Card><Notice tone="error">{summaries.error}</Notice><Button label="Retry" onPress={summaries.retry} /></Card> : null}
    {summaries.data?.length === 0 ? <EmptyState icon="file-text" title="No summaries sent yet">Published summaries and feedback will appear here.</EmptyState> : null}
    {rows?.map(summary => <SummaryCard key={summary.id} user={user} summary={summary} selected={highlight === summary.id} />)}
  </Page>;
}

function SummaryCard({ user, summary, selected }: { user: User; summary: Summary; selected: boolean }) {
  const [busy, setBusy] = useState(false);
  const [marked, setMarked] = useState(false);
  const [error, setError] = useState('');
  const read = !!summary.readAt || marked;

  async function markRead() {
    if (busy || read) return;
    setBusy(true);
    setError('');
    try { await acknowledgeSummary(user, summary.id); setMarked(true); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  const end = new Date(`${summary.period.endDate}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() - 1);
  const lastDay = Number.isNaN(end.getTime()) ? summary.period.endDate : end.toISOString().slice(0, 10);
  return <Card emphasized={!read || selected}>
    {selected ? <Chip label="Opened from notification" tone="info" /> : null}
    <Row><IconBadge name="file-text" tone={read ? 'neutral' : 'success'} /><SectionTitle>{summary.period.startDate} – {lastDay}</SectionTitle>
      <Chip label={read ? 'Read' : 'New'} tone={read ? 'neutral' : 'success'} /></Row>
    <Body>{summary.text}</Body>
    {summary.feedback ? <><SectionTitle>Feedback</SectionTitle><Body>{summary.feedback}</Body></> : null}
    {error ? <Notice tone="error">{error}</Notice> : null}
    {!read ? <Button label="Mark as read" icon="check-circle" variant="secondary" busy={busy} onPress={() => void markRead()} /> : null}
  </Card>;
}
