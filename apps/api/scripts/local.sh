#!/bin/sh
# Runs an API command on this machine against the database in Docker.
# A `.env` at the repository root is optional.
set -e
cd "$(dirname "$0")/.."
export DATABASE_URL="${DATABASE_URL:-postgres://hostaria:hostaria@127.0.0.1:5434/hostaria}"
export PUBLIC_URL="${PUBLIC_URL:-http://hostaria.localhost:3100}"

if [ -f ../../.env ]; then
  exec node --env-file=../../.env "$@"
fi
exec node "$@"
