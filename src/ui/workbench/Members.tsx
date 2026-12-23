import branding from '../../branding.json';
import { ImportedMembers } from './ImportedMembers';
import { identityMessage } from './identityMessage';
import { useEffect, useRef, useState } from 'react';
import { receiptLabel } from './CaptureReceipts';
import { Details } from './Details';
import { GeneralSettings } from './GeneralSettings';
import { OwnIdentity, type OwnProfile } from './OwnIdentity';
import { TeamMembers } from './TeamMembers';
import { Field, type Request, type Run } from './shared';

export type OrganizationRole = 'owner' | 'admin' | 'billing' | 'member' | 'read-only';
type ProjectRole = 'owner' | 'admin' | 'maintainer' | 'member' | 'read-only';
export type OrganizationAccess = { profile?: OwnProfile; mailSuppressed?: boolean; teamMail?: boolean; localTransferConfirmation?: boolean; role: OrganizationRole; memberId?: string; organization: null | { id: string; name: string; created: number }; projects: { id: string; name: string; role: ProjectRole }[] };
type Grant = { project: string; role: 'maintainer' | 'member' | 'read-only' };
type Member = { id: string; operator_id?: string | null; email: string; name: string; role: OrganizationRole; state: string; version: number; operatorStatus: string };
type Service = { id: string; name: string; state: string; sponsor: string; version: number };
type Scope = { project: string; kind: 'agent' | 'deploy' | 'ingest' };
export type OrganizationData = { organization: OrganizationAccess['organization']; members: Member[]; grants: (Grant & { member: string })[]; teams: { project: string; team: string }[]; services: Service[]; scopes: (Scope & { service: string })[]; invites: { id: string; member: string; created: number; state: string; localLink?: string | null }[] };
type Controls = { request: Request; run: Run; busy: boolean };
const roles = ['admin', 'billing', 'member', 'read-only'] as const;
const projectRoles = ['maintainer', 'member', 'read-only'] as const;
const labels: Record<string, string> = { 'read-only': 'Read only', maintainer: 'Maintainer', member: 'Member', admin: 'Admin', billing: 'Billing', owner: 'Owner' };

function ProjectGrants({ projects, value, onChange, disabled, maintainerOnly = false }: { maintainerOnly?: boolean; projects: OrganizationAccess['projects']; value: Grant[]; onChange: (value: Grant[]) => void; disabled: boolean }) {
  return <div className="form-grid">{projects.map(project => <label className="form-field" key={project.id}>{project.name}<select disabled={disabled} value={value.find(grant => grant.project === project.id)?.role ?? ''} onChange={event => onChange([...value.filter(grant => grant.project !== project.id), ...(event.target.value ? [{ project: project.id, role: event.target.value as Grant['role'] }] : [])])}><option value="">No access</option>{projectRoles.filter(role => !maintainerOnly || role === 'maintainer').map(role => <option key={role} value={role}>{labels[role]}</option>)}</select></label>)}</div>;
}

function MemberAccess({ member, grants, projects, current, owner, localTransferConfirmation, onOpen, change, remove, transfer, changeEmail, busy }: { changeEmail?: (email: string) => void; member: Member; grants: Grant[]; projects: OrganizationAccess['projects']; current?: string; owner: boolean; localTransferConfirmation: boolean; onOpen: () => void; change: (role: OrganizationRole, grants: Grant[]) => void; remove: () => void; transfer: () => void; busy: boolean }) {
  const role = member.role, draft = grants;
  const [confirm, setConfirm] = useState(false);
  const editable = member.state === 'active' && member.role !== 'owner' && current !== member.id && (owner || member.role !== 'admin');
  const invited = member.state === 'active' && member.operatorStatus === 'invited';
  const status = member.state === 'active'
    ? member.operatorStatus === 'active' ? 'Active' : member.operatorStatus === 'admitted' ? 'Active · awaiting first sign-in' : 'No active sign-in'
    : member.state === 'inert' ? 'Historical' : 'Removed';
  const accessLabel = invited ? 'Invited' : `${labels[role]} · ${status}`;
  return <div className="data-row">
    <div><strong>{member.name || member.email}</strong><p className="muted">{member.name ? `${member.email} · ` : ''}{accessLabel}</p></div>
    <Details title={`${member.name || member.email} access`} triggerLabel="Manage access" onOpen={onOpen}>
      <p>{member.email} · {accessLabel}</p>
      {editable ? <>
        <label className="form-field">Organization role<select disabled={busy} value={role} onChange={event => { const next = event.target.value as OrganizationRole; change(next, next === 'billing' ? [] : draft); }}>{roles.filter(option => owner || option !== 'admin').map(option => <option key={option} value={option}>{labels[option]}</option>)}</select></label>
        {role !== 'billing' && <><h3>Project access</h3><ProjectGrants projects={projects} value={draft} disabled={busy} onChange={next => { change(role, next); }} /></>}
        <label className="checkbox"><input type="checkbox" checked={confirm} onChange={event => setConfirm(event.target.checked)} />Remove {member.name || member.email} and revoke their access</label>
        <button className="danger-button" disabled={busy || !confirm} onClick={remove}>Remove member</button>
      </> : <p>{member.state !== 'active' ? 'This member no longer has access.' : member.role === 'owner' ? 'Only an ownership transfer changes the owner.' : current === member.id ? 'Another administrator must change your access.' : 'Only the owner can change an admin’s access.'}</p>}
      {changeEmail && owner && member.role !== 'owner' && member.state === 'active' && member.operatorStatus === 'active' && <MemberEmail member={member} busy={busy} change={changeEmail} />}
      {owner && member.role !== 'owner' && member.state === 'active' && member.operatorStatus !== 'admitted' && <details><summary>Transfer ownership</summary><p>The new owner receives control of this installation. {localTransferConfirmation ? 'Your local access confirms this transfer.' : 'Verify your identity before confirming the transfer.'}</p><button className="text-button" disabled={busy} onClick={() => { void transfer(); }}>Confirm owner transfer</button></details>}
    </Details>
  </div>;
}

/** Where no mail reaches the team, the owner says which address a teammate signs in with. */
function MemberEmail({ member, busy, change }: { member: Member; busy: boolean; change: (email: string) => void }) {
  const [email, setEmail] = useState(member.email);
  useEffect(() => setEmail(member.email), [member.email]);
  return <form onSubmit={event => { event.preventDefault(); change(email); }}><Field label={`Sign-in email of ${member.name || member.email}`} type="email" required maxLength={254} value={email} disabled={busy} onChange={event => setEmail(event.target.value)} /><button className="text-button" disabled={busy || email.trim() === member.email}>Save email</button></form>;
}

function InviteMember({ projects, owner, busy, invite, mailSuppressed }: { projects: OrganizationAccess['projects']; owner: boolean; busy: boolean; mailSuppressed: boolean; invite: (value: { email: string; name: string; role: OrganizationRole | 'manager'; grants: Grant[] }) => Promise<void> }) {
  const [email, setEmail] = useState(''), [name, setName] = useState(''), [role, setRole] = useState<OrganizationRole | 'manager'>('member'), [grants, setGrants] = useState<Grant[]>([]);
  return <section aria-label="Invite a member"><h3>Invite a member</h3>{mailSuppressed && <p>This local copy sends no email.</p>}<form onSubmit={event => { event.preventDefault(); void invite({ email, name, role, grants: role === 'billing' ? [] : grants }); }}><div className="form-grid"><Field label="Email" type="email" required value={email} disabled={busy} onChange={event => setEmail(event.target.value)} /><Field label="Name" required value={name} disabled={busy} onChange={event => setName(event.target.value)} /><label className="form-field">Organization role<select value={role} disabled={busy} onChange={event => { setRole(event.target.value as OrganizationRole | 'manager'); setGrants([]); }}>{roles.filter(option => owner || option !== 'admin').map(option => <option key={option} value={option}>{labels[option]}</option>)}{owner && <><option value="owner">Imported owner → Admin</option><option value="manager">Imported manager → Project maintainer</option></>}</select></label></div>{(role === 'owner' || role === 'manager') && <p>{role === 'owner' ? 'An imported owner becomes an organization admin. Installation ownership stays with you.' : 'An imported manager maintains only the projects you select. Organization administration stays with admins.'} The invitation must be accepted before access begins.</p>}{role !== 'billing' && <ProjectGrants projects={projects} value={grants} onChange={setGrants} maintainerOnly={role === 'manager'} disabled={busy} />}<button className="primary-button" disabled={busy}>{mailSuppressed ? 'Create invitation' : 'Send invitation'}</button></form></section>;
}

function LocalInvitation({ link, email }: { link: string; email: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  return <div className="form-field"><label>Invitation link for {email}<input ref={input} readOnly value={link} onFocus={event => event.target.select()} /></label><button className="text-button" onClick={async () => {
    try { await navigator.clipboard.writeText(link); setNotice('Invitation link copied.'); }
    catch { input.current?.focus(); input.current?.select(); setNotice('Select and copy the invitation link.'); }
  }}>Copy link</button>{notice && <p role="status">{notice}</p>}</div>;
}

function ProjectTeam({ project, team, busy, change }: { project: OrganizationAccess['projects'][number]; team: string; busy: boolean; change: (team: string) => void }) {
  const [draft, setDraft] = useState(team);
  useEffect(() => setDraft(team), [team]);
  return <label className="form-field">{project.name}<input value={draft} disabled={busy} onChange={event => setDraft(event.target.value)} onBlur={() => { if (draft !== team) change(draft); }} /></label>;
}

function ServiceAccounts({ data, projects, request, run, busy, changed }: Controls & { data: OrganizationData; projects: OrganizationAccess['projects']; changed: () => Promise<void> }) {
  const [name, setName] = useState(''), [scopes, setScopes] = useState<Scope[]>([]), [key, setKey] = useState<{ key: string; service: string; project: string; kind: string } | null>(null);
  return <details><summary>Service accounts</summary>{data.services.map(service => <div className="data-row" key={service.id}><div><strong>{service.name}</strong><p className="muted">Sponsored by {data.members.find(member => member.operator_id === service.sponsor)?.name || data.members.find(member => member.operator_id === service.sponsor)?.email || service.sponsor}{service.state !== 'active' ? ` · ${service.state}` : ''}</p></div><Details title={`${service.name} service account`} triggerLabel="Manage service"><p>Keys are limited to the project and purpose listed here.</p>{data.scopes.filter(scope => scope.service === service.id).map(scope => <div className="data-row" key={`${scope.project}:${scope.kind}`}><span>{projects.find(project => project.id === scope.project)?.name || scope.project} · {scope.kind}</span>{service.state === 'active' && <button className="text-button" disabled={busy} onClick={() => void run(async () => { const result = await request(`/api/organization/services/${encodeURIComponent(service.id)}/keys`, 'POST', { project: scope.project, kind: scope.kind }); setKey({ ...result, service: service.name, project: scope.project, kind: scope.kind }); })}>Create {scope.kind} key</button>}</div>)}{service.state === 'active' && <button className="danger-button" disabled={busy} onClick={() => void run(async () => { await request(`/api/organization/services/${encodeURIComponent(service.id)}`, 'DELETE', { version: service.version }); setKey(null); await changed(); })}>Revoke service account</button>}</Details></div>)}{key && <div className="callout secret-key" role="status"><strong>Copy this {key.kind} key now; it is shown once.</strong><p>{key.service} · {projects.find(project => project.id === key.project)?.name || key.project}</p><code className="key-value">{key.key}</code><button className="text-button" onClick={() => setKey(null)}>Dismiss key</button></div>}<h3>Create a service account</h3><form onSubmit={event => { event.preventDefault(); void run(async () => { await request('/api/organization/services', 'POST', { name, scopes }); setName(''); setScopes([]); await changed(); }); }}><Field label="Service account name" required value={name} disabled={busy} onChange={event => setName(event.target.value)} /><div className="form-grid">{projects.map(project => <fieldset key={project.id}><legend>{project.name}</legend>{(['agent', 'deploy', 'ingest'] as const).map(kind => <label className="checkbox" key={kind}><input type="checkbox" disabled={busy} checked={scopes.some(scope => scope.project === project.id && scope.kind === kind)} onChange={event => setScopes(current => event.target.checked ? [...current, { project: project.id, kind }] : current.filter(scope => scope.project !== project.id || scope.kind !== kind))} />{kind === 'ingest' ? 'Capture' : kind === 'deploy' ? 'Deploy' : 'Agent'}</label>)}</fieldset>)}</div><button className="primary-button" disabled={busy || !scopes.length}>Create service account</button></form></details>;
}

export function Members({ access, revision, refresh, request, run, busy }: Controls & { access: OrganizationAccess; revision: number; refresh: () => void }) {
  const [data, setData] = useState<OrganizationData | null>(null), [usage, setUsage] = useState<any>(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [createdMember, setCreatedMember] = useState('');
  const [rosterRevision, setRosterRevision] = useState(0);
  const manage = access.role === 'owner' || access.role === 'admin', owner = access.role === 'owner', billing = access.role === 'billing';
  async function load() {
    const [organization, report] = await Promise.all([manage && access.organization ? request('/api/organization') : Promise.resolve(null), manage || billing ? request('/api/organization/usage') : Promise.resolve(null)]);
    setData(organization); setUsage(report);
  }
  useEffect(() => {
    let live = true;
    setError('');
    void Promise.all([
      manage && access.organization ? request('/api/organization') : Promise.resolve(null),
      manage || billing ? request('/api/organization/usage') : Promise.resolve(null)
    ]).then(([organization, report]) => {
      if (live) { setData(organization); setUsage(report); }
    }).catch(failure => { if (live) setError(failure.message); });
    return () => { live = false; };
  }, [request, revision, access.role, access.organization?.id, rosterRevision]);
  async function changed() { await load(); setNotice('Saved'); refresh(); }
  const transferGuidance = access.localTransferConfirmation
    ? 'This local copy confirms ownership transfer with your local access. Choose Confirm owner transfer in the member’s Manage access panel.'
    : 'This local copy sends no email, so email verification for ownership transfer cannot be completed here.';
  return <section className="evidence" aria-label="Members"><h2>Who can use {branding.name}?</h2>{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{createdMember && data && data.invites.filter(invite=>invite.member===createdMember&&invite.localLink).map(invite=><LocalInvitation key={invite.id} link={invite.localLink!} email={data.members.find(member=>member.id===createdMember)?.email ?? ''}/>)}{access.mailSuppressed && <p>This link works on this computer only. For people elsewhere, {branding.name} needs to be online. <a className="inline-link" href="https://github.com/just-every/run-spool/blob/main/docs/HOSTED.md">Put {branding.name} online</a></p>}{access.profile && <OwnIdentity profile={access.profile} {...{ request, run, busy, refresh }} mailSuppressed={!!access.mailSuppressed} />}{!access.organization && (owner ? <><p>To invite people, name your team first.</p><GeneralSettings {...{ access, request, run, busy, refresh }} /></> : <p>Your account has {labels[access.role].toLowerCase()} access.</p>)}{owner && <ImportedMembers projects={access.projects} request={request} run={run} busy={busy} changed={changed} />}{manage && data && <><InviteMember projects={access.projects} owner={owner} busy={busy} mailSuppressed={!!access.mailSuppressed} invite={value => run(async () => { const created = await request('/api/organization/invites', 'POST', value); setCreatedMember(created.id); await changed(); setNotice(access.mailSuppressed ? 'Invitation created. This local copy sends no email.' + (owner ? ' Copy the pending invitation link to share it on this machine.' : '') : 'Invitation sent.'); })} />{!data.members.length && <p>No members have joined yet.</p>}{data.members.map(member => <MemberAccess key={member.id} member={member} grants={data.grants.filter(grant => grant.member === member.id).map(({ project, role }) => ({ project, role }))} projects={access.projects} current={access.memberId} owner={owner} localTransferConfirmation={!!access.localTransferConfirmation} onOpen={() => setRosterRevision(value => value + 1)} busy={busy} changeEmail={access.teamMail === false ? email => void run(async () => { try { await request('/auth/operator/email', 'POST', { operatorId: member.operator_id, email }); } catch (failure) { throw new Error(identityMessage(failure)); } await changed(); }) : undefined} change={(role, grants) => void run(async () => { await request(`/api/organization/members/${encodeURIComponent(member.id)}`, 'PUT', { version: member.version, role, grants }); await changed(); })} remove={() => void run(async () => { await request(`/api/organization/members/${encodeURIComponent(member.id)}`, 'DELETE', { version: member.version }); await changed(); })} transfer={() => void run(async () => { await request('/api/organization/transfer', 'POST', { member: member.id, version: member.version }); setNotice('Ownership transferred.'); refresh(); })} />)}{!!data.invites.length && <details><summary>Invitations</summary>{access.mailSuppressed && <p>This local copy sends no email. Invitation links expire and can be accepted once on this machine. Open the invitee’s own invitation link directly in another browser for their membership and project access. Never share the owner’s RER_OPEN link: it signs in as the owner.</p>}{data.invites.map(invite => { const email = data.members.find(member => member.id === invite.member)?.email || invite.member; return <div key={invite.id}><p>{email} · {invite.state}</p>{owner && access.mailSuppressed && (invite.localLink ? <LocalInvitation link={invite.localLink} email={email} /> : invite.state === 'invited' && <p>No saved link is available. Use Manage access → Remove member, then invite this address again.</p>)}</div>; })}</details>}<TeamMembers data={data} projects={access.projects} /><details><summary>Project teams</summary><div className="form-grid">{access.projects.map(project => <ProjectTeam key={project.id} project={project} team={data.teams.find(team => team.project === project.id)?.team || ''} busy={busy} change={team => void run(async () => { await request(`/api/organization/projects/${encodeURIComponent(project.id)}`, 'PUT', { team }); await changed(); })} />)}</div></details><ServiceAccounts {...{ data, projects: access.projects, request, run, busy }} changed={changed} />{owner && <details><summary>Verify identity for ownership transfer</summary>{access.mailSuppressed && <p>{transferGuidance}</p>}<button className="text-button" disabled={busy} onClick={() => void run(async () => { await request('/auth/step-up', 'POST', { action: 'owner:transfer', returnTo: location.pathname }); setNotice(access.mailSuppressed ? transferGuidance : 'Check your email to verify your identity, then return here to transfer ownership.'); })}>Verify your identity</button></details>}</>}{(manage || billing) && <details open={billing}><summary>Usage</summary>{usage ? <>{!usage.usage.length && <p>No usage recorded.</p>}{usage.usage.map((row: any) => <div className="data-row" key={`${row.project}:${row.reason}`}><span>{access.projects.find(project => project.id === row.project)?.name || row.project} · {receiptLabel(row.reason)}</span><span>{row.count}</span></div>)}<p>Budgets: {usage.availability.budgets}. Invoices: {usage.availability.invoices}. Monthly and USD budgets are not available. To limit intake now, set an event limit on a capture key: <a className="inline-link" href="#settings-projects">Settings → Projects &amp; keys</a>, then the key’s Details.</p></> : !error && <p role="status">Loading usage…</p>}</details>}{!manage && !billing && <p>Ask an owner or admin to change members and project access.</p>}</section>;
}
