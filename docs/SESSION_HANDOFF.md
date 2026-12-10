# RockRoll 会话交接

更新时间：2026-12-10

## 本轮完成内容

1. **Step 1.2 正式列数据回填、检索索引与 Fastify 独占 runtime 权限**
   - 新增增量迁移 `202612100001_catalog_normalization_and_runtime_access`（含可复用 `CATALOG_NORMALIZATION_BACKFILL_SQL`）：幂等回填 `albums.artist_id` / `cover_url` / `styles` 与 `archive_items.note`，重建无 `LATERAL JOIN` 的榜单视图，补齐曲风 GIN 与全文搜索索引，关闭 13 张正式业务表 RLS 并开放 `rockroll_runtime` 业务读写与会话权限。
2. **Step 1.3 极简 HttpOnly Cookie + `crypto.scrypt` 认证与服务端账号 CLI**
   - 实现 `POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`（`HttpOnly; SameSite=Lax` Cookie + `crypto.scrypt` + 内存指数退避）与 `npm run server:accounts` CLI（`list` / `create` / `set-password` / `set-role` / `revoke-sessions`），不含公开注册与 SMTP。
3. **Step 2.1（子切片）Anontraveler 全站榜单自动同步引擎**
   - 实现 [anontraveler-client.ts](file:///e:/Code/RcokRoll/server/src/anontraveler-client.ts)：实测修正目录接口为 `POST /api/rank/ranks/all/0`（`application/x-www-form-urlencoded` `page=1..N`），自动过滤专辑榜（`type.index === 2`，当前 80 个），兼容 `/rank/version/:id` 与 `/rank/rank/:id`（含 0/1-based `rank_order` 归一化、外链 `cover_url` 保留与曲风去重）。
   - 实现 [anontraveler-sync.ts](file:///e:/Code/RcokRoll/server/src/anontraveler-sync.ts)：单榜单单事务幂等 upsert（`artists` → `albums` 正式列 → `archive_collections` → `archive_items` → `external_sources`，兼容复合外键与历史数据复用），以及全站限速分批同步、并发锁与状态统计。
   - 接入管理员 API（`POST /api/admin/import/anontraveler`、`POST /api/admin/import/anontraveler/sync-all`、`GET /api/admin/import/anontraveler/status`）、可选低频进程内定时同步（`ROCKROLL_ANONTRAVELER_SYNC_INTERVAL_HOURS`）与服务端 CLI（`npm run server:sync-anontraveler`）。

## 修改文件列表

- 迁移与数据库：`server/src/migrations/catalog-normalization-and-runtime-access.ts`、`server/src/migrations/index.ts`、`server/src/database.ts`
- 认证与账号 CLI：`server/src/password.ts`、`server/src/login-throttle.ts`、`server/src/auth.ts`、`server/src/accounts.ts`、`server/src/accounts-cli.ts`
- Anontraveler 自动同步：`server/src/anontraveler-client.ts`、`server/src/anontraveler-sync.ts`、`server/src/sync-anontraveler-cli.ts`
- 服务端入口与配置：`server/src/config.ts`、`server/src/app.ts`、`server/src/index.ts`、`package.json`、`.env.example`
- 测试：`server/test/auth.test.ts`、`server/test/accounts.test.ts`、`server/test/anontraveler-sync.test.ts`、`server/test/app.test.ts`、`server/test/config.test.ts`、`server/test/database.test.ts`、`server/test/migrations.test.ts`、`server/test/public-albums.postgres.test.ts`
- 文档：`docs/PERMISSIONS.md`、`docs/PROJECT_STATUS.md`、`docs/NEXT_TASKS.md`、`docs/SESSION_HANDOFF.md`

## 验证命令和结果

在 Node `v20.20.2` 下执行：
- `npm run server:test`：10 个测试文件、88 个测试通过（1 个真实 PostgreSQL 测试因未配置 `ROCKROLL_ALBUM_TEST_DATABASE_URL` 跳过）。
- `npm run server:build`：TypeScript 编译通过。
- `node server/dist/accounts-cli.js --help` & `node server/dist/sync-anontraveler-cli.js --help`：正常输出帮助。

## 未完成事项

- 当前所有改动均保留未提交，待用户审核后提交。
- 下一开发切片：继续 Step 2.1 剩余接口（全库关键字搜索 + 管理员专辑/艺人/榜单维护 CRUD）与 Step 2.2（`/api/songs`、`/api/practice`、`/api/files`）。

## 下一轮推荐提示词

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- server/

继续 docs/NEXT_TASKS.md 中的 Step 2.1 剩余部分（公开全库搜索 + 管理员专辑/艺人/榜单 CRUD）与 Step 2.2（个人练琴与真实文件 API）。
不要扫描整个仓库。
不要运行 npm install。
不要做架构重构。
不要执行未授权的 Git 提交或推送。
完成后中文总结。
```
