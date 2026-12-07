import { AsyncLocalStorage } from 'node:async_hooks';
import type { ToolContext } from '../../modules/agent-door/types.ts';

// An admitted /2 read can return existing native projections. It cannot repair
// an imported project's indexes or another project's retired short IDs.
const projections = new AsyncLocalStorage<{write:boolean;checkHead:boolean}>();

export function withAgentProjection<T>(ctx:Pick<ToolContext,'grant'>, work:()=>T, write=false):T {
 return projections.run({write,checkHead:ctx.grant?.catalogue!=='rer-agent-classes/2'},work);
}

export async function deferredAgentMaintenance(db:D1Database) {
 const current=projections.getStore();
 if (!current) return null;
 if (current.checkHead && !await db.prepare('SELECT 1 FROM agent_door_effect_head WHERE id=1').first()) return null;
 return current;
}
