import assert from 'node:assert/strict';

export async function archiveViews(runtime, projectPath, issue) {
 const { reproducers } = await runtime.json(`${projectPath}/reproducers?issue=${issue}`);
 const readStartedAt = Date.now();
 const { workflows } = await runtime.json(`${projectPath}/fixes?issue=${issue}`);
 const readFinishedAt = Date.now();
 return {
  reproducers,
  workflows: workflows.map(({ connection, proofReference, states, ...workflow }) => {
   if (states.approved === null) return { ...workflow, states };
   // Expiry is computed at read time. The deadline can pass during this request
   // or between source and restored reads while the approval facts stay the same.
   const { expired, ...approval } = states.approved;
   assert.ok(
    expired === (readStartedAt >= approval.expires) || expired === (readFinishedAt >= approval.expires),
    'approval expiry reflects the time of the workflow read'
   );
   return { ...workflow, states: { ...states, approved: approval } };
  })
 };
}
