#!/bin/bash
# Run blade walker on your own computer:  ./dev.sh   then open http://localhost:8000
# Everything local stays in .local/ and a separate database, bladewalker_dev.
set -euo pipefail
cd "$(dirname "$0")"
for d in /opt/homebrew/opt/postgresql*/bin /opt/homebrew/bin /usr/local/opt/postgresql*/bin /Applications/Postgres.app/Contents/Versions/latest/bin; do [ -x "$d/psql" ] && PATH="$PATH:$d"; done
command -v psql >/dev/null || { echo "Postgres isn't installed. Run:  brew install postgresql@17 && brew services start postgresql@17"; echo "Then run ./dev.sh again."; exit 1; }
psql -d postgres -qtAc 'select 1' >/dev/null 2>&1 || { echo "Postgres is installed but not answering. Error:"; psql -d postgres -c 'select 1' || true; echo "If it isn't running, open Postgres.app and click Start, or for Homebrew: brew services start NAME."; exit 1; }
psql -d postgres -tAc "select 1 from pg_database where datname='bladewalker_dev'" | grep -q 1 || createdb bladewalker_dev
if ! .venv/bin/python -c 'import flask, psycopg2' 2>/dev/null; then
  echo "Installing two Python packages (first run only)..."
  python3 -c 'import sys; sys.exit(sys.version_info < (3, 9))' || { echo "This needs Python 3.9 or newer. You have: $(python3 --version)"; exit 1; }
  python3 -m venv --clear .venv
  .venv/bin/python -m pip install -q --disable-pip-version-check 'flask>=3,<4' psycopg2-binary
fi
exec .venv/bin/python app/dev.py
