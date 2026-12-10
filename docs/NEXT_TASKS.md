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

### Step 2｜补齐自建业务 API，彻底移除 Supabase（后端全部完成，待 Step 2.3 前端切源）
- [x] **2.1 唱片库与单事务导入 API（已验收）**：
  - [x] 服务端 Anontraveler 自动同步：`POST /api/admin/import/anontraveler`、`POST /api/admin/import/anontraveler/sync-all`、`GET /api/admin/import/anontraveler/status`、`npm run server:sync-anontraveler` CLI 与每周定时增量同步。
  - [x] 公开只读与全库搜索：`GET /api/search`（中英子串全库检索）、`GET /api/albums/collections`（单次聚合 `albumCount`，ECS 实测 33ms）、`GET /api/albums/:id`（封面/曲风/多榜单排名与乐评聚合）、`GET /api/artists`（搜索/分页/单次聚合 `albumCount`）、`GET /api/artists/:artistId`（关联公开专辑），以及 12 条 `requireAdmin` 公开目录维护写 API。
- [x] **2.2 个人练琴与真实文件 API（已验收）**：
  - [x] `/api/songs`、`/api/practice`、`/api/practice/summary`（严格 owner 隔离、支持真实 `artist_id` / `album_id` 关联与专辑自动继承可见主艺人）。
  - [x] `/api/files`（50 MiB 零依赖二进制上传、容器本地文件卷防穿越落盘、浏览器流式内联预览 + HTTP `Range 206` 音频拖放 + `?download=1` 下载、元信息更新不破坏关联、幂等 `/links`、失败孤儿清理与严格 owner 隔离）。
- [ ] **2.3 前端切源与清场**：
  - 全部前端 service 切到 `/api/*`。
  - 卸载 `@supabase/supabase-js`，删除 `src/lib/supabase.ts`、所有 `localStorage` Demo Mode 旁路、废弃的 `inbox` 页面与旧浏览器编排代码。
  - 验证：全仓零 `@supabase` / `VITE_SUPABASE_` 引用，前后端测试与构建全绿。

### Step 3｜产品闭环、界面重构与真实体验验收（视觉基线已拍板：决策 11）
- [ ] **3.1 双主题视觉体系与信息架构收口**：落地「纸质独立唱片志浅色默认 + 顶栏一键切换深炭黑胶暗色」语义化 CSS Token，移除割裂旧令牌与大 Hero/荧光黄装饰；顶栏收口为 `榜单` / `艺人` /（登录后）`练琴房` + 全局搜索框 `⌘K` + 主题切换，合并 `#albums` 与 `#archive`。
- [ ] **3.2 核心唱片志浏览与练琴打通**：左侧 505 榜单可筛选目录边栏取代下拉框；榜单详情支持「封面网格 / 乐评清单」双视图；专辑详情聚合入选多榜单排名与乐评，并支持一键 `+ 加入练琴曲目`；练琴房整合曲目、练琴记录与真实文件预览/播放。
- [ ] **3.3 首页真实化 & Toolbox 隔离**：默认入口直达真实唱片志/榜单视图，删除 `backstage.mock.ts`；`toolbox` 移出主导航并改为 `React.lazy` 懒加载（前端主包 < 500 kB）。
- [ ] **3.4 端到端与两周真实使用验证**：桌面浏览器走通核心路径、API 列表/搜索响应 < 100 ms、发布至香港 ECS 开始两周真实 Dogfooding 验证。

## 下一轮最小读取清单

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/DECISIONS.md`
- `docs/PERMISSIONS.md`
- `server/` 与当前 Step 对应前端目录
