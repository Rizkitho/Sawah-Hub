#!/bin/bash
# Creates a fresh local test database "t" with a Supabase stand-in and every migration applied in order.
# Usage (as root, with a local Postgres 16 running): bash supabase/tests/setup_db.sh
set -e
D=$(cd "$(dirname "$0")/../.." && pwd)
su postgres -c "dropdb --if-exists t && createdb t"
cp "$D"/supabase/tests/mock_supabase.sql /tmp/_mock.sql; chmod 644 /tmp/_mock.sql
su postgres -c "psql -q -v ON_ERROR_STOP=1 -d t -f /tmp/_mock.sql" >/dev/null
for f in "$D"/supabase/migrations/*.sql; do
  cp "$f" /tmp/_mig.sql; chmod 644 /tmp/_mig.sql
  su postgres -c "psql -q -v ON_ERROR_STOP=1 -d t -f /tmp/_mig.sql" >/dev/null || { echo "FAILED: $(basename "$f")"; exit 1; }
  echo "applied $(basename "$f")"
done
