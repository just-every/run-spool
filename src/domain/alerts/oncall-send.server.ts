import { demoEffect } from '../../modules/demo/index.mjs';
import type { Outcome, WireResponse } from '../../modules/integrations/core/types';
import { oncallOutcome, type OncallEvent } from './oncall';

const answerBytes=65536;
async function answer(response:Response) {
 const reader=response.body?.getReader();if(!reader)return '';
 const decoder=new TextDecoder();let text='',size=0;
 for(;;){
  const part=await reader.read();if(part.done)return text+decoder.decode();
  size+=part.value.byteLength;if(size>answerBytes){await reader.cancel();return '';}
  text+=decoder.decode(part.value,{stream:true});
 }
}
/** One offer of one event. Its address was checked when it was saved, a redirect is an answer and not followed, and
 * the key goes nowhere else. No answer is a failed offer, not an uncertain one: Oncall keeps one event per identity. */
export async function sendOncall(destination:{endpoint:string;key:string},body:string,now:()=>number):Promise<{response:WireResponse;outcome:Outcome}> {
 const event=JSON.parse(body) as OncallEvent;
 return demoEffect(async()=>{
  const limit=AbortSignal.timeout(10000);
  try {
   const reply=await fetch(destination.endpoint,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${destination.key}`},body,redirect:'manual',cache:'no-store',signal:limit});
   const response={status:reply.status,headers:Object.fromEntries(reply.headers),body:await answer(reply)};
   return {response,outcome:oncallOutcome(response,event,now())};
  } catch {
   return {response:{status:0,headers:{},body:''},outcome:{kind:'retryable',code:limit.aborted?'oncall_timeout':'oncall_unreachable'}};
  }
 },{response:{status:201,headers:{},body:''},outcome:{kind:'accepted',code:'oncall_accepted',status:201}});
}
