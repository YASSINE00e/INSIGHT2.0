import type { User } from 'firebase/auth';
import { collection, onSnapshot, query, where, type DocumentData } from 'firebase/firestore';
import { ArrowLeft, ChartNoAxesCombined, ClipboardCheck, FilePenLine } from 'lucide-react';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom';
import { getLinkKey } from './api';
import { useClients } from './clients';
import { importLinkKey, openSubmission, validReviewFields } from './envelope';
import { db, demoMode } from './firebase';
import { useSession } from './session';
import type { Client, Period, ReviewRow, SummaryDraft } from './types';
import { Button, Empty, Heading, Loading, Notice } from './ui';
import './workspace.css';

type EditorDraft = { text: string; feedback: string; source?: { draft: SummaryDraft; period: string } };
type Workspace = {
  client: Client; user: User; rows: ReviewRow[] | null; cached: boolean; error: string; retry: () => void;
  period: Period; setPeriod: (value: Period) => void;
  editorDraft: EditorDraft; setEditorDraft: Dispatch<SetStateAction<EditorDraft>>;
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
  const [locked, setLocked] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [editorDraft, setEditorDraft] = useState<EditorDraft>({ text: '', feedback: '' });
  const [period, setPeriod] = useState<Period>(() => {
    const today = new Date();
    const year = today.getFullYear(), month = today.getMonth();
    const first = (offset: number) => new Date(Date.UTC(year, month + offset, 1)).toISOString().slice(0, 10);
    return { startDate: first(-2), endDate: first(1) };
  });

  useEffect(() => {
    const controller = new AbortController();
    const keys = new Map<string, Promise<CryptoKey>>();
    let update = 0;
    function keyFor(version: string) {
      let pending = keys.get(version);
      if (!pending) {
        pending = getLinkKey(user, client.id, version, controller.signal).then(response => {
          if (response.keyVersion !== version) throw new Error('Link key version mismatch.');
          return importLinkKey(response.key);
        }).catch(error => { keys.delete(version); throw error; });
        keys.set(version, pending);
      }
      return pending;
    }
    const stop = onSnapshot(query(collection(db, 'clients', client.id, 'submissions'), where('accountantId', '==', user.uid)),
      { includeMetadataChanges: true }, snapshot => {
        const sequence = ++update;
        void Promise.all(snapshot.docs.map(async doc => {
          const data = doc.data();
          const row = toRow(doc.id, data, client.id, user.uid);
          if (!row) return null;
          if (typeof data.keyVersion === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(data.keyVersion)
            && typeof data.nonce === 'string' && typeof data.ciphertext === 'string') {
            try {
              row.fields = await openSubmission(await keyFor(data.keyVersion), {
                clientId: client.id, accountantId: user.uid, entryId: doc.id, revision: row.revision,
                keyVersion: data.keyVersion, nonce: data.nonce, ciphertext: data.ciphertext,
              });
            } catch { /* A failed envelope stays visible without reviewable fields. */ }
          } else if (demoMode && !data.keyVersion && !data.nonce && !data.ciphertext) {
            row.fields = validReviewFields(data.demoPreview);
          }
          return row;
        })).then(resolved => {
          if (controller.signal.aborted || sequence !== update) return;
          const found = resolved.filter(row => row !== null);
          setRows(found.sort((left, right) => right.createdAt - left.createdAt || left.id.localeCompare(right.id)));
          setLocked(found.filter(row => !row.fields).length);
          setCached(snapshot.metadata.fromCache);
          setError('');
        });
      }, cause => {
      update++;
      controller.abort();
      keys.clear();
      setRows(null);
      setLocked(0);
      setError(cause.code === 'permission-denied' ? 'Your access to these submissions is no longer available.'
        : 'Could not load submissions. Check your connection and retry.');
    });
    return () => { stop(); controller.abort(); keys.clear(); };
  }, [client.id, user, attempt]);

  const retry = () => { setError(''); setAttempt(value => value + 1); };
  return <>
    <header className="panel client-workspace-head">
      <Link to="/" className="back-link"><ArrowLeft size={16} aria-hidden="true" /> All clients</Link>
      <div className="client-heading-row">
        <Heading eyebrow="Client workspace" title={client.displayName}>Review submissions, assess approved activity, and send feedback.</Heading>
        {rows ? <span className="pill pill--sent">{rows.filter(row => row.status === 'sent').length} pending review</span> : null}
      </div>
      <nav className="client-tabs" aria-label="Client workspace sections">
      <NavLink to="review"><ClipboardCheck size={17} aria-hidden="true" /> Review queue</NavLink>
      <NavLink to="insights"><ChartNoAxesCombined size={17} aria-hidden="true" /> Insights</NavLink>
      <NavLink to="summary"><FilePenLine size={17} aria-hidden="true" /> Summary editor</NavLink>
      </nav>
    </header>
    {cached && !error ? <Notice>Showing cached submissions while waiting for Firebase.</Notice> : null}
    {locked ? <div className="flex flex-wrap items-center gap-2"><Notice tone="warning">
      {locked} {locked === 1 ? 'entry could' : 'entries could'} not be decrypted. These entries are excluded from review and charts.
    </Notice><Button variant="secondary" onClick={retry}>Retry decryption</Button></div> : null}
    <Outlet context={{ client, user, rows, cached, error, retry, period, setPeriod, editorDraft, setEditorDraft } satisfies Workspace} />
  </>;
}

function toRow(id: string, data: DocumentData, clientId: string, accountantId: string): ReviewRow | null {
  if (data.clientId !== clientId || data.accountantId !== accountantId || !Number.isSafeInteger(data.revision)
    || !['sent', 'approved', 'flagged'].includes(data.status)) return null;
  return { id, status: data.status, revision: data.revision, shareSource: data.shareSource === true,
    accountantComment: typeof data.accountantComment === 'string' ? data.accountantComment : null,
    flagReason: data.flagReason === 'wrong' || data.flagReason === 'missing' ? data.flagReason : null,
    createdAt: data.createdAt?.toMillis?.() ?? 0, updatedAt: data.updatedAt?.toMillis?.() ?? null, fields: null };
}

export function FeedState() {
  const { rows, error, retry } = useWorkspace();
  if (error) return <div className="panel form-stack"><Notice tone="error">{error}</Notice>
    <Button onClick={retry} variant="secondary" className="justify-self-start">Retry submissions</Button></div>;
  return rows ? null : <Loading label="Loading submissions…" />;
}
