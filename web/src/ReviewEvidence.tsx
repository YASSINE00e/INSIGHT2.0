import type { User } from 'firebase/auth';
import { Download, FileText, MessageSquareText } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { errorText, getReviewSource, type ReviewSource } from './api';
import { Button, Loading, Notice } from './ui';

type EvidenceProps = { user: User; clientId: string; entryId: string; revision: number; source: 'sms' | 'upload'; shared: boolean };
type Preview = Extract<ReviewSource, { kind: 'sms' }> | { kind: 'document'; url: string; filename: string; image: boolean };

export function ReviewEvidence({ shared, source, ...entry }: EvidenceProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <section className="review-evidence" aria-label="Original source">
    <div className="flex items-center gap-2">
      {source === 'sms' ? <MessageSquareText size={16} aria-hidden="true" /> : <FileText size={16} aria-hidden="true" />}
      <h3>{source === 'sms' ? 'Original bank SMS' : 'Original receipt or invoice'}</h3>
    </div>
    {shared ? <>
      <Button variant="secondary" className="justify-self-start" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
        {open ? 'Hide original source' : 'View original source'}
      </Button>
      <div id={id} hidden={!open}>{open ? <SourcePreview {...entry} /> : null}</div>
    </> : <p className="muted">This revision was sent without the original source.</p>}
  </section>;
}

function SourcePreview({ user, clientId, entryId, revision }: Omit<EvidenceProps, 'source' | 'shared'>) {
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    getReviewSource(user, clientId, entryId, revision, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (result.kind === 'sms') setPreview(result);
      else {
        url = URL.createObjectURL(result.file);
        setPreview({ kind: 'document', url, filename: result.filename, image: result.image });
      }
    }).catch(cause => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [user, clientId, entryId, revision, attempt]);

  if (error) return <div className="form-stack"><Notice tone="error">{error}</Notice>
    <Button variant="secondary" className="justify-self-start" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Retry loading source</Button>
  </div>;
  if (!preview) return <Loading label="Loading original source…" />;
  if (preview.kind === 'sms') return <p className="review-evidence-message">{preview.text}</p>;
  return <div className="form-stack">
    {preview.image ? <img className="review-evidence-image" src={preview.url} alt="Original receipt or invoice uploaded by the client" /> :
      <p className="muted">The original PDF is ready to download for review.</p>}
    <a className="button button--secondary justify-self-start" href={preview.url} download={preview.filename}>
      <Download size={16} aria-hidden="true" /> {preview.image ? 'Download original image' : 'Download original PDF'}
    </a>
  </div>;
}
