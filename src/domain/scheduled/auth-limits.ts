import { configure } from '../../modules/operator-auth/config.mjs';
import { AuthStore } from '../../modules/operator-auth/accounts/store.mjs';
import { authConfig } from '../../auth/session.server';
import type { Bindings } from '../../auth/bindings';

// Sign-in counters from an earlier window decide nothing. Each quarter-hour tick
// removes them in bounded batches, so refused public traffic leaves no lasting rows.
const batch = 1000, batches = 8;
export async function expireAuthLimits(env: Bindings, time: number) {
 const windowMs = configure(authConfig(env)).limitWindowSeconds * 1000, store = new AuthStore(env.DB);
 for (let i = 0; i < batches; i++) if (await store.expireLimits(time, windowMs, batch) < batch) return;
}
