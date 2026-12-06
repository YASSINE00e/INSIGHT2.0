import type { ReviewFields, ReviewRow } from './types';
import { Notice } from './ui';

const confidenceThreshold = .78;
const timestampFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const sourceLabel = (source: ReviewFields['source']) => source === 'sms' ? 'Bank SMS' : 'Receipt or invoice';

const transactionFields = [
  ['Merchant', 'merchant', (f: ReviewFields) => f.merchant],
  ['Amount', 'amount', (f: ReviewFields) => `${f.amount} ${f.currency}`],
  ['Transaction date', 'date', (f: ReviewFields) => f.date],
  ['Transaction time', 'time', (f: ReviewFields) => f.time],
  ['Currency', 'currency', (f: ReviewFields) => f.currency],
  ['Direction', 'direction', (f: ReviewFields) => capitalize(f.direction)],
  ['Category', 'category', (f: ReviewFields) => capitalize(f.category)],
  ['Source', 'source', (f: ReviewFields) => sourceLabel(f.source)],
] as const;

export function TransactionDetails({ fields }: { fields: ReviewFields }) {
  return <section className="inspection-section" aria-label="Transaction details">
    <h3>Transaction details</h3>
    <p className="muted">Values as sent by the client. Check them against the original source.</p>
    <dl className="inspection-fields">
      {transactionFields.map(([label, field, display]) => {
        const value = display(fields);
        const score = fields.confidence[field];
        const recorded = value !== null && field !== 'source' && typeof score === 'number';
        const low = recorded && score < confidenceThreshold;
        return <div key={field}>
          <dt>{label}</dt>
          <dd>{value || 'Not captured'}
            {recorded ? <span className={`field-confidence ${low ? 'field-confidence--low' : ''}`}>
              {Math.round(score * 100)}% confidence{low ? ' · Check against source' : ''}
            </span> : null}
          </dd>
        </div>;
      })}
    </dl>
  </section>;
}

function timestamp(value: number | null) {
  return value && Number.isFinite(value) ? timestampFormat.format(value) : 'Not recorded';
}

export function SubmissionDetails({ row, clientName }: { row: ReviewRow; clientName: string }) {
  return <section className="inspection-section" aria-label="Submission details">
    <h3>Submission details</h3>
    <dl className="inspection-fields">
      <div><dt>Client</dt><dd>{clientName}</dd></div>
      <div><dt>Entry reference</dt><dd className="entry-reference">{row.id}</dd></div>
      <div><dt>First submitted</dt><dd>{timestamp(row.createdAt)}</dd></div>
      <div><dt>Last activity</dt><dd>{timestamp(row.updatedAt)}</dd></div>
    </dl>
  </section>;
}

export function ReviewGuidance({ row, cached }: { row: ReviewRow; cached: boolean }) {
  if (row.status === 'approved') return <Notice tone="success">This revision is approved and included in the client’s reports.</Notice>;
  if (row.status === 'flagged') return <Notice tone="warning">Waiting for the client to correct this entry and send a new revision.</Notice>;
  if (cached) return <Notice tone="warning">Reconnect before making a decision on this submission.</Notice>;
  if (!row.fields) return <Notice tone="warning">The financial details could not be decrypted. Retry loading the submissions before making a decision.</Notice>;
  if (!row.shareSource) return <Notice tone="warning">No original source was shared. Use <strong>Request correction → Missing information</strong> if you need the source to verify this entry.</Notice>;
  return <Notice><strong>Next step:</strong> Compare the merchant, date, amount, and currency with the original source. Approve when the details match, or request a correction if something is wrong or missing.</Notice>;
}
