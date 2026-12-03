import { check } from './input';
import { s } from './model';

export function newOrganization(db: D1Database, id: string, name: string,
 owner: { id: string; email: string; displayName: string }, time: number) {
 return [
  check(db, 'NOT EXISTS(SELECT 1 FROM spool_organizations)'),
  s(db, 'INSERT INTO spool_organizations VALUES(?,?,?)', id, name, time),
  s(db, "INSERT INTO spool_members VALUES(?,?,?,?,?,'admin','active',1,?)", crypto.randomUUID(), id, owner.id, owner.email, owner.displayName, time),
  s(db, "INSERT INTO spool_project_teams SELECT id,?,'Default team' FROM projects", id),
 ];
}
