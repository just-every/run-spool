import { metricConfig } from './metric-rules';
import { ruleConfig } from './filters';
import { isOncall } from './oncall';
import { scrub } from '../privacy';
import { alertKinds, configSql, statement as s, type AlertEnvironment, type Rule } from './types';
import { localImportDestination } from './import-state';
/** A change that does not mention a rule's filters keeps the ones a person saved. */
export async function keepFilters(env:AlertEnvironment,project:string,rule:string|undefined,input:any) {
 if(!rule||!input||typeof input!=='object'||Array.isArray(input)||input.config!==undefined)return input;
 const saved=await s(env.DB,`SELECT ${configSql} config FROM alert_rules r WHERE r.project=? AND r.id=?`,project,rule).first<{config:string}>();
 return saved?{...input,config:JSON.parse(saved.config)}:input;
}
/** A rule that is on and tells of new errors, but not of a fixed one that comes back. */
export function missesReturns({enabled,kinds,destination}:Pick<Rule,'enabled'|'kinds'|'destination'>) {
 const told:string[]=JSON.parse(kinds);
 return !!enabled&&destination!==localImportDestination&&told.includes('new_issue')&&!told.includes('regression');
}
/** Whether an edit leaves a rule that is on as it was, apart from adding returns.
 * Filters the caller leaves out stay as they are. */
export function onlyAddsReturns(rule:Rule,edit:ReturnType<typeof ruleInput>,filtersGiven:boolean) {
 return missesReturns(rule)&&edit.enabled&&edit.name===rule.name&&edit.channel===rule.channel&&edit.destination===rule.destination
  &&edit.windowMs===rule.window_ms&&edit.threshold===rule.threshold&&edit.kinds===JSON.stringify([...JSON.parse(rule.kinds),'regression'].sort())
  &&(!filtersGiven||edit.config===rule.config);
}
/** Whether an agent's edit does no more than that. The rule already sends to its place, so it needs no new test. */
export async function agentAddsReturns(env:AlertEnvironment,{project,id,idempotency_key:_key,...raw}:any) {
 const rule=await s(env.DB,`SELECT r.*,${configSql} config FROM alert_rules r WHERE r.project=? AND r.id=?`,project,id).first<Rule>();
 if(!rule||!missesReturns(rule)||!raw.kinds.includes('regression'))return false;
 try {return onlyAddsReturns(rule,ruleInput(await keepFilters(env,project,id,raw),env,project,true),raw.config!==undefined);}
 catch {return false;} // The change itself names what is wrong with the rule.
}
export function ruleInput(input:unknown,env:AlertEnvironment,project:string,editing:boolean) {
 const b=input as any,fields=['name','enabled','channel','destination','kinds','windowMs','threshold',...(editing?['revision']:[])];
 if(!b||typeof b!=='object'||Array.isArray(b)||fields.some(k=>!(k in b))||Object.keys(b).some(k=>![...fields,'config','previewToken'].includes(k)))throw new Error('Invalid alert rule fields');
 if(typeof b.name!=='string'||!b.name.trim()||b.name.length>100||scrub(b.name)!==b.name||typeof b.enabled!=='boolean'||!['mail','webhook'].includes(b.channel)||typeof b.destination!=='string')throw new Error('Invalid alert rule');
 if(!Array.isArray(b.kinds)||!b.kinds.length||b.kinds.length>alertKinds.length||new Set(b.kinds).size!==b.kinds.length||b.kinds.some((k:unknown)=>!(alertKinds as readonly unknown[]).includes(k)))throw new Error('Invalid alert event selection');
 if(!Number.isSafeInteger(b.windowMs)||b.windowMs<60000||b.windowMs>86400000||b.windowMs%60000||!Number.isSafeInteger(b.threshold)||b.threshold<1||b.threshold>10000||editing&&(!Number.isSafeInteger(b.revision)||b.revision<1))throw new Error('Invalid alert window or revision');
 // Destination authority is checked asynchronously by the owner route.
 if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}$/.test(b.destination))throw new Error('Invalid destination identity');
 const metric=b.kinds.includes('metric');if(metric&&b.kinds.length!==1)throw new Error('Project metrics cannot be mixed with issue events');
 if(metric&&isOncall(b.destination))throw new Error('Oncall pages are about errors. Send project metrics to mail or another destination');
 const config=metric?metricConfig(b.config):ruleConfig(b.config);
 // One accepted occurrence is a condition of its own; the other measures compare and need at least two.
 if(b.threshold<2&&(metric||config.metric!=='count'))throw new Error('Use a threshold of at least 2 for this metric');
 if(config.metric==='session_percent'&&b.threshold>100)throw new Error('Session percent threshold must be at most 100');
 return {...b,config:JSON.stringify(config),kinds:JSON.stringify([...b.kinds].sort())};
}
