#!/usr/bin/env bash
#
# Supervised, continuous CAC 40 recorder through IB Gateway (Interactive Brokers).
#
# Market data only: no orders. The gateway itself is started and logged in by
# the owner (password and IB Key); this keeps the recorder running next to it.
# The recorder waits and reconnects on its own while the gateway is down, so
# this only restarts it if the process itself exits (capped backoff), and
# pauses before the disk fills. See deploy/window-ibkr-record.service.
#
# Usage:   scripts/ibkr-record-forever.sh
# Env:     IBKR_DATA_DIR       where recordings go     (default: ./data/ibkr)
#          IBKR_MARKET         cac40 (default) or aex
#          IBKR_PORT           4001 live gateway, 4002 paper (default 4001)
#          RECORD_MIN_FREE_GB  pause below this much free disk (default: 25)
#
set -uo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR" || exit 1
export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:${PATH:-}"

MIN_FREE_GB="${RECORD_MIN_FREE_GB:-25}"
DATA_DIR="${IBKR_DATA_DIR:-$PROJECT_DIR/data/ibkr}"
LOG_DIR="$PROJECT_DIR/logs"
mkdir -p "$LOG_DIR" "$DATA_DIR"
# CAC 40 (default) logs to ibkr-record.log as before; another market to ibkr-record-<market>.log.
MARKET="${IBKR_MARKET:-cac40}"
if [[ "$MARKET" == "cac40" ]]; then LOG_FILE="$LOG_DIR/ibkr-record.log"; else LOG_FILE="$LOG_DIR/ibkr-record-$MARKET.log"; fi

log() { printf '%s  %s\n' "$(date -u +%FT%TZ)" "$*" | tee -a "$LOG_FILE" >&2; }
free_gb() { df -P "$DATA_DIR" | awk 'NR==2 {printf "%d", $4/1024/1024}'; }

log "IBKR recorder supervisor up: market=$MARKET data=$DATA_DIR port=${IBKR_PORT:-4001} min_free=${MIN_FREE_GB}G node=$(node -v 2>/dev/null)"
backoff=5
while true; do
  fg="$(free_gb)"
  if (( fg < MIN_FREE_GB )); then
    log "DISK LOW: ${fg}G free < ${MIN_FREE_GB}G in $DATA_DIR. Pausing 30m (not recording)."
    sleep 1800
    continue
  fi
  log "Starting ibkr:record (free ${fg}G) ..."
  start_ts=$(date +%s)
  IBKR_MARKET="$MARKET" IBKR_DATA_DIR="$DATA_DIR" pnpm -s ibkr:record >>"$LOG_FILE" 2>&1
  code=$?
  ran=$(( $(date +%s) - start_ts ))
  if (( ran > 120 )); then backoff=5; fi
  log "ibkr:record exited code=$code after ${ran}s; restart in ${backoff}s."
  sleep "$backoff"
  if (( backoff < 120 )); then backoff=$(( backoff * 2 )); else backoff=120; fi
done
