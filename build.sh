#!/usr/bin/env bash
# Cloudflare Pages build entrypoint.
# Builds the wallet PWA (apps/web). Default mode is the in-browser mock so the
# Pages deployment is self-contained. Override at build time:
#   VITE_API_MODE=http VITE_API_URL=https://wallet.hardallow.online/api
set -euo pipefail

cd "$(dirname "$0")"

corepack enable
corepack pnpm install --frozen-lockfile

# Shared validators/types are consumed as workspace source; web build typechecks against them.
export VITE_API_MODE="${VITE_API_MODE:-mock}"
if [ "${VITE_API_MODE}" = "http" ] && [ -z "${VITE_API_URL:-}" ]; then
  echo "VITE_API_MODE=http requires VITE_API_URL" >&2
  exit 1
fi

corepack pnpm --filter @halley/web build
