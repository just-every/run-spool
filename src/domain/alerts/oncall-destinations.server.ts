import type { NativeAuthority } from '../agent-door/native-authority';
import { ownerBatch } from '../owner-authority';
import { auditCommit } from '../audit/context';
import { hash, scrub, token } from '../privacy';
import { oncallConnection, oncallKey, oncallPrefix, type OncallConnection } from './oncall';
import { retireSlack } from './slack-destinations.server';
import { statement as s, type AlertEnvironment } from './types';

// An Oncall destination is a row of `slack_destinations`, the store for credentials that no read, audit fact,
// export or archive returns and that project and owner erasure already empty. `channel_id` holds the source,
// `bot_token` the rest of the connection with its key. Its id keeps it apart: Slack rows start with `ui-slack-`.
export type OncallDestination={id:string;project:string;label:string;kind:'oncall';channel:'webhook';editable:true;endpoint:string;source:string;service:string;environment:string;key:string;recipient?:undefined;followsOwner?:undefined};
type Row={id:string;project:string;label:string;source:string;connection:string};
export function oncallDestination(row:Row):OncallDestination {
 const {origin,service,environment,key}=JSON.parse(row.connection);
 return {id:row.id,project:row.project,label:row.label,kind:'oncall',channel:'webhook',editable:true,endpoint:`${origin}/api/ingress/${encodeURIComponent(row.source)}`,source:row.source,service,environment,key};
}
export const oncallColumns='id,project,label,channel_id source,bot_token connection';
/** The connection as stored. Up to 0.7.84 every row here is a Slack connection whose `bot_token` goes to Slack in a
 * header. A header cannot hold a line break, so the lines of this text keep the key from leaving that way after a return. */
const connectionText=(connection:OncallConnection)=>JSON.stringify({origin:new URL(connection.endpoint).origin,service:connection.service,environment:connection.environment,key:connection.key},null,1);
export async function savedOncall(env:AlertEnvironment,project:string,id:string) {
 const row=await s(env.DB,`SELECT ${oncallColumns} FROM slack_destinations WHERE project=? AND id=?`,project,id).first<Row>();
 return row?oncallDestination(row):null;
}
const fields=['kind','label','endpoint','service','environment'];

/** Saves the connection. `key` is one made in Oncall; `generateKey` makes it here and answers only its digest, for Oncall
 * to register; with neither, an edit keeps the saved key. The key itself is in no answer. */
export async function saveOncall(env:AlertEnvironment,session:NativeAuthority,project:string,previous:string|undefined,input:any) {
 if(fields.some(field=>!(field in input))||Object.keys(input).some(key=>![...fields,'key','generateKey'].includes(key))||input.key!==undefined&&input.generateKey!==undefined||![undefined,true].includes(input.generateKey))throw new Error('Supply an Oncall destination name, event address, service ID, environment and key');
 if(typeof input.label!=='string'||!input.label.trim()||input.label.length>100||scrub(input.label)!==input.label||/[\x00-\x1f\x7f]/.test(input.label))throw new Error('Use an Oncall destination name of up to 100 characters');
 if(input.key!==undefined&&!oncallKey(input.key))throw new Error('Use the private key exactly as Oncall shows it');
 const label=input.label.trim(),connection=oncallConnection(input),current=previous?await savedOncall(env,project,previous):null;
 if(previous&&!current)throw new Error('Oncall destination not found');
 const same=!!current&&current.endpoint===connection.endpoint&&current.service===connection.service&&current.environment===connection.environment;
 const key=input.generateKey?token():input.key??(same?current!.key:undefined);
 if(!key)throw new Error('Supply the private key Oncall shows for this source');
 const stored=connectionText({...connection,key});
 if(stored.length>512)throw new Error('This Oncall address, service, environment and key are too long to save together');
 const id=same?previous!:oncallPrefix+crypto.randomUUID(),time=Date.now();
 // The same source, service and environment stay the same place. A new key or name leaves its rules on and its open pages settleable.
 const result=await ownerBatch(env.DB,session,same?[
  s(env.DB,'UPDATE slack_destinations SET label=?,bot_token=? WHERE project=? AND id=? AND bot_token=? RETURNING id',label,stored,project,id,connectionText(current!)),
  auditCommit(env.DB,'changes()>0'),
 ]:[
  ...previous?[s(env.DB,'DELETE FROM slack_destinations WHERE project=? AND id=? RETURNING id',project,previous)]:[],
  s(env.DB,`INSERT INTO slack_destinations(id,project,label,channel_id,bot_token,created) SELECT ?,?,?,?,?,? ${previous?'WHERE changes()=1':''} RETURNING id`,id,project,label,connection.source,stored,time),
  // A concurrent change rolls the whole batch back instead of leaving rules without a place to send to.
  s(env.DB,'INSERT INTO spool_authority_guards(ok) SELECT CASE WHEN EXISTS(SELECT 1 FROM slack_destinations WHERE project=? AND id=?) THEN 1 ELSE 0 END',project,id),
  ...previous?retireSlack(env,project,previous,time,id):[],
  auditCommit(env.DB,'EXISTS(SELECT 1 FROM slack_destinations WHERE project=? AND id=?)',project,id),
 ]);
 if(same&&!result[0].results.length)throw new Error('Oncall destination changed; refresh');
 return {id,kind:'oncall',endpoint:connection.endpoint,source:connection.source,service:connection.service,environment:connection.environment,tokenSaved:true,...input.generateKey?{keySha256:await hash(key)}:{}};
}
