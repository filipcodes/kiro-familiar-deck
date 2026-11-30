#!/usr/bin/env bash
# Usage: validate-plugin.sh <plugin-dir>. Exits with the exit code of streamdeck validate.
set -uo pipefail
if [ "$#" -ne 1 ]; then
  echo "usage: validate-plugin.sh <plugin-dir>" >&2
  exit 2
fi
exec streamdeck validate --no-update-check "$1"
