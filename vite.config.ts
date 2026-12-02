import { demoSockets } from './src/modules/demo/vite.mjs'
import { cloudflare } from '@cloudflare/vite-plugin'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { documentBoundary } from './vite/document-boundary'
import { workbenchShell } from './vite/workbench-shell'
import { excludeLocalVariables } from '@runeditrun/rer/local-variables-output'
import { docsSite } from './vite/docs-site'
import { archiveOutputGuard } from '@runeditrun/rer/archive-output'
import { legacyMigrationEvidence } from '@runeditrun/rer/portability-evidence'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const sourceRoot = new URL('.', import.meta.url)
// A source archive may have no Git metadata, even inside another checkout.
const buildCommit = existsSync(new URL('.git', sourceRoot))
  ? execFileSync('git', ['--git-dir=.git', 'rev-parse', '--verify', 'HEAD^{commit}'], {
      cwd: sourceRoot, encoding: 'utf8',
      // A calling Git hook may export repository and object paths for its own checkout.
      env: { PATH: process.env.PATH, HOME: process.env.HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME },
    }).trim()
  : null

// Only `vite dev` loads the local-only entry and the checkout's dev key; a build keeps src/server.ts
// and never sees either (rer build checks its output).
const local = (name: string) => process.env[name] ? { [name]: process.env[name] } : {}
const serve = { main: './src/server.dev.ts', vars: { ...local('RER_DEV_ORIGIN'), ...local('RER_DEV_KEY'), ...local('RER_DEV_IDENTITY'), ...local('RER_DEMO'), ...local('RER_DEMO_EXPIRES'), SPOOL_AGENT_NODE: process.execPath, SPOOL_AGENT_CLI: resolve('packages/agent/bin/spool-agent.mjs') } }

// Serve application sources and assets; private local state and archives stay closed,
// and a build refuses any archive in its written output.
const allow = ['src', 'public', 'node_modules', 'deploy-site.json']
const deny = ['**/.rer/**', '**/.seed/**', '**/exports/**', '**/*.rer']

export default defineConfig(({ command, isPreview }) => ({
  define: { __SPOOL_BUILD_COMMIT__: JSON.stringify(buildCommit) },
  // The Worker owns preflight: Vite's default CORS middleware otherwise returns 204
  // before project authorization or the native ingest origin policy can run.
  // Private settings change only through `rer setup` while dev is stopped. A change event for
  // .dev.vars that arrives while dev serves (a late file-watch delivery for setup's own write)
  // would make the Cloudflare plugin restart the dev server and drop every request in flight.
  server: { cors: false, fs: { strict: true, allow, deny }, watch: { ignored: ['**/.dev.vars', '**/.dev.vars.*'] } },
  plugins: [demoSockets(), documentBoundary(), cloudflare({ inspectorPort: false, viteEnvironment: { name: 'ssr' }, persistState: { path: process.env.RER_STATE_DIR ?? '.wrangler/state' }, ...(command === 'serve' && !isPreview ? { config: serve } : process.env.RER_DEV_ORIGIN ? { config: { vars: local('RER_DEV_ORIGIN') } } : {}) }), tanstackStart(), react(), workbenchShell(), excludeLocalVariables(), docsSite(), archiveOutputGuard(), legacyMigrationEvidence()],
}))
