import { CircleAlert, CircleCheck, Inbox, Info, LoaderCircle, TriangleAlert } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Brand() {
  return <span className="brand"><img src={`${import.meta.env.BASE_URL}flowy-wordmark.png`} width="94" height="36" alt="Flowy" /></span>;
}

export function Button({ children, loading = false, variant = 'primary', className = '', ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; variant?: 'primary' | 'secondary' | 'warning' }) {
  return <button {...props} type={props.type ?? 'button'} disabled={props.disabled || loading}
    aria-busy={loading || undefined} className={`button button--${variant} ${className}`}>
    {loading ? <LoaderCircle className="spinner" size={16} aria-hidden="true" /> : null}{children}
  </button>;
}

const noticeIcons = { info: Info, error: CircleAlert, success: CircleCheck, warning: TriangleAlert };

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' | 'success' | 'warning' }) {
  const Icon = noticeIcons[tone];
  return <div className={`notice notice--${tone}`} role={tone === 'error' ? 'alert' : 'status'}><Icon size={17} aria-hidden="true" /><div>{children}</div></div>;
}

export function Loading({ label }: { label: string }) {
  return <p className="loading" role="status"><LoaderCircle size={18} className="spinner" aria-hidden="true" />{label}</p>;
}

export function Heading({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return <header className="page-heading"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{children ? <p className="muted">{children}</p> : null}</header>;
}

export function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="empty"><span className="empty-icon"><Inbox size={21} aria-hidden="true" /></span><strong>{title}</strong><p className="muted">{children}</p>{action}</div>;
}
