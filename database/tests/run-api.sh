#!/usr/bin/env bash
# Creates a throwaway database, applies the migrations and runs the API integration tests against it.
# Needs PostgreSQL 15+ with PostGIS and a superuser. PSQL and PGURL_BASE can be overridden.
set -euo pipefail
PSQL=${PSQL:-psql}
PGURL_BASE=${PGURL_BASE:-postgresql://postgres:postgres@127.0.0.1:5432}
DB=tripos_api_test_$$
root=$(cd "$(dirname "$0")/../.." && pwd)
$PSQL "$PGURL_BASE/postgres" -qc "create database $DB"
trap '$PSQL "$PGURL_BASE/postgres" -qc "drop database $DB"' EXIT
cat "$root/database/tests/00_supabase_stub.sql" "$root"/database/migrations/*.sql | $PSQL "$PGURL_BASE/$DB" -v ON_ERROR_STOP=1 -q
cd "$root/apps/api" && TEST_DATABASE_URL="$PGURL_BASE/$DB" npx vitest run
