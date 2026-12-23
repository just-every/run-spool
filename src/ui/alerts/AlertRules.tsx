import { TagFilters } from './TagFilters';
import { MetricFields } from './MetricFields';
import { initialMetric,metricConfigOf,metricDraftOf,type MetricDraft } from './metricDraft';
import {destinationLabel,ruleConfig,ruleSummary} from './RuleSummary';
import {RuleDecisions} from './RuleDecisions';
import { useEffect, useRef, useState } from 'react';
import { alertApi, status } from './client';
import { Details } from '../workbench/Details';
import { Field, useDraft } from '../workbench/shared';
import { RulePreview, type Preview } from './RulePreview';

type Props = { project: string; rules: any[]; destinations: any[]; refresh: () => void };
type Metric = 'count' | 'users' | 'session_percent' | 'baseline';
type Draft = {
 metricDraft:MetricDraft;levelMatch:string;actionInterval:string;minUsers:string;editing: any; name: string; destination: string; kinds: string[]; enabled: boolean;
 windowMinutes: number; threshold: number; metric: Metric; environment: string; level: string;
 releaseMode: 'any' | 'none' | 'named'; release: string; tagKeys: string; tags: Record<string, any>;
};
const initial: Draft = {
 metricDraft:initialMetric,levelMatch:'eq',actionInterval:'',minUsers:'',editing: null, name: '', destination: '', kinds: ['new_issue', 'regression'], enabled: true,
 windowMinutes: 5, threshold: 10, metric: 'count', environment: '', level: '',
 releaseMode: 'any', release: '', tagKeys: '', tags: {},
};
const metrics: Record<Metric, string> = {
 count: 'Accepted occurrences', users: 'Affected users', session_percent: 'Session error percentage', baseline: 'Historical baseline',
};
const keys = (value: string) => [...new Set(value.split(/[\n,]/).map(key => key.trim()).filter(Boolean))];
function configFor(draft: Draft) {
 const tagKeys=keys(draft.tagKeys),chosen=tagKeys.filter(key=>{const v=draft.tags[key];return typeof v==='object'?['is_set','not_set'].includes(v.op)||v.value:!!v});
 if(draft.kinds.includes('metric'))return metricConfigOf(draft.metricDraft,draft.environment,tagKeys,Object.fromEntries(chosen.map(key=>[key,draft.tags[key]])));
 // A rule for issue events keeps an equal tag as its bare value.
 const tags=Object.fromEntries(chosen.map(key=>[key,draft.tags[key].op==='eq'?draft.tags[key].value:draft.tags[key]]));
 return {
  metric: draft.metric,...draft.actionInterval?{actionIntervalMinutes:Number(draft.actionInterval)}:{},...draft.minUsers?{minUsers:Number(draft.minUsers)}:{},
  filters: {
   ...(draft.environment ? { environment: draft.environment } : {}),
   ...(draft.level ? { level: draft.level,...draft.levelMatch==='eq'?{}:{levelMatch:draft.levelMatch} } : {}),
   ...(draft.releaseMode === 'none' ? { release: '' } : draft.releaseMode === 'named' ? { release: draft.release } : {}),
   ...(Object.keys(tags).length ? { tags } : {}),
  },
  tagKeys,
 };
}
export function AlertRules({ project, rules, destinations, refresh }: Props) {
 const [savedDraft, setDraft] = useDraft(`${project}.alert-rule`, initial);
 const draft = { ...initial, ...savedDraft };
 const { editing, name, destination, kinds, enabled, windowMinutes, threshold, metric, environment, level, releaseMode, release, tagKeys, tags } = draft;
 const [busy, setBusy] = useState<'save' | 'preview' | null>(null), [error, setError] = useState('');
 const [preview, setPreview] = useState<Preview | null>(null), version = useRef(0);
 const [notes, setNotes] = useState<Record<string, string>>({});
 // How a rule that an agent saved sends, and what ends it.
 useEffect(() => {
  let current = true;
  alertApi(`/api/projects/${project}/alerting/sending`).then((answer: { rows: { kind: string; id: string; note: string }[] }) => current && setNotes(Object.fromEntries(answer.rows.filter(row => row.kind === 'alert').map(row => [row.id, row.note]))))
   .catch(cause => current && setError((cause as Error).message));
  return () => { current = false; };
 }, [project, rules]);
 const projectMetric=kinds.includes('metric'),selected = destinations.find(d => d.id === destination), spike = kinds.includes('spike');
 const needsTest = (d: any) => d?.test?.state !== 'passing' || !d.test.reviewed_at;
 const allowedKeys = keys(tagKeys), config = configFor(draft);
 const filterLabels = [environment && `Environment: ${environment}`, level && `Severity: ${draft.levelMatch==='gte'?'at least ':draft.levelMatch==='lte'?'at most ':''}${level}`,
  releaseMode !== 'any' && `Release: ${releaseMode === 'none' ? 'No release' : release}`,
  ...Object.entries((config as any).query?.tags ?? (config.filters as any).tags ?? {}).map(([key, value]) => `${key}: ${typeof value==='object'&&value?(value as any).op+' '+((value as any).value??''):value}`)].filter(Boolean);
 function change(update: Partial<Draft>) {
  version.current++; setPreview(null); setError(''); setDraft(previous => ({ ...initial, ...previous, ...update }));
 }
 function edit(rule: any) {
  const config = ruleConfig(rule), filters = config.filters ?? {};
  change({
   editing: rule, name: rule.name, destination: rule.destination, kinds: JSON.parse(rule.kinds), enabled: !!rule.enabled,
   windowMinutes: rule.window_ms / 60000, threshold: rule.threshold, metric: config.metric==='aggregate'?initial.metric:config.metric,
   metricDraft:config.metric==='aggregate'?metricDraftOf(config):initialMetric,levelMatch:filters.levelMatch??'eq',actionInterval:config.actionIntervalMinutes?String(config.actionIntervalMinutes):'',minUsers:config.minUsers?String(config.minUsers):'',
   environment: filters.environment ?? '', level: filters.level ?? '',
   releaseMode: filters.release === undefined ? 'any' : filters.release === '' ? 'none' : 'named',
   release: filters.release ?? '', tagKeys: (config.tagKeys ?? []).join(', '), tags: config.metric==='aggregate'?config.query.tags??{}:filters.tags ?? {},
  });
 }
 // A page can wake someone, so a new rule for Oncall starts with errors that hit several people.
 function choose(id: string) {
  const pages=!editing&&!draft.minUsers&&destinations.find(d=>d.id===id)?.kind==='oncall';
  change({destination:id,...pages?{name:name||'Errors that hit several people',kinds:['new_issue','regression','reactivation'],minUsers:'3'}:{}});
 }
 function clear() { change({ ...initial, kinds: [] }); }
 function payload() {
  return { name, enabled, channel: selected?.channel ?? editing?.channel, destination, kinds, windowMs: windowMinutes * 60000, threshold, config,
   ...(editing ? { revision: editing.revision } : {}) };
 }
 async function sample() {
  setBusy('preview'); setError(''); setPreview(null);
  const current = version.current;
  try {
   const result = await alertApi(`/api/projects/${project}/alerting/rules/preview`, 'POST', { ...payload(), ...(editing ? { ruleId: editing.id } : {}) });
   if (current === version.current) setPreview(result);
  } catch (e) { if (current === version.current) setError((e as Error).message); }
  finally { setBusy(null); }
 }
 async function save() {
  if (enabled && (!preview?.token || preview.refusal)) return;
  setBusy('save'); setError('');
  try {
   await alertApi(`/api/projects/${project}/alerting/rules${editing ? '/' + editing.id : ''}`, editing ? 'PUT' : 'POST', {
    ...payload(), ...(enabled ? { previewToken: preview!.token } : {}),
   });
   clear(); refresh();
  } catch (e) { setPreview(null); setError((e as Error).message); }
  finally { setBusy(null); }
 }
 const canSubmit = !!name.trim() && !!kinds.length && !!destination && (releaseMode !== 'named' || !!release);
 const readiness = !name.trim() ? 'Enter a rule name.' : !destination ? 'Choose a destination.'
  : !kinds.length ? 'Choose at least one alert event.' : releaseMode === 'named' && !release ? 'Enter a release name.'
  : enabled && !selected?.configured ? 'Configure this destination before enabling the rule.'
  : enabled && needsTest(selected) ? 'Test this destination and review its passing result before enabling.'
  : enabled && preview?.refusal ? 'Resolve the reason in the rule preview, then preview again.'
  : enabled && !preview?.token ? 'Preview rule to review its matches before enabling.' : '';
 const thresholdLabel = metric === 'users' ? 'Affected user threshold (more than)' : metric === 'session_percent' ? 'Session error threshold (%)' : metric === 'baseline' ? 'Baseline multiplier' : 'Accepted occurrence threshold';
 return <section className="evidence alert-rules"><h2>Per-project rules</h2>
  {!destinations.length && <p className="callout">Add an email destination above before creating a rule.</p>}
  <ul className="alert-records">{rules.map(rule => <li key={rule.id}><div>
   <strong>{rule.name}</strong><p>{ruleSummary(rule,destinations.find(destination=>destination.id===rule.destination))}</p>
   {!!rule.enabled && notes[rule.id] && <p data-rule-sending>Saved by an agent. {notes[rule.id]}</p>}
   {!rule.enabled && needsTest(destinations.find(d => d.id === rule.destination)) && <p className="callout">This destination needs a passing test and your review before this rule can be enabled.</p>}
   <Details title={`Rule ${rule.name}`}><p>{ruleSummary(rule,destinations.find(destination=>destination.id===rule.destination))}.</p></Details>
  </div><button className="text-button" aria-label={`Edit rule ${rule.name}`} disabled={!!busy} onClick={() => edit(rule)}>Edit</button></li>)}</ul>
  <RuleDecisions project={project} rules={rules}/><h3>{editing ? 'Edit rule' : 'Create rule'}</h3>
  <form className="form-grid" onSubmit={e => { e.preventDefault(); const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value'); void (action === 'preview' ? sample() : save()); }}>
   <Field label="Rule name" required maxLength={100} value={name} disabled={!!busy} onChange={e => change({ name: e.target.value })}/>
   <label className="form-field">Destination<select aria-label="Destination" required value={destination} disabled={!!busy} onChange={e => choose(e.target.value)}>
    <option value="">Choose destination</option>
    {editing && !selected && destination && <option value={destination}>{destinationLabel(undefined)}</option>}
    {destinations.map(d => <option key={d.id} value={d.id}>{destinationLabel(d)}</option>)}
   </select></label>
   <label className="form-field">Rule scope<select aria-label="Rule scope" value={projectMetric?'metric':'issue'} disabled={!!busy} onChange={e=>change({kinds:e.target.value==='metric'?['metric']:['new_issue','regression'],tags:{}})}><option value="issue">Issue events</option><option value="metric">Project metric</option></select></label>
   {!projectMetric&&<fieldset><legend>Alert events</legend>{[['new_issue', 'New issue'], ['regression', 'Regression'], ['reactivation', 'Reactivation'], ['spike', 'Volume spike']].map(([kind, label]) => <label className="alert-check" key={kind}>
    <input type="checkbox" checked={kinds.includes(kind)} disabled={!!busy} onChange={e => change({ kinds: e.target.checked ? [...kinds, kind] : kinds.filter(k => k !== kind) })}/>{label}
   </label>)}</fieldset>}
   {projectMetric&&<MetricFields value={draft.metricDraft} disabled={!!busy} onChange={metricDraft=>change({metricDraft})}/>}
   {projectMetric&&<Field label="Metric window (minutes)" type="number" required min={1} max={1440} value={windowMinutes} disabled={!!busy} onChange={e=>change({windowMinutes:Number(e.target.value)})}/>}
   {!projectMetric&&<Field label="Action interval (minutes)" type="number" min={1} max={43200} value={draft.actionInterval} disabled={!!busy} placeholder="No interval" onChange={e=>change({actionInterval:e.target.value})}/>}
   {!projectMetric&&kinds.some(kind=>kind!=='spike')&&<Field label="People hit before alerting" type="number" min={2} max={1000} value={draft.minUsers} disabled={!!busy} placeholder="Alert on the first" onChange={e=>change({minUsers:e.target.value})}/>}
   {spike && <>
    <label className="form-field">Spike metric<select aria-label="Spike metric" value={metric} disabled={!!busy} onChange={e => change({ metric: e.target.value as Metric, threshold: e.target.value === 'session_percent' ? Math.min(threshold, 100) : threshold })}>
     {Object.entries(metrics).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    <Field label="Complete window (minutes)" type="number" required min={1} max={1440} value={windowMinutes} disabled={!!busy} onChange={e => change({ windowMinutes: Number(e.target.value) })}/>
    <Field label={thresholdLabel} type="number" required min={metric === 'count' ? 1 : 2} max={metric === 'session_percent' ? 100 : 10000} value={threshold} disabled={!!busy} onChange={e => change({ threshold: Number(e.target.value) })}/>

   </>}
   <details className="form-more"><summary>Filters{filterLabels.length ? ` (${filterLabels.length})` : ''}</summary><div className="form-grid">
    <Field label="Environment" maxLength={100} value={environment} disabled={!!busy} placeholder="Any environment" onChange={e => change({ environment: e.target.value })}/>
    {!projectMetric&&<><label className="form-field">Severity<select aria-label="Severity" value={level} disabled={!!busy} onChange={e => change({ level: e.target.value })}>
     <option value="">Any severity</option>{['debug', 'info', 'warning', 'error', 'fatal', 'log'].map(value => <option key={value} value={value}>{status(value)}</option>)}
    </select></label>
    {level&&<label className="form-field">Severity comparison<select aria-label="Severity comparison" value={draft.levelMatch} disabled={!!busy} onChange={e=>change({levelMatch:e.target.value})}><option value="eq">Equals</option><option value="gte">At least</option><option value="lte">At most</option></select></label>}
    <label className="form-field">Release filter<select aria-label="Release filter" value={releaseMode} disabled={!!busy} onChange={e => change({ releaseMode: e.target.value as Draft['releaseMode'] })}>
     <option value="any">Any release</option><option value="none">No release</option><option value="named">Specific release</option>
    </select></label>
    {releaseMode === 'named' && <Field label="Release name" required value={release} disabled={!!busy} onChange={e => change({ release: e.target.value })}/>}
    </>}
    {(!projectMetric||draft.metricDraft.dataset==='errors')&&<><Field label="Allowed tag keys" value={tagKeys} disabled={!!busy} placeholder="tenant, region" onChange={e => change({ tagKeys: e.target.value })}/>
    <TagFilters keys={allowedKeys} tags={tags} disabled={!!busy} ops={projectMetric?['eq','prefix','glob']:undefined} onChange={tags=>change({tags})}/></>}

   </div></details>
   {filterLabels.length > 0 && <p aria-label="Applied rule filters">{filterLabels.map(label => <span className="state-chip" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', margin: '0 8px 8px 0' }} key={String(label)}>{label}</span>)}</p>}
   <label className="alert-check"><input type="checkbox" checked={enabled} disabled={!!busy} onChange={e => change({ enabled: e.target.checked })}/>Enabled</label>
   {preview && <RulePreview preview={preview} project={project} destinations={destinations}/>}
   {readiness && <p id="rule-readiness" role="status">{readiness}</p>}
   <div className="button-row" style={{ gridColumn: '1 / -1', flexWrap: 'wrap' }}>
    <button type="submit" value="preview" className="text-button" disabled={!!busy || !canSubmit}>{busy === 'preview' ? 'Previewing…' : 'Preview rule'}</button>
    <button type="submit" value="save" className="primary-button" aria-describedby={readiness ? 'rule-readiness' : undefined} disabled={!!busy || !!readiness}>{busy === 'save' ? 'Saving…' : editing ? 'Save rule' : 'Create rule'}</button>
    {editing && <button type="button" className="text-button" disabled={!!busy} onClick={() => { if (window.confirm('Discard the unsaved rule changes?')) clear(); }}>Discard edit</button>}
   </div>
  </form>
  {error && <p role="alert" className="callout">{error}</p>}
 </section>;
}
