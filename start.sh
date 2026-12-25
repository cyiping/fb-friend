#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if [ ! -x ".venv/bin/python" ]; then
  echo "[Bootstrap] First run detected. Creating virtual environment (.venv)..."
  if ! command -v python3 >/dev/null 2>&1; then
    echo "[Error] python3 not found. Please install Python 3.9+ first."
    exit 1
  fi
  python3 -m venv .venv
  echo "[Bootstrap] Installing dependencies (requirements.txt)..."
  .venv/bin/pip install -r requirements.txt
  echo "[Bootstrap] Setup complete!"
  echo ""
fi

.venv/bin/python run.py
