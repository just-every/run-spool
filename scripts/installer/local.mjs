import { operatorInstaller, developmentTarget, previewTarget } from '@runeditrun/rer/operator-installer';
import { localInstaller } from '@runeditrun/rer/local-installer';
import { installOperator } from '@runeditrun/rer/operator-install';
import { signIn } from '@runeditrun/rer/adapter-auth';
import { commandAdapter as createCommandAdapter } from '@runeditrun/rer/adapter';
import { ownerDeploy } from '@runeditrun/rer/deploy';
import { inspectExistingState, retirePassword } from './recovery.mjs';
import { spoolPortability } from './portability.mjs';
import * as model from './ui/seed.mjs';

const base = operatorInstaller({ database: 'errors-local', features: model.features, prepare: inspectExistingState });
const lifecycle = localInstaller({ ...base.hooks,
 owner: { ...base.hooks.owner, displayName: input => input.OWNER_NAME || base.hooks.owner.displayName(input) },
 secrets: { ...base.hooks.secrets, keepExisting: false },
 guard: async context => {
  await base.hooks.guard(context);
  await inspectExistingState({ ...context, rememberOwner: !context.demo });
 },
 signIn: async context => {
  await signIn(context, { emailKey: 'OWNER_EMAIL', returnTo: context.vars.FIRST_PROJECT_ID ? '/app' : '/setup' });
  // A fresh claim occurs after the last pre-start guard. Record it before
  // the browser can make its first native email change.
  if (context.ownerClaimed === 'claimed' && !context.demo) await inspectExistingState({ ...context, rememberOwner: true });
  if (context.ownerClaimed) await retirePassword(context);
  return context.appUrl;
 },
});
export const adapter = { ...lifecycle, localPrerequisites: base.localPrerequisites };
export const install = (root, input, store, onApp, signal) => installOperator(root, input, store, onApp, signal, lifecycle.hooks);
export const commandAdapter = createCommandAdapter(adapter, {
 // The external controller approves this route. Local setup resolves display names inside its lifecycle.
 hooks: { ...lifecycle.hooks, owner: { path: '/auth/bootstrap', returnTo: '/', existingOwnerViaSignIn: true } },
 dev: developmentTarget, preview: previewTarget, verify: ['pnpm', ['run', 'verify:app']],
 deploy: ownerDeploy('deploy.json', lifecycle), portability: spoolPortability(),
 site: { entry: 'src/site/pages.tsx', output: 'dist/site', declaration: 'deploy-site.json', config: 'vite.site.config.ts' },
 setup: { manifestFile: 'rer-setup.json' }, browserModule: 'scripts/installer/ui/seed.mjs',
 // The production build regenerates the TanStack route tree; preview's fixed-build receipt ignores it.
 // build:app also runs scripts/build-capture.mjs, which bundles the official Sentry SDK.
 generatedOutputs: ['src/routeTree.gen.ts', 'public/spool-sentry-sdk.js'],
 // Local dev identity: the local-only Worker entry, the build output rer build scans for the dev layer, and its local owner journey.
 devIdentity: { entry: 'src/server.dev.ts', output: ['dist'], emailLinkTest: 'tests/owner-erasure.mjs' },
 localOnlyKeys: ['RER_DEV_ORIGIN', 'RER_DEV_IDENTITY'],
 product: model.product.name, mailOffSignIn: 'rer signin',
 // Hosted setup defaults to a real provider; local setup opens the owner session without email.
 input: { names: { email: 'OWNER_EMAIL', name: 'displayName' }, defaults: async () => ({ MAIL_PROVIDER: 'development', MAIL_FROM: 'auth@localhost.test' }) },
});
