#!/usr/bin/env bash
# Create github.com/fandesfyf/session-hub and wire git remote.
# Auth: gh login, or token file (default ~/.github.key):
#   gh auth login --with-token < ~/.github.key

set -euo pipefail

export PATH="${HOME}/.local/bin:${PATH}"

REPO_OWNER="${GITHUB_OWNER:-fandesfyf}"
REPO_NAME="${GITHUB_REPO_NAME:-session-hub}"
VISIBILITY="${GITHUB_VISIBILITY:-public}" # public | private
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

cd "$ROOT"

if ! command -v gh >/dev/null 2>&1; then
  echo "gh not found. Install to ~/.local/bin or PATH." >&2
  exit 1
fi

TOKEN_FILE="${GITHUB_TOKEN_FILE:-${HOME}/.github.key}"
if ! gh auth status -h github.com >/dev/null 2>&1; then
  if [[ -f "$TOKEN_FILE" ]]; then
    gh auth login --with-token < "$TOKEN_FILE"
  else
    echo "Not logged in to GitHub CLI and no token at $TOKEN_FILE" >&2
    echo "  gh auth login -h github.com -p ssh -w" >&2
    exit 1
  fi
fi

if git remote get-url origin >/dev/null 2>&1; then
  echo "origin already set: $(git remote get-url origin)"
  echo "Refusing to create a second GitHub repo for this project."
  exit 1
fi

DESC="Local cross-CLI AI session hub (MCP + CLI + VS Code). Offline, unlimited history search."

if gh repo view "${REPO_OWNER}/${REPO_NAME}" >/dev/null 2>&1; then
  echo "Repository ${REPO_OWNER}/${REPO_NAME} already exists on GitHub."
else
  echo "Creating ${REPO_OWNER}/${REPO_NAME} (${VISIBILITY})..."
  if [[ "$VISIBILITY" == "private" ]]; then
    gh repo create "${REPO_OWNER}/${REPO_NAME}" --private --description "$DESC"
  else
    gh repo create "${REPO_OWNER}/${REPO_NAME}" --public --description "$DESC"
  fi
fi

REMOTE_SSH="git@github.com:${REPO_OWNER}/${REPO_NAME}.git"
git remote add origin "$REMOTE_SSH"
echo "Added remote origin -> $REMOTE_SSH"
echo "Web: https://github.com/${REPO_OWNER}/${REPO_NAME}"

if git rev-parse --verify HEAD >/dev/null 2>&1; then
  echo "Local commits found; you can push with: git push -u origin main"
else
  echo "No commits yet. After initial commit: git push -u origin main"
fi