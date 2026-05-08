#!/usr/bin/env bash
# Wrapper POSIX: lancia /generate-assets in modalità auto-accept-edits.
# Processa la coda data/queue.json. Senza argomenti.
DIR="$(cd "$(dirname "$0")" && pwd)"
node "$DIR/scripts/run-agent.mjs" generate-assets --auto "$@"
