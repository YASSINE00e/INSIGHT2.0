import { ArrowUpRight, Check, FileImage, Flag, MessageSquareText, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { decide, errorText, type Decision } from './api';
import { FeedState, useWorkspace } from './ClientWorkspace';
import { useClients } from './clients';
import { ReviewEvidence } from './ReviewEvidence';
import { reviewLabels, type FlagReason, type ReviewRow, type ReviewStatus } from './types';
import { Button, Empty, Notice } from './ui';

type Filters = { status: ReviewStatus | 'all'; source: 'sms' | 'upload' | 'all'; term: string };
const initial: Filters = { status: 'sent', source: 'all', term: '' };

export function ReviewQueue() {
  const { rows, user, client, cached } = useWorkspace();
  const { refresh } = useClients();
  const [filters, setFilters] = useState(initial);
  const [selected, select] = useState<string | null>(null);
  const [success, setSuccess] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const normalized = filters.term.trim().toLowerCase();
  const list = useMemo(() => (rows ?? []).filter(row =>
      (filters.status === 'all' || row.status === filters.status)
      && (filters.source === 'all' || row.fields?.source === filters.source)
      && (!normalized || `${row.fields?.merchant ?? ''} ${row.fields?.currency ?? ''}`.toLowerCase().includes(normalized))),
  [rows, filters.status, filters.source, normalized]);
  const active = rows?.find(row => row.id === selected);
  const hasFilters = filters.term !== '' || filters.status !== 'all' || filters.source !== 'all';

  function close() {
    select(null);
    requestAnimationFrame(() => (trigger.current?.isConnected ? trigger.current : heading.current)?.focus());
  }

  async function review(row: ReviewRow, decision: Decision) {
    const result = await decide(user, client.id, row.id, decision);
    setSuccess(result.status === 'approved' ? `${row.fields?.merchant || 'Entry'} approved.`
      : `Correction sent to ${client.displayName}.`);
    select(null);
    requestAnimationFrame(() => heading.current?.focus());
    refresh();
  }

  return <>
    <section className="panel form-stack" aria-labelledby="review-title">
      <div className="section-head"><div><h2 ref={heading} tabIndex={-1} id="review-title">Review queue</h2><p className="muted">Inspect new submissions before approving them or requesting a correction.</p></div>
        {rows ? <span className="pill pill--neutral">{list.length} of {rows.length} shown</span> : null}</div>
      <div className="review-filters">
        <label>Status<select value={filters.status} onChange={event => setFilters({ ...filters, status: event.target.value as Filters['status'] })}>
          <option value="all">All statuses</option><option value="sent">Pending review</option>
          <option value="flagged">Flagged</option><option value="approved">Approved</option>
        </select></label>
        <label>Source<select value={filters.source} onChange={event => setFilters({ ...filters, source: event.target.value as Filters['source'] })}>
          <option value="all">All sources</option><option value="sms">Bank SMS</option><option value="upload">Receipt</option>
        </select></label>
        <label>Search<input type="search" placeholder="Merchant or currency" value={filters.term} onChange={event => setFilters({ ...filters, term: event.target.value })} /></label>
      </div>
      {success ? <Notice tone="success">{success}</Notice> : null}
      <FeedState />
      {rows && list.length === 0 ? rows.length === 0
        ? <Empty title="No submissions yet">Client entries appear here after they’re confirmed and sent securely.</Empty>
        : <Empty title="No matching submissions" action={hasFilters ? <Button variant="secondary" onClick={() => setFilters({ ...initial, status: 'all' })}>Show all submissions</Button> : null}>Change the filters to see more entries.</Empty> : null}
      {list.length ? <div className="table-wrap"><table className="review-table">
        <caption className="sr-only">Client submissions matching the selected filters</caption>
        <thead><tr><th scope="col">Merchant</th><th scope="col" className="expanded-column">Date</th><th scope="col">Amount</th><th scope="col" className="expanded-column">Source</th>
          <th scope="col">Status</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead>
        <tbody>{list.map(row => <tr key={row.id}>
          <th scope="row">{row.fields?.merchant || 'Submission'}<span className="compact-meta">{row.fields?.date || 'Date unavailable'}{row.fields ? ` · ${row.fields.source === 'sms' ? 'SMS' : 'Receipt'}` : ''}</span>
            <span className="compact-status"><Status row={row} /></span></th><td className="expanded-column">{row.fields?.date || '—'}</td>
          <td className="numeric">{row.fields ? `${row.fields.direction === 'income' ? '+' : ''}${row.fields.amount} ${row.fields.currency}` : '—'}</td>
          <td className="expanded-column">{row.fields?.source === 'sms' ? <span className="source"><MessageSquareText size={15} aria-hidden="true" /> SMS</span>
            : row.fields?.source === 'upload' ? <span className="source"><FileImage size={15} /> Receipt</span> : '—'}</td>
          <td className="expanded-column"><Status row={row} /></td>
          <td><Button variant="secondary" className="inspect-button" aria-haspopup="dialog" aria-label={`Inspect ${row.fields?.merchant || 'submission'}`}
            onClick={event => { trigger.current = event.currentTarget; setSuccess(''); select(row.id); }}><span>Inspect</span><ArrowUpRight size={16} aria-hidden="true" /></Button></td>
        </tr>)}</tbody>
      </table></div> : null}
    </section>
    {active ? <Inspection key={`${active.id}:${active.revision}`} row={active} cached={cached}
      onClose={close} onDecision={decision => review(active, decision)} /> : null}
  </>;
}

function Status({ row }: { row: ReviewRow }) { return <span className={`pill pill--${row.status}`}>{reviewLabels[row.status]}</span>; }

function Inspection({ row, cached, onClose, onDecision }: { row: ReviewRow; cached: boolean; onClose: () => void; onDecision: (decision: Decision) => Promise<void> }) {
  const { user, client } = useWorkspace();
  const [flagging, setFlagging] = useState(false);
  const [reason, setReason] = useState<FlagReason>('wrong');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const commentField = useRef<HTMLTextAreaElement>(null);
  const title = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => { if (element?.open) element.close(); };
  }, []);
  useEffect(() => { if (flagging) commentField.current?.focus(); }, [flagging]);
  const fields = row.fields;
  const scores = Object.entries(fields?.confidence ?? {}).filter(([field, value]) => field !== 'time' && value < .78);

  async function submit(action: 'approve' | 'flag') {
    setError(''); setBusy(true);
    try { await onDecision(action === 'approve' ? { action, expectedRevision: row.revision }
      : { action, expectedRevision: row.revision, reason, comment: comment.trim() }); }
    catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} className="inspection-dialog" aria-labelledby={title} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="inspection form-stack">
    <div className="section-head"><div><p className="eyebrow">Revision {row.revision}</p><h2 id={title} ref={heading} tabIndex={-1}>{fields?.merchant || 'Submission details'}</h2></div>
      <div className="flex items-center gap-2"><Status row={row} />
        <Button variant="secondary" disabled={busy} aria-label="Close inspection" onClick={onClose}><X size={16} /></Button></div></div>
    {fields ? <dl className="inspection-fields">
      <div><dt>Amount</dt><dd>{fields.amount} {fields.currency}</dd></div><div><dt>Date</dt><dd>{fields.date} {fields.time ?? ''}</dd></div>
      <div><dt>Direction</dt><dd>{fields.direction}</dd></div><div><dt>Category</dt><dd>{fields.category}</dd></div>
    </dl> : <Notice tone="warning">The financial details are not available for review yet.</Notice>}
    {fields ? <ReviewEvidence user={user} clientId={client.id} entryId={row.id} revision={row.revision}
      source={fields.source} shared={row.shareSource} /> : null}
    {scores.length ? <Notice tone="warning">Low confidence: {scores.map(([field, score]) => `${field} (${Math.round(score * 100)}%)`).join(', ')}.</Notice> : null}
    {row.accountantComment ? <Notice tone="warning">{row.flagReason === 'missing' ? 'Missing information' : 'Correction requested'}: {row.accountantComment}</Notice> : null}
    {error ? <Notice tone="error">{error}</Notice> : null}
    {row.status === 'sent' && fields ? flagging ? <form className="form-stack" onSubmit={event => { event.preventDefault(); if (comment.trim() && !busy) void submit('flag'); }}>
      <label>What needs attention?<select disabled={busy} value={reason} onChange={event => setReason(event.target.value as FlagReason)}>
        <option value="wrong">Incorrect information</option><option value="missing">Missing information</option>
      </select></label>
      <label>Comment for the client<textarea ref={commentField} rows={3} required maxLength={1000} value={comment} disabled={busy}
        onChange={event => setComment(event.target.value)} placeholder="Explain what to fix or what information is missing." /></label>
      <div className="flex flex-wrap gap-2"><Button type="submit" variant="warning" loading={busy} disabled={!comment.trim() || cached}>Send correction request</Button>
        <Button variant="secondary" disabled={busy} onClick={() => setFlagging(false)}>Cancel</Button></div>
    </form> : <div className="flex flex-wrap gap-2">
      <Button loading={busy} disabled={cached} onClick={() => void submit('approve')}><Check size={17} /> Approve entry</Button>
      <Button variant="warning" disabled={busy || cached} onClick={() => setFlagging(true)}><Flag size={16} /> Request correction</Button>
    </div> : null}
    </div>
  </dialog>;
}
