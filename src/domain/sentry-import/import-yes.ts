import type { ApprovalMark, SavedApproval } from '../../modules/agent-door/approvals.ts';
import { matchingRefs } from '../../modules/agent-door/people.ts';
import type { Runtime } from '../../modules/agent-door/types.ts';

/** Whether everyone the policy names now said yes to this request, and is still someone who may. */
export async function approvalCovers(rt: Runtime, id: string, decision: string, approvers: string[]): Promise<boolean> {
 const row = await rt.options.db.prepare("SELECT saved,approvals FROM agent_door_approvals WHERE id=? AND state='executed'").bind(id).first<{ saved: string; approvals: string }>();
 if (!row || !approvers.length) return false;
 const saved: SavedApproval = JSON.parse(row.saved), marks: ApprovalMark[] = JSON.parse(row.approvals);
 if (saved.decision_id !== decision) return false;
 for (const ref of approvers) {
  const mark = marks.find(mark => mark.ref === ref), person = mark && await rt.options.people.person(mark.person);
  if (!person || !(await matchingRefs(rt, person, saved.principal.person.id, [ref])).length) return false;
 }
 return true;
}
