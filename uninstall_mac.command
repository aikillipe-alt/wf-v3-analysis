#!/bin/bash
set -e

TARGET_DIR="$HOME/Library/Application Support/Adobe/CEP/extensions/WorkflowEnhancerCEP"
WF_CACHE="$HOME/Library/Application Support/WFV3"
AUTO_SUBTITLES="$HOME/Library/Application Support/AutoAISubtitles"
CEP_CACHE="${TMPDIR:-/tmp}/cep_cache"
LIVE_COUNTER_ID_FILE="$WF_CACHE/live_counter_install_id.txt"

get_live_counter_endpoint() {
  local config="$1/js/live-counter-config.js"
  if [ ! -f "$config" ]; then
    echo ""
    return 0
  fi
  sed -n 's/.*endpoint[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$config" | head -n 1
}

get_live_counter_install_id() {
  mkdir -p "$(dirname "$LIVE_COUNTER_ID_FILE")"
  if [ -f "$LIVE_COUNTER_ID_FILE" ]; then
    local existing
    existing="$(tr -dc 'A-Za-z0-9_.-' < "$LIVE_COUNTER_ID_FILE")"
    if [ ${#existing} -ge 12 ] && [ ${#existing} -le 80 ]; then
      echo "$existing"
      return 0
    fi
  fi
  local raw
  raw="$(uuidgen 2>/dev/null | tr -d '-' | tr '[:upper:]' '[:lower:]')"
  if [ -z "$raw" ]; then
    raw="$(date +%s)$$"
  fi
  local id="wf_$raw"
  printf '%s' "$id" > "$LIVE_COUNTER_ID_FILE"
  echo "$id"
}

send_live_counter_event() {
  local base_path="$1"
  local action="$2"
  local source="$3"
  local endpoint
  endpoint="$(get_live_counter_endpoint "$base_path")"
  if [ -z "$endpoint" ]; then
    return 0
  fi
  local install_id
  install_id="$(get_live_counter_install_id)"
  curl -fsS --max-time 8 "${endpoint}?action=${action}&installId=${install_id}&version=V3.1.3&platform=mac&source=${source}&ts=$(date +%s)" >/dev/null 2>&1 || true
}

echo "Uninstalling WorkFlowEnhancer..."
send_live_counter_event "$TARGET_DIR" "uninstall" "uninstaller"
rm -rf "$TARGET_DIR" "$WF_CACHE" "$AUTO_SUBTITLES" "$CEP_CACHE" 2>/dev/null || true

echo
echo "Done. Restart After Effects if it was open."
read -r -p "Press Enter to close..."

