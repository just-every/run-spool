import {emptyScrubbingPolicy,scrubbingPolicy,type ScrubbingPolicy,type ScrubbingRule} from './policy';

/** A suggested rule travels in the link a person opens. It fills the ordinary
 * draft in Settings; only their own preview and save can put it into effect. */
const parameter='scrubbing-rule';

export function suggestionLink(origin:string,project:string,rule:ScrubbingRule) {
 const url=new URL(`/projects/${encodeURIComponent(project)}/settings`,origin);
 url.searchParams.set(parameter,JSON.stringify(rule));url.hash='settings-privacy';
 return url.href;
}
export function suggestedRule(search:string):ScrubbingRule|null {
 const value=new URLSearchParams(search).get(parameter);
 if(!value)return null;
 try{return scrubbingPolicy({...emptyScrubbingPolicy(),rules:[JSON.parse(value)]}).rules[0]}catch{return null}
}
export function withoutSuggestion(href:string) {
 const url=new URL(href);url.searchParams.delete(parameter);return url.href;
}
export const holdsRule=(policy:ScrubbingPolicy,rule:ScrubbingRule)=>policy.rules.some(saved=>saved.id===rule.id);
