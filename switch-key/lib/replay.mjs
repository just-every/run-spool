// Lives the month again: every event, every human act and the cron, in order, at
// the moment each happened. The clock stands still while Spool works on one step.
import {capture} from './spool-door.mjs';
import {loadSetup} from './load-setup.mjs';
import {occurrences} from './history.mjs';
import {startSpool} from './runtime.mjs';

const minute=60000,quietTick=20*minute,after=6;
const next=(time,step)=>Math.floor(time/step+1)*step;

/** Minutes at which the cron is run. Installed, it runs each minute; nothing can fall due in the
 * minutes left out, because no event is near them and each rule keeps up with its own windows. */
function cronTimes(events,from,to) {
 const times=new Set();
 for(let t=next(from,quietTick);t<=to;t+=quietTick)times.add(t);
 for(const event of events)for(let t=next(event.at,minute),i=0;i<after;i++,t+=minute)times.add(t);
 return [...times];
}

async function settle(spool) {
 // Mail and webhooks leave after the capture answer. Wait until the work has stopped moving.
 // (A run of the cron answers only when its own work is done, so it needs no wait.)
 const state=async()=>JSON.stringify(await spool.rows(`SELECT (SELECT COUNT(*) FROM alerts) a,(SELECT group_concat(state||COALESCE(code,'')) FROM alert_intents) i,(SELECT group_concat(state||COALESCE(code,'')) FROM alert_mail_jobs) m`));
 for(let last=await state(),same=0;same<3;){
  await new Promise(done=>setTimeout(done,10));
  const now=await state();same=now===last?same+1:0;last=now;
 }
}

const how={plain:{resolution:'plain'},next_release:{resolution:'next'},unsaid:{}};
async function act(spool,owner,action) {
 const [held]=await spool.rows('SELECT i.* FROM events e JOIN issues i ON i.id=e.issue WHERE e.id=?',action.event);
 if(!held)throw new Error(`Spool holds no issue for ${JSON.stringify(action)}`);
 const path=`/api/projects/${held.project}/issues/${held.id}`;
 if(action.action==='resolve')return owner.patch(path,{state:'resolved',revision:held.revision,...how[action.how]});
 const {version}=await owner.get(path+'/suppression'),suppression={mode:'escalating',reason:'Known, waiting for a jump'};
 const seen=await owner.post(path+'/suppression',{version,suppression,apply:false});
 return owner.post(path+'/suppression',{version,suppression,apply:true,preview:seen.preview});
}

/** Returns the running Spool, with what it answered to each event, for measuring. The caller closes it. */
export async function replay({rows,actions},setup) {
 const from=Date.parse(setup.switchedOn),to=Date.parse(setup.period.to),spool=await startSpool({setup,start:from});
 try {
  const {owner,dsn,waiting,rulesRefused}=await loadSetup(spool,setup);
  const settingMessages=spool.sent.length,start=spool.clock.now(),answers=new Map(),notSent=[];
  const projects=Object.fromEntries(setup.projects.map(p=>[p.id,p]));
  const events=rows.flatMap(occurrences).filter(e=>{
   const live=projects[e.project]&&!e.fromMonitor;
   if(!live)notSent.push(e.id);
   return live;
  });
  const steps=[
   ...events.map(event=>({at:event.at,order:1,event})),
   ...actions.map(action=>({at:Date.parse(action.at),order:0,run:()=>act(spool,owner,action)})),
   ...waiting.map(({at,run})=>({at,order:0,run})),
   ...setup.releases.map(r=>({at:Date.parse(r.at),order:0,run:()=>owner.post('/api/projects/studio-web/releases',{name:r.name,build:'web'})})),
   ...cronTimes(events,start,to+after*minute).map(at=>({at,order:2,run:()=>spool.tick()})),
  ].sort((a,b)=>a.at-b.at||a.order-b.order);

  const sendOne=async event=>answers.set(event.id,await capture(spool,dsn[event.project],event,projects[event.project]));
  for(let i=0;i<steps.length;){
   // A flood is sent fifty at a time; everything else one by one.
   let end=i+1;
   if(steps[i].event?.repeat?.count>1000)while(end<steps.length&&end-i<50&&steps[end].event?.repeat?.count>1000)end++;
   const turn=steps.slice(i,end);
   spool.clock.set(turn[0].at,0);
   await Promise.all(turn.map(step=>step.event?sendOne(step.event):step.run()));
   if(turn.some(step=>answers.get(step.event?.id)?.status===200))await settle(spool);
   i=end;
  }
  return {spool,owner,answers,notSent,rulesRefused,start,settingMessages};
 }catch(error){await spool.close();throw error}
}
