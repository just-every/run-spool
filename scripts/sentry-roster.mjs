// Run after the file import. This is a separate installation-owner decision
// about native membership. An ordinary import or Business grant cannot admit.
import { readFile, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { importConnection } from './import-door-client.mjs';

export function rosterClient(endpoint,cookie) {
 async function request(path,input) {
  const response=await fetch(new URL(path,endpoint),{method:input?'POST':'GET',redirect:'error',
   headers:{Origin:endpoint,Cookie:cookie,...input?{'Content-Type':'application/json'}:{}},...input?{body:JSON.stringify(input)}:{}});
  if(!response.ok)throw new Error('Roster request refused (HTTP '+response.status+')');
  return response.json();
 }
 async function reviewRoster(organization) {
   const me=await request('/api/organization/me');
   if(me.role!=='owner')throw new Error('Installation owner required');
   const {proposals}=await request('/api/organization/imports');
   const members=proposals.filter(row=>row.kind==='member'&&row.sourceOrganization===organization);
   if(!members.length)throw new Error('No imported roster for that source organization');
   return {schema:1,endpoint,organization,destination:me.organization?.id??organization,
    createOrganization:!me.organization,organizationName:members[0].payload.organizationName??organization,members:members.map(row=>({
     id:row.id,sourceId:row.payload.sourceId,name:row.payload.name,email:row.payload.email,
     sourceRole:row.payload.sourceRole,version:row.version,sourceRevision:row.sourceRevision,
     state:row.payload.sourceState,role:row.payload.role,projects:row.payload.grants,
     decision:row.admitted||row.payload.email===me.profile.email?'existing':row.canAdmit?'admit':'hold',
    }))};
 }
 return {
  review:reviewRoster,
  async apply(review) {
   if(review.schema!==1||review.endpoint!==endpoint||!Array.isArray(review.members))throw new Error('Review does not match this installation');
   // Validate the entire file before creating the organization or admitting its first member.
   // The server rechecks version and source revision inside each admission transaction.
   const current=await reviewRoster(review.organization);
   const byId=new Map(current.members.map(row=>[row.id,row]));
   for(const row of review.members) {
    const live=byId.get(row.id);
    if(!live||!['admit','existing','hold'].includes(row.decision)
      ||['sourceId','name','email','state','sourceRole','role','projects','sourceRevision'].some(
        field=>!isDeepStrictEqual(row[field],live[field])))throw new Error('Roster review differs from the source proposal');
   }
   let me=await request('/api/organization/me');
   if(me.role!=='owner')throw new Error('Installation owner required');
   if(!me.organization&&review.createOrganization) {
    await request('/api/organization',{id:review.destination,name:review.organizationName});
    me=await request('/api/organization/me');
   }
   if(me.organization?.id!==review.destination)throw new Error('Destination organization changed');
   const results=[];
   for(const row of review.members) {
    const result=['admit','existing'].includes(row.decision)
     ?await request('/api/organization/imports/'+encodeURIComponent(row.id)+'/admit',{version:row.version,sourceRevision:row.sourceRevision})
     :{status:'held',reason:row.state==='active'?'identity_policy_requires_review':'source_'+row.state};
    results.push({sourceId:row.sourceId,...result});
   }
   return {results,counts:results.reduce((counts,row)=>{counts[row.status]=(counts[row.status]??0)+1;return counts},{})};
  },
 };
}
async function main([action,endpoint,sessionEnv,organization,file]) {
 if(!file||!['review','apply'].includes(action))throw new Error('Usage: node scripts/sentry-roster.mjs review|apply ENDPOINT SESSION_ENV SOURCE_ORGANIZATION REVIEW.json');
 const connection=importConnection({endpoint,sessionEnv}),client=rosterClient(connection.endpoint,connection.cookie);
 if(action==='review'){
  const review=await client.review(organization);
  await writeFile(file,JSON.stringify(review,null,2)+'\n',{flag:'wx',mode:0o600});
  return {reviewed:review.members.length,admissible:review.members.filter(row=>row.decision==='admit').length};
 }
 const review=JSON.parse(await readFile(file,'utf8'));
 if(review.organization!==organization)throw new Error('Source organization differs from review');
 return client.apply(review);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main(process.argv.slice(2)).then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.message);process.exitCode=1});
