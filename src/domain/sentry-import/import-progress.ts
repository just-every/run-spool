import type { Runtime } from '../../modules/agent-door/types.ts';
import { importApprovalTool } from './import-approval';

/** What came of a yes to an import. The yes itself brings nothing in: the agent runs the import under it. */
export type ImportProgress = { state: 'waiting' | 'running' | 'completed' | 'stopped' | 'undone'; status: string; detail: string; before?: string };
type Row = { id: string; expires: string; revision: number | null; plan: string | null; failed: number; state: string | null; checkpoint: number; total: number };

function progress(row: Row, revision: number | null, now: number): ImportProgress {
 const lapsed = row.revision !== revision ? 'The rules for agents changed' : Date.parse(row.expires) <= now ? 'The time of this yes ran out' : null;
 if (row.state === 'completed') return { state: 'completed', status: 'Approved and imported', detail: 'The import is complete.' };
 if (row.state === 'undone' || row.state === 'rolled_back') return { state: 'undone', status: 'Approved, then undone', detail: 'The import was undone afterwards.' };
 if (row.state === 'undoing' || row.state === 'rolling_back') return { state: 'undone', status: 'Approved, now being undone', detail: 'The import is being undone.' };
 if (row.failed || row.state === 'failed') return { state: 'stopped', status: 'Approved, but the import stopped', detail: 'It could not finish. The agent has to prepare a new preview and ask again.' };
 if (!row.plan) return { state: 'stopped', status: 'Approved, but not imported', detail: 'Its preview was given up, so nothing comes in under this yes.' };
 if (!row.state) return lapsed ? { state: 'stopped', status: 'Approved, but not imported', detail: `${lapsed} before the import ran. The agent has to ask again.` }
  : { state: 'waiting', status: 'Approved, import still to come', detail: 'Nothing has come in yet. The agent still has to run the import: tell it to go on before', before: row.expires };
 const done = `${row.total ? Math.floor(100 * row.checkpoint / row.total) : 0}% has come in.`;
 return lapsed ? { state: 'stopped', status: 'Approved, import not finished', detail: `${done} ${lapsed} before the rest did. The agent has to ask again.` }
  : { state: 'running', status: 'Approved, import running', detail: `${done} The agent still has to bring in the rest before`, before: row.expires };
}

/** The approvals among `ids` that said yes to an import, each with how far that import is now. */
export async function importProgress(rt: Runtime, ids: string[], revision: number | null): Promise<Map<string, ImportProgress>> {
 if (!ids.length) return new Map();
 const rows = (await rt.options.db.prepare(`SELECT a.id,json_extract(a.saved,'$.expires_at') AS expires,json_extract(a.saved,'$.revision') AS revision,
   p.id AS plan,EXISTS(SELECT 1 FROM ik_door_apply_failures f WHERE f.plan_id=p.id) AS failed,j.state,j.checkpoint,j.total
  FROM agent_door_approvals a LEFT JOIN ik_door_plans p ON p.id=json_extract(a.saved,'$.args.import') LEFT JOIN ik_jobs j ON j.id=p.job_id
  WHERE a.id IN (SELECT value FROM json_each(?)) AND a.state='executed' AND json_extract(a.saved,'$.tool')=?`)
  .bind(JSON.stringify(ids), importApprovalTool).all<Row>()).results;
 return new Map(rows.map(row => [row.id, progress(row, revision, rt.now())]));
}

/** When the last step under this yes ran. */
export const importedAt = (rt: Runtime, id: string) => rt.options.db.prepare(`SELECT s.at FROM agent_door_approvals a JOIN agent_door_audit s ON s.agent=json_extract(a.saved,'$.principal.agent.id')
  AND json_extract(s.row,'$.approval.id')=a.id AND json_extract(s.row,'$.tool')='spool.import.apply' AND json_extract(s.row,'$.outcome')='done'
  WHERE a.id=? ORDER BY s.sequence DESC LIMIT 1`).bind(id).first<string>('at');
