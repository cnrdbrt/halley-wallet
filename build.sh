#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="HALLEY WALLET WEB3"

if [ ! -d "$PROJECT_DIR" ]; then
  echo "Project archive directory not found."
  unzip -q "HALLEY WALLET WEB3.zip"
fi

cd "$PROJECT_DIR"

corepack enable
corepack pnpm install --frozen-lockfile
corepack pnpm --filter @halley/web build
