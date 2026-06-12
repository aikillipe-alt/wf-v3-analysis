#!/bin/bash
set -e

SOURCE_DIR="$(cd "$(dirname "$0")" && pwd)"
TARGET_ROOT="$HOME/Library/Application Support/Adobe/CEP/extensions"
TARGET_DIR="$TARGET_ROOT/WorkflowEnhancerCEP"
PYTHON_PKG_URL="https://www.python.org/ftp/python/3.12.10/python-3.12.10-macos11.pkg"
MEDIA_DEPS="$HOME/Library/Application Support/WFV3/media-deps"
MEDIA_DOWNLOADS="$HOME/Downloads/WF V3 Downloads"
LIVE_COUNTER_ID_FILE="$HOME/Library/Application Support/WFV3/live_counter_install_id.txt"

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
  curl -fsS --max-time 8 "${endpoint}?action=${action}&installId=${install_id}&version=V3.1.5&platform=mac&source=${source}&ts=$(date +%s)" >/dev/null 2>&1 || true
}

find_python3() {
  for candidate in \
    "$TARGET_DIR/python/bin/python3" \
    "$SOURCE_DIR/python/bin/python3" \
    "/Library/Frameworks/Python.framework/Versions/3.12/bin/python3" \
    "/Library/Frameworks/Python.framework/Versions/Current/bin/python3" \
    "/opt/homebrew/bin/python3" \
    "/usr/local/bin/python3" \
    "/usr/bin/python3" \
    "$(command -v python3 2>/dev/null || true)"; do
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then
      echo "$candidate"
      return 0
    fi
  done
  return 1
}

mkdir -p "$TARGET_ROOT"
rm -rf "$TARGET_DIR"
cp -R "$SOURCE_DIR" "$TARGET_DIR"
chmod +x "$TARGET_DIR/install_mac.command" 2>/dev/null || true
chmod +x "$TARGET_DIR/uninstall_mac.command" 2>/dev/null || true
rm -f "$TARGET_DIR/install_windows.bat" "$TARGET_DIR/install_windows.ps1" "$TARGET_DIR/uninstall_windows.bat" "$TARGET_DIR/uninstall_windows.ps1" "$TARGET_DIR/README_INSTALL.txt" 2>/dev/null || true

for version in 8 9 10 11 12 13 14 15 16 17; do
  defaults write "com.adobe.CSXS.$version" PlayerDebugMode 1
done

xattr -dr com.apple.quarantine "$TARGET_DIR" 2>/dev/null || true
rm -rf "$TMPDIR/cep_cache" 2>/dev/null || true

PYTHON_BIN="$(find_python3 || true)"
if [ -z "$PYTHON_BIN" ]; then
  echo "Python 3 was not found. Downloading the official Python 3.12 macOS installer..."
  PKG_PATH="$TMPDIR/python-3.12.10-macos11.pkg"
  curl -L "$PYTHON_PKG_URL" -o "$PKG_PATH"
  echo "Installing Python 3.12. macOS may ask for your password."
  sudo installer -pkg "$PKG_PATH" -target /
  PYTHON_BIN="$(find_python3 || true)"
fi

if [ -n "$PYTHON_BIN" ]; then
  echo "Preparing Auto Subtitles dependencies with:"
  echo "$PYTHON_BIN"
  "$PYTHON_BIN" "$TARGET_DIR/server/local_whisper_server.py" --install-deps || {
    echo "Auto Subtitles dependency setup did not finish. It will retry when Auto Subtitles is first used."
  }
  "$PYTHON_BIN" "$TARGET_DIR/server/local_whisper_server.py" --warmup || {
    echo "Auto Subtitles model cache did not finish. It will retry when Auto Subtitles is first used."
  }
  mkdir -p "$MEDIA_DEPS" "$MEDIA_DOWNLOADS"
  "$PYTHON_BIN" "$TARGET_DIR/server/social_media_downloader.py" --install-deps --output-dir "$MEDIA_DOWNLOADS" --deps-dir "$MEDIA_DEPS" || {
    echo "Download Media dependency setup did not finish. It will retry when Download Media is first used."
  }
  "$PYTHON_BIN" "$TARGET_DIR/server/bg_remove_helper.py" --install-deps || {
    echo "Auto BG Remover dependency setup did not finish. It will retry when Auto BG Remover is first used."
  }
  "$PYTHON_BIN" "$TARGET_DIR/server/bg_remove_helper.py" --warmup --model isnet-general-use || {
    echo "Auto BG Remover model cache did not finish. It will retry when Auto BG Remover is first used."
  }
else
  echo "Python 3 is still missing. Auto Subtitles will not work until Python 3 is installed."
fi

echo "Installed WF V3 CEP to:"
echo "$TARGET_DIR"
send_live_counter_event "$TARGET_DIR" "install" "installer"
echo
echo "Restart After Effects, then open:"
echo "Window > Extensions > WF V3"
read -r -p "Press Enter to close..."

