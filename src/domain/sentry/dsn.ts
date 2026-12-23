export const dsnOf=(serviceOrigin:string,key:string,id:number)=>{
  const url=new URL(serviceOrigin);url.username=key;url.pathname=`/${id}`;url.search='';url.hash='';return url.toString();
};
/** What an agent is told in place of the key: whoever made the ingest key holds it, Spool does not. */
export const keyPlace='INGEST_KEY';
export async function projectDsn(db:D1Database,serviceOrigin:string,project:string,key:string){
  const row=await db.prepare('SELECT id FROM sentry_project_aliases WHERE project=?').bind(project).first<{id:number}>();
  if(!row)throw new Error('Project alias missing');
  return dsnOf(serviceOrigin,key,row.id);
}
