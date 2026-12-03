import branding, { seedName } from './branding.ts';

export const installationName = (name?: string | null) => name?.trim() || branding.name?.trim() || seedName;

export async function savedInstallationName(db: D1Database): Promise<string> {
 const row = await db.prepare('SELECT name FROM spool_organizations ORDER BY created LIMIT 1').first<{ name: string }>();
 return installationName(row?.name);
}
