#!/usr/bin/env bash
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

# This game is dependency-free static HTML/CSS/JS; stage only its runtime files.
/usr/bin/time -p rm -rf "$PROJECT_DIR/dist"
/usr/bin/time -p mkdir -p "$PROJECT_DIR/dist"
/usr/bin/time -p cp -a index.html style.css game.js assets "$PROJECT_DIR/dist/"

# Optional package-based projects can install/build before being served.
if [[ -f package.json ]]; then
  if [[ -f package-lock.json ]]; then
    /usr/bin/time -p npm ci --no-audit --no-fund
  else
    /usr/bin/time -p npm install --no-audit --no-fund
  fi
  if /usr/bin/time -p node -e "process.exit(require('./package.json').scripts?.build ? 0 : 1)"; then
    /usr/bin/time -p npm run build
    if [[ -f dist/index.html ]]; then
      : # package build output is already in dist
    fi
  fi
fi

exec /usr/bin/time -p node "$PROJECT_DIR/serve.mjs"
