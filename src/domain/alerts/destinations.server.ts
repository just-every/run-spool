import { ownerMailbox, savedRecipient } from './owner-mailbox';
import { targetChoicesStatement, targetDestination, type TargetDestination, type TargetDestinationRow } from './targets';
import { localDevelopmentEnabled } from '../../auth/local.server.mjs';
import { productionMailConfig } from '../../auth/mail-policy.mjs';
import { validateConfig, parseAddress } from '../../modules/mail/src/core/validation.mjs';
import { identity, scrub } from '../privacy';
import { validateDestination } from '../../modules/integrations/core/destination';
import { hmac } from '../../modules/integrations/core/crypto';
import type { AlertEnvironment, Intent } from './types';
import type { OncallDestination } from './oncall-destinations.server';
import { isOncall } from './oncall';
import { statement as s } from './types';
export type Destination = TargetDestination | OncallDestination | {id:string;project:string;label:string;channel:'mail'|'webhook';kind?:'slack';token?:string;channelId?:string;url?:string;key?:string;recipient?:string;editable?:boolean; followsOwner?:boolean};
const label=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}$/;
export function keyBytes(value?:string) {
 if(!value || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))throw new Error('destination_configuration');
 const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));if(bytes.length<32)throw new Error('destination_configuration');return bytes;
}
export function destinations(env:AlertEnvironment):Destination[] {
 try {
  const rows=JSON.parse(env.ALERT_DESTINATIONS?.trim() || '[]');if(!Array.isArray(rows)||rows.length>200)throw 0;
  const ids=new Set();for(const row of rows){if(!row||Object.keys(row).some(k=>!['id','project','label','channel','url','key','recipient'].includes(k))||typeof row.id!=='string'||!label.test(row.id)||identity(row.project,'project')!==row.project||typeof row.label!=='string'||row.label.length>100||scrub(row.label)!==row.label||/[\x00-\x1f]/.test(row.label)||ids.has(row.id))throw 0;ids.add(row.id);
   if(row.channel==='webhook'){validateDestination(row.url);keyBytes(row.key);if(row.recipient!==undefined)throw 0}
   else if(row.channel==='mail'){if(typeof row.recipient!=='string'||parseAddress(row.recipient).email!==row.recipient||row.url!==undefined||row.key!==undefined)throw 0}
   else throw 0;
  }return rows;
 }catch{throw new Error('destination_configuration')}
}
function configuredDestination(env:AlertEnvironment,project:string,id:string,channel:string) {
 const found=destinations(env).find(d=>d.id===id&&d.project===project&&d.channel===channel);
 if(!found)throw new Error('destination_unconfigured');
 return found;
}

type MailDestinationLookup = {
 target_label:string|null; targetType:TargetDestination['targetType']; target:string|null; fallthrough:TargetDestination['fallthrough'];
 label:string|null; recipient:string|null; follows_owner:number;
};

function mailDestination(env:AlertEnvironment,project:string,id:string,row:MailDestinationLookup):Destination {
 if(row.target_label!==null)return {id,project,label:row.target_label,channel:'mail',kind:'target',targetType:row.targetType,target:row.target,fallthrough:row.fallthrough,editable:true};
 if(row.recipient!==null)return {id,project,label:row.label!,recipient:row.recipient,channel:'mail',editable:true,followsOwner:!!row.follows_owner};
 if(row.label!==null)throw new Error('owner_mailbox_unavailable');
 return configuredDestination(env,project,id,'mail');
}
const mailLookup=`SELECT t.label target_label,t.target_type targetType,t.target,t.fallthrough,d.label,${savedRecipient} recipient,d.recipient IS '${ownerMailbox}' follows_owner
  FROM scope
  LEFT JOIN alert_target_destinations t ON t.project=scope.project AND t.id=scope.destination
  LEFT JOIN alert_destinations d ON d.project=scope.project AND d.id=scope.destination`;
const ruleAllows=`EXISTS(SELECT 1 FROM alert_rules r WHERE r.project=scope.project AND r.id=scope.rule AND r.revision=scope.revision AND r.enabled=1 AND r.channel='mail' AND r.destination=scope.destination)`;

async function findMailDestination(env:AlertEnvironment,project:string,id:string):Promise<Destination> {
 const row=await s(env.DB,`WITH scope AS (SELECT ? project,? destination) ${mailLookup}`,project,id).first<MailDestinationLookup>();
 return mailDestination(env,project,id,row!);
}

type MailKey=Pick<Intent,'project'|'destination'|'rule_id'|'rule_revision'>;
export const mailKey=(k:MailKey)=>JSON.stringify([k.project,k.destination,k.rule_id,k.rule_revision]);
/** Resolves the destinations of many mail deliveries, each authorized by its rule revision, in one D1 call.
 * A refused key maps to its error. */
export async function authorizedMailDestinations(env:AlertEnvironment,deliveries:MailKey[]) {
 const keys=[...new Set(deliveries.map(mailKey))],found=new Map<string,(Destination&{projectName:string})|Error>();
 if(!keys.length)return found;
 const rows=(await s(env.DB,`WITH scope AS (SELECT value key,json_extract(value,'$[0]') project,json_extract(value,'$[1]') destination,
   json_extract(value,'$[2]') rule,json_extract(value,'$[3]') revision FROM json_each(?))
  SELECT scope.key,${ruleAllows} allowed,(SELECT p.name FROM projects p WHERE p.id=scope.project) project_name,${mailLookup.slice('SELECT '.length)}`,JSON.stringify(keys.map(key=>JSON.parse(key)))).all<MailDestinationLookup&{key:string;allowed:number;project_name:string}>()).results;
 for(const row of rows){
  const [project,id]=JSON.parse(row.key),key=JSON.stringify([project,id,...JSON.parse(row.key).slice(2)]);
  try{
   if(!row.allowed)throw new Error('rule_revoked');
   found.set(key,{...mailDestination(env,project,id,row),projectName:row.project_name});
  }catch(error){found.set(key,error as Error)}
 }
 return found;
}

export async function findDestination(env:AlertEnvironment,project:string,id:string,channel:string) {
 if(channel==='mail')return findMailDestination(env,project,id);
 // Slack and Oncall destinations load their owner-authority graph only for a webhook lookup.
 if(channel==='webhook'&&isOncall(id)){const oncall=await (await import('./oncall-destinations.server')).savedOncall(env,project,id);if(!oncall)throw new Error('destination_unconfigured');return oncall;}
 const slack=channel==='webhook'?await (await import('./slack-destinations.server')).savedSlack(env,project,id):null;
 return slack??configuredDestination(env,project,id,channel);
}
export async function authorizedDestination(env:AlertEnvironment,intent:Pick<Intent,'project'|'destination'|'channel'|'rule_id'|'rule_revision'>) {
 if(intent.channel==='mail'){
  const found=(await authorizedMailDestinations(env,[intent])).get(mailKey(intent))!;
  if(found instanceof Error)throw found;
  return found;
 }
 const allowed=await s(env.DB,'SELECT 1 FROM alert_rules WHERE project=? AND id=? AND revision=? AND enabled=1 AND channel=? AND destination=?',intent.project,intent.rule_id,intent.rule_revision,intent.channel,intent.destination).first();
 if(!allowed)throw new Error('rule_revoked');return findDestination(env,intent.project,intent.destination,intent.channel);
}
export async function destinationHash(env:AlertEnvironment,value:string) { return `hmac:${await hmac(keyBytes(env.ALERT_DESTINATION_HASH_KEY),value)}`; }

type DestinationTest = {
 project:string; destination:string; fingerprint:string; id:string; state:string;
 detail:string; tested_at:number; reviewed_at:number|null;
};
export async function destinationChoices(env:AlertEnvironment,project:string) {
 let hashConfigured=false,mailConfigured=false;
 try {keyBytes(env.ALERT_DESTINATION_HASH_KEY);hashConfigured=true}catch{}
 try {
  parseAddress(env.MAIL_FROM);
  if(env.MAIL_PROVIDER==='development')mailConfigured=env.RER_DEMO==='1'||localDevelopmentEnabled(env);
  else {validateConfig(productionMailConfig(env));mailConfigured=true;}
 }catch{}
 const db=env.DB,{oncallColumns,oncallDestination}=await import('./oncall-destinations.server');
 const [saved,slack,targets,testResults]=await db.batch([
  s(db,`SELECT id,label,${savedRecipient} recipient FROM alert_destinations d WHERE project=? ORDER BY created,id`,project),
  s(db,`SELECT ${oncallColumns} FROM slack_destinations WHERE project=? ORDER BY created,id`,project),
  targetChoicesStatement(db,project),
  s(db,'SELECT * FROM alert_destination_tests WHERE project=?',project),
 ]) as [
  D1Result<{id:string;label:string;recipient:string}>,
  D1Result<Parameters<typeof oncallDestination>[0]>,
  D1Result<TargetDestinationRow>,
  D1Result<DestinationTest>,
 ];
 const rows:Destination[]=[
  ...targets.results.map(targetDestination),
  ...slack.results.map((d):Destination=>isOncall(d.id)?oncallDestination(d):{id:d.id,label:d.label,channelId:d.source,project,kind:'slack',channel:'webhook',editable:true}),
  ...destinations(env).filter(d=>d.project===project),
  ...saved.results.map(d=>({...d,project,channel:'mail' as const,editable:true})),
 ];
 const tests=testResults.results;
 const {savedSlack}=await import('./slack-destinations.server');
 return Promise.all(rows.map(async d=>{const privateDestination=d.kind==='slack'?await savedSlack(env,project,d.id):d;const fingerprint=hashConfigured?await destinationFingerprint(env,privateDestination!):null;return ({id:d.id,label:d.label,channel:d.channel,editable:!!d.editable,...(d.kind==='target'?{kind:'target',targetType:d.targetType,target:d.target,fallthrough:d.fallthrough}:d.kind==='oncall'?{kind:'oncall',endpoint:d.endpoint,service:d.service,environment:d.environment,tokenSaved:true}:d.kind==='slack'?{kind:'slack',channelId:d.channelId,tokenSaved:true}:d.editable?{recipient:d.recipient}:{}),test:tests.find(t=>t.destination===d.id&&t.fingerprint===fingerprint)??null,configured:hashConfigured&&(d.kind==='oncall'||(d.channel==='webhook'?!!env.INTEGRATION_EGRESS:mailConfigured))}); }));
}

export const destinationFingerprint = (env:AlertEnvironment,d:Destination) => destinationHash(env,JSON.stringify(d.kind==='target'?['target',d.targetType,d.target,d.fallthrough,env.MAIL_PROVIDER??null,env.MAIL_FROM??null]:d.kind==='slack'?['slack',d.channelId,d.token]:d.kind==='oncall'?['oncall',d.endpoint,d.service,d.environment,d.key]:[d.channel,d.recipient??d.url,d.key??null,env.MAIL_PROVIDER??null,env.MAIL_FROM??null]));
