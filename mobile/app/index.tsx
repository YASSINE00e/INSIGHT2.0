import { useState } from 'react';
import { Redirect } from 'expo-router';
import { authMessage, useSession } from '@/auth';
import { demoMode } from '@/firebase';
import { Body, Button, Card, Field, IconBadge, Loading, Notice, Page, Row, SectionTitle } from '@/ui';

export default function LoginScreen() {
  const session = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  async function login(useDemo = false) {
    setBusy(true);
    setError('');
    try {
      await session.login(useDemo ? 'client@insight.test' : email, useDemo ? 'insight-local-demo' : password);
      setPassword('');
      setShowPassword(false);
    } catch (cause) {
      setError(authMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true); setError('');
    try { await session.logout(); }
    catch { setError('Could not sign out. Try again.'); }
    finally { setBusy(false); }
  }

  if (session.state === 'client') return <Redirect href="/inbox" />;

  return <Page label="Client workspace" title="Get your books in order."
    subtitle="Turn receipts and bank alerts into records your accountant can review." footerSafe hero>
    {session.state === 'loading' ? <Loading label="Checking your session…" /> : null}
    {error ? <Notice tone="error">{error}</Notice> : null}
    {session.state === 'signed-out' ? <Card>
      <Row><IconBadge name="lock" tone="success" /><SectionTitle>Sign in to your account</SectionTitle></Row>
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address"
        autoCapitalize="none" autoComplete="email" editable={!busy} />
      <Field label="Password" value={password} onChangeText={setPassword} autoComplete="current-password"
        secureTextEntry={!showPassword} editable={!busy} autoCapitalize="none" autoCorrect={false}
        onSubmitEditing={() => { if (email.trim() && password && !busy) void login(); }} />
      <Row><Button label={showPassword ? 'Hide password' : 'Show password'} icon={showPassword ? 'eye-off' : 'eye'}
        onPress={() => setShowPassword(value => !value)} disabled={busy} variant="secondary" /></Row>
      <Button label="Sign in" icon="arrow-right" onPress={() => void login()} disabled={!email.trim() || !password} busy={busy} />
      {demoMode ? <><Body>Try the workflow with synthetic financial records.</Body>
        <Button label="Continue as Lina Ben Salem" onPress={() => void login(true)} disabled={busy} variant="secondary" /></> : null}
    </Card> : null}
    {session.state === 'blocked' || session.state === 'error' ? <Card>
      <Notice tone="warning">{session.message}</Notice>
      {session.state === 'error' ? <Button label="Retry" onPress={session.retry} /> : null}
      <Button label="Sign out" onPress={() => void logout()} busy={busy} variant="secondary" />
    </Card> : null}
  </Page>;
}
