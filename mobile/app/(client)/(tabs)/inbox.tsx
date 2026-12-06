import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth';
import type { Transaction } from '@/domain';
import { EntryCard } from '@/entry-card';
import { smsSimulationEnabled } from '@/firebase';
import { useNotificationFeed } from '@/notifications';
import { useClientRows } from '@/replica';
import { useSmsAuto } from '@/sms-auto';
import { ActionTile, Body, Button, Card, EmptyState, Loading, Notice, Page, Row, SectionTitle, color } from '@/ui';

const filters = ['All entries', 'Needs attention', 'With accountant'] as const;
type Filter = typeof filters[number];
const needsAttention = (row: Transaction) => ['pending_client', 'flagged', 'confirmed'].includes(row.status);
const withAccountant = (row: Transaction) => row.status === 'sent' || row.status === 'approved';

export default function Inbox() {
  const session = useSession();
  if (session.state !== 'client') return null;
  return <ClientInbox key={session.user.uid} uid={session.user.uid} name={session.name} logout={session.logout} />;
}

function ClientInbox({ uid, name, logout }: { uid: string; name: string; logout: () => Promise<void> }) {
  const router = useRouter();
  const autoCapture = useSmsAuto();
  const unread = useNotificationFeed()?.unread ?? 0;
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [filter, setFilter] = useState<Filter>('All entries');
  const inbox = useClientRows<Transaction>(uid, 'transactions');
  const count = inbox.data?.filter(needsAttention).length ?? 0;
  const shared = inbox.data?.filter(withAccountant).length ?? 0;
  const visible = inbox.data?.filter(row => filter === 'All entries' || (filter === 'Needs attention' ? needsAttention(row) : withAccountant(row)));

  async function signOut() {
    setSigningOut(true);
    setLogoutError('');
    try { await logout(); }
    catch { setLogoutError('Could not sign out. Try again.'); }
    finally { setSigningOut(false); }
  }

  return <Page label="Client workspace" title="Transaction inbox" subtitle={`Welcome, ${name}. Review each capture before it goes to your accountant.`} hero>
    <Button label={unread ? `Notifications (${unread} unread)` : 'Notifications'} icon="bell" variant="secondary" onPress={() => router.push('/notifications')} />
    {inbox.loading ? <Loading label="Getting your transactions…" /> : null}
    {inbox.cached ? <Notice tone="info">Showing cached data while waiting for Firebase.</Notice> : null}
    {inbox.error ? <Card><Notice tone="error">{inbox.error}</Notice><Button label="Retry" onPress={inbox.retry} /></Card> : null}
    {inbox.data ? <View style={styles.metrics}><View style={[styles.metric, styles.attention]}>
      <Text style={styles.metricValue}>{count}</Text><Body>Needs attention</Body></View>
      <View style={styles.metric}><Text style={styles.metricValue}>{shared}</Text><Body>With accountant</Body></View></View> : null}
    <Card><SectionTitle>Quick capture</SectionTitle>
      <ActionTile label="Add a receipt" detail="Take a photo or choose a document." icon="camera" onPress={() => router.push('/upload')} />
    </Card>
    {smsSimulationEnabled ? <Card><SectionTitle>Presentation tools</SectionTitle>
      <ActionTile label="SMS simulation" detail="Turn a sample bank alert into a transaction." icon="message-square" onPress={() => router.push('/sms-simulation')} />
    </Card> : null}
    {inbox.data?.length === 0 ? <EmptyState title="No transactions yet">Upload a receipt to start.</EmptyState> : null}
    {inbox.data?.length ? <><SectionTitle>Activity</SectionTitle><Row>{filters.map(option => <Pressable key={option}
      accessibilityRole="button" accessibilityState={{ selected: filter === option }} onPress={() => setFilter(option)}
      style={[styles.filter, filter === option && styles.selected]}><Text style={[styles.filterLabel, filter === option && styles.selectedLabel]}>{option}</Text></Pressable>)}</Row>
      {visible?.length === 0 ? <EmptyState title="No entries in this view">Choose another filter to see more transactions.</EmptyState> : null}
      {visible?.map(entry => <EntryCard entry={entry} key={entry.id} />)}</> : null}
    {autoCapture?.available ? <Button label="Bank alert settings" icon="settings" variant="secondary" onPress={() => router.push('/bank-alert-settings')} /> : null}
    {logoutError ? <Notice tone="error">{logoutError}</Notice> : null}
    <Button label="Sign out" icon="log-out" variant="secondary" busy={signingOut} onPress={() => void signOut()} />
  </Page>;
}

const styles = StyleSheet.create({
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metric: { flex: 1, minWidth: 118, padding: 13, borderWidth: 1, borderColor: color.border, borderRadius: 14, backgroundColor: color.white, gap: 3 },
  attention: { backgroundColor: color.green, borderColor: '#afdcca' },
  metricValue: { color: color.text, fontSize: 25, fontWeight: '800', fontVariant: ['tabular-nums'] },
  filter: { minHeight: 46, borderRadius: 11, borderColor: color.border, borderWidth: 1, paddingHorizontal: 11, justifyContent: 'center', backgroundColor: color.white },
  selected: { backgroundColor: color.dark, borderColor: color.dark },
  filterLabel: { color: color.text, fontSize: 13, fontWeight: '700' },
  selectedLabel: { color: color.white },
});
