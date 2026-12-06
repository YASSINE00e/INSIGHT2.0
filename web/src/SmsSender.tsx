import { Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { errorText, sendDemoSms } from './api';
import { useClients } from './clients';
import { useSession } from './session';
import { Button, Empty, Heading, Loading, Notice } from './ui';

const samples = [
  'Banque Demo : Paiement carte de 42,500 TND chez Café Jasmin le 08/11/2026 à 14h28. Solde : 900,000 TND.',
  'Demo Bank: Payment of USD 12.99 at City Taxi on 2026-11-09 at 7:06 PM. Available balance USD 411.00.',
  'Paiement carte le 10-11-26 09:03 ; Montant : 1 234,56 EUR ; Marchand : Atelier Papeterie ; Réf. 9021',
];

export function SmsSender() {
  const { data: clients, pending, error, refresh } = useClients();
  const session = useSession();
  const [clientId, setClientId] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string }>();
  const recipient = clients?.find(client => client.id === clientId);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = message.trim();
    if (session.kind !== 'accountant' || !recipient || text.length < 3 || sending) return;
    setSending(true);
    setFeedback(undefined);
    try {
      await sendDemoSms(session.user, recipient.id, text);
      setFeedback({ tone: 'success', text: `Sent to ${recipient.displayName}. Waiting for the client to review and confirm.` });
    } catch (cause) {
      setFeedback({ tone: 'error', text: errorText(cause) });
    } finally {
      setSending(false);
    }
  }

  return <>
    <Heading eyebrow="Presentation tools" title="SMS sender">Send a simulated bank alert to the client app. The client reviews it before it reaches your accountant queue.</Heading>
    {pending ? <Loading label="Loading recipients…" /> : null}
    {error ? <div className="form-stack"><Notice tone="error">{error}</Notice><Button variant="secondary" onClick={refresh}>Retry loading clients</Button></div> : null}
    {clients?.length === 0 ? <Empty title="No linked recipients">Link a demo client before sending an alert.</Empty> : null}
    {clients?.length ? <form className="panel form-stack" onSubmit={event => void send(event)}>
      <label>Recipient<select value={recipient?.id ?? ''} onChange={event => setClientId(event.target.value)} required disabled={sending}>
        <option value="">Choose a client</option>
        {clients.map(client => <option value={client.id} key={client.id}>{client.displayName}</option>)}
      </select></label>
      <div className="flex flex-wrap gap-2" aria-label="Sample bank alerts">
        {samples.map((text, index) => <Button variant="secondary" key={text} disabled={sending} onClick={() => setMessage(text)}>Sample {index + 1}</Button>)}
      </div>
      <label>Bank message<textarea value={message} rows={5} maxLength={2000} minLength={3} required disabled={sending}
        onChange={event => setMessage(event.target.value)} placeholder="Choose a sample or paste a test bank alert." /></label>
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}
      <Button className="justify-self-start" type="submit" loading={sending} disabled={!recipient || message.trim().length < 3}>
        <Send size={16} aria-hidden="true" /> Send SMS
      </Button>
    </form> : null}
  </>;
}
