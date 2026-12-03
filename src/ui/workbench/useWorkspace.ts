import { useEffect, useState } from 'react';
import { installationName } from '../../installation-name';
import { api } from './client';
import type { OrganizationAccess } from './Members';
export function useWorkspace() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null), [projects, setProjects] = useState<any[]>([]);
  const [ownerName, setOwnerName] = useState('');
  const [access, setAccess] = useState<OrganizationAccess | null>(null);
  const [name, setInstallationName] = useState(installationName);
  const [readFailure, setReadFailure] = useState('');
  const [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  useEffect(() => {
    let alive = true;
    const expired = () => { alive = false; };
    window.addEventListener('spool-session-expired', expired);
    Promise.all([api('/api/projects'), api('/auth/session'), api('/api/organization/me')]).then(([rows, session, membership]) => { if (alive) { setAccess(membership); setInstallationName(installationName(membership.organization?.name)); setProjects(membership.role === 'billing' ? [] : rows); setOwnerName(session.operator.displayName); setSignedIn(true); setReadFailure(''); } }).catch(error => { if (alive) { setReadFailure(error.message); if (error.status === 401) setSignedIn(false); } });
    return () => { alive = false; window.removeEventListener('spool-session-expired', expired); };
  }, [revision]);
  useEffect(() => { const expired = () => { setSignedIn(false); setProjects([]); setOwnerName(''); setAccess(null); setReadFailure(''); }; window.addEventListener('spool-session-expired', expired); return () => window.removeEventListener('spool-session-expired', expired); }, []);
  async function run(work: () => Promise<unknown>) {
    const focused = document.activeElement; setBusy(true); setNotice('');
    try { await work(); } catch (error) { setNotice((error as Error).message); } finally {
      setBusy(false); requestAnimationFrame(() => { if (document.activeElement === document.body && focused instanceof HTMLElement && focused.isConnected) focused.focus(); });
    }
  }
  return { signedIn, ownerName, access, installationName: name, projects, notice, readFailure, busy, run, addProject: (project: any) => setProjects(rows => [...rows, project]), removeProject: (id: string) => setProjects(rows => rows.filter(row => row.id !== id)), refresh: () => setRevision(value => value + 1), revision };
}
