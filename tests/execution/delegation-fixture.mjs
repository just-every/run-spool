import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {agentRuntime} from '../agent-door/runtime.mjs';
import {shopFixture} from './fixture.mjs';
import {githubDouble} from './github-double.mjs';
import {event,runner} from './reproduce.mjs';

export const repository='synthetic-shop/checkout';
export const done=answer=>{
 assert.ok(!answer.isError,answer._meta?.['com.runeditrun/error']?.code);
 return answer.structuredContent;
};
export const error=answer=>answer._meta?.['com.runeditrun/error'];
export async function isolated(work,options={}){
 const github=await githubDouble({repository});
 let app;
 try {
  const apiOrigin='https://git.synthetic.invalid';
  const edge=async request=>{
   const url=new URL(request.url);
   assert.equal(url.origin,apiOrigin);
   const response=await fetch(github.origin+url.pathname+url.search,{method:request.method,headers:request.headers,
    body:request.method==='GET'?undefined:request.body,duplex:'half'});
   if(github.intercept)return github.intercept(request,response);
   return response;
  };
  app=await agentRuntime({GITHUB_CONNECTION:JSON.stringify({...JSON.parse(github.connection),apiOrigin})},edge,{mailProvider:'none',...options});
  await app.json('/api/organization','POST',{id:'test-company',name:'Test company'});
  await app.adopt();
  await work(app,github);
  assert.equal(github.live(),0);
 } finally {await app?.stop();await github.stop();}
}
export async function captured(app,project){
 const fixture=await shopFixture(), path='/api/projects/'+project, root=path+'/fixes';
 const created=await app.json('/api/projects','POST',{id:project,name:project});
 const release={name:'1.0.0',build:'web-1'};
 await app.json(path+'/releases','POST',release);
 await app.json(path+'/artifacts','POST',{release:release.name,build:release.build,debugId:'cart-map',map:fixture.broken});
 const {issue}=await app.json('/api/ingest/'+project,'POST',event(fixture,'cart-1',release),{Authorization:'Bearer '+created.ingestKey});
 const recipe=await app.json(path+'/reproducers','POST',{event:'cart-1',input:[{}]});
 const ticket=await app.json(path+'/reproducers/'+recipe.id+'/runs','POST',{});
 const observed=await runner(ticket.command.replace(app.canonicalOrigin,app.origin));
 assert.equal(observed.code,0);
 assert.match(observed.output,/^reproduced:/m);
 const input={repository,base:'main',flow:'checkout',durationMinutes:1,reproducer:recipe.id,run:ticket.run};
 const list=()=>app.json(root+'?issue='+issue);
 const get=async id=>(await list()).workflows.find(w=>w.id===id);
 const create=(args={})=>app.call('spool.fixes.create',{project,...input,idempotency_key:randomUUID(),...args});
 const read=async(id,overrides)=>done(await app.call('spool.fixes.read',{project,issue,id},overrides)).workflows[0];
 const advance=(id,reference,overrides={},key=randomUUID())=>app.call('spool.fixes.advance',{project,id,idempotency_key:key},overrides,reference);
 const act=(w,action)=>app.json(root+'/'+w.id+'/'+action,'POST',{revision:w.revision});
 return {project,path,root,input,issue,list,get,create,read,advance,act};
}
