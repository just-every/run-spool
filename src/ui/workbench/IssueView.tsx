import branding from '../../branding.json';
import { AssignmentPicker } from './AssignmentPicker';
import { ShortId } from './ShortId';
import { SendTestError } from './SdkSetup';
import { releaseLabel, buildLabel } from './releaseLabels';
import { EventTime } from './EventTime';
import {IssueImpact} from './IssueImpact';
import {Suppression} from './Suppression';
import {Discussion} from './Discussion';
import {Priority} from './Priority';
import {AffectedUsers} from './AffectedUsers';
import {SuspectChanges} from './SuspectChanges';
import {ResolutionPicker} from './ResolutionPicker';
import { RepositorySource } from './RepositorySource';
import { CommitTimeline } from './CommitTimeline';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import type { IssuePanels } from './issuePanels';
import { GroupingFacts } from './GroupingExplanation';
import { Details } from './Details';
import { EventExplorer } from './EventExplorer';
import { FeedbackPanel } from './FeedbackPanel';
import { SentryEvent } from './SentryEvent';
import { CheckInLink } from './CheckInLink';
import { OperatorPanel } from './OperatorPanel';
import { RepairPanel } from './RepairPanel';
import { ExecutionPanel } from './ExecutionPanel';
import { attentionLabel, issueStatusLabel, notSent, trackerName, type Alert } from './attention';
import { plural } from './readable';
import { hrefFor } from './location';
import type { Envelope } from '../../domain/privacy';
import { innermostFirst } from '../../domain/sentry/frame-order';
import { date, displayFile, download, states, useDraft, Field, type Request, type Run } from './shared';
// Match the bounded diagnostic projection back to its retained SDK frames in order.
// Keeping original indices preserves repository links and native frame classifications.
function hiddenSourceRows(event: any) {
  const hidden = new Set<number>(), sentry = event?.sentry;
  if (!sentry) return hidden;
  const exceptions = sentry.exceptions ?? [];
  const stack = exceptions.at(-1)?.stacktrace ?? sentry.stacktrace ?? [...exceptions].reverse().find(exception => exception.stacktrace)?.stacktrace;
  const reported = innermostFirst<any>(stack?.frames);
  let next = 0;
  for (const [index, frame] of (event.frames ?? []).entries()) {
    while (next < reported.length) {
      const source = reported[next++];
      if ((source.abs_path ?? source.filename) !== frame.file || source.lineno !== frame.line ||
          (source.colno == null ? null : source.colno - 1) !== frame.column || (source.function ?? '<anonymous>') !== frame.function) continue;
      const flag = source.vars?.__traceback_hide__;
      if (flag === true || flag === 'true' || flag === 'True') hidden.add(index);
      break;
    }
  }
  return hidden;
}
const resolutionNotes: Record<string, string> = {
  plain: 'Reopens the next time this error happens, in any release. Keep this one if you are unsure.',
  current: 'Reopens in a later release. Same-release repeats follow the project recurrence policy. Older releases and events without a release do not reopen it.',
  next: 'Ignores repeats from every release you have now. Reopens in the release after them. For a repair that is not out yet. A repeat that names no release does not reopen it.',
  named: 'Reopens in a later release or the first time this error occurs in the selected release. If already seen there, repeats follow the project recurrence policy. An event without a release does not reopen it.',
};
function resolutionSummary(group: { resolution_mode?: string; resolution_release?: string | null; resolved_seq?: number | null },
  commit?: { release: string; sha: string; citation: string }) {
  const { resolution_mode: mode, resolution_release: release } = group;
  if (commit) return `Resolved in ${commit.release} by commit ${commit.sha.slice(0,12)} (“${commit.citation}”). The first event in a future target reopens it. Repeats in an observed target follow the project recurrence policy.`;
  if (mode === 'plain') return 'Resolved · reopens on the next event.';
  if (mode === 'named') return `Resolved for ${release || 'the selected release'}. ${resolutionNotes.named}`;
  if (mode !== 'current' && mode !== 'next') return 'Resolved. Reopening rule unavailable in this packet.';
  if (!release) return group.resolved_seq === 0 ? 'Resolved until the first event with a release.' : 'Resolved. Release unavailable in this packet.';
  if (mode === 'next') return `Resolved until an event from a release after ${release}.`;
  return `Resolved in ${release}. ${resolutionNotes.current}`;
}
// Browsers report script URLs. A path on disk or a Node.js module ran on a server, usually as it was written, so without
// a debug ID it is not evidence of a missing source map.
const ranOnServer = (frame: any, sentry?: any) => frame.status === 'missing_debug_id' &&
  (/^(?:file:\/\/|node:|[A-Za-z]:[\\/])/.test(frame.generated.file) || frame.generated.file.startsWith('/') && (!sentry || sentry.platform === 'node'));
// The evidence rail follows the stack trace: beside it on wide screens, directly under it on narrow ones.
export function IssueView({ project, packet, panels, status, alert, busy, request, run, refresh, onUpload, onViewed, rail, readOnly = false, manageProject = true, manageOrganization = true }: {
  project: string; packet: any; panels: IssuePanels | null; status: string; alert?: Alert; busy: boolean; request: Request; run: Run; refresh: () => void; onUpload: (release: string, build: string, debugId: string) => void; onViewed: (id: string) => void; rail: ReactNode; readOnly?: boolean; manageProject?: boolean; manageOrganization?: boolean;
}) {
  const [allFrames, setAllFrames] = useState(false), [copied, setCopied] = useState(false);
  const [commentRequest,setCommentRequest]=useState(0);
  const [resolution,setResolution]=useState('plain'),[resolutionRelease,setResolutionRelease]=useState('');
  const [testKey,setTestKey] = useDraft(`${project}.capture-key`, '');
  const [resolving,setResolving]=useState(false);
  const [localRevision,setLocalRevision]=useState<{issue:string;revision:number}|null>(null);
  const [selectedEvent, setSelectedEvent] = useState<any>(null);
  useEffect(()=>setSelectedEvent(null),[project,packet?.issue.id]);
  useEffect(() => { if (packet && alert) onViewed(alert.id); }, [packet, alert?.id, onViewed]);
  if (!packet) return <section className="evidence">{status === 'loading' ? <p role="status">Loading issue evidence…</p> : <><h2>Issue evidence unavailable</h2><p>The issue may have been removed, or its evidence could not be loaded.</p><button className="text-button" onClick={refresh}>Retry evidence</button></>}</section>;
  const group = localRevision && localRevision.issue===packet.issue.id ? {...packet.issue,revision:Math.max(packet.issue.revision,localRevision.revision)} : packet.issue;
  const event = selectedEvent ?? packet.events?.[0], hidden = hiddenSourceRows(event?.event);
  const frames: any[] = (event?.currentLookup ?? []).map((frame: any, sourceIndex: number) => ({...frame, sourceIndex})).filter((frame: any) => !hidden.has(frame.sourceIndex));
  const language = event?.event.language;
  const missing = frames.filter(frame => !['mapped','go_path_mapped','python_source'].includes(frame.status) && !ranOnServer(frame, event?.event.sentry));
  const serverFiles = !language && frames.some(frame => ranOnServer(frame, event?.event.sentry));
  const nativeJava = ['java','android'].includes(event?.event.sentry?.platform);
  const imported = event?.historical === true;
  const sample = event?.event.environment === 'spool-test';
  const uncertainTiming = alert?.kind === 'regression' && !!packet.repairs?.[0]?.observation.evidence.timeConflicts?.count;
  const commitResolution = group.resolution_mode === 'named' ? packet.commits?.rows?.find((row: any) => row.release === group.resolution_release) : null;
  return <>
    <div className="issue-toolbar"><Link className="text-button" to={hrefFor(project) as any}>All issues</Link><button className="text-button" onClick={() => void run(async () => { await navigator.clipboard.writeText(new URL(hrefFor(project, 'issues', group.id), location.origin).href); setCopied(true); })}>{copied ? 'Link copied' : 'Copy link'}</button></div>
    <section className="issue">
      <div className="issue-summary"><div className="issue-body"><div className="issue-status"><ShortId issue={group}/><span className={`state-chip ${group.state}`}>{issueStatusLabel(group.state, alert)}</span>{readOnly&&<Priority {...{project,request,run,busy,refresh,readOnly}} issue={group}/>}
        {alert?.kind!=='new_issue' && alert && <span className={`attention-badge ${alert.kind}`}>{attentionLabel(alert, uncertainTiming)}</span>}
      </div><p className="metadata">{event ? `Occurrence shown · ${releaseLabel(event.event.release)} · ${event.event.environment} · ${buildLabel(event.event.build, 'Build ')}` : 'No occurrence in this packet'}</p></div><p className="issue-count">{group.sentry_count === undefined ? <><strong>{group.count}</strong> <span>{plural(group.count, 'event')}</span>{group.client_dropped > 0 && <span className="not-sent">{notSent(group)}</span>}</> : <><strong>{group.sentry_count.toLocaleString('en-US')}</strong> <span>in Sentry · {group.count.toLocaleString('en-US')} {group.imported_issue ? 'received here' : 'copied'}</span></>}</p>
      </div>
      {uncertainTiming && <p className="callout">The release rule reopened this issue. At least one client time conflicts with the repair window.{manageOrganization && <> See <a href="#repairs-title">Repairs</a> for which events count.</>}</p>}
      {(group.sentry_user_count!==undefined||group.sentry_assignee) && <p className="metadata">{[group.sentry_user_count!==undefined?`Affected users in Sentry: ${group.sentry_user_count}`:null,group.sentry_assignee?`Assigned in Sentry: ${group.sentry_assignee}`:null].filter(Boolean).join(' · ')}</p>}
      {group.imported_issue && <p className="metadata">This error was already known in {trackerName(project)}. <Link to={hrefFor(project, 'issues', group.imported_issue) as any}>Open its {trackerName(project)} history</Link></p>}
      {group.continued_in && <p className="metadata">Imported from {trackerName(project)}. <Link to={hrefFor(project, 'issues', group.continued_in) as any}>Open the issue that receives new events</Link></p>}
      {readOnly&&<AssignmentPicker {...{project,request,run,busy,refresh,readOnly}} issue={group} onSaved={()=>{}}/>}
      {!readOnly && <div className="issue-main-actions">
        <div className="issue-triage-controls"><label className="form-field">Status<select aria-label="Status" value={group.state} disabled={busy} onChange={e => {
          if(e.target.value==='resolved'){setResolving(true);return;}
          void run(async () => { const saved = await request(`/api/projects/${project}/issues/${group.id}`, 'PATCH', { state: e.target.value, revision: group.revision }); setLocalRevision({issue:group.id,revision:saved.revision}); refresh(); });
        }}>{states.filter(state=>state!=='suppressed'||group.state==='suppressed').map(state => <option key={state} value={state}>{issueStatusLabel(state, alert)}</option>)}</select></label>
        <AssignmentPicker {...{project,request,run,busy,refresh}} issue={group} onSaved={revision=>setLocalRevision({issue:group.id,revision})}/></div>
        <div className="button-row">{group.state!=='resolved'&&<button className="primary-button" disabled={busy} onClick={()=>setResolving(true)}>Resolve</button>}<button className="text-button" onClick={()=>{document.getElementById('issue-discussion')?.scrollIntoView({block:'start'});setCommentRequest(value=>value+1)}}>Comment</button>
        <details className="issue-secondary-actions"><summary aria-label="Issue actions" title="Issue actions">⋯</summary>
          <button className="text-button" onClick={()=>download(packet,`spool-${group.short_id??'issue'}-packet.json`)}>Download details for a developer</button>
        </details></div>
        {resolving ? <form className="resolve-issue" onSubmit={e=>{e.preventDefault();void run(async()=>{const saved=await request(`/api/projects/${project}/issues/${group.id}`,'PATCH',{state:'resolved',revision:group.revision,resolution,...resolution==='named'?{release:resolutionRelease}:{}});setLocalRevision({issue:group.id,revision:saved.revision});setResolving(false);refresh()})}}>
          <ResolutionPicker project={project} value={resolution} release={resolutionRelease} disabled={busy} onChange={(mode,release)=>{setResolution(mode);setResolutionRelease(release)}}/>
          <p className="resolution-note resolution-choice" aria-live="polite">{resolutionNotes[resolution]}</p>
          <button className="primary-button" disabled={busy||resolution==='named'&&!resolutionRelease}>Confirm resolve</button><button type="button" className="text-button" onClick={()=>setResolving(false)}>Cancel</button>
        </form> : group.state!=='resolved'&&<p className="resolution-note">Resolve lets you choose when this issue reopens.</p>}
        <Details title="Issue controls"><Priority {...{project,request,run,busy,refresh,readOnly}} issue={group}/><p>New and Reopened await acknowledgment. Open means acknowledged. Resolved follows the chosen reopening rule. Ignored keeps collecting events under its archive condition. Viewing evidence and marking an alert reviewed leave status unchanged.</p></Details>
      </div>}
      {sample&&group.state==='resolved'&&!readOnly&&<section className="resolved-test"><Field label="Project ingest key" type="password" autoComplete="off" value={testKey} onChange={e=>setTestKey(e.target.value)}/><SendTestError {...{project,request}} release={event.event.release} build={event.event.build} ingestKey={testKey} buttonLabel="Send the test error again" onReceived={refresh}/></section>}
      {group.state==='resolved' && <p className="metadata">{resolutionSummary(group, commitResolution)}</p>}
      {!!group.seen_without_release&&<p className="callout">{group.seen_without_release} seen with no release after resolve. Inspect these occurrences in All Events with !has:release.</p>}
      {packet.shortIdRequest?.alias && <p className="callout" role="status">{packet.shortIdRequest.requested} is an alias of {group.short_id}: that issue was merged here, and every link to it opens this issue.</p>}
      {group.sentry_short_id && group.short_id && <p className="metadata short-id-aliases">{branding.name} short ID {group.short_id}.</p>}
      {!!group.short_id_aliases?.length && <p className="metadata short-id-aliases">Also answers to {group.short_id_aliases.join(', ')}.</p>}
      {group.short_id_resolves_to && <p className="callout">{group.short_id} now resolves to {group.short_id_resolves_to}, where these occurrences were merged.</p>}
      {selectedEvent&&<p className="metadata">Received <span className="metadata" data-event-id={selectedEvent.id}>
        <EventTime value={selectedEvent.received} precise={selectedEvent.reportedAt != null}/> · Client time <EventTime value={selectedEvent.reportedAt} precise/> · {selectedEvent.event.type}: {selectedEvent.event.message}
      </span></p>}
      <CheckInLink checkIns={event?.checkIns}/>
      {event?.event.sentry&&<SentryEvent key={`${project}:${group.id}:${event.id}:${event.occurrence}`} data={event.event.sentry} grouping={selectedEvent?.grouping??event.originalGrouping} lookupPath={!imported&&!language&&['javascript',undefined].includes(event.event.sentry.platform)?`/api/projects/${encodeURIComponent(project)}/issues/${encodeURIComponent(group.id)}/events/${encodeURIComponent(event.id)}/mapped-frames?${new URLSearchParams({occurrence:event.occurrence})}`:undefined}/>}
      {event&&!event.event.sentry&&<Details title="Event grouping information" triggerLabel="Grouping information"><GroupingFacts grouping={selectedEvent?.grouping ?? event.originalGrouping} event={event.event} /></Details>}
      <h2 className="stack-heading">{event?.event.sentry?'Primary exception source lookup':'Stack trace'}</h2>
      {sample && <p className="callout"><strong>{branding.name}’s sample error.</strong> This stack comes from a built-in test button in {branding.name}. It checks that your key and release can receive an error. It does not need a source map from your app.</p>}
      {packet.events?.some((occurrence: any) => occurrence.event.exceptionSource === 'parsed-text') && <p className="callout">Exception type and frames were parsed from text for some events. Message text can imitate a traceback; these are best-effort reported locations.</p>}
      {imported && <p className="callout">Imported historical evidence. {frames.some(frame => frame.status === 'imported_symbolicated_stack') ? `These locations were already symbolicated in the export; ${branding.name} has not verified their generated positions.` : 'These raw stack locations come from the export.'} This history does not trigger alerts or join live capture groups.</p>}
      {language && <p className="callout">{language === 'python' ? event?.event.sentry ? 'Python paths are reported source coordinates. Source-map symbolication is unavailable; SDK context above is retained as sent.' : 'Python reported source paths. Source content and symbolication are unavailable.' : 'Go reported source paths. Recorded release prefixes can map to repository paths; binary and DWARF symbolication are unavailable.'} The sandbox reproducer supports JavaScript only.</p>}
      {language === 'go' && !!missing.length && <p className="callout">{missing.some(frame => frame.status === 'go_mapping_unavailable') ? 'No path mappings are recorded for this release, build and environment. Register a deployment manifest with path mappings in Releases.' : 'Some reported paths do not match the recorded deployment prefixes.'}</p>}
      {nativeJava && !imported && !!missing.length && <div className="callout"><strong>Original Android source unavailable</strong><p>Upload the matching ProGuard or R8 mapping for this exact release and build. Missing source metadata and ambiguous inline frames remain unresolved; Details names each gap.</p></div>}
      {!nativeJava && !language && !imported && !sample && !!missing.length && <div className="callout missing-map"><strong>Original source unavailable for {missing.length === 1 ? 'one frame' : `${missing.length} frames`}</strong><p>{missing.some(frame => frame.status === 'missing_debug_id') ? 'Some frames have no debug ID. Add the bundle’s debug ID to capture and upload its matching map.' : missing.every(frame => ['unmapped_position', 'invalid_artifact'].includes(frame.status)) ? 'The stored map could not locate these positions. Check the generated coordinates and map diagnostics in Details.' : 'Upload the map matching this release, build and debug ID to locate the original source.'}</p>{!readOnly && <button className="text-button" onClick={() => onUpload(event.event.release, event.event.build, missing.find(frame => frame.generated.debugId)?.generated.debugId ?? '')}>Upload map</button>}</div>}
      {serverFiles && !nativeJava && !imported && !sample && <p className="server-files">These lines are in files as they ran on your server. If you wrote the files that way, nothing is missing. If a build step made them, send its source maps with <code>spool-sourcemaps</code> to see your original source.</p>}
      <ol className="stack readable-stack">{frames.slice(0, allFrames ? 30 : 6).map((frame, index) => {
        const mapped = ['mapped','go_path_mapped'].includes(frame.status), position = mapped ? frame.original : frame.generated;
        const row=<><span className="line-no" aria-hidden="true">{index + 1}</span><div className="frame-text"><code className="frame-coordinate">{displayFile(position.file)}:{position.line}{position.column == null ? '' : `:${position.column}`}</code>{position.function ? <code className="frame-function">{position.function}</code> : <span className="frame-function">Anonymous function</span>}<RepositorySource source={event?.repositorySources?.[frame.sourceIndex]}/></div><span className="frame-source">{sample ? `${branding.name} sample` : frame.status === 'go_path_mapped' ? 'Repository path' : language ? 'Reported source' : mapped ? 'Original source' : frame.status === 'imported_symbolicated_stack' ? 'Exported symbolicated location' : frame.status === 'imported_raw_stack' ? 'Exported raw location' : ranOnServer(frame, event?.event.sentry) ? frame.generated.file.startsWith('node:') ? 'Node.js' : 'Server file' : 'Generated source'}</span></>;
        const rowClass=`stack-row ${mapped ? 'mapped-frame' : 'generated-frame'}${index ? '' : ' mark-bar'}`;
        return !event?.event.sentry&&(selectedEvent?.grouping??event?.originalGrouping)?.frames?.[frame.sourceIndex]?.inApp===false?<li key={index}><details><summary>Library frame · not in app</summary><div className={rowClass}>{row}</div></details></li>:<li className={rowClass} key={index}>{row}</li>;
      })}</ol>
      {!frames.length && <p>No retained stack frames.</p>}
      {frames.length > 6 && <button className="text-button" onClick={() => setAllFrames(!allFrames)}>{allFrames ? 'Show fewer frames' : `Show all ${frames.length} frames`}</button>}
      <Details title="Issue and source evidence"><p>Source maps and recorded repository path mappings enrich the current lookup. Original receipt records remain unchanged.</p><pre>{JSON.stringify({ issue: group, grouping: packet.grouping, events: packet.events }, null, 2)}</pre></Details>
    </section>
    {rail}
    <EventExplorer key={`events:${project}:${group.id}`} project={project} issue={group.id} refresh={packet} onSelect={setSelectedEvent}/>
    <div className="issue-collaboration"><Suppression {...{project,request,run,busy,readOnly}} issue={group} onChange={refresh}/>
    <Discussion showImportedSubscription={group.algorithm==='sentry-import-v1'} focusRequest={commentRequest} project={project} issue={group.id} refresh={packet} {...{ request, run, busy }} onChanged={revision=>{if(Number.isSafeInteger(revision))setLocalRevision({issue:group.id,revision:revision!});refresh();}}/></div>
    <CommitTimeline project={project} issue={group.id} shortId={group.short_id} imported={['sentry-import-v1','rollbar-import-v1'].includes(group.algorithm)} refresh={packet} request={request}/>
    <IssueImpact key={`impact:${project}:${group.id}`} project={project} issue={group.id} refresh={packet}/>
    <AffectedUsers project={project} issue={group.id} {...{request}} refresh={packet}/>
    {!readOnly && <SuspectChanges project={project} issue={group.id} {...{request,run,busy}} refresh={group.id}/>}
    {manageOrganization && <FeedbackPanel key={`feedback:${project}:${group.id}`} project={project} issue={group.id} {...{request,run,busy}}/>}
    {event && <OccurrenceFacts occurrence={event} dropped={group.client_dropped} />}
    <section className="evidence"><h2>Observed deployments</h2><Details title="Observed deployments"><p>First and last events by receipt time. Deployment details are supplied by you or your deploy key.</p></Details>{(['first','last'] as const).map(key=>{const d=packet.deployments?.[key];return <div key={key}><h3>{key==='first'?'First seen':'Last seen'}</h3><p>{d?`${releaseLabel(d.release)} · ${d.environment}`:'No retained occurrence'}</p>{d?.manifest?<p><a href={d.manifest.repository} rel="noreferrer" target="_blank">Repository</a> · <code>{d.manifest.commit_sha}</code> · {date(d.manifest.deployed_at)}</p>:<p>Deployment and commit unknown for this environment.</p>}</div>})}</section>
    {manageProject && <OperatorPanel initial={panels?.operator} project={project} packet={{...packet,issue:group}} busy={busy} request={request} run={run} refresh={refresh}/>}
    {manageOrganization && <RepairPanel initial={panels?.repairs} project={project} issue={group} busy={busy} request={request} run={run} refresh={refresh} />}
    {manageOrganization && <ExecutionPanel initial={panels?.execution} project={project} issue={group} event={event} busy={busy} request={request} run={run} />}
  </>;
}

// The recommended event or a direct link can be older than the group's last receipt.
export function OccurrenceFacts({ occurrence, dropped }: {
  occurrence: { received: number; reportedAt?: number | null; event: Pick<Envelope, 'language' | 'sentry' | 'release' | 'build' | 'environment'> };
  dropped?: number;
}) {
  const { event, received } = occurrence;
  return <section className="evidence recent-occurrence"><h2>Occurrence shown</h2>
    <dl className="issue-facts">
      <div><dt>Language</dt><dd>{event.language ?? event.sentry?.platform ?? 'javascript'}</dd></div>
      <div><dt>Release</dt><dd>{releaseLabel(event.release)}</dd></div>
      <div><dt>Build</dt><dd>{buildLabel(event.build)}</dd></div>
      <div><dt>Environment</dt><dd>{event.environment ?? 'Unavailable'}</dd></div>
      <div><dt>Received</dt><dd><EventTime value={received} precise={occurrence.reportedAt != null}/></dd></div>
      <div><dt>Client time</dt><dd><EventTime value={occurrence.reportedAt} precise/></dd></div>
    </dl>
    {!!dropped && <p>The SDK counted {dropped.toLocaleString('en-US')} additional failures across this issue. It sent no individual events for them.</p>}
  </section>;
}
