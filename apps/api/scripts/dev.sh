#!/bin/sh
# Applies migrations, then recompiles and restarts the API on every change.
set -e
cd "$(dirname "$0")/.."
tsc -p tsconfig.build.json
sh scripts/local.sh dist/kernel/db/migrate.js
tsc -p tsconfig.build.json --watch --preserveWatchOutput &
trap 'kill $! 2>/dev/null' EXIT INT TERM
sh scripts/local.sh --watch dist/main.js
