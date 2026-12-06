import { Redirect, Stack } from 'expo-router';
import { useSession } from '@/auth';
import { NotificationProvider } from '@/notifications';
import { SmsAutoProvider } from '@/sms-auto';
import { Loading, Page } from '@/ui';

export default function ClientLayout() {
  const session = useSession();
  if (session.state === 'loading') return <Page label="Client workspace" title="Getting your workspace ready"><Loading /></Page>;
  if (session.state !== 'client') return <Redirect href="/" />;
  return <SmsAutoProvider key={session.user.uid} user={session.user}>
    <NotificationProvider user={session.user}><Stack screenOptions={{ headerShown: false }} /></NotificationProvider>
  </SmsAutoProvider>;
}
