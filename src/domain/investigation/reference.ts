import { object, text } from '../agent-projection';
import { issueAttentionSql } from '../issue-attention';
import { absentDist } from '../releases/build';
import { maskAddresses } from '../scrubbing/browser';

// Withhold unsafe labels in full. A partially scrubbed value could be
// mistaken for a real release or build identifier.
function label(value: unknown) {
 if (typeof value !== 'string' || !value || value === absentDist || /^[a-f0-9]{64}$/i.test(value)) return null;
 return maskAddresses(text(value)) === value ? value : null;
}

// Read the retained occurrence and its current group in one snapshot. No
// payload, grouping history, receipt journal or expired-event fallback.
export async function retainedOccurrence(db: D1Database, project: string, eventId: string) {
 const row = await db.prepare(`SELECT e.id,e.occurrence,e.received,e.release,e.build,
   i.id issue,i.state,z.mode,CASE WHEN i.resolved_seq IS NOT NULL THEN r.name END boundary,
   ${issueAttentionSql}
  FROM events e JOIN issues i ON i.project=e.project AND i.id=e.issue
  LEFT JOIN issue_resolutions z ON z.project=i.project AND z.issue=i.id
  LEFT JOIN releases r ON r.project=i.project AND r.seq=z.boundary_seq
  WHERE e.project=? AND e.id=?`).bind(project,eventId).first<{
   id:string; occurrence:string; received:number; release:string; build:string;
   issue:string; state:string; mode:string|null; boundary:string|null; attention:string|null;
  }>();
 if (!row) return null;
 const attention = object(row.attention);
 const regression = attention?.kind === 'regression' ? object(attention.payload?.release) : null;
 return {
  eventId:row.id, occurrence:row.occurrence, received:row.received,
  release:label(row.release), build:label(row.build),
  issue:{
   id:row.issue, state:row.state, resolution_mode:row.mode, resolution_release:label(row.boundary),
   regression:regression ? {release:label(regression.name), build:label(regression.build)} : null,
  },
 };
}
