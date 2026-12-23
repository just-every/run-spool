#!/bin/sh
# Builds the commit that is checked out and lives the three histories through it.
#   sh switch-key/run.sh           compare with truth.json (exit 1 when something differs)
#   sh switch-key/run.sh --write   make the result the new truth.json
set -e
cd "$(dirname "$0")/.."
corepack pnpm install --frozen-lockfile
corepack pnpm run build:app
node switch-key/run.mjs "$@"
