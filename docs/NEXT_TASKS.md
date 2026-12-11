# RockRoll 下一步任务

更新时间：2026-12-11
历史任务归档：`docs/archive/2026-12-pre-reset/NEXT_TASKS.md`

> 本文是当前唯一有效执行路线图。一次聚焦完成一个 Step 或子切片，完成后直接更新本表。

## 总体路线

```text
Step 0 基线与文档收口（已完成）
  -> Step 1 云端部署骨架 + 数据正规化 + 极简认证（已完成并上线）
    -> Step 2 补齐自建 API 并彻底移除 Supabase（已完成）
      -> Step 3 产品闭环、界面重构与真实体验验收（代码已完成，待 3.4 上线验收）
```

## 当前阶段任务清单

### Step 0｜基线收口与文档对齐
- [x] 归档历史超长日志至 `docs/archive/2026-12-pre-reset/`
- [x] 更新 `PROJECT_STATUS.md`、`NEXT_TASKS.md`、`SESSION_HANDOFF.md`、`DECISIONS.md`、`PERMISSIONS.md`、`AGENTS.md`

### Step 1｜云端部署骨架 + 数据正规化 + 极简认证（全部完成并上线）
- [x] **1.1 容器与部署编排**：Fastify 同源静态托管 + Docker Compose（PG 17 + Fastify + Caddy）+ 每日 `03:30` 自动备份上线香港 ECS `47.86.226.151`。
- [x] **1.2 正式列数据回填与检索索引**：6 条增量迁移全部落地并通过幂等复验，无 `LATERAL JOIN` 榜单视图 + 曲风 GIN / 检索索引生效。
- [x] **1.3 极简认证与账号 CLI**：`HttpOnly; SameSite=Lax` Cookie Session + `crypto.scrypt` + 登录退避 + `accounts-cli` 上线，站长账号设密完成。

### Step 2｜补齐自建业务 API，彻底移除 Supabase（全部完成）
- [x] **2.1 唱片库与单事务导入 API**：Anontraveler 全站自动同步（线上已入库 505 榜 / 15,862 专辑 / 11,640 艺人）+ 公开全库搜索/详情聚合 + 12 条管理员目录写 API。
- [x] **2.2 个人练琴与真实文件 API**：`/api/songs`、`/api/practice`、`/api/practice/summary`、`/api/files`（50 MiB 二进制上传、`Range 206` 流式播放与严格 owner 隔离）。
- [x] **2.3 前端切源与清场**：全部前端 service 切到自建 `/api/*`，卸载 `@supabase/supabase-js`，删除 `src/lib/supabase.ts`、Demo Mode 与废弃 `inbox`/`archive`/`backstage`，全仓零 `@supabase` / `VITE_SUPABASE_` 引用。

### Step 3｜产品闭环、界面重构与真实体验验收
- [x] **3.1 双主题视觉体系与信息架构收口**：落地「纸质独立唱片志浅色默认 + 顶栏一键切换深炭黑胶暗色」语义令牌，顶栏收口为 `榜单` / `艺人` /（登录后）`练琴房` + `Ctrl K` 全局搜索 + 主题切换，合并 `#albums` 与 `#archive`。
- [x] **3.2 核心唱片志浏览与练琴打通**：左侧 505 榜单可筛选目录边栏；榜单支持「封面网格 / 乐评清单」双视图；专辑详情聚合多榜单排名与乐评并支持一键 `+ 加入练琴曲目`；练琴房整合曲目、练琴记录与真实文件预览/播放。
- [x] **3.3 首页真实化 & Toolbox 隔离**：默认入口直达真实榜单视图；`toolbox` 移出主导航并改为 `React.lazy` 懒加载（前端主包 `295.12 kB < 500 kB`）。
- [ ] **3.4 线上发布与真实体验验收（下一步）**：
  - 用户确认后提交推送 Step 2.3 + Step 3 前端改动，并在香港 ECS `47.86.226.151` 执行 `docker compose build app && docker compose up -d app` 滚动更新。
  - 桌面浏览器实测浅/深双主题页面截图与完整用户流：505 榜单切换、全库搜索、专辑多榜单乐评、站长登录、加入练琴曲目、记录练琴、上传与预览/播放真实曲谱/音频文件。
  - 如实机视觉有细节打磨项（间距、字体、封面缺图或练琴房排版），按单次小步微调收口，随后开启两周真实 Dogfooding。

### Batch 5｜站长策展工作台

- [x] 完成公开榜单维护与 AI 提示词 / JSON 导入，Node 20 后端构建、前端类型检查和 137 项相关测试已通过。

### Batch 6｜AI 自由推荐

- [x] 双模式提示词、库外专辑发布、旧请求兼容及定向回归测试已完成。
- [ ] Reviewer 合并验收 Batch 5 与 Batch 6。运行完整测试和 Vite 构建，在测试 PostgreSQL 检查同名艺人复用、新建计数和事务回滚，用桌面及窄屏浏览器走一遍两种策展模式。

### Batch 7｜站长榜单排序

- [x] **7.1 后端**：完成排序迁移、公开目录字段与站长接口。后端构建和定向回归已通过，专用 PostgreSQL 集成用例待验证。
- [x] **7.2 前端**：站长双栏排序工作台接入公开目录与批量排序 API，保存后刷新目录。类型、进程内打包和 54 项相关用例已通过。
- [ ] **Batch 7 联合验收**：在桌面浅色、桌面深色与窄屏测试拖拽、505 榜单检索与保存后的首页默认项。在专用 PostgreSQL 测试库补验 7.1 集成用例。

### Batch 8｜公开专辑封面缓存

- [x] 完成同源磁盘缓存、三处公开封面接入、骨架和黑胶占位，以及预热 CLI。本地构建、类型检查及定向回归通过。
- [ ] 随 Step 3.4 经用户确认发布后，在 ECS 对同一公开封面核对 `MISS`、`HIT` 和 `304`，记录缓存命中耗时及 `data/files/covers` 的增长，验收双主题与减少动态效果。
- [ ] 在 ECS 先运行 `docker compose exec app node server/dist/warm-covers-cli.js --limit 50 --concurrency 4 --delay-ms 100`。确认 `hit`、`cached`、`failed` 与卷用量后，再决定全量预热。

### Batch 9｜站长专辑快捷编辑

- [x] 专辑详情接入站长编辑、封面候选搜索与实时预览。保存后刷新详情和同源封面版本。沙箱外单测与 `npm run build` 均通过。

### Batch 10｜艺人详情站长编辑 + 榜单缺封面体检/批量补封面

- [x] 艺人详情页接入站长编辑弹窗（复用 `PATCH /api/admin/artists/:id`）；榜单页接入缺封面体检与分批（每批最多 40 条）搜封面/批量保存（复用 `lookup-covers` 与 `PATCH /api/admin/albums/:id`）。`artists` + `albums` 共 10 文件 70 项单测与 `npm run build` 全绿。
- [ ] **下一个推荐任务**：经用户确认后，一并提交推送 Batch 9 + Batch 10 并滚动部署香港 ECS（`47.86.226.151`），随后在真实线上环境用站长与普通账号做浅/深双主题与窄屏验收（含专辑编辑、艺人编辑、榜单缺封面体检与 Batch 8 封面预热）。

## 下一轮最小读取清单

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- Batch 9 验收仅读取 `src/features/albums/` 中的 `AdminAlbumEditorModal.tsx`、`AlbumDetailPage.tsx`、`AlbumDetailPage.test.tsx` 与对应样式。核对接口时补读 `admin-curation.service.ts`、`albums.service.ts`。
- Batch 8 联合验收可仅读取 `server/src/{cover-cache,public-catalog-routes,warm-covers-cli}.ts`、`server/test/cover-cache.test.ts`、`src/components/ui/AlbumCover.tsx` 和 `docker-compose.yml`。
- Batch 7 联合验收仅读取 `src/features/albums/` 中的排序工作台、目录与相关测试。验证数据库时补读 `server/test/public-albums.postgres.test.ts`，接口约定见会话交接。
- Batch 6 复核仅读取 `.tmp/HANDOFF_TO_CODEX.md`、`server/src/admin-curation*.ts`、`server/test/admin-curation.test.ts` 和 `src/features/albums/` 下策展相关文件。
- 如涉及样式微调，仅读取对应页面组件与 `.css`
