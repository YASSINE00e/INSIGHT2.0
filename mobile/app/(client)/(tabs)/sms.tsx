import { useEffect, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { captureSms, errorMessage } from '@/api';
import { useSession } from '@/auth';
import { demoMode } from '@/firebase';
import { useSmsAuto } from '@/sms-auto';
import { Body, Button, Card, Chip, Field, IconBadge, Notice, Page, Row, SectionTitle } from '@/ui';

const samples = [
  'Banque Demo : Paiement carte de 42,500 TND chez Café Jasmin le 08/11/2026 à 14h28. Solde : 900,000 TND.',
  'Demo Bank: Payment of USD 12.99 at City Taxi on 2026-11-09 at 7:06 PM. Available balance USD 411.00.',
  'Paiement carte le 10-11-26 09:03 ; Montant : 1 234,56 EUR ; Marchand : Atelier Papeterie ; Réf. 9021',
];

export default function Sms() {
  const session = useSession();
  const auto = useSmsAuto();
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [senders, setSenders] = useState('');
  const [busy, setBusy] = useState(false);
  const [settingBusy, setSettingBusy] = useState(false);
  const [error, setError] = useState('');
  const [settingError, setSettingError] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof captureSms>>>();
  const storedSenders = auto?.senders.join(', ') ?? '';
  useEffect(() => setSenders(storedSenders), [storedSenders]);

  function edit(value: string) { setMessage(value); setError(''); setResult(undefined); }

  async function paste() {
    try {
      const text = await Clipboard.getStringAsync();
      if (!text.trim()) setError('Clipboard is empty. Copy the bank message first.');
      else edit(text.slice(0, 2000));
    } catch { setError('Clipboard access is unavailable. Use Paste in the text field.'); }
  }

  async function submit() {
    if (session.state !== 'client' || busy || result) return;
    setError('');
    setBusy(true);
    try { setResult(await captureSms(session.user, message.trim())); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function toggle(enable: boolean) {
    if (!auto) return;
    setSettingBusy(true);
    setSettingError('');
    try { await (enable ? auto.enable(senders) : auto.disable()); }
    catch (cause) { setSettingError(cause instanceof Error ? cause.message : 'Could not change SMS settings.'); }
    finally { setSettingBusy(false); }
  }

  return <Page label="Capture" title="Bank SMS" subtitle="Turn a bank alert into a transaction without typing every field.">
    <Card><Row><IconBadge name="message-square" tone="success" /><SectionTitle>Paste a bank alert</SectionTitle></Row>
      <Body>Copy or share the message text from your Messages app, then paste it here.</Body>
      <Field label="Bank message" multiline value={message} onChangeText={edit} maxLength={2000} editable={!busy} autoCorrect={false}
        placeholder="Paste a payment or refund SMS" />
      <Button label="Paste from clipboard" icon="clipboard" variant="secondary" disabled={busy} onPress={() => void paste()} />
      {demoMode ? <><Body>Try a synthetic alert in TND, USD, or EUR:</Body><Row>{samples.map((sample, index) => <Button key={sample} label={`Sample ${index + 1}`}
        variant="secondary" disabled={busy} onPress={() => edit(sample)} />)}</Row></> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {result ? <>
        <Notice tone="success">Saved to your inbox.</Notice>
        {result.warnings.map(warning => <Notice key={warning} tone="warning">{warning}</Notice>)}
        <Button label="Open for review" icon="arrow-right" onPress={() => router.push({ pathname: '/entry/[id]', params: { id: result.transaction.id } })} />
        <Button label="Capture another SMS" variant="secondary" onPress={() => edit('')} />
      </> : <Button label={busy ? 'Parsing bank alert…' : 'Parse SMS'} onPress={() => void submit()}
        busy={busy} disabled={message.trim().length < 3} />}
    </Card>
    <Card><Row><IconBadge name="smartphone" /><SectionTitle>Automatic capture</SectionTitle></Row>
      {auto?.available ? <>
        <Chip label={auto.senders.length ? 'Enabled' : 'Off'} tone={auto.senders.length ? 'success' : 'neutral'} />
        <Body>Opt in to new payment and refund alerts from these senders. Queued alerts sync while Flowy is open.</Body>
        <Field label="Bank senders" value={senders} onChangeText={setSenders} placeholder="Example: DEMOBANK, +21612345678"
          keyboardType="default" editable={!settingBusy} />
        <Button label={auto.senders.length ? 'Update bank senders' : 'Enable Android capture'}
          busy={settingBusy} onPress={() => void toggle(true)} />
        {auto.senders.length ? <Button label="Turn off automatic capture" variant="secondary" disabled={settingBusy}
          onPress={() => void toggle(false)} /> : null}
        {auto.syncing ? <Body>Syncing queued bank alerts…</Body> : null}
        {settingError ? <Notice tone="error">{settingError}</Notice> : null}
        {auto.message ? <Notice tone="info">{auto.message}</Notice> : null}
      </> : <Body>Available in the Flowy Android development build. Paste works here without SMS permission.</Body>}
    </Card>
  </Page>;
}
