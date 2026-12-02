import { AuthError } from '../modules/operator-auth/index.mjs';
import { auditProjectBinding } from './audit/context';
import { recordDevMint } from './dev-credentials';
import { erasedProjectIdentifier } from './erasure/identifiers';
import { newProjectIdentityPolicy } from './identities/policy';
import { s } from './members/model';
import { identity, scrub } from './privacy';
import { prefixStatement, projectPrefix } from './short-ids/assign';

export async function newProject(db: D1Database, input: { id: unknown; name: unknown }, keyHash: string,
 minter: { id: string; version: number } | null, dev: boolean) {
 const id = identity(input.id, 'project');
 if (typeof input.name !== 'string' || !input.name.trim()) throw new Error('Name required');
 if (await erasedProjectIdentifier(db, id)) throw new AuthError('This identifier belonged to an erased project. Choose another identifier.', 409);
 const name = scrub(input.name), created = Date.now(), prefix = await projectPrefix(db, id);
 const statements = [
  s(db, 'INSERT INTO projects VALUES(?,?,?)', id, name, created),
  s(db, 'INSERT INTO identity_policies VALUES(?,1,?,?)', id, JSON.stringify(newProjectIdentityPolicy()), created),
  s(db, "INSERT INTO spool_project_teams SELECT ?,id,'Default team' FROM spool_organizations", id),
  prefixStatement(db, prefix, id, created), ...await auditProjectBinding(db, id),
  s(db, "INSERT INTO credentials(hash,project,kind,created,minted_by,minted_version,name) VALUES(?,?,'ingest',?,?,?,'')", keyHash, id, created, minter?.id ?? null, minter?.version ?? null),
  ...dev ? [recordDevMint(db, keyHash)] : [],
  s(db, 'INSERT INTO audit VALUES(?,?,?,?,?)', crypto.randomUUID(), id, 'project_created', JSON.stringify({id}), created),
 ];
 return { id, name, prefix, statements };
}
