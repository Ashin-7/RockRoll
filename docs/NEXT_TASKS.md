# RockRoll 下一步任务

更新时间：2026-12-10
历史任务归档：`docs/archive/2026-12-pre-reset/NEXT_TASKS.md`

> 本文是当前唯一有效执行路线图。一次聚焦完成一个 Step 或子切片，完成后直接更新本表。

## 总体路线

```text
Step 0 基线与文档收口（已完成）
  -> Step 1 云端部署骨架 + 数据正规化 + 极简认证
    -> Step 2 补齐自建 API 并彻底移除 Supabase
      -> Step 3 产品闭环、界面瘦身与真实体验验收
```

## 当前阶段任务清单

### Step 0｜基线收口与文档对齐
- [x] 归档历史超长日志至 `docs/archive/2026-12-pre-reset/`
- [x] 更新 `PROJECT_STATUS.md`、`NEXT_TASKS.md`、`SESSION_HANDOFF.md`、`DECISIONS.md`、`PERMISSIONS.md`、`AGENTS.md`
- [x] 输出当前工作区未提交文件分类清单，等待用户确认是否先建立干净 Git 基线提交

### Step 1｜云端部署骨架 + 数据正规化 + 极简认证（代码侧已完成）
- [x] **1.1 容器与部署编排（代码侧已完成）**：已实现零新增依赖的 Fastify 静态前端托管（`ROCKROLL_WEB_DIR`），新增多阶段 `Dockerfile`、`.dockerignore`、`docker-compose.yml`（`postgres:17-alpine` + `rockroll` + `caddy`）、`Caddyfile`、`deploy/postgres-init/01-init-rockroll.sh`、`deploy/backup-db.sh` 与 `docs/DEPLOY.md`。（待用户审核提交推送并在香港 ECS 拉起容器及导入 Supabase 备份）
- [x] **1.2 正式列数据回填与检索索引**：新增增量迁移 `202612100001_catalog_normalization_and_runtime_access`，幂等回填 `cover_url`、`styles`、`artist_id`、`note` 到 `albums` / `archive_items`，重建无 `LATERAL JOIN` JSONB 解析的榜单视图，补齐曲风与全文搜索索引，并放开 Fastify 独占模式所需的 `rockroll_runtime` 业务表与会话权限。
- [x] **1.3 极简认证与账号 CLI**：
  - 已实现 `POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`（`HttpOnly; SameSite=Lax` Cookie Session + Node 内置 `crypto.scrypt` + 内存指数退避）。
  - 已实现服务端 CLI（`server/src/accounts-cli.ts` / `npm run server:accounts`）：创建受邀用户、设置/重置密码（自动吊销旧会话）、管理角色、列出账号、吊销会话；无公开注册与 SMTP。
  - 已通过单元与路由集成测试（401 / 403 / 429 退避 / 登录 / 跨刷新保持 / 登出失效 / 账号 CLI 全绿；真实 PostgreSQL 集成测试因本地未提供 `ROCKROLL_ALBUM_TEST_DATABASE_URL` 跳过）。

### Step 2｜补齐自建业务 API，彻底移除 Supabase（进行中）
- [ ] **2.1 唱片库与单事务导入 API（导入同步后端已完成）**：
  - [x] 服务端 Anontraveler 自动同步：`POST /api/admin/import/anontraveler`（单 URL 单事务幂等 upsert）、`POST /api/admin/import/anontraveler/sync-all`（全站公开专辑榜目录翻页限速分批同步，支持 `ranks` / `ranks_and_versions`）、`GET /api/admin/import/anontraveler/status`、`npm run server:sync-anontraveler` CLI 与可选低频定时同步（`ROCKROLL_ANONTRAVELER_SYNC_INTERVAL_HOURS`）。
  - [ ] 公开只读与全库搜索：榜单列表、榜单详情分页/曲风筛选、专辑详情、艺人列表/详情、全库关键字搜索（专辑/艺人/乐评）及管理员专辑/艺人/榜单维护写接口。
- [ ] **2.2 个人练琴与真实文件 API**：
  - `/api/songs`、`/api/practice`（owner 隔离，支持真实 `artist_id` / `album_id` 关联）。
  - `/api/files`（直接存储到容器挂载目录 + 数据库元信息，支持上传、下载、PDF/音频流式读取，owner 隔离）。
- [ ] **2.3 前端切源与清场**：
  - 全部前端 service 切到 `/api/*`。
  - 卸载 `@supabase/supabase-js`，删除 `src/lib/supabase.ts`、所有 `localStorage` Demo Mode 旁路、废弃的 `inbox` 页面与旧浏览器编排代码。
  - 验证：全仓零 `@supabase` / `VITE_SUPABASE_` 引用，前后端测试与构建全绿。

### Step 3｜产品闭环、界面瘦身与真实体验验收
- [ ] **3.1 信息架构整合**：合并 `#albums` 与 `#archive` 的重复展示，补齐 `#artists` 入口与全库搜索。
- [ ] **3.2 打通唱片库与练琴房**：专辑/艺人页一键加入练琴曲目；Songs / Practice 显示真实艺人名；Library 改为真实文件上传 + 浏览器 PDF 预览 / 音频播放 / GP 下载。
- [ ] **3.3 首页真实化 & Toolbox 隔离**：`Backstage` 接入真实聚合数据并删除 `backstage.mock.ts`；`toolbox` 移出主导航并改为 `React.lazy` 懒加载（前端主包 < 500 kB）。
- [ ] **3.4 端到端与两周真实使用验证**：桌面浏览器走通核心路径、API 列表/搜索响应 < 100 ms、开始两周真实 Dogfooding 验证。

## 下一轮最小读取清单

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/DECISIONS.md`
- `docs/PERMISSIONS.md`
- `server/` 与当前 Step 对应前端目录
