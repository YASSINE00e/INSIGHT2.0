import type { User } from 'firebase/auth';
import { ArrowRight, Building2 } from 'lucide-react';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { errorText, getClients } from './api';
import type { Client } from './types';
import { Button, Empty, Heading, Loading, Notice } from './ui';
import './clients.css';

type ClientsState = { data: Client[] | null; pending: boolean; error: string; refresh: () => void };
const Context = createContext<ClientsState | null>(null);

export function ClientsProvider({ user, children }: { user: User; children: ReactNode }) {
  const [data, setData] = useState<Client[] | null>(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setPending(true); setError('');
    void getClients(user, controller.signal).then(clients => {
      if (!controller.signal.aborted) setData(clients);
    }, cause => {
      if (!controller.signal.aborted) setError(errorText(cause));
    }).finally(() => { if (!controller.signal.aborted) setPending(false); });
    return () => controller.abort();
  }, [user, attempt]);

  return <Context.Provider value={{ data, pending, error, refresh: () => setAttempt(value => value + 1) }}>
    {children}
  </Context.Provider>;
}

export function useClients() {
  const context = useContext(Context);
  if (!context) throw new Error('ClientsProvider is missing');
  return context;
}

export function ClientsPage() {
  const { data, pending, error, refresh } = useClients();
  return <>
    <div className="section-head"><Heading eyebrow="Portfolio" title="Linked clients">Choose a client to review submissions, explore approved activity, and send feedback.</Heading>
      <Button variant="secondary" disabled={pending} onClick={refresh}>Refresh clients</Button>
    </div>
    {pending && !data ? <Loading label="Loading linked clients…" /> : null}
    {error ? <Notice tone="error">{error}</Notice> : null}
    {data?.length === 0 ? <div className="panel"><Empty title="No active clients">Clients appear here when an administrator assigns an active link.</Empty></div> : null}
    {data && data.length > 0 ? <section className="client-grid" aria-label="Client portfolios">{data.map(client => <ClientCard key={client.id} client={client} />)}</section> : null}
  </>;
}

function ClientCard({ client }: { client: Client }) {
  return <article className="panel client-card">
    <div className="client-card-head"><div className="client-mark"><Building2 size={21} aria-hidden="true" /></div>
      <div><h2>{client.displayName}</h2><p className="muted">Active client link</p></div></div>
    <dl className="client-counts">
      <div><dt>Pending</dt><dd data-testid="pending-count">{client.counts.pending}</dd></div>
      <div><dt>Flagged</dt><dd data-testid="flagged-count">{client.counts.flagged}</dd></div>
      <div><dt>Approved</dt><dd data-testid="approved-count">{client.counts.approved}</dd></div>
    </dl>
    <Link className="button button--primary self-start" to={`/clients/${encodeURIComponent(client.id)}/review`}>
      Open {client.displayName}<ArrowRight size={16} aria-hidden="true" />
    </Link>
  </article>;
}
