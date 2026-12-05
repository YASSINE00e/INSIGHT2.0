import { Redirect, Stack } from 'expo-router';
import { useSession } from '@/auth';
import { Loading, Page } from '@/ui';

export default function ClientLayout() {
  const session = useSession();
  if (session.state === 'loading') return <Page label="INSIGHT" title="Client workspace"><Loading /></Page>;
  if (session.state !== 'client') return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
