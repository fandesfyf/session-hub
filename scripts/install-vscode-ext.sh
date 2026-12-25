#!/usr/bin/env bash
set -euo pipefail

# Build (optional), clean old session-hub daemons, and install the VSIX.
# Usage:
#   bash scripts/install-vscode-ext.sh [--no-build] [--profile <name>] [--cli <cmd>]

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROFILE="${SESSION_HUB_IDE_PROFILE:-ccc}"
CLI_CMD="${SESSION_HUB_IDE_CLI:-cursor}"
DO_BUILD=1

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-build)
      DO_BUILD=0
      shift
      ;;
    --profile)
      PROFILE="${2:?missing value for --profile}"
      shift 2
      ;;
    --cli)
      CLI_CMD="${2:?missing value for --cli}"
      shift 2
      ;;
    -h|--help)
      sed -n '3,6p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/session-hub"
EXT_VERSION="$(node -e "console.log(require('$REPO_ROOT/packages/vscode-ext/package.json').version)")"
VSIX="$REPO_ROOT/packages/vscode-ext/session-hub-${EXT_VERSION}.vsix"

if [[ "$DO_BUILD" -eq 1 ]]; then
  echo "[install] Building workspace and packaging VSIX..."
  pnpm --dir "$REPO_ROOT" build
  pnpm --dir "$REPO_ROOT/packages/vscode-ext" package
fi

if [[ ! -f "$VSIX" ]]; then
  echo "[install] VSIX not found: $VSIX" >&2
  exit 1
fi

echo "[install] Stopping old session-hub daemon processes..."
mapfile -t PIDS < <(pgrep -f "session-hub/packages/cli/dist/index.js serve" || true)
if [[ ${#PIDS[@]} -gt 0 ]]; then
  echo "[install] Found daemon PIDs: ${PIDS[*]}"
  kill -TERM "${PIDS[@]}" 2>/dev/null || true
  for _ in $(seq 1 10); do
    alive=0
    for pid in "${PIDS[@]}"; do
      if kill -0 "$pid" 2>/dev/null; then
        alive=1
        break
      fi
    done
    [[ "$alive" -eq 0 ]] && break
    sleep 0.3
  done
  for pid in "${PIDS[@]}"; do
    if kill -0 "$pid" 2>/dev/null; then
      echo "[install] Force killing stuck daemon PID $pid"
      kill -KILL "$pid" 2>/dev/null || true
    fi
  done
else
  echo "[install] No running session-hub daemons found."
fi

rm -f "$DATA_DIR/daemon.endpoint.json" "$DATA_DIR/daemon.spawn.lock"

echo "[install] Installing $VSIX via '$CLI_CMD --profile $PROFILE'..."
"$CLI_CMD" --profile "$PROFILE" --install-extension "$VSIX" --force

echo "[install] Done. Reload your $CLI_CMD window so the new daemon starts cleanly."
