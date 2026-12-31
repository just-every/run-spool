import { unavailableMessage } from './client';
import { releaseLabel } from './releaseLabels';
import { ReviewViews } from './ReviewViews';
import { useEffect, useState } from 'react';
import { BulkTriage, useBulkSelection } from './BulkTriage';
import { useIssueSearch } from './useIssueSearch';
import { pasteTitle, titleSuggestion, titleWords } from './titleSearch';
import { Link, useRouter } from '@tanstack/react-router';
import { Details } from './Details';
import { ShortId } from './ShortId';
import { EmptyCapture } from './EmptyCapture';
import { hrefFor } from './location';
import { attentionLabel, issueAlert, issueStatusGroup, issueStatusLabel, occurrences, type Alert, type Issue } from './attention';
import { date, stateLabel, states, useDraft } from './shared';
type IssuePage = { rows: Issue[]; unseen: (alert?: Alert) => boolean };

// The environment filter, read and removed without touching text inside a quoted value.
function environmentFilter(search: string) {
  let environment = 'all';
  const rest = search.replace(/(^|\s)environment:("[^"]*"|\S+)|"[^"]*"/g, (term, _space, value?: string) => {
    if (value === undefined) return term;
    if (environment === 'all') environment = value.replace(/^"|"$/g, '');
    return '';
  });
  return { environment, rest: rest.trim() };
}

// A copied link can be the entire handoff. Keep its filters in the same
// project draft as typed edits, even if the first action is opening a row.
function useIssueFilter(project: string, params: URLSearchParams, name: string, fallback: string) {
  const initial = params.get(name);
  const [draft, setDraft] = useDraft<string | null>(`${project}.issue-${name}`, null);
  useEffect(() => {
    if (draft === null && initial !== null) setDraft(initial);
  }, [draft, initial]);
  return [draft ?? initial ?? fallback, setDraft] as const;
}

export function IssueList({ project, rows, unseen, revision, onRefresh, onConnect, readOnly = false }: IssuePage & {
  project: string; revision: number; onRefresh: () => void; onConnect: () => void; readOnly?: boolean;
}) {
  // This list mounts per project. Router history already has its raw query
  // (including quoted text) while window.location can still show the last link.
  const router = useRouter();
  const [initial] = useState(() => new URLSearchParams(router.history.location.search));
  const [search, setSearch] = useIssueFilter(project, initial, 'q', '');
  const [state, setState] = useIssueFilter(project, initial, 'status', 'all');
  const [release, setRelease] = useIssueFilter(project, initial, 'release', 'all');
  const [sort, setSort] = useIssueFilter(project, initial, 'sort', 'priority');
  const [assignee, setAssignee] = useIssueFilter(project, initial, 'assignee', 'all');
  const [cursors,setCursors]=useState<string[]>(['']),[copied,setCopied]=useState(false);
  const params=new URLSearchParams({q:search,status:state,release,sort,assignee,cursor:cursors.at(-1)!});
  const query=useIssueSearch(project,params.toString(),rows,revision),result=query.result;
  // A state change can remove the last row past this cursor while earlier
  // matches remain. Restart the same search before reporting an empty result.
  const restart = cursors.length > 1 && !query.failed && result?.rows.length === 0;
  const loading = query.loading || restart, failed = !!query.failed;
  const refusal=query.failed&&!query.failed.startsWith(unavailableMessage) && !query.failed.startsWith('You are offline')?query.failed:'';
  const visible:Issue[]=result?.rows??[],total=result?.total??0;
  const selection=useBulkSelection();
  const reset=()=>{setCursors(['']);selection.clear();setCopied(false)};
  useEffect(() => { if (restart) reset(); }, [restart]);
  const filtered = !!search || state !== 'all' || release !== 'all' || assignee !== 'all';
  const scope = filtered ? 'matching your filters' : 'in this project';
  const pageSize = total > visible.length ? ` (${visible.length} on this page)` : '';
  const count=(value:string)=>result?.facets.statuses.find((row:any)=>row.value===value)?.count??0;
  const {environment,rest}=environmentFilter(search);
  const suggestion=!loading&&(refusal||!failed&&!total)?titleSuggestion(search):null;
  const words=!loading&&!failed&&!total&&!suggestion?titleWords(search):null,offer=suggestion||words;
  const searchTitle=offer&&<>{suggestion?'Search for it as an issue title:':'Search all event text and imported titles for its words:'} <button className="text-button" onClick={()=>{setSearch(offer);reset()}}><code>{offer}</code></button></>;
  if (!loading && !failed && !total && !filtered) return <EmptyCapture project={project} revision={revision} onConnect={onConnect} />;
  return <section className="evidence issue-browser" aria-labelledby="issue-browser-heading" aria-busy={loading}>
    <h2 id="issue-browser-heading" className="visually-hidden">Issues</h2>
    <p className="issue-count-line" role="status">
      {loading ? 'Loading issues…' : failed ? 'Issue counts unavailable' :
        `${total} ${total === 1 ? 'issue' : 'issues'} ${scope}${pageSize} · ${count('open')} New or reopened · ${count('acknowledged')} Open · ${count('resolved')} Resolved · ${count('suppressed')} Ignored`}
    </p>
    {!loading && !failed && <ReviewCounts rows={visible} unseen={unseen} pending={result.reviewPending} />}
    <div className="issue-search-bar"><label className="form-field">Search issues<input type="search" value={search} onChange={e=>{setSearch(e.target.value);reset()}} onPaste={e=>pasteTitle(e,search,query=>{setSearch(query);reset()})}/></label>
    <details className="issue-filter-panel"><summary>Filters</summary><div className="issue-filter-content">
      <div className="issue-filters">
        <label className="form-field">Status<select aria-label="Status" value={state} onChange={e=>{setState(e.target.value);reset()}}><option value="all">All statuses</option>{states.map(value=><option key={value} value={value}>{issueStatusGroup(value)}</option>)}</select></label>
        <label className="form-field">Assignee<select aria-label="Assignee" value={assignee} onChange={e=>{setAssignee(e.target.value);reset()}}><option value="all">Anyone</option><option value="me">Assigned to me</option></select></label>
        <label className="form-field">Environment<select aria-label="Environment" value={environment} onChange={e=>{setSearch((rest+(e.target.value==='all'?'':` environment:${JSON.stringify(e.target.value)}`)).trim());reset()}}><option value="all">All environments</option><FacetOptions value={environment} items={result?.facets.environments}/></select></label>
        <label className="form-field">Release<select aria-label="Release" value={release} onChange={e=>{setRelease(e.target.value);reset()}}><option value="all">All releases</option><FacetOptions value={release} items={result?.facets.releases} label={releaseLabel}/></select></label>
        <label className="form-field">Sort<select aria-label="Sort" value={sort} onChange={e=>{setSort(e.target.value);reset()}}><option value="priority">Highest priority</option><option value="latest">Latest received</option><option value="occurrences">Most occurrences</option></select></label>
      </div>
      <p className="status-legend">New and reopened issues await acknowledgment. Open issues have been acknowledged. Resolved issues follow your reopening rule. Ignored issues still collect events under an archive condition.</p>
      {!readOnly&&<ReviewViews project={project} query={{q:search,status:state,release,sort,assignee}} onChoose={view=>{setSearch(view.q);setState(view.status);setRelease(view.release);setSort(view.sort);setAssignee(view.assignee??'all');reset()}}/>}
      <div className="issue-search-actions"><button className="text-button" onClick={async()=>{const url=new URL(location.href);const shared=new URLSearchParams(params);shared.delete('cursor');url.search=shared.toString();await navigator.clipboard.writeText(url.href);setCopied(true)}}>{copied?'Search link copied':'Copy search link'}</button><a className="text-button" href={`/api/projects/${encodeURIComponent(project)}/issue-export?${params}&format=json`}>Export JSON</a><a className="text-button" href={`/api/projects/${encodeURIComponent(project)}/issue-export?${params}&format=csv`}>Export CSV</a></div>
      {!readOnly&&!!visible.length&&<><button className="text-button" disabled={query.refreshing} onClick={()=>selection.select(visible)}>Select this page</button><BulkTriage project={project} selected={selection.selected} refreshing={query.refreshing} clear={selection.clear} onApplied={onRefresh}/></>}
      <Details title="Issue list and viewing">
        <p>Highest priority sorts high, medium, then low. Within each priority, active regressions come first, then new alerts, then other issues. Latest receipt breaks ties.</p>
        <p>Unseen here counts active alerts on this page. Loading an issue’s evidence marks its current alert viewed in this browser. Resolved and ignored issues have no active badge.</p>
        <p>Pending review covers all matching issues, even resolved ones. Mark reviewed records review of the latest new or regression alert. It leaves status unchanged. An ordinary repeat can arrive after review. A new regression needs review again.</p>
        <button className="text-button" onClick={()=>{setSearch(/(^|\s)review:pending(?=\s|$)/.test(search)?search:(search+' review:pending').trim());reset()}}>Show pending review</button>
        <p>Search covers all retained issues in this project. Paste an issue title such as <code>GateError: Feed gate stuck</code> and it becomes <code>error.type:GateError message:"Feed gate stuck"</code>. You can also try <code>priority:high environment:production</code> or a short ID or alias in any case. Narrow with <code>error.type:TypeError function:checkout after:2026-01-01</code>. Quote values containing spaces. Other keys can match retained tags. User identity fields are unavailable.</p>
        <p>Event filters must match one occurrence. The title and release describe the last receipt. Occurrences count the whole issue. Use All Events to inspect individual matches.</p>
        <p>Saved views and search links keep the filters and order. Links require access. Exports include all matching issue aggregates up to 10,000 issues. Larger exports are refused.</p>
      </Details>
    </div></details></div>
    {loading?<p role="status">Loading issues…</p>:failed?refusal?<p role="alert">{refusal} <button className="text-button" onClick={()=>{setSearch('');reset()}}>Clear search</button>{searchTitle&&<><br/>{searchTitle}</>}</p>:<p role="alert">Issue search is unavailable. <button className="text-button" onClick={onRefresh}>Retry search</button></p>:<>
      {/(^|\s)message:/.test(search)&&visible.some(row=>row.count>1)&&<p className="muted">An earlier event can match. Rows show each issue’s newest title. Paste the same title into All Events to find the event.</p>}
      {visible.length ? <IssueTable project={project} rows={visible} unseen={unseen} selection={selection} readOnly={readOnly} refreshing={query.refreshing}/>:<div className="issue-filter-empty"><p>No issues match these filters.</p>{searchTitle&&<p>{searchTitle}</p>}<button className="text-button" onClick={()=>{setSearch('');setState('all');setRelease('all');setAssignee('all');reset()}}>Clear filters</button></div>}
      {(cursors.length>1||result?.next)&&<nav className="pagination" aria-label="Issue pages"><button className="text-button" disabled={cursors.length===1} onClick={()=>{selection.clear();setCursors(values=>values.slice(0,-1))}}>Previous</button><span>Page {cursors.length} · {total} {filtered ? 'matching issues' : 'issues'}</span><button className="text-button" disabled={!result?.next} onClick={()=>{selection.clear();setCursors(values=>[...values,result.next])}}>Next</button></nav>}
    </>}
  </section>;
}

// An empty result has no facets. Keep the actual filter visible so it can be cleared.
function FacetOptions({ value, items = [], label = value => value }: {
  value: string; items?: { value: string; count: number }[]; label?: (value: string) => string;
}) {
  return <>
    {value !== 'all' && !items.some(item => item.value === value) && <option value={value}>{label(value)}</option>}
    {items.map(item => <option key={item.value} value={item.value}>{label(item.value)} ({item.count})</option>)}
  </>;
}

export function ReviewCounts({ rows, unseen, pending }: IssuePage & { pending?: number }) {
  const unviewed = rows.filter(row => unseen(issueAlert(row))).length;
  return <p className="muted" role="status">
    {pending !== undefined && `${pending} pending review across all matches · `}
    {unviewed} unseen on this page in this browser
  </p>;
}

export function IssueTable({ project, rows, unseen, selection, readOnly, refreshing }: IssuePage & {
  project: string; selection: ReturnType<typeof useBulkSelection>; readOnly: boolean; refreshing: boolean;
}) {
  return <div className="table-region"><table className="issue-table">
    <thead><tr><th scope="col">Issue</th><th scope="col">Status</th><th scope="col">Assignee</th><th scope="col">Last event release</th><th scope="col">Priority</th><th scope="col">Occurrences</th><th scope="col">Last received</th></tr></thead>
    <tbody>{rows.map(row => {
      const alert = issueAlert(row), unviewed = unseen(alert);
      // A zero can also mean no reviewable alert exists. Never infer a review from that alone.
      const review = row.review_pending === 1 ? 'Pending review' : row.review_pending === 0 && alert ? 'Alert reviewed' : '';
      const viewing = alert ? (unviewed ? 'Unseen here' : 'Viewed here') : '';
      return <tr key={row.id} className={unviewed ? 'unseen-issue' : undefined}>
        <th scope="row">
          {!readOnly && <label className="issue-select"><input type="checkbox" disabled={refreshing} aria-label={`Select ${row.title}`} checked={selection.selected.some(item => item.id === row.id)} onChange={() => selection.toggle(row)}/><span className="visually-hidden">Select</span></label>}
          <ShortId issue={row}/><Link className="issue-open" to={hrefFor(project, 'issues', row.id) as any}>{row.title}</Link>
          {alert && alert.kind !== 'new_issue' && <span className={`attention-badge ${alert.kind}`}>{attentionLabel(alert)}</span>}
          {(viewing || review) && <div className="muted">{[viewing, review].filter(Boolean).join(' · ')}</div>}
        </th>
        <td data-label="Status"><span className={`state-chip ${row.state}`}>{issueStatusLabel(row.state, alert)}</span></td>
        <td data-label="Assignee">{row.assignee || 'Unassigned'}</td>
        <td data-label="Last event release">{row.last_release == null ? 'No retained events' : releaseLabel(row.last_release)}</td>
        <td data-label="Priority"><span className={`priority-chip ${row.priority}`}>{stateLabel(row.priority)}</span></td>
        <td data-label="Occurrences">{occurrences(row)}</td>
        <td data-label="Last received">{date(row.last_seen)}</td>
      </tr>;
    })}</tbody>
  </table></div>;
}
