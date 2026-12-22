import type { Bindings } from '../../auth/bindings';
import { ToolRefusal } from '../../modules/agent-door/index.ts';
import { hash } from '../privacy';
import { scrubbingSnapshot } from '../scrubbing/model';
import { emptyScrubbingPolicy, scrubbingPolicy, type ScrubbingRule } from '../scrubbing/policy';
import { scrubbingPreview } from '../scrubbing/preview';
import { ScrubbingRefusal, refusalCode, refusalMessage } from '../scrubbing/refusal';
import { holdsRule, suggestionLink } from '../scrubbing/suggestion';

/** Check a rule against the project's current policy and count what it matches.
 * This writes nothing. The owner reviews the same rule through the link. */
export async function proposeScrubbingRule(env: Bindings, args: Record<string, any>) {
 const {project, ...fields} = args;
 const rule = {id: 'suggested-' + (await hash(JSON.stringify([fields.selector,fields.pattern,fields.regex,fields.method,fields.replacement]))).slice(0,12), ...fields} as ScrubbingRule;
 const {policy, installationPolicy} = await scrubbingSnapshot(env.DB,project);
 const saved = holdsRule(policy,rule);
 try {
  scrubbingPolicy(saved ? policy : {...policy, rules: [...policy.rules,rule]},installationPolicy);
  const {matches, coverage} = await scrubbingPreview(env.DB,project,{...emptyScrubbingPolicy(), rules: [rule]},installationPolicy);
  return {
   project, rule, saved,
   matchedFields: matches.find(match => match.selector === rule.selector)?.fields ?? 0,
   scannedOccurrences: coverage.scanned, retainedOccurrences: coverage.total,
   url: suggestionLink(env.AUTH_ORIGIN,project,rule),
  };
 } catch (error) {
  const code = refusalCode(error);
  if (!(error instanceof ScrubbingRefusal) && !/^(?:invalid_scrubbing|scrubbing_|regex_)/.test(code)) throw error;
  throw new ToolRefusal('invalid_arguments',undefined,{reason: refusalMessage(code,error instanceof ScrubbingRefusal ? error.target : undefined)});
 }
}
