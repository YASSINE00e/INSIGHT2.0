import { useState } from 'react';
import { authMessage, useSession } from '@/auth';
import { demoMode } from '@/firebase';
import { Body, Button, Card, Field, Loading, Notice, Page, SectionTitle } from '@/ui';

export default function LoginScreen() {
  const session = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function login(useDemo = false) {
    setBusy(true);
    setError('');
    try {
      await session.login(useDemo ? 'client@insight.test' : email, useDemo ? 'insight-local-demo' : password);
      setPassword('');
    } catch (cause) {
      setError(authMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return <Page label="INSIGHT / Client workspace" title="Get your books in order."
    subtitle="Capture bank alerts and receipts, then review what goes to your accountant." footerSafe>
    {session.state === 'loading' ? <Loading label="Checking your session…" /> : null}
    {session.state === 'signed-out' ? <Card>
      <SectionTitle>Sign in to your account</SectionTitle>
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address"
        autoCapitalize="none" autoComplete="email" editable={!busy} />
      <Field label="Password" value={password} onChangeText={setPassword} autoComplete="current-password"
        secureTextEntry editable={!busy} onSubmitEditing={() => { if (email.trim() && password && !busy) void login(); }} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label="Sign in" onPress={() => void login()} disabled={!email.trim() || !password} busy={busy} />
      {demoMode ? <Button label="Use demo client" onPress={() => void login(true)} disabled={busy} variant="secondary" /> : null}
    </Card> : null}
    {session.state === 'client' ? <Card><SectionTitle>{session.name}</SectionTitle><Body>You’re signed in.</Body>
      <Button label="Sign out" onPress={() => void session.logout()} variant="secondary" /></Card> : null}
    {session.state === 'blocked' || session.state === 'error' ? <Card>
      <Notice tone="warning">{session.message}</Notice>
      {session.state === 'error' ? <Button label="Retry" onPress={session.retry} /> : null}
      <Button label="Sign out" onPress={() => void session.logout()} variant="secondary" />
    </Card> : null}
  </Page>;
}
