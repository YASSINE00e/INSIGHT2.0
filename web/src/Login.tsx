import { ArrowRight, ChartNoAxesCombined, ClipboardCheck, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { demoMode } from './firebase';
import { useSession } from './session';
import { Brand, Button, Loading, Notice } from './ui';

export function Login() {
  const session = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [visible, setVisible] = useState(false);

  async function enter(useDemo = false) {
    setBusy(true); setError('');
    try {
      await session.login(useDemo ? 'accountant@insight.test' : email, useDemo ? 'insight-local-demo' : password);
      setPassword('');
    } catch (cause) {
      const code = (cause as { code?: string })?.code;
      setError(code === 'auth/network-request-failed' ? 'Cannot reach Firebase. Check your connection and retry.'
        : code === 'auth/too-many-requests' ? 'Too many sign-in attempts. Wait a moment and try again.'
          : 'Sign-in failed. Check your email and password.');
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy) void enter();
  }

  async function leave() {
    setBusy(true); setError('');
    try { await session.logout(); }
    catch { setError('Could not sign out. Please retry.'); }
    finally { setBusy(false); }
  }

  return <main className="login-shell">
    <section className="login-story">
      <Brand />
      <div><p className="eyebrow">Accountant workspace</p>
        <h1>A clearer view of each client’s books.</h1>
        <p className="story-caption">Review submitted activity, see what’s driving cash flow, and send feedback your clients can act on.</p>
        <ul className="story-list">
          <li><ClipboardCheck size={22} aria-hidden="true" /> Review and flag client submissions</li>
          <li><ChartNoAxesCombined size={22} aria-hidden="true" /> Analyze approved transactions</li>
          <li><ShieldCheck size={22} aria-hidden="true" /> Work within your assigned client links</li>
        </ul>
      </div>
      <span className="story-footer">Flowy <span aria-hidden="true">/</span> AI for accounting</span>
    </section>
    <section className="login-form-wrap" aria-label="Accountant sign-in">
      <div className="login-form-card">
        <span className="login-emblem"><ShieldCheck size={23} aria-hidden="true" /></span>
        <div><p className="eyebrow">Professional access</p><h2>Sign in</h2><p className="muted">Use your accountant account to continue.</p></div>
        {session.kind === 'checking' ? <Loading label="Checking your session…" /> : null}
        {error && <Notice tone="error">{error}</Notice>}
        {session.kind === 'signed-out' ? <form className="form-stack" onSubmit={submit}>
          <label>Email address<input required type="email" autoComplete="email" value={email} disabled={busy} onChange={event => setEmail(event.target.value)} /></label>
          <div className="password-field"><label htmlFor="accountant-password">Password</label><div className="password-input">
            <input id="accountant-password" required type={visible ? 'text' : 'password'} autoComplete="current-password"
              value={password} disabled={busy} onChange={event => setPassword(event.target.value)} />
            <button type="button" className="password-toggle" aria-controls="accountant-password"
              aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(value => !value)}>
              {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
            </button></div></div>
          <Button type="submit" loading={busy}>Sign in <ArrowRight size={17} aria-hidden="true" /></Button>
          {demoMode && <div className="login-demo"><p className="muted">Just exploring? Use the sample workspace.</p>
            <Button variant="secondary" disabled={busy} onClick={() => void enter(true)}>Use demo accountant</Button></div>}
        </form> : null}
        {session.kind === 'blocked' || session.kind === 'unavailable' ? <div className="form-stack">
          <Notice tone="warning">{session.message}</Notice>
          {session.kind === 'unavailable' ? <Button onClick={session.retry}>Retry connection</Button> : null}
          <Button variant="secondary" loading={busy} onClick={() => void leave()}>Sign out</Button>
        </div> : null}
      </div>
    </section>
  </main>;
}
