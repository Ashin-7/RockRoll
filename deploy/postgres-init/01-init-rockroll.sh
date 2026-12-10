#!/usr/bin/env bash
set -euo pipefail

# 首次初始化 PostgreSQL 17 数据目录时自动创建非特权迁移角色与运行角色，兼容现有全部 migration。
DB_NAME="${POSTGRES_DB:-rockroll_app}"
MIGRATOR_PW="${ROCKROLL_MIGRATOR_PASSWORD:?ROCKROLL_MIGRATOR_PASSWORD is required}"
RUNTIME_PW="${ROCKROLL_RUNTIME_PASSWORD:?ROCKROLL_RUNTIME_PASSWORD is required}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$DB_NAME" \
  -v db_name="$DB_NAME" \
  -v migrator_pw="$MIGRATOR_PW" \
  -v runtime_pw="$RUNTIME_PW" <<'SQL'
SELECT format('CREATE ROLE rockroll_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD %L', :'migrator_pw')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rockroll_migrator')
\gexec

SELECT format('CREATE ROLE rockroll_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD %L', :'runtime_pw')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rockroll_runtime')
\gexec

SELECT format('ALTER DATABASE %I OWNER TO rockroll_migrator', :'db_name')
\gexec

ALTER SCHEMA public OWNER TO rockroll_migrator;
GRANT CONNECT ON DATABASE :"db_name" TO rockroll_migrator, rockroll_runtime;
SQL
