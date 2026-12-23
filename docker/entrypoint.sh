#!/bin/sh
set -e

echo "[entrypoint] Running database migrations..."
node ./scripts/migrate.mjs

echo "[entrypoint] Starting Klui Board on ${HOST:-0.0.0.0}:${PORT:-3000}..."
exec "$@"
