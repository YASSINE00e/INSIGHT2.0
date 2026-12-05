import type { User } from 'firebase/auth';
import { collection, onSnapshot, query, where, type DocumentData } from 'firebase/firestore';
import { ArrowLeft, ChartNoAxesCombined, ClipboardCheck, FilePenLine } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom';
import { useClients } from './clients';
import { db, demoMode } from './firebase';
import { useSession } from './session';
import { currencyCodes, type Client, type Period, type ReviewFields, type ReviewRow } from './types';
import { Button, Empty, Heading, Loading, Notice } from './ui';
import './workspace.css';

type Workspace = {
  client: Client; user: User; rows: ReviewRow[] | null; cached: boolean; error: string; retry: () => void;
  period: Period; setPeriod: (value: Period) => void;
};

export function useWorkspace() { return useOutletContext<Workspace>(); }

export function ClientWorkspace() {
  const { clientId } = useParams();
  const session = useSession();
  const { data, error, refresh } = useClients();
  if (session.kind !== 'accountant') return null;
  const client = data?.find(row => row.id === clientId);
  if (!client) return <>
    <Link to="/" className="back-link"><ArrowLeft size={16} /> All clients</Link>
    {error ? <><Notice tone="error">{error}</Notice><Button onClick={refresh} variant="secondary">Retry clients</Button></>
      : !data ? <Loading label="Checking client access…" />
        : <div className="panel"><Empty title="Client unavailable">This client does not have an active link to your account.</Empty></div>}
  </>;
  return <WorkspaceView key={client.id} user={session.user} client={client} />;
}

function WorkspaceView({ user, client }: { user: User; client: Client }) {
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [cached, setCached] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [period, setPeriod] = useState<Period>(() => {
    const today = new Date();
    const year = today.getFullYear(), month = today.getMonth();
    const first = (offset: number) => new Date(Date.UTC(year, month + offset, 1)).toISOString().slice(0, 10);
    return { startDate: first(-2), endDate: first(1) };
  });

  useEffect(() => onSnapshot(query(collection(db, 'clients', client.id, 'submissions'), where('accountantId', '==', user.uid)),
    { includeMetadataChanges: true }, snapshot => {
      const found = snapshot.docs.map(doc => toRow(doc.id, doc.data(), client.id, user.uid)).filter(row => row !== null);
      setRows(found.sort((left, right) => right.createdAt - left.createdAt || left.id.localeCompare(right.id)));
      setCached(snapshot.metadata.fromCache);
      setError('');
    }, cause => {
      setRows(null);
      setError(cause.code === 'permission-denied' ? 'Your access to these submissions is no longer available.'
        : 'Could not load submissions. Check your connection and retry.');
    }), [client.id, user.uid, attempt]);

  const retry = () => { setError(''); setAttempt(value => value + 1); };
  return <>
    <Link to="/" className="back-link"><ArrowLeft size={16} aria-hidden="true" /> All clients</Link>
    <Heading eyebrow="Client workspace" title={client.displayName}>Review submissions and communicate with this client.</Heading>
    <nav className="client-tabs" aria-label="Client workspace sections">
      <NavLink to="review"><ClipboardCheck size={17} aria-hidden="true" /> Review queue</NavLink>
      <NavLink to="insights"><ChartNoAxesCombined size={17} aria-hidden="true" /> Insights</NavLink>
      <NavLink to="summary"><FilePenLine size={17} aria-hidden="true" /> Summary editor</NavLink>
    </nav>
    {cached && !error ? <div className="mb-4"><Notice>Showing cached submissions while waiting for Firebase.</Notice></div> : null}
    <Outlet context={{ client, user, rows, cached, error, retry, period, setPeriod } satisfies Workspace} />
  </>;
}

function toRow(id: string, data: DocumentData, clientId: string, accountantId: string): ReviewRow | null {
  if (data.clientId !== clientId || data.accountantId !== accountantId || !Number.isSafeInteger(data.revision)
    || !['sent', 'approved', 'flagged'].includes(data.status)) return null;
  return { id, status: data.status, revision: data.revision,
    accountantComment: typeof data.accountantComment === 'string' ? data.accountantComment : null,
    flagReason: data.flagReason === 'wrong' || data.flagReason === 'missing' ? data.flagReason : null,
    createdAt: data.createdAt?.toMillis?.() ?? 0,
    // Real submissions are intentionally never interpreted as plaintext previews.
    fields: demoMode ? demoFields(data.demoPreview) : null };
}

function demoFields(value: unknown): ReviewFields | null {
  if (!value || typeof value !== 'object') return null;
  const fields = value as Partial<ReviewFields>;
  if (!fields.currency || !currencyCodes.includes(fields.currency) || typeof fields.amount !== 'string'
    || typeof fields.date !== 'string' || typeof fields.merchant !== 'string'
    || (fields.source !== 'sms' && fields.source !== 'upload')
    || (fields.direction !== 'expense' && fields.direction !== 'income')) return null;
  return { ...fields, confidence: fields.confidence ?? {} } as ReviewFields;
}

export function FeedState() {
  const { rows, error, retry } = useWorkspace();
  if (error) return <div className="panel form-stack"><Notice tone="error">{error}</Notice>
    <Button onClick={retry} variant="secondary" className="justify-self-start">Retry submissions</Button></div>;
  return rows ? null : <Loading label="Loading submissions…" />;
}
