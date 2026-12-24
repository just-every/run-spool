import { configure } from '../../modules/operator-auth/config.mjs';
import { expireSignInRows } from '../../modules/operator-auth/index.mjs';
import { authConfig } from '../../auth/session.server';
import type { Bindings } from '../../auth/bindings';
import type { Room } from './calls';

// Sign-in counters from an earlier window decide nothing. Each quarter-hour tick
// removes them in bounded batches, so refused public traffic leaves no lasting rows.
const batch = 1000, batches = 8;
export async function expireAuthLimits(env: Bindings, time: number, room: Room = () => true) {
 // Sessions, links and provider round trips that ended over 30 days ago. Finding the tables reads the
 // whole schema list, so this runs once a day, and the counters then wait a quarter hour: a run has room for one of them. A full run leaves both to a later one.
 if (time % 86400000 < 60000) return expireSignInRows(env.DB, () => time);
 const window = Math.floor(time / (configure(authConfig(env)).limitWindowSeconds * 1000));
 const expire = env.DB.prepare('DELETE FROM oa_limits WHERE rowid IN (SELECT rowid FROM oa_limits WHERE window<? LIMIT ?)').bind(window, batch);
 const expireLinks = env.DB.prepare('DELETE FROM spool_roster_sign_in_links WHERE digest IN (SELECT digest FROM spool_roster_sign_in_links WHERE expires_at<=? LIMIT ?)').bind(time, batch);
 for (const statement of [expire,expireLinks]) {
  for (let i = 0; i < batches && room(1); i++) if ((await statement.run()).meta.changes < batch) break;
 }
}
