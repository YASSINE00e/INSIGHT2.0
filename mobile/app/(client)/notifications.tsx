import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { errorMessage } from '@/api';
import { useSession } from '@/auth';
import { devicePushEnabled, devicePushSupported, disableDevicePush, enableDevicePush } from '@/device-push';
import type { NotificationEvent } from '@/domain';
import { useNotificationFeed } from '@/notifications';
import { Body, Button, Card, Chip, EmptyState, IconBadge, Loading, Notice, Page, Row, SectionTitle } from '@/ui';

const eventLabels = {
  transaction_flagged: { icon: 'flag', title: 'Correction requested', action: 'Open correction', tone: 'warning' },
  summary_published: { icon: 'file-text', title: 'New summary', action: 'Open summary', tone: 'info' },
  sms_received: { icon: 'message-square', title: 'Bank SMS received', action: 'Review entry', tone: 'success' },
} as const;

export default function Notifications() {
  const router = useRouter();
  const session = useSession();
  const feed = useNotificationFeed();
  const user = session.state === 'client' ? session.user : null;
  const [eventBusy, setEventBusy] = useState<string>();
  const [enabled, setEnabled] = useState(false);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [deviceError, setDeviceError] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (user) void devicePushEnabled(user.uid).then(value => { if (active) setEnabled(value); }, () => {});
    return () => { active = false; };
  }, [user]);

  async function open(event: NotificationEvent) {
    setEventBusy(event.id); setError('');
    try { await feed?.open(event); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setEventBusy(undefined); }
  }

  async function togglePush() {
    if (!user) return;
    setDeviceBusy(true); setDeviceError('');
    try {
      if (enabled) await disableDevicePush(user);
      else await enableDevicePush(user);
      setEnabled(!enabled);
    } catch (cause) { setDeviceError(cause instanceof Error ? cause.message : 'Could not update device notifications.'); }
    finally { setDeviceBusy(false); }
  }

  return <Page label="Correspondence" title="Notifications" subtitle="Bank alerts, corrections, and published summaries." footerSafe>
    <Button label="Back to inbox" icon="arrow-left" variant="secondary" onPress={() => router.replace('/inbox')} />
    {feed?.loading ? <Loading label="Loading notifications…" /> : null}
    {feed?.cached ? <Notice tone="info">Showing cached notifications while waiting for Firebase.</Notice> : null}
    {feed?.error ? <Card><Notice tone="error">{feed.error}</Notice><Button label="Retry notifications" onPress={feed.retry} /></Card> : null}
    {error ? <Notice tone="error">{error}</Notice> : null}
    {feed?.data?.length === 0 ? <EmptyState icon="bell" title="You’re caught up">New alerts and accountant updates will appear here.</EmptyState> : null}
    {feed?.data?.map(event => <Card key={event.id} emphasized={!event.readAt}>
      <Row><IconBadge name={eventLabels[event.kind].icon} tone={eventLabels[event.kind].tone} />
        <SectionTitle>{eventLabels[event.kind].title}</SectionTitle>
        <Chip label={event.readAt ? 'Read' : 'Unread'} tone={event.readAt ? 'neutral' : 'info'} /></Row>
      <Button label={eventLabels[event.kind].action} icon="arrow-right" variant="secondary"
        disabled={!!eventBusy} busy={eventBusy === event.id} onPress={() => void open(event)} />
    </Card>)}
    <Card><Row><IconBadge name="smartphone" /><SectionTitle>Device notifications</SectionTitle></Row>
      {devicePushSupported ? <><Body>Get a generic alert when your accountant sends an update.</Body>
        {deviceError ? <Notice tone="error">{deviceError}</Notice> : null}
        <Button label={enabled ? 'Disable device notifications' : 'Enable device notifications'} variant="secondary"
          busy={deviceBusy} onPress={() => void togglePush()} /></>
        : <Body>OS push is available on a physical device running the Flowy development build. Updates still appear here.</Body>}
    </Card>
  </Page>;
}
