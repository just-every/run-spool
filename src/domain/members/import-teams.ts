import { s } from './model';
import { importedTeamName } from '../sentry-import/roster-team';

export async function bindImportedTeams(db:D1Database, id:string, grants:{project:string;role:string}[], organization:string) {
 const sourceTeams=await s(db,`SELECT team.payload,scope.value project FROM sentry_import_targets member
  JOIN sentry_import_targets source ON source.kind='import-proposal'
   AND json_extract(source.source,'$.organization')=json_extract(member.source,'$.organization')
  JOIN spool_import_proposals team ON team.id=source.id AND team.kind='team'
  JOIN json_each(team.payload,'$.projects') scope
  WHERE member.kind='import-proposal' AND member.id=?
   AND scope.value IN (SELECT json_extract(value,'$.project') FROM json_each(?))`,id,JSON.stringify(grants))
  .all<{payload:string;project:string}>();
 const projectTeams=new Map<string,string|null>();
 for(const team of sourceTeams.results){
  projectTeams.set(team.project,projectTeams.has(team.project)?null:importedTeamName(JSON.parse(team.payload).name));
 }
 return grants.map(grant=>{
   // The native directory has one team slot per project. Keep explicit assignments
   // and leave unassigned projects with several source teams for the owner to choose.
   const team=projectTeams.get(grant.project);
   return s(db,`INSERT INTO spool_project_teams(project,organization,team) SELECT id,?,? FROM projects WHERE id=?
    ON CONFLICT(project) DO UPDATE SET team=excluded.team WHERE organization=excluded.organization
    AND ? IS NOT NULL AND team IN ('Imported project','Default team')`,organization,team??'Imported project',grant.project,team??null);
  });
}
