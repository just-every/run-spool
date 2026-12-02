import { Hono } from 'hono';
import { version as buildVersion } from '../../package.json';
import type { Bindings } from '../auth/bindings';
import { apiAccess, apiError } from './api-middleware';

// The browser-origins test harness also bundles this handler without Vite.
declare const __SPOOL_BUILD_COMMIT__: string | null;
const buildCommit = typeof __SPOOL_BUILD_COMMIT__ === 'undefined' ? null : __SPOOL_BUILD_COMMIT__;

export const healthApi = new Hono<{Bindings: Bindings; Variables: {project: string | null}}>()
 .use('*', apiAccess)
 .onError(apiError)
 .get('/health', async c => {
  // Both tables are part of readiness, even before the first project or tick.
  const [, scheduler] = await c.env.DB.batch<{last_run: number | null}>([
   c.env.DB.prepare('SELECT 1 FROM projects LIMIT 1'),
   c.env.DB.prepare('SELECT last_run FROM alert_scheduler WHERE id=1'),
  ]);
  const lastRun = scheduler.results[0]?.last_run;
  return c.json({
   status: 'ok', ok: true, buildVersion,
   commit: buildCommit,
   deployment: { sourceSha: c.env.RER_DEPLOY_SOURCE, fingerprint: c.env.RER_DEPLOY_FINGERPRINT, versionId: c.env.RER_VERSION?.id },
   alerts: { lastScheduledRun: lastRun ? new Date(lastRun).toISOString() : null },
  });
 });
