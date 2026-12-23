// Small words for writing one event of the invented company's history.

/** Frames, oldest call first: 'file:line:column function', with '~' before a library frame. */
export const stack=(...frames)=>frames.map(text=>{
 const [place,name]=text.replace(/^~/,'').split(' '),[,file,line,column]=/^(.*?):(\d+)(?::(\d+))?$/.exec(place);
 return {file,function:name,line:Number(line),...column?{column:Number(column)}:{},inApp:!text.startsWith('~')};
});

export const release={web1:'studio-web@5.1.0',web2:'studio-web@5.2.0',web3:'studio-web@5.3.0',api:'bookings-api@2.14.0',worker:'invoices-worker@1.9.2'};
const running={'studio-web':at=>at<'2026-11-10T09:00'?release.web1:at<'2026-11-19T09:00'?release.web2:release.web3,
 'bookings-api':()=>release.api,'invoices-worker':()=>release.worker,'nightly-export':()=>'nightly-export@0.4.1'};

/** One event. `at` is when it happened; it arrives then unless `receivedAt` says otherwise. */
export function event(project,at,type,message,extra={}) {
 const utc=new Date(at).toISOString();
 return {project,happenedAt:at,receivedAt:extra.receivedAt??utc,type,message,level:'error',environment:'production',
  release:running[project](utc),...project==='studio-web'?{origin:'https://studio.example.com'}:{},...extra};
}

/** Give each event of a list the old service's issue it was filed under. */
export const filed=(issue,...events)=>events.map(e=>({...e,issue}));
