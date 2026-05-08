#!/usr/bin/env bash
# Wrapper POSIX: lancia /find-jobs in modalità auto-accept-edits.
# Args opzionali concatenati come override prompt (es: ./find-jobs.sh "zona Cento +30km, salario >= 50k").
DIR="$(cd "$(dirname "$0")" && pwd)"
node "$DIR/scripts/run-agent.mjs" find-jobs --auto "$@"
