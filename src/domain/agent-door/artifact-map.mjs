import { qualificationArtifact, qualificationTable } from '../erasure/receiver-qualification.mjs';
// Native adaptation of the erasure custody reference at Base 8b925fa5ffaa577df9f2e4ebab6ede8af5155baa, default-seed/src/agent-door/erasure.ts.
// Native identifiers are exact JSON values, not common display-name substrings.
// Resource URIs have the native project's path boundary, never an ID substring.
const sourceId = "CASE WHEN subject.type='object' THEN json_extract(subject.value,'$.sourceUserId') END"
const recordedName = "CASE WHEN subject.type='object' THEN json_extract(subject.value,'$.name') END"
const textValue = `coalesce((${sourceId}),(${recordedName}))`
const tokenCharacter = "'[A-Za-z0-9_@.+/:-]'"
// Preserve identifier/URI/version tokens. A sentence's final period delimits a
// name, but the period within version 1.0 or another token does not. Colons
// delimit recorded names while remaining part of source identifiers. Non-ASCII
// letters also continue a name; Unicode spaces/punctuation delimit it.
const boundary = (position, outward) => {
  const char = `substr(text,${position},1)`, next = `substr(text,(${position})+(${outward}),1)`
  return `(${char} NOT GLOB ${tokenCharacter} OR ((${recordedName}) IS NOT NULL AND (${char}=':' OR (${char}='.' AND ${next} NOT GLOB ${tokenCharacter}))))
    AND NOT ((${recordedName}) IS NOT NULL AND coalesce(unicode(${char}),0)>127 AND ${char} NOT GLOB '[\u00a0\u2000-\u206f\u2e00-\u2e7f\u3000-\u303f]')`
}
// Check every literal occurrence, including one after an embedded occurrence.
const textMention = (column) => `EXISTS(
  WITH RECURSIVE hits(text,source,pos) AS (
    SELECT content.value,(${textValue}),instr(content.value,(${textValue}))
    FROM json_tree(CASE WHEN json_valid(${column}) THEN ${column} ELSE json_quote(${column}) END) content
    WHERE content.type='text'
    UNION ALL
    SELECT text,source,pos+instr(substr(text,pos+1),source) FROM hits
    WHERE pos>0 AND instr(substr(text,pos+1),source)>0
  )
  SELECT 1 FROM hits WHERE pos>0
    AND ${boundary('pos-1', -1)}
    AND ${boundary('pos+length(source)', 1)}
)`
// A text subject that is an email address matches the whole address only: a character that can continue an address on
// either side (al@example.com inside sal@example.com or al@example.com.test) is another person's. The one boundary rule
// is Base's 0.2.101 matcher (default-seed/src/agent-door/erasure.ts): a period ends the address only when no address
// character follows it. Every literal occurrence is checked, including one after an embedded occurrence.
const addressCharacter = "'[A-Za-z0-9_@.+-]'"
const addressBoundary = (position, outward) => {
  const char = `substr(text,${position},1)`, next = `substr(text,(${position})+(${outward}),1)`
  return `(${char} NOT GLOB ${addressCharacter} OR (${char}='.' AND ${next} NOT GLOB ${addressCharacter}))`
}
const addressMention = (column) => `EXISTS(
  WITH RECURSIVE hits(text,source,pos) AS (
    SELECT content.value,subject.value,instr(content.value,subject.value)
    FROM json_tree(CASE WHEN json_valid(${column}) THEN ${column} ELSE json_quote(${column}) END) content
    WHERE content.type='text' AND instr(content.value,subject.value)>0
    UNION ALL
    SELECT text,source,pos+instr(substr(text,pos+1),source) FROM hits
    WHERE pos>0 AND instr(substr(text,pos+1),source)>0
  )
  SELECT 1 FROM hits WHERE pos>0 AND ${addressBoundary('pos-1', -1)} AND ${addressBoundary('pos+length(source)', 1)}
)`
// Each row's JSON is read once and every text in it is looked up in one set, so
// the cost follows the rows, never the rows times the subject's identifiers.
// An address below a project is looked up by the project's own address.
// Mail addresses and names need their boundary rules, and only a person has them.
const identifiers = "SELECT value FROM json_each(?1) WHERE type='text' UNION ALL SELECT 'person:'||value FROM json_each(?1) WHERE type='text'"
const spelled = "(SELECT count(*) FROM json_each(?1) WHERE type='object' OR (type='text' AND instr(value,'@')>0))>0"
export const mentions=(table,columns)=>`(${columns.map(column=>{
 const value=table+'.'+column;
 return `EXISTS(SELECT 1 FROM json_tree(CASE WHEN json_valid(${value}) THEN ${value} ELSE json_quote(${value}) END) cell WHERE cell.type='text' AND (cell.value IN (${identifiers}) OR (substr(cell.value,1,17)='spool://projects/' AND instr(substr(cell.value,18),'/')>0 AND substr(cell.value,1,16+instr(substr(cell.value,18),'/')) IN (${identifiers})))) OR (${spelled} AND EXISTS(SELECT 1 FROM json_each(?1) subject WHERE (subject.type='text' AND instr(subject.value,'@')>0 AND ${addressMention(value)}) OR (subject.type='object' AND ${textMention(value)})))`;
}).join(' OR ')})`;
const calls=mentions('agent_door_calls',['key','outcome']);
const approvals=mentions('agent_door_approvals',['saved','approvals','result']);
const reviews=mentions('agent_door_reviews',['saved','marked_by']);
const audits=mentions('agent_door_audit',['row','evidence']);
// The audit is the longest table and no index can search it, so the decisions about
// the subject are read once, the audit's in pages, and every selection gets them as ?2.
const related=`SELECT decision_id FROM agent_door_calls WHERE ${calls} UNION SELECT json_extract(saved,'$.decision_id') FROM agent_door_approvals WHERE ${approvals} UNION SELECT json_extract(saved,'$.decision_id') FROM agent_door_reviews WHERE ${reviews}`;
const decisions='SELECT value FROM json_each(?2)';
// A call's audit row is written when it starts and again when it ends, and a replay may still settle a call
// that failed while it ran (recoverAudit). Until then the row can come to name the subject.
const auditLog={key:'sequence',open:"json_extract(row,'$.outcome')='running' OR (json_extract(row,'$.outcome')='failed' AND json_extract(row,'$.code')='execution_failed')"};
const match=(sql)=>({sql,params:sql.includes('?2')?['values','decisions']:['values']});
export const installerGrantTable='agent_door_installer_grants';
const accessRevocationTable='agent_door_access_revocations',standingApprovalTable='agent_door_standing_approvals';
export const installerGrantBindings='spool_installer_grant_bindings';
export const installerIssueTarget='spool_installer_issue_target';
export const installerReplayRetention={table:'spool_installer_request_receipts',reason:'One-way request digests and expiry times preserve the signed-request replay window. Later issuance prunes expired digests. They contain no project or personal values.'};
export const installerGrantTables=[installerGrantTable,installerGrantBindings,installerIssueTarget,installerReplayRetention.table];
const highWaterReason='Private Business and installation policy high-water mark. It retains sequence, revision, time and authority digests to reject stale adoption after erasure.';
export function nativeAgentArtifacts(operator=false) {return {decisions:{sql:related,params:['values'],log:{...auditLog,table:'agent_door_audit',id:'id',where:audits}},artifacts:[
 qualificationArtifact,
 {table:'agent_door_retired_refs',columns:['digest','marker'],unrelated:'Value-free suppression digests and erasure markers; they hold no personal value.'},
 {table:'agent_door_effect_head',columns:['id','business','installation','seq','revision','authority','iat'],unrelated:highWaterReason},
 {table:'agent_door_state',columns:['id','envelope','local_document','local_revision','local_paused','decision_lock','decision_until'],...operator?{retire:{refs:'policyRefs'}}:{unrelated:'Installation policy without selected-subject references is retained. The native hook retires matching references in the same transaction; revision, Pause and admission-lease metadata remain.'}},
 {table:'agent_door_agents',columns:['id','name','specialist','sponsor','sponsor_name','revoked','window','requests','tombstone'],...operator?{match:match(mentions('agent_door_agents',['sponsor','sponsor_name']))}:{unrelated:'Non-person agent identities and native sponsors belong to installation authority, not the erased project.'}},
 {table:'agent_door_calls',columns:['agent','key','digest','decision_id','created_at','state','outcome','expires_at'],match:match(`decision_id IN (${decisions})`)},
 {table:'agent_door_audit',appended:auditLog,columns:['sequence','id','at','agent','classes','row','evidence'],match:match(`id IN (${decisions}) OR json_extract(row,'$.decision_id') IN (${decisions}) OR json_extract(row,'$.replay_of') IN (${decisions})`)},
 {table:'agent_door_approvals',columns:['id','state','saved','approvals','result','version'],match:match(`json_extract(saved,'$.decision_id') IN (${decisions}) OR ${approvals}`)},
 {table:'agent_door_reviews',columns:['id','state','saved','marked_by','marked_at','version'],match:match(`json_extract(saved,'$.decision_id') IN (${decisions}) OR ${reviews}`)},
 {table:'agent_door_events',appended:{key:'sequence'},columns:['sequence','id','uri','event'],match:match(`${mentions('agent_door_events',['uri','event'])} OR json_extract(event,'$.decision_id') IN (${decisions})`)},
 {table:'agent_door_usage',columns:['decision_id','at','seed','specialist','agent','classes'],match:match(`decision_id IN (${decisions})`)},
 {table:'agent_door_replay_aliases',columns:['agent','alias','call_id','tombstone'],unrelated:'Installation-private HMAC aliases and value-free tombstones only; native exports and restore exclude this custody.'},
 {table:'agent_door_relay',columns:['sequence','decision_id','business'],unrelated:'Value-free decision IDs and installation Business ID; projections are read from the erasure-aware audit. Business custody is external and retires through tombstone pulls, stop, authority and unreachable rules.'},
 {table:installerGrantTable,columns:['id','token_hash','request_jti','kid','agent','agent_name','job','scopes','sponsor','issued_at','expires_at','revoked_at','revoked_by','revoked_person'],unrelated:'The native erasure graph deletes installer authority with its project and when its sponsor or revoker is erased. An owner key belongs to no project and leaves with its owner.'},
 {table:accessRevocationTable,columns:['issuer','origin','business','installation_id','token_id','token_exp'],unrelated:'Retirements identify a signed token and its installation. They contain no person identifiers.'},
 {table:standingApprovalTable,columns:['id','business','installation','owner','native_owner','surface','rule','classes','granted_at','granted_by_approval','revoked_at','revoked_by'],unrelated:'A lasting yes to a kind of send, and whether the owner has imports off. It names no project; the door deletes a yes with the person who gave it.'},
]};}
export const projectAgentArtifacts=nativeAgentArtifacts();
export const operatorAgentArtifacts=nativeAgentArtifacts(true);
export const retainedAgentArtifacts=projectAgentArtifacts.artifacts.filter(({table})=>!['agent_door_calls','agent_door_replay_aliases','agent_door_relay','agent_door_retired_refs',installerGrantTable,qualificationTable,accessRevocationTable,standingApprovalTable].includes(table)).map(({table})=>({table,reason:table==='agent_door_effect_head'?highWaterReason:'Selected native subject payloads are redacted in place under the erasure transaction. Unrelated native people and peer records remain unchanged; value-free chronology and policy accounting remain without the selected subject payload, confirming digest or execution authority.'}));

