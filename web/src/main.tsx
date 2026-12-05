import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ClientsPage, ClientsProvider } from './clients';
import { Login } from './Login';
import { SessionProvider, useSession } from './session';
import { WorkspaceShell } from './Shell';
import './styles.css';

function AccountantGate({ children }: { children: ReactNode }) {
  const session = useSession();
  return session.kind === 'accountant' ? <ClientsProvider key={session.user.uid} user={session.user}>{children}</ClientsProvider> : <Login />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><SessionProvider>
  <AccountantGate><Routes><Route element={<WorkspaceShell />}>
    <Route index element={<ClientsPage />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route></Routes></AccountantGate>
</SessionProvider></BrowserRouter></StrictMode>);
