import { useCallback, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Redirect, useRouter } from 'expo-router';
import { Keyboard, View } from 'react-native';
import { captureSms, errorMessage } from '@/api';
import { useSession } from '@/auth';
import { smsSimulationEnabled } from '@/firebase';
import { IncomingSmsBanner } from '@/incoming-sms-banner';
import { Body, Button, Card, Field, IconBadge, Notice, Page, Row, SectionTitle } from '@/ui';

const samples = [
  'Banque Demo : Paiement carte de 42,500 TND chez Café Jasmin le 08/11/2026 à 14h28. Solde : 900,000 TND.',
  'Demo Bank: Payment of USD 12.99 at City Taxi on 2026-11-09 at 7:06 PM. Available balance USD 411.00.',
  'Paiement carte le 10-11-26 09:03 ; Montant : 1 234,56 EUR ; Marchand : Atelier Papeterie ; Réf. 9021',
];

export default function SmsSimulation() {
  if (!smsSimulationEnabled) return <Redirect href="/inbox" />;
  return <Simulation />;
}

function Simulation() {
  const session = useSession();
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof captureSms>>>();
  const [incoming, setIncoming] = useState<{ id: number; message: string }>();
  const nextNotification = useRef(0);
  const dismissIncoming = useCallback(() => setIncoming(undefined), []);

  function edit(value: string) { setMessage(value); setError(''); setResult(undefined); dismissIncoming(); }

  async function paste() {
    try {
      const text = await Clipboard.getStringAsync();
      if (!text.trim()) setError('Clipboard is empty. Copy the bank message first.');
      else edit(text.slice(0, 2000));
    } catch { setError('Clipboard access is unavailable. Use Paste in the text field.'); }
  }

  async function submit() {
    const text = message.trim();
    if (session.state !== 'client' || busy || result || text.length < 3) return;
    Keyboard.dismiss();
    setIncoming({ id: ++nextNotification.current, message: text });
    setError('');
    setBusy(true);
    try { setResult(await captureSms(session.user, text)); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <View style={{ flex: 1 }}><Page label="Presentation tools" title="SMS simulation" subtitle="Show how a bank alert arrives and becomes a transaction." footerSafe>
    <Button label="Back to inbox" icon="arrow-left" variant="secondary" onPress={() => router.replace('/inbox')} />
    <Card><Row><IconBadge name="message-square" tone="success" /><SectionTitle>Try a bank alert</SectionTitle></Row>
      <Body>Choose a sample alert in TND, USD, or EUR, or paste your own test message.</Body>
      <Row>{samples.map((sample, index) => <Button key={sample} label={`Sample ${index + 1}`}
        variant="secondary" disabled={busy} onPress={() => edit(sample)} />)}</Row>
      <Field label="Bank message" multiline value={message} onChangeText={edit} maxLength={2000} editable={!busy} autoCorrect={false}
        placeholder="Choose a sample or paste a test bank alert" />
      <Button label="Paste from clipboard" icon="clipboard" variant="secondary" disabled={busy} onPress={() => void paste()} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {result ? <>
        <Notice tone="success">Saved to your inbox.</Notice>
        {result.warnings.map(warning => <Notice key={warning} tone="warning">{warning}</Notice>)}
        <Button label="Open for review" icon="arrow-right" onPress={() => {
          dismissIncoming();
          router.push({ pathname: '/entry/[id]', params: { id: result.transaction.id } });
        }} />
        <Button label="Capture another SMS" variant="secondary" onPress={() => edit('')} />
      </> : <Button label={busy ? 'Parsing bank alert…' : 'Parse SMS'} onPress={() => void submit()}
        busy={busy} disabled={message.trim().length < 3} />}
    </Card>
  </Page>
    {incoming ? <IncomingSmsBanner key={incoming.id} message={incoming.message} onDismiss={dismissIncoming} /> : null}
  </View>;
}
