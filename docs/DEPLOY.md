# RockRoll 云端部署与数据库迁移指南（Docker Compose + PostgreSQL 17）

适用于单台 Linux VPS（2C2G + 40 GiB SSD + 2 GiB Swap，如阿里云中国香港 ECS）。
部署采用**前后端同源单服务**架构：`Caddy` 反向代理 -> `Fastify`（托管前端 `dist/` 与 `/api/*`）-> `PostgreSQL 17` + 宿主机文件卷。

## 1. 拉取代码并生成服务器 `.env`

在服务器 `/opt/rockroll` 执行（密码现场随机生成，**禁止写入仓库或聊天记录**）：

```bash
cd /opt/rockroll
git clone <你的GitHub仓库地址> .
# 若目录已克隆过，改为：git pull --ff-only

cat > .env <<EOF
POSTGRES_DB=rockroll_app
POSTGRES_USER=postgres
POSTGRES_PASSWORD=$(openssl rand -hex 20)
ROCKROLL_MIGRATOR_PASSWORD=$(openssl rand -hex 20)
ROCKROLL_RUNTIME_PASSWORD=$(openssl rand -hex 20)
ROCKROLL_SITE_ADDRESS=:80
ROCKROLL_COOKIE_SECURE=auto
ROCKROLL_SESSION_TTL_DAYS=30
# 可选：每周自动温和增量同步 Anontraveler 公开专辑榜（0 为关闭，168 为每周一次）
ROCKROLL_ANONTRAVELER_SYNC_INTERVAL_HOURS=168
ROCKROLL_ANONTRAVELER_SYNC_SCOPE=ranks_and_versions
ROCKROLL_ANONTRAVELER_SYNC_DELAY_MS=400
EOF
chmod 600 .env
```

> 绑定域名后，只需把 `.env` 中的 `ROCKROLL_SITE_ADDRESS=:80` 改为 `ROCKROLL_SITE_ADDRESS=你的域名` 并执行 `docker compose up -d caddy`，Caddy 会自动签发和续期免费 HTTPS 证书。

## 2. 启动容器并执行数据库 Schema Migration

```bash
chmod +x deploy/backup-db.sh deploy/postgres-init/01-init-rockroll.sh
docker compose up -d --build

# 执行全部增量 schema migration（建表、索引、视图、runtime 权限）
docker compose exec app node server/dist/migrate.js

# 验证健康检查
curl -fsS http://127.0.0.1/health
curl -fsS http://127.0.0.1/health/database
```

## 3. 从 Supabase PG 17 备份导入历史数据（一次性）

### 3.1 上传备份并还原到临时快照库 `rockroll_migration`

1. 通过阿里云 Workbench「文件管理」将本机下载的 Supabase 备份文件上传到 `/opt/rockroll/data/import/`（`data/` 已在 `.gitignore` 中忽略）。
2. 创建临时快照库并还原：

```bash
mkdir -p /opt/rockroll/data/import
docker compose exec postgres psql -U postgres -c "DROP DATABASE IF EXISTS rockroll_migration;"
docker compose exec postgres psql -U postgres -c "CREATE DATABASE rockroll_migration;"

# 若是 .backup（pg_dump custom format）：
docker compose exec -T postgres pg_restore -U postgres -d rockroll_migration --no-owner --no-privileges < /opt/rockroll/data/import/你的备份文件.backup

# 若是 .sql.gz：
# gunzip -c /opt/rockroll/data/import/你的备份文件.sql.gz | docker compose exec -T postgres psql -U postgres -d rockroll_migration
```

### 3.2 建立只读导出视图与临时只读角色，并统计源库表行数

```bash
READER_PW=$(openssl rand -hex 20)

# 创建临时只读角色 rockroll_snapshot_reader（无写权限、非 superuser、无 BYPASSRLS）
docker compose exec -T postgres psql -U postgres -d rockroll_migration -v reader_pw="$READER_PW" <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rockroll_snapshot_reader') THEN
    CREATE ROLE rockroll_snapshot_reader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END $$;
SELECT format('ALTER ROLE rockroll_snapshot_reader PASSWORD %L', :'reader_pw') \gexec
REVOKE ALL ON DATABASE rockroll_migration FROM PUBLIC;
GRANT CONNECT ON DATABASE rockroll_migration TO rockroll_snapshot_reader;
SQL

# 建立白名单视图（按 postgres owner 适配容器环境）并仅向只读角色授予 SELECT
sed 's/rockroll_admin/postgres/g' server/src/data-import/source-export.sql \
  | docker compose exec -T postgres psql -U postgres -d rockroll_migration

docker compose exec -T postgres psql -U postgres -d rockroll_migration <<'SQL'
GRANT USAGE ON SCHEMA rockroll_export TO rockroll_snapshot_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA rockroll_export TO rockroll_snapshot_reader;
SQL

# 读取实际 18 个关系行数，自动生成校验清单 JSON
EXPECTED_COUNTS=$(docker compose exec -T postgres psql -U postgres -d rockroll_migration -tAc "
SELECT json_build_object(
  'auth.users', (SELECT count(*) FROM rockroll_export.identities),
  'public.profiles', (SELECT count(*) FROM rockroll_export.profiles),
  'public.artists', (SELECT count(*) FROM rockroll_export.artists),
  'public.genres', (SELECT count(*) FROM rockroll_export.genres),
  'public.albums', (SELECT count(*) FROM rockroll_export.albums),
  'public.songs', (SELECT count(*) FROM rockroll_export.songs),
  'public.song_artists', (SELECT count(*) FROM rockroll_export.song_artists),
  'public.song_genres', (SELECT count(*) FROM rockroll_export.song_genres),
  'public.practice_sessions', (SELECT count(*) FROM rockroll_export.practice_sessions),
  'public.media_assets', (SELECT count(*) FROM rockroll_export.media_assets),
  'public.media_links', (SELECT count(*) FROM rockroll_export.media_links),
  'public.archive_collections', (SELECT count(*) FROM rockroll_export.archive_collections),
  'public.archive_items', (SELECT count(*) FROM rockroll_export.archive_items),
  'public.external_sources', (SELECT count(*) FROM rockroll_export.external_sources),
  'public.import_jobs', (SELECT count(*) FROM rockroll_export.import_jobs),
  'public.import_candidates', (SELECT count(*) FROM rockroll_export.import_candidates),
  'public.import_drafts', (SELECT count(*) FROM rockroll_export.import_drafts),
  'public.import_review_items', (SELECT count(*) FROM rockroll_export.import_review_items)
)::text;
")
echo "$EXPECTED_COUNTS"
```

### 3.3 执行校验导入 + 正式列回填

```bash
# 1) 单事务全量校验导入到 rockroll_app
docker compose exec \
  -e ROCKROLL_SOURCE_DATABASE_URL="postgresql://rockroll_snapshot_reader:${READER_PW}@postgres:5432/rockroll_migration" \
  -e ROCKROLL_SOURCE_DATABASE_NAME="rockroll_migration" \
  -e ROCKROLL_SOURCE_EXPECTED_COUNTS="$EXPECTED_COUNTS" \
  app node server/dist/import-data.js

# 2) 幂等回填历史数据的 cover_url / styles / artist_id / archive_items.note 到正式列
docker compose exec app node server/dist/backfill-catalog.js

# 3) 校验导入无误后，清理临时快照库、只读角色与原始备份文件
docker compose exec postgres psql -U postgres -c "DROP DATABASE rockroll_migration;"
docker compose exec postgres psql -U postgres -c "DROP ROLE rockroll_snapshot_reader;"
rm -rf /opt/rockroll/data/import/*
```

## 4. 为迁移账号设置密码 & 补同步 Anontraveler 全站榜单

```bash
# 查看已导入的账号列表
docker compose exec app node server/dist/accounts-cli.js list

# 为站长及受邀账号设置登录密码（通过 stdin 避免明文留痕）
read -rsp "输入站长密码: " ADMIN_PW && echo
printf '%s\n' "$ADMIN_PW" | docker compose exec -T app node server/dist/accounts-cli.js set-password --email <你的站长邮箱> --password-stdin
unset ADMIN_PW

# 一次性补全同步 Anontraveler 全站公开专辑榜及已发布专题版本（含经典摇滚年代篇等）
docker compose exec app node server/dist/sync-anontraveler-cli.js --all --scope ranks_and_versions --delay-ms 400
```

## 5. 每日自动备份与试用期迁移

添加每日凌晨 03:30 自动 `pg_dump` 压缩备份（保留 14 天）：

```bash
(crontab -l 2>/dev/null; echo "30 3 * * * /opt/rockroll/deploy/backup-db.sh >> /opt/rockroll/data/backups/cron.log 2>&1") | crontab -
```

更换服务器时，只需打包 `/opt/rockroll/data/backups/` 最新 `.sql.gz`、`/opt/rockroll/data/files/` 与 `.env`，在新机 `docker compose up -d --build` 后还原即可，零代码改动。
