import type {Bindings} from '../../../auth/bindings';
import {mintedByCurrentPerson} from '../../credential-fence';
import {installerAuthorityWhere,installerGrantId,installerPredicate} from './authority';

type KeyRow = {hash:string;kind:string;name:string;last_used:number|null;created:number;revoked:number|null;stopped:number};
interface InstallerRow extends KeyRow {
 id:string;projectId:string;issuerId:string;issuerVersion:number;agentId:string;job:string;scopes:string;
 installationId:string;issuer:string;origin:string;sourceCommit:string;version:string;issued:number;expires:number;
}
// Never select the digest, signed request ID, or deployment public key material.
const columns = `g.id,binding.project AS projectId,binding.sponsor AS issuerId,binding.sponsor_version AS issuerVersion,
 g.agent AS agentId,g.job,g.scopes,g.issued_at AS issued,g.expires_at AS expires,
 binding.installation AS installationId,binding.issuer,binding.origin,binding.source_commit AS sourceCommit,binding.release_version AS version`;
const keyColumns='credentials.hash,credentials.kind,credentials.name,credentials.last_used,credentials.created,credentials.revoked';
const joined = `credentials LEFT JOIN spool_installer_grant_bindings binding ON binding.id=CASE WHEN substr(credentials.hash,1,10)='installer:' THEN substr(credentials.hash,11) END
 LEFT JOIN agent_door_installer_grants g ON g.id=binding.id`;

function safeCredential(row:InstallerRow) {
 return {id:row.id,hash:row.hash,kind:row.kind,name:row.name,projectId:row.projectId,issuerId:row.issuerId,issuerVersion:row.issuerVersion,
  agentId:row.agentId,job:row.job,scopes:JSON.parse(row.scopes) as string[],installationId:row.installationId,issuer:row.issuer,
  origin:row.origin,sourceCommit:row.sourceCommit,version:row.version,createdAt:row.issued,expiresAt:row.expires,revokedAt:row.revoked};
}

// Mint returns the binding it actually committed. The first policy can be
// adopted after issuance, so reading that receipt requires no policy decision.
export async function issuedCredential(env:Bindings,id:string) {
 const row=await env.DB.prepare(`SELECT ${keyColumns},${columns} FROM ${joined} WHERE g.id=? AND credentials.revoked IS NULL AND g.revoked_at IS NULL`)
  .bind(id).first<InstallerRow>();
 return row ? safeCredential(row) : null;
}

export async function liveInstallerCredential(env:Bindings,clientId:string|undefined,sponsorId:string,project?:string,agentId?:string) {
 const active=installerPredicate(env,clientId,sponsorId,project,agentId);
 const row=await env.DB.prepare(`SELECT ${keyColumns},${columns} FROM ${joined} WHERE g.id=? AND ${active.sql}`)
  .bind(installerGrantId(clientId),...active.values).first<InstallerRow>();
 return row ? safeCredential(row) : null;
}

export async function installerProjectKeys(env:Bindings,project:string) {
 const active=installerAuthorityWhere(env);
 const {results}=await env.DB.prepare(`SELECT ${keyColumns},${columns},
  CASE WHEN credentials.revoked IS NULL AND (NOT ${mintedByCurrentPerson} OR
   (binding.id IS NOT NULL AND NOT (${active.sql}))) THEN 1 ELSE 0 END AS stopped
  FROM ${joined} WHERE credentials.project=?`).bind(...active.values,project).all<InstallerRow>();
 return results.map(row=>{
  const {hash,kind,name,last_used,created,revoked,stopped}=row;
  return {hash,kind,name,last_used,created,revoked,stopped,...(row.id?{...safeCredential(row)}:{})};
 });
}
