import branding from '../../branding.json' with { type: 'json' };
import { importedInSql } from '../sentry-import/known-errors';
import { latestReleaseSql } from '../releases/order';
import { priorities } from '../issue-priority/model';
// Agent packets omit SDK source lines and frame locals (sentry/agent-evidence.ts); an agent's
// predicates read the same projection, so a match never answers for a field the packet withholds.
const frames=(source:string)=>`SELECT json_remove(f.value,'$.pre_context','$.context_line','$.post_context','$.vars') v FROM ${source} f`;
const joined=(parts:string)=>`(SELECT group_concat(v,' ') FROM (${parts}))`;
const stored={exceptions:`json_extract(e.payload,'$.sentry.exceptions')`,stacktrace:`json_extract(e.payload,'$.sentry.stacktrace')`};
const agentVisible={
 exceptions:joined(`SELECT json_remove(x.value,'$.stacktrace') v FROM json_each(e.payload,'$.sentry.exceptions') x UNION ALL ${frames("json_each(e.payload,'$.sentry.exceptions') x,json_each(x.value,'$.stacktrace.frames')")}`),
 stacktrace:joined(frames("json_each(e.payload,'$.sentry.stacktrace.frames')")),
};

const quoted = /^"[^"]*"$/;
const unquote = (word: string) => word.replace(/^"|"$/g, '');
const titleMatch = "instr(lower(json_extract(e.payload,'$.type')||': '||json_extract(e.payload,'$.message')),lower(?))=1";

// A space after the colon distinguishes a pasted exception from key:value.
// Only consume the message up to the next filter. Quoting keeps a title together.
function exceptionTitle(terms: string[], index: number) {
 const literal = quoted.test(terms[index]);
 let head = literal ? unquote(terms[index]) : terms[index];
 if (!literal && terms[index + 1] === ':') { head += ':'; index++; }
 const match = /^(\w*(?:Error|Exception|Fault))\s*:(?:\s+(.+))?$/i.exec(head);
 if (!match) return;
 const words = match[2] ? [match[2]] : [];
 while (!literal && index + 1 < terms.length) {
  const next = terms[index + 1];
  if (next === '""' || (/^[^":]*:/.test(next) && !/^\d+:\d/.test(next))) break;
  words.push(terms[++index]);
 }
 if (!words.length) return;
 const message = words.join(' ');
 return { value: match[1] + ': ' + (quoted.test(message) ? unquote(message) : message), last: index };
}

/** All event predicates must match the same occurrence, not different events in a group. */
export function eventQuery(query: string, agent = false) {
 if(query.length>1000)throw new Error('Search is limited to 1000 characters');
 const terms=query.match(/(?:[^\s"]|"[^"]*")+/g)??[], clauses:string[]=[], args:any[]=[];
 // An imported issue outlives its events; words then search its own title and Sentry short ID.
 const titles:string[]=[],titleArgs:any[]=[];
 let usesLatest=false,reviewPending=false;
 const issuePriorities:string[]=[];
 const {exceptions,stacktrace}=agent?agentVisible:stored;
 const contains=(sql:string,value:string)=>{clauses.push(`instr(lower(COALESCE(${sql},'')),lower(?))>0`);args.push(value)};
 for(let i=0;i<terms.length;i++){
  const term=terms[i],title=exceptionTitle(terms,i);
  if(title){
   // The current issue title can come from a later event. Match the whole
   // type and the beginning of the message on this one receipt.
   clauses.push(titleMatch);args.push(title.value);
   titles.push('instr(lower(i.title),lower(?))=1');titleArgs.push(title.value);
   i=title.last;continue;
  }
  const split=quoted.test(term)?-1:term.indexOf(':'),key=split<0?'text':term.slice(0,split),value=unquote(split<0?term:term.slice(split+1));
  if(!value)throw new Error(`Search value required for ${key}`);
  switch(key){
   case 'priority':if(!priorities.includes(value as typeof priorities[number]))throw new Error('Priority requires high, medium or low');issuePriorities.push(value);break;
   case 'review':if(value!=='pending'||agent)throw new Error('Owner review:pending is the only review filter');reviewPending=true;break;
   case 'text': contains(`json_extract(e.payload,'$.message')||' '||json_extract(e.payload,'$.type')||' '||e.issue||' '||json_extract(e.payload,'$.frames')||' '||COALESCE(${exceptions},'')`,value);
    if(value.includes(':')){clauses.push(`(${clauses.pop()} OR ${titleMatch})`);args.push(value)}
    // TEAM-004: an exact short ID or alias, in any case, finds the issue it resolves to.
    // An imported issue's Sentry short ID finds it too, through its own first ID, so it follows a merge,
    // or finds the live issues that continue it. Each event looks up its own issue's IDs: the other
    // way round, every event would read every imported issue.
    clauses.push(`(${clauses.pop()} OR EXISTS(SELECT 1 FROM issue_short_ids s WHERE s.short_id=upper(?) AND s.project=e.project AND s.issue=e.issue)
     OR EXISTS(SELECT 1 FROM issue_short_ids s CROSS JOIN sentry_import_targets m ON m.kind='issue' AND m.id=COALESCE(${importedInSql('s.project','s.assigned')},s.assigned) WHERE s.project=e.project AND s.issue=e.issue AND json_extract(m.source,'$.shortId')=upper(?)))`);args.push(value,value);
    titles.push(`(instr(lower(i.title),lower(?))>0 OR EXISTS(SELECT 1 FROM sentry_import_targets m WHERE m.kind='issue' AND m.id=i.id AND json_extract(m.source,'$.shortId')=upper(?)))`);titleArgs.push(value,value);break;
   case '!has':if(value!=='release')throw new Error('Only !has:release is supported');clauses.push("e.release=''");break;
   case 'has':if(value!=='release')throw new Error('Only has:release is supported');clauses.push("e.release<>''");break;
   case 'release': usesLatest ||= value==='latest';clauses.push(value==='latest'?`e.release=${latestReleaseSql('e.project')}`:'e.release=?');if(value!=='latest')args.push(value);break;
   case 'environment': clauses.push('e.environment=?');args.push(value);break;
   case 'message':contains(`json_extract(e.payload,'$.message')`,value);break;
   case 'error.value':clauses.push(`(instr(lower(json_extract(e.payload,'$.message')),lower(?))>0 OR EXISTS(SELECT 1 FROM json_each(e.payload,'$.sentry.exceptions') x WHERE instr(lower(json_extract(x.value,'$.value')),lower(?))>0))`);args.push(value,value);break;
   case 'error.type':clauses.push(`(json_extract(e.payload,'$.type')=? OR EXISTS(SELECT 1 FROM json_each(e.payload,'$.sentry.exceptions') x WHERE json_extract(x.value,'$.type')=?))`);args.push(value,value);break;
   case 'error.mechanism':clauses.push(`EXISTS(SELECT 1 FROM json_each(e.payload,'$.sentry.exceptions') x WHERE json_extract(x.value,'$.mechanism.type')=?)`);args.push(value);break;
   case 'error.handled':case 'error.unhandled':if(!['true','false'].includes(value))throw new Error(`${key} requires true or false`);clauses.push(`EXISTS(SELECT 1 FROM json_each(e.payload,'$.sentry.exceptions') x WHERE json_extract(x.value,'$.mechanism.handled')=?)`);args.push((key==='error.handled')===(value==='true')?1:0);break;
   case 'stack':case 'function':contains(`json_extract(e.payload,'$.frames')||' '||COALESCE(${exceptions},'')||' '||COALESCE(${stacktrace},'')`,value);break;
   case 'after':case 'before':{const at=Date.parse(value);if(!Number.isFinite(at))throw new Error(`Invalid ${key} date`);clauses.push(`e.received${key==='after'?'>=':'<'}?`);args.push(at);break;}
   default:
    if(key.startsWith('user.'))throw new Error(`${key} cannot be searched in the issue list: ${branding.name} keeps user identity under its identity policy, not as searchable event text. To find one person's retained events, use Settings → Privacy & filtering → End-user erasure, then preview matches.`);
    if(!/^[-a-zA-Z0-9_.]{1,100}$/.test(key))throw new Error(`Unsupported search field: ${key}`);
    clauses.push(`EXISTS(SELECT 1 FROM json_each(e.payload,'$.sentry.tags') tag WHERE tag.key=? AND CAST(tag.value AS TEXT)=?)`);args.push(key,value);
  }
 }
 return {sql:clauses.length?clauses.map(value=>`(${value})`).join(' AND '):'1',args,usesLatest,reviewPending,issuePriorities,hasEventTerms:clauses.length>0,...titles.length&&titles.length===clauses.length?{title:{sql:titles.join(' AND '),args:titleArgs}}:{}};
}
