// Match the exact former trigger, even on native archives without a ledger.
export const delegationMigration = '0134_fix_delegation.sql';
const original = "CREATE TRIGGER fix_workflow_capacity BEFORE INSERT ON fix_workflows WHEN (SELECT COUNT(*) FROM fix_workflows WHERE project=NEW.project AND issue=NEW.issue)>=10 BEGIN SELECT RAISE(ABORT,'fix_workflow_budget'); END";
const added = new Set(['fix_delegations_live','fix_delegations_insert','fix_delegations_update','fix_workflow_activity','fix_history_lease']);
export function beforeDelegation(objects: any[], manifest: any) {
 const installed = manifest.migrations?.includes(delegationMigration) ??
  (manifest.excludedTables?.includes('fix_delegations') || manifest.schemaObjects?.some((o:any) => added.has(o.name)));
 if (installed) return objects;
 return objects.filter(o => !added.has(o.name)).map(o => o.name === 'fix_workflow_capacity' ? {...o, sql:original} : o);
}
