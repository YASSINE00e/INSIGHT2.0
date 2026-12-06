import { BriefcaseBusiness, LogOut, MessageSquareText, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { demoMode } from './firebase';
import { useSession } from './session';
import { Brand, Button, Notice } from './ui';

export function WorkspaceShell() {
  const session = useSession();
  const [pending, setPending] = useState(false);
  const [fault, setFault] = useState('');
  if (session.kind !== 'accountant') return null;

  async function exit() {
    setPending(true); setFault('');
    try { await session.logout(); }
    catch { setFault('Could not sign out. Please retry.'); }
    finally { setPending(false); }
  }

  return <div className="workspace">
    <a href="#main-content" className="skip-link">Skip to main content</a>
    <aside className="rail">
      <Link to="/" className="brand-link" aria-label="Flowy home"><Brand /></Link>
      <nav className="rail-links" aria-label="Main navigation"><p className="rail-caption">Workspace</p>
        <NavLink to="/" className="rail-link"><BriefcaseBusiness size={18} aria-hidden="true" /> Clients</NavLink>
        {demoMode ? <NavLink to="/demo/sms-sender" className="rail-link"><MessageSquareText size={18} aria-hidden="true" /> SMS sender</NavLink> : null}
      </nav>
      <div className="rail-foot"><ShieldCheck size={18} aria-hidden="true" /><span>{demoMode ? 'Demo workspace' : 'Accountant workspace'}</span></div>
    </aside>
    <div className="workspace-body">
      <header className="topbar"><span className="topbar-title">Accountant workspace</span>
        <div className="profile-controls">
          <div className="profile-details"><span className="profile-avatar" aria-hidden="true">{session.name.trim().slice(0, 1).toUpperCase()}</span>
            <span className="profile-name">{session.name}</span></div>
          <Button variant="secondary" loading={pending} onClick={() => void exit()}><LogOut size={15} aria-hidden="true" /> Sign out</Button>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="workspace-content">
        {fault && <Notice tone="error">{fault}</Notice>}
        <Outlet />
      </main>
    </div>
  </div>;
}
