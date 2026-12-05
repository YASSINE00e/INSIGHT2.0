import { BriefcaseBusiness, LogOut } from 'lucide-react';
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
    <aside className="rail">
      <Link to="/" className="brand-link" aria-label="INSIGHT home"><Brand /></Link>
      <div className="rail-links"><p className="rail-caption">Workspace</p>
        <NavLink to="/" className="rail-link"><BriefcaseBusiness size={18} aria-hidden="true" /> Clients</NavLink>
      </div>
      {demoMode ? <div className="rail-foot"><span className="demo-dot" /> Emulator workspace</div> : null}
    </aside>
    <div className="workspace-body">
      <header className="topbar"><span className="topbar-title">Accountant workspace</span>
        <div className="flex items-center gap-3">
          <span className="profile-name">{session.name}</span>
          <Button variant="secondary" loading={pending} onClick={() => void exit()}><LogOut size={15} aria-hidden="true" /> Sign out</Button>
        </div>
      </header>
      <main className="workspace-content">
        {fault && <Notice tone="error">{fault}</Notice>}
        <Outlet />
      </main>
    </div>
  </div>;
}
