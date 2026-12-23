// The public doors of Spool that people and programs use: sign-in, settings, capture.
import {origin} from './runtime.mjs';
import {browser} from './write-sentry.mjs';

const drained=async response=>{await response.arrayBuffer();return response};

/** Follow the link in the newest mail to a person, as they would. */
async function confirmMail(spool,email) {
 const token=spool.sent.findLast(m=>m.service==='mail'&&m.to.includes(email))?.text.match(/\/auth\/confirm\?token=([A-Za-z0-9_-]+)/)?.[1];
 if(!token)throw new Error(`No sign-in mail for ${email}`);
 const response=await drained(await spool.fetch('/auth/confirm',{method:'POST',headers:{Origin:origin,'content-type':'application/json'},body:JSON.stringify({token})}));
 if(response.status!==303)throw new Error(`Sign-in link for ${email}: HTTP ${response.status}`);
 return response.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
}

export async function ownerDoor(spool,owner) {
 const post=(path,body)=>spool.fetch(path,{method:'POST',headers:{Origin:origin,'content-type':'application/json'},body:JSON.stringify(body)}).then(drained);
 const claimed=await post('/auth/bootstrap',{token:spool.setupToken,displayName:owner.name});
 if(claimed.status!==303)throw new Error(`Owner setup: HTTP ${claimed.status}`);
 let cookie,since=-Infinity;
 async function call(method,path,body) {
  // Sessions last a week, so a month of work needs a fresh sign-in now and then.
  if(spool.clock.now()-since>86400000){
   const asked=await post('/auth/magic-link',{email:owner.email,returnTo:'/'});
   if(asked.status!==202)throw new Error(`Sign-in mail: HTTP ${asked.status}`);
   cookie=await confirmMail(spool,owner.email);since=spool.clock.now();
  }
  const response=await spool.fetch(path,{method,headers:{Origin:origin,Cookie:cookie,...body?{'content-type':'application/json'}:{}},...body?{body:JSON.stringify(body)}:{}});
  const text=await response.text();
  if(!response.ok)throw new Error(`${method} ${path}: HTTP ${response.status} ${text.slice(0,300)}`);
  return JSON.parse(text);
 }
 return {get:path=>call('GET',path),post:(path,body)=>call('POST',path,body),put:(path,body)=>call('PUT',path,body),patch:(path,body)=>call('PATCH',path,body),
  joinAs:email=>confirmMail(spool,email)};
}

/** One event as the company's own programs send it: a Sentry envelope to the project's DSN. */
export async function capture(spool,dsn,event,project) {
 const url=new URL(dsn),wire={event_id:event.id,timestamp:Date.parse(event.happenedAt)/1000,platform:project.platform,level:event.level,environment:event.environment,
  ...event.release?{release:event.release}:{},...event.tags?{tags:event.tags}:{},...event.person?{user:{id:event.person}}:{},
  ...event.type?{exception:{values:[{type:event.type,value:event.message,...event.stack?{stacktrace:{frames:(event.rawStack??event.stack).map(f=>({filename:f.file.replace(/^https?:\/\/[^/]+/,''),abs_path:f.file,function:f.function,lineno:f.line,...f.column?{colno:f.column}:{},in_app:f.inApp}))}}:{}}]}}:{message:event.message}};
 const head={event_id:event.id,sent_at:new Date(event.at).toISOString(),...event.sampleRate?{trace:{trace_id:event.id,public_key:url.username,sample_rate:String(event.sampleRate)}}:{}};
 const response=await spool.fetch(`/api${url.pathname}/envelope/?sentry_key=${url.username}&sentry_version=7`,{method:'POST',
  headers:{'content-type':'application/x-sentry-envelope','user-agent':event.userAgent??(event.origin?browser:'sentry.server/8'),...event.origin?{Origin:event.origin}:{}},
  body:[head,{type:'event'},wire].map(part=>JSON.stringify(part)).join('\n')});
 return {status:response.status,answer:(await response.text()).slice(0,200)};
}
