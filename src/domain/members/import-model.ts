import { canonicalJson, sha256 } from '../../modules/import-kit/src/provenance/identity';
import { normalizeEmail } from '../../modules/operator-auth/policy.mjs';
import { canMatchViewerAddress, sourceText } from '../sentry-import/source';
import { memberAddressRequired } from '../sentry-import/read-reasons';

export const proposalColumns=['id','project','kind','payload','state','version','created'];
export const proposalId=(organization:string,kind:string,id:string)=>sha256(canonicalJson(['sentry',organization,kind,id]));
export const timestamp=(value:unknown)=>{const n=typeof value==='string'?Date.parse(value):NaN;if(!Number.isSafeInteger(n)||n<0)throw new Error('Source timestamp required');return n};
export function rosterRole(role:unknown):{role:string;projectRole:string|null;notice:string} {
 switch(role){
  case 'owner':return {role:'admin',projectRole:null,notice:'Source owner maps to admin only. Installation ownership and verification are never imported.'};
  case 'admin':return {role:'admin',projectRole:null,notice:'Organization admin requires separate owner approval.'};
  case 'manager':return {role:'member',projectRole:'maintainer',notice:'Manager maps only to explicit project maintainer scopes.'};
  case 'billing':return {role:'billing',projectRole:null,notice:'Billing has no project grants.'};
  case 'member':return {role:'member',projectRole:'member',notice:'Only exported team project scopes are proposed.'};
  default:throw new Error('Unsupported source organization role: '+sourceText(role,'organization role')+'; no native authority proposed');
 }
}
export function memberIdentity(data:any, delegated=false){
 const email=sourceAddress(data.email),name=sourceText(data.name,'member name');
 if(typeof data.pending!=='boolean'||typeof data.expired!=='boolean')throw new Error('Source pending and expired flags required');
 const user=data.user;
 const sourceState=user?.isSuspended===true?'suspended':user?.isActive===false?'inactive'
  :data.expired?'expired':data.pending?'pending':!user?'unavailable':user.isActive===true?'active':'unknown';
 // The capture can name the requester. Bind that person's preference only
 // when the active source user confirms this exact roster address.
 const viewerEligible=canMatchViewerAddress(data)
  &&user.emails.some((entry:any)=>entry?.is_verified===true&&typeof entry.email==='string'&&entry.email.trim().toLowerCase()===email);
 // Sentry lists user.emails only to that user and Sentry staff, so another
 // member's capture reads it empty. The member row's email is then the
 // account address Sentry holds for this membership when it names the same
 // address as its user; a disclosed list must confirm it instead.
 const accountAddress=canMatchViewerAddress(data)&&user.emails.length===0&&sameAddress(user.email,email);
 const directoryEligible=(viewerEligible||accountAddress)&&typeof user.id==='string'&&!!user.id
  &&user.isManaged===false&&data.flags?.['sso:linked']!==true&&data.flags?.['sso:invalid']!==true
  &&data.flags?.['idp:provisioned']!==true&&data.flags?.['member-limit:restricted']!==true
  &&data.flags?.['idp:role-restricted']!==true&&data.flags?.['partnership:restricted']!==true
  &&(delegated?['member','manager','billing','admin','owner']:['member','manager','billing']).includes(data.orgRole);
 const authority = delegated&&['admin','owner'].includes(data.orgRole)
  ? {role:'member',projectRole:'maintainer',notice:'Sentry '+data.orgRole+' access maps to maintainer on the imported projects within its source scope.'}
  : rosterRole(data.orgRole);
 return {email,name,sourceState,viewerEligible,directoryEligible,directoryPolicy:2,sourceCreated:timestamp(data.dateCreated),...authority,
  ...accountAddress?{addressSource:'sentry-member-email'}:{}};
}
function sourceAddress(value:unknown){try{return normalizeEmail(value)}catch{throw new Error(memberAddressRequired)}}
function sameAddress(value:unknown,email:string){try{return normalizeEmail(value)===email}catch{return false}}
// Older proposals did not check all source restrictions. Re-plan them before admission.
export const canAdmitDirectoryMember = (payload:any) => payload.directoryPolicy===2 && payload.directoryEligible===true;
// Older captures without activity evidence still permit a separate, explicit invitation.
export function sourceAllowsInvitation(state:unknown) {
 return ['active','pending','expired','unknown'].includes(String(state));
}
// Preview only: bounded glob matching, with source order as a deterministic
// proposal precedence. Unsupported schema/matchers remain explicitly unresolved.
export function ownershipPreview(value:any,samples:any[]) {
 const schema=value?.schema,rules=Array.isArray(schema?.rules)?schema.rules:[];
 const supported=(rule:any)=>schema?.$version===1&&['path','url','tags.environment'].includes(rule?.matcher?.type)&&typeof rule.matcher.pattern==='string'&&Array.isArray(rule.owners);
 const glob=(pattern:string,text:string)=>new RegExp('^'+pattern.split('*').map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$').test(text);
 return {enabled:false,precedence:'source-order-first-match-proposal',sourceRevision:value.lastUpdated??null,
  rules:rules.map((rule:any,index:number)=>({index,matcher:rule.matcher,owners:rule.owners,supported:supported(rule),reason:supported(rule)?null:'Unsupported schema or matcher; retained without activation.'})),
  samples:samples.map(sample=>{
   const matches=rules.flatMap((rule:any,index:number)=>supported(rule)&&typeof sample[rule.matcher.type]==='string'&&glob(rule.matcher.pattern,sample[rule.matcher.type])?[index]:[]);
   return {sample,matches,winner:matches[0]??null,overlap:matches.length>1,unmatched:matches.length===0};
  })};
}
