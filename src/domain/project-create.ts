import { AuthError } from '../modules/operator-auth/index.mjs';
import { auditProjectBinding } from './audit/context';
import { recordDevMint } from './dev-credentials';
import { erasedProjectIdentifier } from './erasure/identifiers';
import { newProjectIdentityPolicy } from './identities/policy';
import { s } from './members/model';
import { identity, scrub } from './privacy';
import { prefixStatement, projectPrefix } from './short-ids/assign';
import { newPrefixBase } from './short-ids/format';

type Minter = { id: string; version: number } | null;
export function keyStatements(db: D1Database, project: string, kind: string, keyHash: string, minter: Minter, dev: boolean, created: number, name = '') {
 return [
  s(db, 'INSERT INTO credentials(hash,project,kind,created,minted_by,minted_version,name) VALUES(?,?,?,?,?,?,?)', keyHash, project, kind, created, minter?.id ?? null, minter?.version ?? null, name),
  ...dev ? [recordDevMint(db, keyHash)] : [],
 ];
}

/** Without a key hash the project starts with no credential: an agent never
 * receives a server-made key, so one stored here would belong to no one. */
export async function newProject(db: D1Database, input: { id: unknown; name: unknown }, keyHash: string | null,
 minter: Minter, dev: boolean) {
 const id = identity(input.id, 'project');
 if (typeof input.name !== 'string' || !input.name.trim()) throw new Error('Name required');
 if (await erasedProjectIdentifier(db, id)) throw new AuthError('This identifier belonged to an erased project. Choose another identifier.', 409);
 const name = scrub(input.name), created = Date.now(), prefix = await projectPrefix(db, newPrefixBase(id, name));
 const statements = [
  s(db, 'INSERT INTO projects VALUES(?,?,?)', id, name, created),
  s(db, 'INSERT INTO identity_policies VALUES(?,1,?,?)', id, JSON.stringify(newProjectIdentityPolicy()), created),
  s(db, "INSERT INTO spool_project_teams SELECT ?,id,'Default team' FROM spool_organizations", id),
  prefixStatement(db, prefix, id, created), ...await auditProjectBinding(db, id),
  ...keyHash ? keyStatements(db, id, 'ingest', keyHash, minter, dev, created) : [],
  s(db, 'INSERT INTO audit VALUES(?,?,?,?,?)', crypto.randomUUID(), id, 'project_created', JSON.stringify({id}), created),
 ];
 return { id, name, prefix, statements };
}
