#!/usr/bin/env bash
set -euo pipefail
# The project workflow selects .node-version before setup. Only pnpm needs bootstrapping.
spool_build_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$spool_build_root"
npm install --prefix "$spool_build_root/.rer-tools" --no-save --package-lock=false \
  --no-audit --no-fund pnpm@10.12.4
export PATH="$spool_build_root/.rer-tools/node_modules/.bin:$PATH"
pnpm install --frozen-lockfile
