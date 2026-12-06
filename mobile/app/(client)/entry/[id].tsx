import { useState } from 'react';
import type { User } from 'firebase/auth';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { errorMessage, updateEntry, type ReviewAction } from '@/api';
import { useSession } from '@/auth';
import { deliverConfirmed } from '@/delivery';
import { categories, currencies, directions, statusStyle, type EntryFields, type Transaction } from '@/domain';
import { useClientEntry } from '@/replica';
import { normalizeFields, toFields } from '@/review';
import { Body, Button, Card, Chip, Field, IconBadge, Loading, Notice, Page, Row, SectionTitle, color } from '@/ui';

const LOW = 0.78;
const textFields = [
  { key: 'merchant', label: 'Merchant', placeholder: 'Example: Café Jasmin' },
  { key: 'date', label: 'Date', placeholder: 'YYYY-MM-DD' },
  { key: 'time', label: 'Time (optional)', placeholder: 'HH:MM' },
  { key: 'amount', label: 'Amount', placeholder: '0.00' },
] as const;

export default function ReviewScreen() {
  const session = useSession();
  const { id } = useLocalSearchParams<{ id?: string }>();
  if (session.state !== 'client') return null;
  return <ReviewEntry key={`${session.user.uid}:${id}`} id={id || ''} user={session.user} />;
}

function ReviewEntry({ user, id }: { user: User; id: string }) {
  const router = useRouter();
  const replica = useClientEntry<Transaction>(user.uid, id);
  return <Page label="Validate" title="Review transaction" footerSafe
    subtitle="Check the highlighted fields against the original before confirming.">
    <Button label="Back to inbox" icon="arrow-left" variant="secondary" onPress={() => router.replace('/inbox')} />
    {replica.loading ? <Loading label="Loading transaction…" /> : null}
    {replica.cached ? <Notice tone="info">Waiting for Firebase. Changes need a connection to save.</Notice> : null}
    {replica.error ? <Card><Notice tone="error">{replica.error}</Notice><Button label="Retry" onPress={replica.retry} /></Card> : null}
    {replica.data === null && !replica.cached ? <Notice tone="warning">This transaction was not found.</Notice> : null}
    {replica.data ? <Editor entry={replica.data} user={user} /> : null}
  </Page>;
}

function Editor({ entry, user }: { entry: Transaction; user: User }) {
  const [fields, setFields] = useState(() => toFields(entry));
  const [busy, setBusy] = useState<ReviewAction | 'send'>();
  const [errors, setErrors] = useState<Partial<Record<keyof EntryFields, string>>>({});
  const [failure, setFailure] = useState('');
  const [result, setResult] = useState('');
  const [askReject, setAskReject] = useState(false);
  const [confirmedDraft, setConfirmedDraft] = useState<Transaction>();
  const [localStatus, setLocalStatus] = useState<{ before: Transaction; value: Transaction['status'] }>();
  const status = localStatus?.before === entry ? localStatus.value : entry.status;
  const editable = status === 'pending_client' || status === 'flagged' || status === 'confirmed';
  const [label, tone] = statusStyle[status];
  const savedForDelivery = entry.status === 'confirmed' ? entry : confirmedDraft;
  const canRetry = status === 'confirmed' && savedForDelivery && JSON.stringify(fields) === JSON.stringify(toFields(savedForDelivery));

  async function send(saved: Transaction) {
    setBusy('send'); setFailure(''); setResult('');
    try {
      const receipt = await deliverConfirmed(user, saved);
      setLocalStatus({ before: entry, value: receipt.status });
      setResult(`Encrypted entry sent to your accountant · revision ${receipt.revision}.`);
    } catch (cause) {
      setFailure(errorMessage(cause));
      setResult('Your confirmation was saved. You can retry secure delivery.');
    } finally { setBusy(undefined); }
  }

  function edit<K extends keyof EntryFields>(key: K, value: EntryFields[K]) {
    setFields(previous => ({ ...previous, [key]: value }));
    setErrors(previous => ({ ...previous, [key]: undefined }));
    setResult('');
  }

  async function persist(action: ReviewAction) {
    if (busy || !editable) return;
    const checked = normalizeFields(fields, action === 'confirm');
    setErrors(action === 'reject' ? {} : checked.errors);
    setFailure('');
    setResult('');
    if (action !== 'reject' && Object.keys(checked.errors).length) {
      setFailure('Check the highlighted fields before continuing.');
      return;
    }
    setBusy(action);
    try {
      const saved = await updateEntry(user, entry.id, action, action === 'reject' ? undefined : checked.value);
      setFields(toFields(saved));
      setLocalStatus({ before: entry, value: saved.status });
      setAskReject(false);
      if (action === 'confirm') { setConfirmedDraft(saved); await send(saved); }
      else setResult(action === 'reject' ? 'Rejected. This entry will not go to your accountant.' : 'Draft saved.');
    } catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(undefined); }
  }

  function needsReview(key: keyof EntryFields) {
    return editable && !(key === 'time' && !entry.time) && entry.confidence[key] < LOW;
  }
  function hintFor(key: keyof EntryFields) {
    return errors[key] || (needsReview(key) ? `Needs verification · ${Math.round(entry.confidence[key] * 100)}% confidence` : undefined);
  }

  function choice<K extends 'currency' | 'direction' | 'category'>(key: K, title: string, options: readonly NonNullable<EntryFields[K]>[]) {
    return <>
      <Text style={styles.label}>{title}</Text>
      <Row>{options.map(option => {
        const selected = fields[key] === option;
        return <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected, disabled: !!busy || !editable }}
          disabled={!!busy || !editable} onPress={() => edit(key, option)}
          style={[styles.choice, needsReview(key) && styles.low, selected && styles.selected]}>
          <Text style={[styles.choiceText, selected && styles.selectedText]}>{option}</Text>
        </Pressable>;
      })}</Row>
      {hintFor(key) ? <Notice tone="warning">{hintFor(key)}</Notice> : null}
    </>;
  }

  return <>
    <Row><Chip label={label} tone={tone} /><Chip label={entry.source === 'sms' ? 'Bank SMS' : 'Receipt'} /></Row>
    {entry.duplicateOf ? <Notice tone="warning">Possible duplicate. Compare this draft with the earlier one before confirming.</Notice> : null}
    {entry.accountantComment ? <Card emphasized><Row><IconBadge name="flag" tone="warning" /><SectionTitle>Accountant’s feedback</SectionTitle></Row>
      <Body>{entry.accountantComment}</Body></Card> : null}
    <Card><Row><IconBadge name="list" /><SectionTitle>Transaction details</SectionTitle></Row>
      {textFields.map(({ key, label: fieldLabel, placeholder }) => <Field key={key} label={fieldLabel} placeholder={placeholder}
        value={fields[key] || ''} onChangeText={value => edit(key, value)}
        keyboardType={key === 'amount' ? 'decimal-pad' : 'default'}
        editable={editable && !busy} warning={!!errors[key] || needsReview(key)} hint={hintFor(key)}
        maxLength={key === 'merchant' ? 120 : 25} />)}
      {choice('currency', 'Currency', currencies)}
    </Card>
    <Card><Row><IconBadge name="tag" /><SectionTitle>Classification</SectionTitle></Row>
      {choice('direction', 'Direction', directions)}
      {choice('category', 'Category', categories)}
    </Card>
    {entry.rawSource.kind === 'sms' ? <Card><Row><IconBadge name="message-square" tone="neutral" /><SectionTitle>Original bank message</SectionTitle></Row>
      <Body>{entry.rawSource.text}</Body></Card> : null}
    {failure ? <Notice tone="error">{failure}</Notice> : null}
    {result ? <Notice tone={status === 'rejected' ? 'neutral' : 'success'}>{result}</Notice> : null}
    {editable ? <Card emphasized><SectionTitle>Review decision</SectionTitle>
      <Body>Sending encrypts the transaction fields and shares the original {entry.source === 'sms' ? 'bank SMS' : 'receipt or invoice'} with your linked accountant for review.</Body>
      {canRetry ? <Button label={busy === 'send' ? 'Encrypting and sending…' : 'Retry secure delivery'} icon="lock" busy={busy === 'send'}
        disabled={!!busy} onPress={() => { if (savedForDelivery) void send(savedForDelivery); }} />
        : <Button label={busy === 'send' ? 'Encrypting and sending…' : status === 'flagged' ? 'Confirm correction and send' : 'Confirm and send securely'} icon="lock"
          busy={busy === 'confirm' || busy === 'send'} disabled={!!busy} onPress={() => void persist('confirm')} />}
      <Button label="Save draft" icon="save" variant="secondary" busy={busy === 'save'} disabled={!!busy} onPress={() => void persist('save')} />
      {askReject ? <><Notice tone="warning">Rejecting removes this entry from your review queue.</Notice>
        <Button label="Yes, reject" variant="danger" busy={busy === 'reject'} disabled={!!busy} onPress={() => void persist('reject')} />
        <Button label="Keep entry" variant="secondary" disabled={!!busy} onPress={() => setAskReject(false)} />
      </> : <Button label="Reject entry" variant="danger" disabled={!!busy} onPress={() => setAskReject(true)} />}
    </Card> : null}
  </>;
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontWeight: '700', color: color.text },
  choice: { minHeight: 46, justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: color.border, paddingHorizontal: 12 },
  choiceText: { color: color.text, fontWeight: '600', textTransform: 'capitalize' },
  low: { backgroundColor: color.amber }, selected: { backgroundColor: color.dark, borderColor: color.dark },
  selectedText: { color: color.white },
});
