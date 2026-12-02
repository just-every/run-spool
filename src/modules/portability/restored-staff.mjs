import { all, quote, insist } from './storage.mjs';

// Restored staff need a new invite. An archive is the same business, but not
// proof that a restored address belongs to someone on this installation, and no
// restored link, session or provider binding may admit them here. When a policy
// carries operator-auth's operators, every restored operator lands inactive
// with an invitation-cancellation marker: sign-in refuses, Reactivate refuses
// (`invitation_required`), and the normal invite reopens the same operator id
// and role. Accepting it is the proof that re-links them, so every record that
// names the operator is theirs again. Exactly one person stays as the way back
// in: the restored owner claim when it is an active owner, otherwise the first
// active owner (ordinary native sign-in recovers them). Local dev personas are
// never that owner; export already suspends them and dev re-admits them.
const PERSONA = email => `lower(${email}) LIKE '%@dev.localhost'`;

const tableExists = async (db, name) => (await all(db, "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", name)).length > 0;
const columns = async (db, name) => (await all(db, `PRAGMA table_info(${quote(name)})`)).map(column => column.name);

function heldWhere(operators, bootstrap) {
 const claim = bootstrap ? `LEFT JOIN ${quote(bootstrap)} b ON b.claim_id=k.id` : '';
 const way = `SELECT k.id FROM ${quote(operators)} k ${claim} WHERE k.role='owner' AND k.status='active' AND NOT ${PERSONA('k.email')}
  ORDER BY ${bootstrap ? 'b.claim_id IS NULL,' : ''}k.created_at,k.id LIMIT 1`;
 return `NOT ${PERSONA('email')} AND id IS NOT (${way})`;
}

// Reads the staged copies; returns the statements for the restore batch (run
// after the destination's triggers are back) and how many people they hold.
export async function restoredStaffHold(db, targets, copies) {
 const operators = targets.find(t => t.name === 'oa_operators');
 if (!copies.oa_operators || !['id', 'email', 'role', 'status', 'created_at'].every(name => operators.columns.some(c => c.name === name))) return { held: 0, statements: [] };
 const bootstrap = await tableExists(db, 'oa_bootstrap') ? 'oa_bootstrap' : null;
 const [{ held }] = await all(db, `SELECT COUNT(*) AS held FROM ${quote(copies.oa_operators)} WHERE ${heldWhere(copies.oa_operators, copies.oa_bootstrap ?? bootstrap)}`);
 if (!held) return { held: 0, statements: [] };
 // Without the marker an admin's Reactivate would admit them: refuse rather than restore them unguarded.
 insist((await columns(db, 'oa_operators')).includes('version')
  && (await columns(db, 'oa_invitation_cancellations')).includes('operator_version'), 'restored_staff_unguarded', 409);
 const where = heldWhere('oa_operators', bootstrap);
 return { held, statements: [
  db.prepare(`UPDATE oa_operators SET status='inactive' WHERE status!='inactive' AND ${where}`),
  db.prepare(`INSERT INTO oa_invitation_cancellations(operator_id,operator_version)
   SELECT id,version FROM oa_operators WHERE ${where}
   ON CONFLICT(operator_id) DO UPDATE SET operator_version=excluded.operator_version`),
 ] };
}
