// Loads setup.json into a running Spool through the same doors an owner uses.
import {ownerDoor} from './spool-door.mjs';

export async function loadSetup(spool,setup) {
 const owner=await ownerDoor(spool,setup.owner),dsn={},destination={},waiting=[],rulesRefused=[];
 await owner.post('/api/organization',{name:setup.company});
 for(const project of setup.projects){
  dsn[project.id]=(await owner.post('/api/projects',{id:project.id,name:project.name})).dsn;
  for(const origin of project.origins??[])await owner.post(`/api/projects/${project.id}/browser-origins`,{origin});
 }
 for(const person of setup.people){
  await owner.post('/api/organization/invites',{email:person.email,name:person.name,role:'member',grants:setup.projects.map(p=>({project:p.id,role:'member'}))});
  await owner.joinAs(person.email);
 }
 const members=(await owner.get('/api/organization')).members,memberId=email=>members.find(m=>m.email===email).id;
 const alerting=project=>`/api/projects/${project}/alerting`;
 const reviewed=async(project,id)=>{
  const test=await owner.post(`${alerting(project)}/destinations/${id}/test`,{});
  if(test.state!=='passing')throw new Error(`Destination ${id} in ${project}: ${JSON.stringify(test)}`);
  await owner.post(`${alerting(project)}/destinations/${id}/review`,{testId:test.id});
  return id;
 };
 for(const {id:project} of setup.projects){
  const choices=await owner.get(`${alerting(project)}/recipients`);
  const target=async(label,type,id)=>reviewed(project,(await owner.post(`${alerting(project)}/destinations`,{label,target:{type,id,fallthrough:'no_one'}})).id);
  destination[project]={team:await target('Everyone at Pennywhistle','team',choices.teams[0].team)};
  if(project===setup.slack.project){
   const {label,channelId,token}=setup.slack,ilse=setup.people.find(p=>p.id==='ilse');
   destination[project].slack=await reviewed(project,(await owner.post(`${alerting(project)}/destinations`,{kind:'slack',label,channelId,token})).id);
   destination[project].ilse=await target('Ilse','member',memberId(ilse.email));
  }
  if(project===setup.pager.project)destination[project].pager=await reviewed(project,'pager');
 }
 const {project:quiet,timezone,from,to}=setup.quietHours;
 await owner.put(`${alerting(quiet)}/digest-settings`,{timezone,daily:false,weekly:false,personal_daily:false,personal_weekly:false,hour:9,quiet_start:from,quiet_end:to,destination:null});

 async function switchOn(rule,project) {
  const channel=['slack','pager'].includes(rule.to)?'webhook':'mail';
  const body={name:rule.name,enabled:true,channel,destination:destination[project][rule.to],kinds:rule.kinds,windowMs:(rule.windowMinutes??5)*60000,threshold:rule.threshold??2,
   config:{metric:rule.metric??'count',filters:{environment:rule.environment,...rule.levelAtLeast?{level:rule.levelAtLeast,levelMatch:'gte'}:{}},tagKeys:[]}};
  const preview=await owner.post(`${alerting(project)}/rules/preview`,body);
  if(!preview.token)return rulesRefused.push({rule:rule.id,project,because:preview.refusal});
  await owner.post(`${alerting(project)}/rules`,{...body,previewToken:preview.token});
 }
 for(const rule of setup.rules)for(const project of rule.projects)
  if(rule.switchedOn)waiting.push({at:Date.parse(rule.switchedOn),run:()=>switchOn(rule,project)});
  else await switchOn(rule,project);
 return {owner,dsn,waiting,rulesRefused};
}
