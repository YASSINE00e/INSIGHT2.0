import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Login } from './Login';
import { SessionProvider, useSession } from './session';
import { WorkspaceShell } from './Shell';
import { Heading } from './ui';
import './styles.css';

function AccountantGate({ children }: { children: ReactNode }) {
  const session = useSession();
  return session.kind === 'accountant' ? <div key={session.user.uid}>{children}</div> : <Login />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><SessionProvider>
  <AccountantGate><Routes><Route element={<WorkspaceShell />}>
    <Route index element={<Heading eyebrow="Workspace" title="Welcome to INSIGHT">You’re signed in as an accountant.</Heading>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route></Routes></AccountantGate>
</SessionProvider></BrowserRouter></StrictMode>);
