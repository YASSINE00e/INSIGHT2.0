import { lazy, StrictMode, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ClientWorkspace } from './ClientWorkspace';
import { ClientsPage, ClientsProvider } from './clients';
import { demoMode } from './firebase';
import { Login } from './Login';
import { ReviewQueue } from './Review';
import { SessionProvider, useSession } from './session';
import { WorkspaceShell } from './Shell';
import { SmsSender } from './SmsSender';
import { SummaryEditor } from './SummaryEditor';
import { Loading } from './ui';
import './styles.css';

const Dashboard = lazy(() => import('./Dashboard'));

function AccountantGate({ children }: { children: ReactNode }) {
  const session = useSession();
  return session.kind === 'accountant' ? <ClientsProvider key={session.user.uid} user={session.user}>{children}</ClientsProvider> : <Login />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><SessionProvider>
  <AccountantGate><Routes><Route element={<WorkspaceShell />}>
    <Route index element={<ClientsPage />} />
    {demoMode ? <Route path="demo/sms-sender" element={<SmsSender />} /> : null}
    <Route path="clients/:clientId" element={<ClientWorkspace />}>
      <Route index element={<Navigate to="review" replace />} />
      <Route path="review" element={<ReviewQueue />} />
      <Route path="insights" element={<Suspense fallback={<Loading label="Loading charts…" />}><Dashboard /></Suspense>} />
      <Route path="summary" element={<SummaryEditor />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route></Routes></AccountantGate>
</SessionProvider></BrowserRouter></StrictMode>);
