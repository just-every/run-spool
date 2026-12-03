import type { Bindings } from '../auth/bindings';
import { AuthError } from '../modules/operator-auth/index.mjs';
import { retire } from '../modules/agent-door/retired-refs';
import { completeness, validateDocument } from '../modules/agent-door/policy/document';
import { classIds } from '../modules/agent-door/policy/catalogue';
import { catalogue } from './agent-door/catalogue.mjs';

export function initialPolicy(env:Bindings) {
 if (env.RER_OWNER_CLAIM_ISSUER || env.RER_BUSINESS_TRUST) return null;
 try {
  const document = validateDocument(env.SPOOL_AGENT_POLICY ? JSON.parse(env.SPOOL_AGENT_POLICY) : {
   schema:'rer-agent-policy/1', catalogue:'rer-agent-classes/1', rules:[{id:'setup',class:'*',do:'autonomous'}], spend:{none:true},
  });
  const declared = classIds.filter(cls=>catalogue.some(tool=>Array.isArray(tool.classes) && tool.classes.includes(cls)));
  if (completeness(document,declared).length || (document.spend && 'caps' in document.spend)) throw new Error();
  return document;
 } catch { throw new AuthError('invalid_first_run_policy',400); }
}

// Adopt once in the project transaction. Subsequent policy edits, including a
// Business pairing, remain authoritative on an interrupted install or replay.
export async function initialPolicyStatement(db:D1Database, policy:NonNullable<ReturnType<typeof initialPolicy>>) {
 const stored=await retire(db,policy);
 return db.prepare(`INSERT INTO agent_door_state(id,local_document,local_revision) VALUES(1,${stored.sql},1)
  ON CONFLICT(id) DO UPDATE SET local_document=excluded.local_document,local_revision=1
  WHERE local_document IS NULL AND local_revision=0 AND envelope IS NULL`).bind(stored.value);
}
