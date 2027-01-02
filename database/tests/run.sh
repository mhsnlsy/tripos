#!/usr/bin/env bash
# Applies all migrations to a throwaway local database and runs the assertions.
# Needs PostgreSQL 15+ with PostGIS. PSQL can be overridden, e.g. PSQL="psql -U postgres".
set -euo pipefail
PSQL=${PSQL:-psql}
DB=tripos_test_$$
dir=$(cd "$(dirname "$0")" && pwd)
$PSQL -d postgres -qc "create database $DB"
trap '$PSQL -d postgres -qc "drop database $DB"' EXIT
cat "$dir/00_supabase_stub.sql" "$dir"/../migrations/*.sql "$dir/10_assertions.sql" "$dir/20_shared_maps.sql" | $PSQL -v ON_ERROR_STOP=1 -q -d "$DB"
