import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useSmsAuto } from '@/sms-auto';
import { Body, Button, Card, Chip, Field, IconBadge, Notice, Page, Row, SectionTitle } from '@/ui';

export default function BankAlertSettings() {
  const auto = useSmsAuto();
  const router = useRouter();
  const [senders, setSenders] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const storedSenders = auto?.senders.join(', ') ?? '';
  useEffect(() => setSenders(storedSenders), [storedSenders]);

  async function toggle(enable: boolean) {
    if (!auto?.available || busy) return;
    setBusy(true);
    setError('');
    try { await (enable ? auto.enable(senders) : auto.disable()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not change bank alert settings.'); }
    finally { setBusy(false); }
  }

  if (!auto?.available) return <Redirect href="/inbox" />;

  return <Page label="Settings" title="Bank alert settings" subtitle="Manage optional automatic capture from your bank." footerSafe>
    <Button label="Back to inbox" icon="arrow-left" variant="secondary" onPress={() => router.replace('/inbox')} />
    <Card>
      <Row><IconBadge name="smartphone" /><SectionTitle>Automatic capture</SectionTitle></Row>
      <Chip label={auto.senders.length ? 'Enabled' : 'Off'} tone={auto.senders.length ? 'success' : 'neutral'} />
      <Body>Opt in to new payment and refund alerts from these senders. Queued alerts sync while Flowy is open.</Body>
      <Field label="Bank senders" value={senders} onChangeText={setSenders}
        placeholder="Example: DEMOBANK, +21612345678" editable={!busy} />
      <Button label={auto.senders.length ? 'Update bank senders' : 'Enable Android capture'} busy={busy}
        onPress={() => void toggle(true)} />
      {auto.senders.length ? <Button label="Turn off automatic capture" variant="secondary" disabled={busy}
        onPress={() => void toggle(false)} /> : null}
      {auto.syncing ? <Body>Syncing queued bank alerts…</Body> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {auto.message ? <Notice tone="info">{auto.message}</Notice> : null}
    </Card>
  </Page>;
}
