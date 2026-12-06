import { FilePenLine, Send, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { errorText, generateDraft, publishSummary } from './api';
import { formatMinor, periodError } from './analytics';
import { FeedState, useWorkspace } from './ClientWorkspace';
import { PeriodInputs, useReports } from './reportControls';
import type { PublishedSummary } from './types';
import { Button, Notice } from './ui';
import './reports.css';

export function SummaryEditor() {
  const { client, user, period, setPeriod, rows, cached, editorDraft, setEditorDraft } = useWorkspace();
  const { reports, reportError } = useReports();
  const { text, feedback, source } = editorDraft;
  const [published, setPublished] = useState<PublishedSummary>();
  const [busy, setBusy] = useState<'draft' | 'publish'>();
  const [error, setError] = useState('');
  const key = `${period.startDate} / ${period.endDate}`;

  async function draft() {
    if (!reports.length || reportError || cached || busy) return;
    setBusy('draft'); setError(''); setPublished(undefined);
    try {
      const generated = await generateDraft(user, client.id, period, reports.map(report => report.aggregate));
      setEditorDraft({ text: generated.text, feedback: generated.feedback, source: { draft: generated, period: key } });
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(undefined); }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim() || !feedback.trim() || periodError(period) || cached || busy) return;
    setBusy('publish'); setError(''); setPublished(undefined);
    try {
      const sent = await publishSummary(user, client.id, period, text.trim(), feedback.trim());
      setPublished(sent); setEditorDraft({ text: '', feedback: '' });
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(undefined); }
  }

  return <div className="editor-layout">
    <section className="panel form-stack" aria-label="Summary editor">
      <div className="section-head"><div><h2>Summary editor</h2><p className="muted">Write a report or generate a draft from the approved figures for this period.</p></div>
        <Button variant="secondary" loading={busy === 'draft'} disabled={!reports.length || !!reportError || !!busy || cached} onClick={() => void draft()}>
          <Sparkles size={16} aria-hidden="true" /> AI draft summary
        </Button></div>
      <FeedState />
      {rows && !reports.length && !reportError ? <Notice>No approved entries in this period. You can still write the summary manually.</Notice> : null}
      {source ? <Notice tone={source.period === key ? 'info' : 'warning'}>
        {source.period === key ? `${source.draft.generator === 'llm' ? 'AI-generated' : 'Template'} draft ready. Review and edit it before sending.`
          : `This draft was created for ${source.period}. Review the figures before using it for a different period.`}
      </Notice> : null}
      {source?.draft.warnings.map(warning => <Notice key={warning} tone="warning">{warning}</Notice>)}
      <form className="form-stack" onSubmit={event => void publish(event)}>
        <div><label>Summary<textarea rows={7} required maxLength={3000} disabled={!!busy} value={text} aria-describedby="summary-length"
          onChange={event => { const value = event.target.value; setEditorDraft(old => ({ ...old, text: value })); }} placeholder="Describe the period’s main financial activity." /></label>
          <p id="summary-length" className="field-meta">{text.length} / 3,000 characters</p></div>
        <div><label>Client feedback<textarea rows={4} required maxLength={1500} disabled={!!busy} value={feedback} aria-describedby="feedback-length"
          onChange={event => { const value = event.target.value; setEditorDraft(old => ({ ...old, feedback: value })); }} placeholder="Offer specific next steps or requests for the client." /></label>
          <p id="feedback-length" className="field-meta">{feedback.length} / 1,500 characters</p></div>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="section-head"><p className="muted">This report will appear in {client.displayName}’s Summaries screen.</p>
          <Button type="submit" loading={busy === 'publish'} disabled={!text.trim() || !feedback.trim() || !!periodError(period) || !!busy || cached}>
            <Send size={16} aria-hidden="true" /> Send summary
          </Button></div>
      </form>
    </section>
    <aside className="panel form-stack editor-context" aria-label="Reporting context">
      <span className="stat-icon notice--success"><FilePenLine size={19} aria-hidden="true" /></span>
      <div><h2>Reporting context</h2><p className="muted">Recipient: {client.displayName}</p></div>
      <PeriodInputs period={period} setPeriod={setPeriod} disabled={!!busy} />
      {reportError && !periodError(period) ? <Notice tone="warning">{reportError}</Notice> : null}
      {reports.length ? <ul className="report-inputs" aria-label="Approved transactions used for this draft">
        {reports.map(({ aggregate }) => <li key={aggregate.currency}><strong>{aggregate.currency}</strong>
          <span>{aggregate.approvedCount} approved · {formatMinor(aggregate.expenseMinor, aggregate.currency)} spent</span></li>)}
      </ul> : null}
    </aside>
    {published ? <section className="panel form-stack" aria-label="Sent summary">
      <Notice tone="success">Summary sent to {client.displayName}.</Notice><h3>Sent summary</h3>
      <p className="whitespace-pre-wrap">{published.text}</p><h3>Feedback</h3><p className="whitespace-pre-wrap">{published.feedback}</p>
    </section> : null}
  </div>;
}
