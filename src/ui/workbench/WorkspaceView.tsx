import { NewKeyDialog } from './NewKeyDialog';
import { useEffect, useState, type ReactNode } from 'react';
import { hrefFor, useDestination } from './location';
import type { useProjectData } from './useProjectData';
import { useAttention, issueAlert } from './attention';
import { api } from './client';
import { Navigation } from './Navigation';
import { IssueList } from './IssueList';
import { IssueView } from './IssueView';
import { EvidenceRail } from './EvidenceRail';
import { CaptureView } from './CaptureView';
import { ReleasesView, type UploadTarget } from './ReleasesView';
import { SettingsView } from './SettingsView';
import { ReportsView } from './ReportsView';
import { DryRunView } from './DryRunView';
import { AgentHandoff } from './AgentHandoff';
import { SentryIntake, CodeBlock } from './SdkSetup';
import { MissingContent } from './NotFound';
import { ErasureReceipt } from './ErasureReceipt';
import { UndeliveredAlerts } from './UndeliveredAlerts';
import { SendingNotice } from './SendingNotice';
import { useDraft } from './shared';
import type { useWorkspace } from './useWorkspace';

const titles = { issues: 'Issues', releases: 'Releases and source maps', capture: 'Connect your application', settings: 'Settings', alerts: 'Alerts', reports: 'Reports', 'dry-runs': 'Dry run' };
const descriptions = { settings: 'Manage projects, access and stored evidence.', alerts: 'Review alerts, delivery rules and their outcomes.' };
export function WorkspaceView({ workspace, data, renderAlerts }: { workspace: ReturnType<typeof useWorkspace>; data: ReturnType<typeof useProjectData>; renderAlerts: (project: string, onIssue: (id: string) => void) => ReactNode }) {
  const { projects, ownerName, access, installationName, revision, notice, readFailure, busy, run, refresh } = workspace;
  const route = useDestination(), project = route.project || projects[0]?.id || '', currentProject = projects.find(row => row.id === project);
  const attention = useAttention(project, data.issues);
  const [freshKey, setFreshKey] = useState<{ project: string; value: string; dsn?: string; kind?: string; path: string } | null>(null);
  const [target, setTarget] = useDraft<(UploadTarget & { project: string }) | undefined>('upload-target', undefined);
  const onIssue = (id: string) => route.go(project, 'issues', id);
  // After an erasure the receipt stays on screen while the app moves to the project that remains, or to the start of a new one.
  const [erased, setErased] = useState<{ receipt: any; id: string; next: string } | null>(null);
  const [leaving, setLeaving] = useState('');
  function onErased(receipt: any) {
    const next = projects.find(row => row.id !== project)?.id ?? '';
    setErased({ receipt, id: project, next }); setLeaving(project); route.go(next, 'issues');
  }
  // Drop the erased project once the route has left it, so the switcher never offers it and no frame says it is unavailable.
  useEffect(() => { if (leaving && route.project !== leaving) { workspace.removeProject(leaving); setLeaving(''); refresh(); } }, [leaving, route.project]);
  useEffect(() => { if ((route.pathname === '/' || route.redirect) && projects.length && !leaving) route.go(project, 'issues', undefined, true); }, [route.pathname, route.redirect, projects.length, project, leaving]);
  useEffect(() => { document.getElementById(erased ? 'erasure-receipt' : 'content')?.focus({ preventScroll: true }); }, [route.pathname, erased]);
  useEffect(() => { document.title = installationName; }, [installationName]);
  useEffect(() => { setFreshKey(value => value && value.project === project && value.path === route.pathname ? value : null); }, [project,route.pathname]);
  function created(row: any) { workspace.addProject({ id: row.id, name: row.name, role: 'owner' }); setFreshKey({ project: row.id, value: row.ingestKey, dsn: row.dsn, kind: 'ingest', path: hrefFor(row.id,'capture') }); route.go(row.id, 'capture'); refresh(); }
  const billing = access?.role === 'billing';
  const projectRole = currentProject?.role ?? access?.projects.find(row => row.id === project)?.role;
  const readOnly = access?.role === 'read-only' || projectRole === 'read-only';
  const manageProject = access?.role === 'owner' || access?.role === 'admin' || projectRole === 'maintainer';
  const manageOrganization = access?.role === 'owner' || access?.role === 'admin';
  const known = !route.unknown && (!route.project || !!currentProject || route.project === leaving), issueView = !billing && known && route.view === 'issues' && !!route.issue;
  const controls = { project, busy, run, refresh, request: api };
  let content: ReactNode;
  if (access && (!projects.length || route.view === 'settings' || billing)) {
    content = <SettingsView key={`settings-${project}`} {...controls} access={access} revision={revision} projects={projects} keys={data.keys} releases={data.releases} onCreated={created} onErased={onErased} onKey={grant => setFreshKey({ project, value: grant.key, dsn: grant.dsn, kind: grant.kind, path: route.pathname })} />;
  } else if (route.view === 'issues') {
    content = issueView
      ? <IssueView key={route.issue} {...controls} readOnly={readOnly} manageProject={manageProject} manageOrganization={manageOrganization} packet={data.packet} panels={data.panels} status={data.packetStatus} alert={data.packet ? issueAlert(data.packet.issue) : undefined} onViewed={attention.markViewed} rail={data.packet && <EvidenceRail packet={data.packet} outcomes={data.outcomes} readOnly={readOnly} />} onUpload={(release, build, debugId) => { setTarget({ id: crypto.randomUUID(), project, release, build, debugId, issue: route.issue! }); route.go(project, 'releases'); }} />
      : <IssueList key={`issues-${project}`} project={project} readOnly={readOnly} rows={data.issues} unseen={attention.unseen} loading={data.loading} failed={!!data.failed} onRefresh={refresh} onConnect={() => route.go(project, 'capture')} />;
  } else if (route.view === 'releases') {
    content = <ReleasesView key={`releases-${project}`} {...controls} readOnly={readOnly} manageOrganization={manageOrganization} selectedRelease={route.release} sourceMapSetup={route.section === 'source-maps'} loading={data.loading} releases={data.releases} target={target?.project === project ? target : undefined} onUploaded={onIssue} />;
  } else if (route.view === 'reports') {
    content = <ReportsView key={`reports-${project}`} project={project} projects={projects} configure={manageProject && !readOnly} />;
  } else if (route.view === 'dry-runs') {
    content = <DryRunView key={route.pathname} project={project} id={route.dryRun!} />;
  } else if (route.view === 'capture') {
    content = <CaptureView projectName={currentProject?.name??project} key={`capture-${project}`} onKeyDismiss={() => setFreshKey(null)} initialDsn={freshKey && freshKey.project === project && freshKey.kind === 'ingest' ? freshKey.dsn : undefined} initialKey={freshKey && freshKey.project === project && freshKey.kind === 'ingest' ? freshKey.value : ''} {...controls} readOnly={readOnly} manageProject={manageProject} manageOrganization={manageOrganization} onIssue={onIssue} releases={data.releases} issues={data.issues} outcomes={data.outcomes} onReleases={() => route.go(project, 'releases')} />;
  } else {
    content = manageProject ? renderAlerts(project, onIssue) : <section className="evidence"><h2>Alerts</h2><p>Ask a project maintainer or administrator to manage alert rules and delivery.</p></section>;
  }
  return <div className={`app workbench-shell${issueView ? ' has-issue' : ''}`}><a className="skip-link" href="#content">Skip to work</a>
    <Navigation {...{ project, projects, ownerName, installationName, billing, manageProject }} busy={busy || route.pathname === '/' && projects.length > 0} view={route.view} onProject={id => route.go(id, route.view === 'dry-runs' ? 'issues' : route.view)} onSignOut={() => void run(async () => { window.dispatchEvent(new Event('spool:auth-lost')); const response = await fetch('/auth/signout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); if (!response.ok) throw new Error('Sign out failed.'); window.dispatchEvent(new Event('spool:auth-changed')); location.assign('/sign-in'); })} />
    <main id="content" className="main" tabIndex={-1}>
      {!known ? <MissingContent project={!!route.project} /> : <>
        <header className="hero"><div className="crumb">{currentProject?.name ?? 'Your installation'} / {billing ? 'Settings' : titles[route.view]}</div><h1>{billing || (!projects.length && access?.role !== 'owner' && access?.role !== 'admin') ? 'Settings' : !projects.length ? 'Create your first project' : issueView ? data.packet?.issue?.title ?? 'Issue' : titles[route.view]}</h1>{!issueView && (billing || route.view === 'settings' || route.view === 'alerts') && <p className="description">{billing || route.view === 'settings' ? descriptions.settings : descriptions.alerts}</p>}</header>
        {(readFailure || data.failed) && <div role="alert" className="callout status-notice"><p><strong>{data.stale || readFailure ? 'Retained information is stale.' : 'Evidence unavailable.'}</strong> {data.failed || readFailure}</p><button className="text-button" disabled={busy} onClick={refresh}>Try again</button></div>}
        {notice && <p role="alert" className="callout status-notice">{notice}</p>}
        {!readOnly && !billing && route.view !== 'capture' && freshKey && freshKey.project === project && freshKey.path === route.pathname && <NewKeyDialog onDismiss={()=>setFreshKey(null)}>{freshKey.kind==='agent'?<AgentHandoff project={project} agentKey={freshKey.value} onDismiss={()=>setFreshKey(null)}/>:<><div data-secret="project-key"><CodeBlock label="Project key" code={freshKey.value}/></div>{freshKey.dsn&&<SentryIntake dsn={freshKey.dsn}/>}</>}</NewKeyDialog>}
        {project && project !== leaving && manageProject && !readOnly && !billing && (route.view === 'issues' || route.view === 'alerts') && !issueView && <SendingNotice project={project} revision={revision} />}
        {erased && <ErasureReceipt receipt={erased.receipt} onContinue={() => { setErased(null); route.go(erased.next, 'issues'); }} />}
        {route.view === 'issues' && !issueView && <UndeliveredAlerts projects={projects} />}
        {content}
      </>}
    </main>
  </div>;
}
