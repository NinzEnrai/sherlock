#!/usr/bin/env bash
# Provision the pinned Sherlock engine and rebuild the site pack.
# Run from anywhere: bash scripts/provision-engine.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENGINE_DIR="${SHERLOCK_ENGINE_DIR:-/root/OSINT/sherlock-engine}"
VENV="$ENGINE_DIR/venv"
VERSION="${SHERLOCK_VERSION:-0.16.2}"

if [ ! -d "$VENV" ]; then
  python3 -m venv --system-site-packages "$VENV"
fi

# The system Python already carries requests, pandas, openpyxl, and certifi in
# this deployment. Install Sherlock and its small missing runtime deps without
# dragging in a second pandas/numpy stack; verify with --version and a smoke run.
"$VENV/bin/python" -m pip install --no-cache-dir --no-deps "sherlock-project==$VERSION"
"$VENV/bin/python" -m pip install --no-cache-dir --no-deps \
  'requests-futures>=1.0.0' 'colorama>=0.4.1' 'PySocks>=1.7.0' 'stem>=1.8.0' 'tomli>=2.2.1'

"$VENV/bin/sherlock" --version
"$VENV/bin/python" "$HERE/scripts/build_site_pack.py"

echo "Provisioned: $VENV/bin/sherlock"
