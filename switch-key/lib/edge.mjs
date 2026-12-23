// Everything outside Spool that this company's Spool would talk to: the mail
// provider, Slack, and the pager's webhook. Nothing here leaves the machine.
import {readFileSync} from 'node:fs';

/** Who holds the pager at a moment, from the rota the pager (not Spool) keeps. */
export function onCall(rota,at) {
 return rota.shifts.findLast(shift=>Date.parse(shift.from)<=at)?.person??null;
}

export function edge({clock,setup}) {
 const sent=[],refused=[];
 const down=(service,at)=>setup.outages.some(o=>o.service===service&&at>=Date.parse(o.from)&&at<Date.parse(o.to));
 const record=(service,at,status,fields)=>sent.push({service,at:new Date(at).toISOString(),status,...fields});

 /** The Worker's own fetch: the mail provider only. */
 async function outbound(request) {
  const at=clock.now();
  if(request.url!=='https://api.resend.com/emails'){refused.push(request.url);return new Response('Unapproved destination',{status:599});}
  const mail=await request.json(),status=down('mail',at)?503:200;
  record('mail',at,status,{to:[mail.to].flat(),subject:mail.subject,text:mail.text});
  return Response.json(status===200?{id:'mail-'+sent.length}:{message:'unavailable'},{status});
 }

 /** The connected egress service: Slack and the pager. */
 function send(wire) {
  const at=clock.now(),body=JSON.parse(wire.body);
  if(wire.url==='https://slack.com/api/chat.postMessage'){
   const status=down('slack',at)?503:200;
   record('slack',at,status,{to:[body.channel],subject:body.text.split('\n')[0],text:body.text});
   return {status,headers:{'content-type':'application/json'},body:status===200?JSON.stringify({ok:true,channel:body.channel,ts:`${Math.floor(at/1000)}.000100`}):'unavailable'};
  }
  if(wire.url===setup.pager.url){
   const status=down('pager',at)?503:200,person=onCall(setup.rota,at);
   record('pager',at,status,{to:[person],subject:body.title??body.kind??'test',text:wire.body});
   return {status,headers:{'content-type':'application/json'},body:'{}'};
  }
  refused.push(wire.url);
  return {status:599,headers:{},body:'Unapproved destination'};
 }

 return {sent,refused,outbound,send};
}

export const readSetup=path=>JSON.parse(readFileSync(path,'utf8'));

/** The whole company is written as one word. */
export function together(to,setup) {
 const all=[setup.owner,...setup.people].map(p=>p.email);
 return all.every(email=>to.includes(email))&&to.length===all.length?['everyone']:[...to].sort();
}
