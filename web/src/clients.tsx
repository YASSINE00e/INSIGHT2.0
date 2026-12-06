import type { User } from 'firebase/auth';
import { ArrowRight, Building2, CheckCircle2, Clock3, Flag, RefreshCw, Search } from 'lucide-react';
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
  const [search, setSearch] = useState('');
  const clients = data?.filter(client => client.displayName.toLowerCase().includes(search.trim().toLowerCase()));
  const totals = data?.reduce((counts, client) => ({ pending: counts.pending + client.counts.pending,
    flagged: counts.flagged + client.counts.flagged, approved: counts.approved + client.counts.approved }),
  { pending: 0, flagged: 0, approved: 0 });
  return <>
    <section className="portfolio-head">
      <Heading eyebrow="Client portfolio" title="Linked clients">See what needs your attention, then open a client to review their activity.</Heading>
      <Button variant="secondary" loading={pending} onClick={refresh}><RefreshCw size={16} aria-hidden="true" /> Refresh clients</Button>
    </section>
    {totals ? <dl className="portfolio-stats" aria-label="Portfolio totals">
      {([
        ['Pending review', totals.pending, Clock3, 'warning'],
        ['Flagged for correction', totals.flagged, Flag, 'error'],
        ['Approved', totals.approved, CheckCircle2, 'success'],
      ] as const).map(([label, count, Icon, tone]) => <div className="panel portfolio-stat" key={label}>
        <span className={`stat-icon notice--${tone}`}><Icon size={19} aria-hidden="true" /></span>
        <div><dt>{label}</dt><dd>{count}</dd></div>
      </div>)}
    </dl> : null}
    {pending && !data ? <Loading label="Loading linked clients…" /> : null}
    {error ? <Notice tone="error">{error}</Notice> : null}
    {data?.length === 0 ? <div className="panel"><Empty title="No active clients">Clients appear here when an administrator assigns an active link.</Empty></div> : null}
    {data && data.length > 0 ? <section className="form-stack" aria-labelledby="portfolio-directory">
      <div className="section-head portfolio-directory"><div><h2 id="portfolio-directory">Client directory</h2>
        <p className="muted">{clients?.length} of {data.length} linked</p></div>
        {data.length > 1 ? <label className="directory-search"><span className="sr-only">Search clients</span>
          <Search aria-hidden="true" size={17} /><input type="search" placeholder="Search clients" value={search} onChange={event => setSearch(event.target.value)} /></label> : null}
      </div>
      {clients?.length ? <div className="client-grid">{clients.map(client => <ClientCard key={client.id} client={client} />)}</div>
        : <div className="panel"><Empty title="No matching clients" action={<Button variant="secondary" onClick={() => setSearch('')}>Clear search</Button>}>Try a different client name.</Empty></div>}
    </section> : null}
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
