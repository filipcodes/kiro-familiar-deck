#!/usr/bin/env bash
# Usage: install-capture-hook.sh <workspace> [--force]. Exit 0 installed, 2 refused (inside the Repo or file exists), 1 error.
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
repo_root="$(cd -- "${script_dir}/../../../.." && pwd -P)"

if ! command -v node >/dev/null 2>&1; then
  echo "install-capture-hook: node is not on PATH; the installed hook runs node from PATH too" >&2
  exit 1
fi

exec node "${repo_root}/tools/kiro/install-capture-hook.ts" "$@"
