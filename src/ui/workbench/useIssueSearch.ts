import { useEffect, useRef, useState } from 'react';
import { api } from './client';
// A review changes no issue field. A retry or explicit refresh must re-read
// this query even when the bounded project list has exactly the same rows.
export function useIssueSearch(project:string,params:string,rows:unknown,revision:number){
 const key=project+'?'+params,previousKey=useRef('');
 const [answer,setAnswer]=useState<{key:string;value:any}|null>(null),[failure,setFailure]=useState<{key:string;message:string}|null>(null),[pending,setPending]=useState(true);
 useEffect(()=>{
  let alive=true;setPending(previousKey.current!==key);previousKey.current=key;setFailure(null);
  const timer=setTimeout(()=>{api(`/api/projects/${encodeURIComponent(project)}/issue-search?${params}`).then(value=>{if(alive){setAnswer({key,value});setPending(false)}}).catch(error=>{if(alive){setFailure({key,message:error.message});setPending(false)}})},180);
  return ()=>{alive=false;clearTimeout(timer)};
 },[project,params,rows,revision]);
 const result=answer?.key===key?answer.value:null,failed=failure?.key===key?failure.message:'';
 return {result,failed,loading:!result&&!failed,refreshing:pending&&!!result};
}
