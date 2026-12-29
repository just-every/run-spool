// Door rows never travel, but their indexes and triggers are part of every archive's schema identity. An archive written
// before this set lacks all of it, and lists the installer trigger as it was before owners could make their own keys.
export const doorHoldMigrations = ['0138_agent_access_revocations.sql', '0139_agent_review_version.sql', '0140_agent_saved_authority.sql',
 '0141_agent_standing_approvals.sql', '0142_own_agent_keys.sql', '0143_standing_messages.sql'];
const added = new Set(['agent_door_access_revocations_expiry', 'agent_door_approval_token', 'agent_door_approval_withdrawn', 'agent_door_approval_retired',
 'agent_door_approval_policy', 'agent_door_approval_forget', 'agent_door_approval_stop', 'agent_door_standing_active', 'agent_door_standing_revoke_only', 'spool_own_key_owner']);
const messages = new Set(['spool_standing_queue', 'spool_standing_deadline', 'spool_standing_open', 'spool_standing_end',
 'spool_standing_answer', 'spool_standing_lost', 'spool_standing_import', 'spool_standing_due']);
const ownKeysPass = " WHEN NEW.agent NOT GLOB 'own:*' BEGIN";
export function beforeDoorHolds(objects: any[], manifest: any) {
 const tracked = manifest.migrations?.includes('0143_standing_messages.sql') ?? manifest.schemaObjects?.some((object: any) => messages.has(object.name));
 if (!tracked) objects = objects.filter(object => !messages.has(object.name));
 const installed = manifest.migrations?.includes('0142_own_agent_keys.sql') ?? manifest.schemaObjects?.some((object: any) => added.has(object.name));
 if (installed) return objects;
 return objects.filter(object => !added.has(object.name))
  .map(object => object.name === 'spool_installer_bind_triage' ? { ...object, sql: object.sql.replace(ownKeysPass, ' BEGIN') } : object);
}
