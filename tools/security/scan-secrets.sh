#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

echo "[secrets-scan] scanning tracked files for high-confidence secrets..."

PATTERN='sk_(live|test)_[A-Za-z0-9]{10,}|whsec_[A-Za-z0-9]{8,}|SG\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY'

if git grep -nE "$PATTERN" -- ':!*.example' >/tmp/secrets-scan-results.txt; then
  echo "[secrets-scan] FAILED: possible secret(s) detected:"
  cat /tmp/secrets-scan-results.txt
  exit 1
fi

echo "[secrets-scan] OK"
