export const installationOwner='Installation owner';
export const destinationLabel=(destination:any)=>destination?`${destination.label} · ${destination.kind==='slack'?'Slack':destination.kind==='oncall'?'Oncall':destination.channel==='mail'?'Email':'Webhook'}${destination.configured===false?' · blocked':''}`:'Removed destination';
export const ruleConfig=(rule:any)=>typeof rule.config==='string'?JSON.parse(rule.config):rule.config??{metric:'count',filters:{},tagKeys:[]};
export function filterSummary(filters:any){return [filters.environment&&`Environment: ${filters.environment}`,filters.level&&`Severity: ${filters.levelMatch==='gte'?'at least ':filters.levelMatch==='lte'?'at most ':''}${filters.level}`,filters.release!==undefined&&`Release: ${filters.release||'No release'}`,...Object.entries(filters.tags??{}).map(([key,value])=>`${key}: ${typeof value==='object'&&value?`${(value as any).op} ${(value as any).value??''}`:value}`)].filter(Boolean).join(' · ')}
export function metricSummary(rule:any){
 const c=ruleConfig(rule);if(c.metric==='aggregate')return `${rule.metric_status?rule.metric_status+' · ':''}${c.aggregate.replaceAll('_',' ')} · ${c.triggers.map((t:any)=>t.label+' '+(c.thresholdType==='above'?'>':'<')+' '+t.alertThreshold).join(' · ')} · ${rule.window_ms/60000} minutes`;
 if(!JSON.parse(rule.kinds).includes('spike'))return '';
 const metric=ruleConfig(rule).metric,n=rule.threshold;
 return `${metric==='users'?`More than ${n} affected users`:metric==='session_percent'?`At least ${n}% of observed sessions affected`:metric==='baseline'?`At least ${n} times the historical rate`:`At least ${n} accepted occurrence${n===1?'':'s'}`} in ${rule.window_ms/60000} minutes`;
}
export function ruleSummary(rule:any,destination:any){return [destinationLabel(destination),rule.enabled?'Enabled':'Disabled',JSON.parse(rule.kinds).map((kind:string)=>kind.replaceAll('_',' ')).join(', '),ruleConfig(rule).minUsers&&`Once ${ruleConfig(rule).minUsers} people are hit`,metricSummary(rule),filterSummary(ruleConfig(rule).filters),ruleConfig(rule).actionIntervalMinutes&&`Action interval: ${ruleConfig(rule).actionIntervalMinutes} minutes`].filter(Boolean).join(' · ')}
