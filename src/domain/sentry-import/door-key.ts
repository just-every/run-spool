/** The permanent door key for settings, lineage, history and revoked signing keys. The first key an
 * installation stored stays; before that it is RER's owner-claim installation
 * id when one is configured, otherwise Spool's fixed key. */
export async function doorKey(env: { DB: D1Database; RER_OWNER_CLAIM_INSTALLATION_ID?: string }): Promise<string> {
 const stored = await env.DB.prepare('SELECT installation_id FROM ik_door_settings ORDER BY rowid LIMIT 1').first<{ installation_id: string }>();
 return stored?.installation_id ?? (env.RER_OWNER_CLAIM_INSTALLATION_ID?.trim() || 'spool');
}
