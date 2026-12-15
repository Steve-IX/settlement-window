#!/usr/bin/env bash
#
# Supervised, continuous Deribit options recorder for one currency.
#
# Public market data only: no account, no credentials, no orders. Restarts the
# recorder if it exits (capped exponential backoff) and pauses before the disk
# fills, so it is safe to leave running indefinitely (see the systemd unit in
# deploy/window-deribit-record@.service).
#
# Usage:   scripts/deribit-record-forever.sh [btc|eth]
# Env:     DERIBIT_DATA_DIR    where recordings go     (default: ./data/deribit)
#          RECORD_MIN_FREE_GB  pause below this much free disk (default: 25)
#
set -uo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR" || exit 1
export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:${PATH:-}"

CURRENCY="${1:-${DERIBIT_CURRENCY:-btc}}"
CURRENCY="${CURRENCY,,}"
case "$CURRENCY" in btc|eth) ;; *) echo "usage: $0 [btc|eth]" >&2; exit 2 ;; esac
MIN_FREE_GB="${RECORD_MIN_FREE_GB:-25}"
DATA_DIR="${DERIBIT_DATA_DIR:-$PROJECT_DIR/data/deribit}"
LOG_DIR="$PROJECT_DIR/logs"
mkdir -p "$LOG_DIR" "$DATA_DIR"
LOG_FILE="$LOG_DIR/deribit-record-${CURRENCY}.log"

log() { printf '%s  %s\n' "$(date -u +%FT%TZ)" "$*" | tee -a "$LOG_FILE" >&2; }
free_gb() { df -P "$DATA_DIR" | awk 'NR==2 {printf "%d", $4/1024/1024}'; }

log "Deribit recorder supervisor up: currency=$CURRENCY data=$DATA_DIR min_free=${MIN_FREE_GB}G node=$(node -v 2>/dev/null)"
backoff=5
while true; do
  fg="$(free_gb)"
  if (( fg < MIN_FREE_GB )); then
    log "DISK LOW: ${fg}G free < ${MIN_FREE_GB}G in $DATA_DIR. Pausing 30m (not recording)."
    sleep 1800
    continue
  fi
  log "Starting deribit:record (free ${fg}G) ..."
  start_ts=$(date +%s)
  DERIBIT_DATA_DIR="$DATA_DIR" pnpm -s deribit:record --currency "$CURRENCY" >>"$LOG_FILE" 2>&1
  code=$?
  ran=$(( $(date +%s) - start_ts ))
  if (( ran > 120 )); then backoff=5; fi
  log "deribit:record exited code=$code after ${ran}s; restart in ${backoff}s."
  sleep "$backoff"
  if (( backoff < 120 )); then backoff=$(( backoff * 2 )); else backoff=120; fi
done
