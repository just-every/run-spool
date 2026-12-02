import type { FirstRunContent } from '../modules/first-run/index.mjs';
import { auditedBatch } from './audit/context';
import { auditLabelStatements, randomAuditLabel, serviceActor, subjectBinding } from './audit/identity';
import { destinations } from './alerts/destinations.server';
import { ownerMailbox } from './alerts/owner-mailbox';
import { statement as s, type AlertEnvironment } from './alerts/types';
import { newProjectIdentityPolicy } from './identities/policy';
import { projectIdentifierFromName } from './project-identifier';
import { scrub } from './scrub';
import { prefixBase } from './short-ids/format';

// Recheck freshness in the write transaction. An installation that was emptied
// by erasure is an owner's choice, even when new setup answers arrive later.
const restoring = 'EXISTS(SELECT 1 FROM rer_portability_state WHERE import_job IS NOT NULL)';
const fresh = `NOT EXISTS(SELECT 1 FROM projects)
 AND NOT EXISTS(SELECT 1 FROM rer_erasure_operations)
 AND NOT EXISTS(SELECT 1 FROM rer_portability_journal)
 AND NOT EXISTS(SELECT 1 FROM rer_portability_epochs)
 AND NOT ${restoring}
 AND NOT EXISTS(SELECT 1 FROM spool_audit_events
  WHERE action IN ('first_run.applied','project.create') AND source IN ('transaction','legacy'))`;

function firstProjectName(content: FirstRunContent) {
 if (content.projectName !== undefined) {
  const name = content.projectName;
  if (typeof name !== 'string' || !name.trim() || name.length > 160 || /[\x00-\x1f\x7f]/.test(name)) {
   throw new Error('company.projectName needs a project name of at most 160 characters.');
  }
  return scrub(name.trim());
 }
 if (typeof content.website === 'string') {
  const site = new URL(content.website);
  return scrub(site.hostname);
 }
 return typeof content.name === 'string' ? scrub(content.name.trim()) : '';
}

export async function applyFirstRun(env: AlertEnvironment, content: FirstRunContent) {
 const db = env.DB;
 const state = (await db.prepare(`SELECT ${fresh} AS fresh, ${restoring} AS restoring`).first<{fresh:number;restoring:number}>())!;
 if (!state.fresh) return !state.restoring;
 const name = firstProjectName(content);
 if (!name) return;
 const project = projectIdentifierFromName(name) || 'app';
 const time = Date.now(), change = crypto.randomUUID(), destination = 'ui-' + crypto.randomUUID();
 const projectLabel = randomAuditLabel(), actor = await serviceActor(db, 'installer');
 const [bindProject] = await auditLabelStatements(db, subjectBinding('project', project, project), projectLabel);
 const created = 'EXISTS(SELECT 1 FROM audit WHERE id=?)';
 const addRoute = !destinations(env).some(row => row.project === project);
 const results = await auditedBatch(db, [
  s(db, `INSERT INTO projects(id,name,created) SELECT ?,?,? WHERE ${fresh}`, project, name, time),
  s(db, "INSERT INTO audit SELECT ?,?,'project_created',?,? WHERE changes()=1",
   change, project, JSON.stringify({ id: project }), time),
  bindProject,
  s(db, `INSERT INTO identity_policies SELECT ?,1,?,? WHERE ${created}`, project, JSON.stringify(newProjectIdentityPolicy()), time, change),
  s(db, `INSERT INTO short_id_prefixes(prefix,project,next,created) SELECT ?,?,1,? WHERE ${created}`, prefixBase(project), project, time, change),
  s(db, `INSERT INTO spool_project_teams SELECT ?,id,'Default team' FROM spool_organizations WHERE ${created}`, project, change),
  ...(addRoute ? [
   s(db, `INSERT INTO alert_destinations(id,project,label,recipient,created) SELECT ?,?,'Installation owner',?,? WHERE ${created}`, destination, project, ownerMailbox, time, change),
   s(db, `INSERT INTO alert_rules(id,project,revision,name,enabled,channel,destination,kinds,window_ms,threshold,created,updated)
    SELECT ?,?,1,'Email the owner about new errors',1,'mail',?,'["new_issue"]',300000,10,?,? WHERE ${created}`, crypto.randomUUID(), project, destination, time, time, change),
  ] : []),
  db.prepare(`SELECT 1 WHERE ${restoring}`),
 ], { actor, action: 'first_run.applied', subject: {kind:'project', label:projectLabel}, projectLabel });
 return results.at(-1)!.results.length === 0;
}
