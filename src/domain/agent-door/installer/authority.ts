import type {Bindings} from '../../../auth/bindings';
import {deploymentMatches,installerSettings} from './settings';
export {installerScopes} from './settings';

const prefix = 'installer-grant:';
export const installerGrantId = (clientId?:string) => clientId?.startsWith(prefix) ? clientId.slice(prefix.length) : null;

// The same predicate protects classification, replay, native listing and the
// native mutation transaction. Evaluate time in SQLite when each statement runs.
export function installerAuthorityWhere(env:Bindings) {
 const settings = installerSettings(env);
 if (!settings || !deploymentMatches(env)) return {sql:'0',values:[] as string[]};
 const sql = `binding.project=? AND binding.issuer=? AND binding.installation=? AND binding.origin=?
  AND EXISTS(SELECT 1 FROM json_each(?) signing WHERE signing.key=g.kid AND signing.value=binding.signing_key)
  AND g.job='issue-triage' AND json_array_length(g.scopes)=3 AND (SELECT COUNT(DISTINCT value) FROM json_each(g.scopes)
   WHERE value IN ('spool:evidence','spool:issues','spool:propose'))=3
  AND g.revoked_at IS NULL AND g.expires_at>(julianday('now')-2440587.5)*86400000
  AND g.sponsor=binding.sponsor AND EXISTS(SELECT 1 FROM oa_bootstrap boot JOIN oa_operators o ON o.id=boot.claim_id
   WHERE boot.singleton=1 AND o.id=binding.sponsor AND o.version=binding.sponsor_version AND o.status='active' AND o.role='owner')
  AND EXISTS(SELECT 1 FROM credentials c WHERE c.hash='installer:'||g.id AND c.project=binding.project
   AND c.kind='agent' AND c.minted_by=binding.sponsor AND c.minted_version=binding.sponsor_version AND c.revoked IS NULL)
  AND EXISTS(SELECT 1 FROM projects p WHERE p.id=binding.project)
  AND EXISTS(SELECT 1 FROM agent_door_agents a WHERE a.id=g.agent AND a.sponsor=g.sponsor AND a.revoked=0)
  AND NOT EXISTS(SELECT 1 FROM bs_settings WHERE singleton=1 AND stopped=1)
  AND EXISTS(SELECT 1 FROM agent_door_state s WHERE id=1 AND local_paused=0
   AND json_extract(envelope,'$.iss')=binding.issuer AND json_extract(envelope,'$.aud')=binding.origin
   AND json_extract(envelope,'$.sub')=binding.installation AND json_extract(envelope,'$.paused')=0
   AND json_type(envelope,'$.document')='object' AND json_extract(envelope,'$.exp')*1000>(julianday('now')-2440587.5)*86400000
   AND NOT EXISTS(SELECT 1 FROM json_each(envelope,'$.revoked.agents') WHERE value=g.agent))
  AND NOT EXISTS(SELECT 1 FROM rer_erasure_operations WHERE phase='deleting' AND
   (entity='installation-owner' OR (entity='project' AND json_extract(subject,'$.id')=binding.project)))`;
 return {sql,values:[settings.project,settings.issuer,settings.installation,settings.origin,settings.keyRing]};
}
export const installerJoin = 'agent_door_installer_grants g JOIN spool_installer_grant_bindings binding ON binding.id=g.id';

export function installerPredicate(env:Bindings,clientId:string|undefined,sponsorId:string,project?:string,agentId?:string) {
 const id = installerGrantId(clientId);
 if (!id) return {sql:'0',values:[] as string[]};
 const active=installerAuthorityWhere(env);
 return {sql:`EXISTS(SELECT 1 FROM ${installerJoin} WHERE g.id=? AND g.sponsor=?
  ${project===undefined?'':'AND binding.project=?'} ${agentId===undefined?'':'AND g.agent=?'} AND ${active.sql})`,
  values:[id,sponsorId,...(project===undefined?[]:[project]),...(agentId===undefined?[]:[agentId]),...active.values]};
}

export async function liveInstallerProject(env:Bindings,clientId:string|undefined,sponsorId:string,agentId?:string) {
 const id = installerGrantId(clientId);
 if (!id) return null;
 const active=installerPredicate(env,clientId,sponsorId,undefined,agentId);
 const row=await env.DB.prepare(`SELECT project FROM spool_installer_grant_bindings WHERE id=? AND ${active.sql}`)
  .bind(id,...active.values).first<{project:string}>();
 return row?.project ?? null;
}
