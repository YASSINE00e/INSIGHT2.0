import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Brand() {
  return <div className="brand"><span aria-hidden="true" className="brand-mark">in</span><span>INSIGHT <span className="brand-version">2.0</span></span></div>;
}

export function Button({ children, loading = false, variant = 'primary', className = '', ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; variant?: 'primary' | 'secondary' | 'warning' }) {
  return <button {...props} type={props.type ?? 'button'} disabled={props.disabled || loading}
    aria-busy={loading || undefined} className={`button button--${variant} ${className}`}>
    {loading ? <LoaderCircle className="spinner" size={16} aria-hidden="true" /> : null}{children}
  </button>;
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' | 'success' | 'warning' }) {
  return <div className={`notice notice--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function Loading({ label }: { label: string }) {
  return <p className="loading" role="status"><LoaderCircle size={18} className="spinner" aria-hidden="true" />{label}</p>;
}

export function Heading({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return <header className="page-heading"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{children ? <p className="muted">{children}</p> : null}</header>;
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <div className="empty"><strong>{title}</strong><p className="muted">{children}</p></div>;
}
