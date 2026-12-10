# RockRoll 项目状态

更新时间：2026-12-10
历史记录归档：`docs/archive/2026-12-pre-reset/PROJECT_STATUS.md`

> 本文是当前唯一有效状态快照。请直接维护本页现状，不再无限追加流水账。

## 1. 产品定位与架构基线（2026-12-10 拍板）

- **产品主轴**：以**私人唱片志 / 音乐榜单库**（公开只读 + 站长策展）为主，辅以打通唱片库的**个人练琴工作台**（曲目 + 练琴记录 + 真实文件上传/预览/播放）。
- **用户边界**：公开只读展示 + 仅站长及极少数受邀账号登录写入；**不做公开自助注册与 SMTP 找回密码**，账号与改密由本地/服务端 CLI 管理。
- **目标架构**：单一自建部署（香港 ECS + Docker Compose：**Caddy + 单体 Fastify（同时托管前端 `dist/` 与 `/api/*`）+ PostgreSQL 17 + 宿主机文件卷**），彻底移除 Supabase 运行时依赖。
- **后端权限模型**：Fastify 独占数据库；采用**应用层鉴权中间件（`anon` / `user` / `admin`）+ 显式参数化 SQL 作用域**，停止为每张业务表复制 Supabase 式全表 RLS 与列级 grant 仪式。
- **认证模型**：`HttpOnly; SameSite=Lax` Cookie Session + Node 内置 `crypto.scrypt`（零新增原生依赖）。
- **导入模型**：正式列回填（`cover_url`、`styles`、`artist_id`、`note`）+ 服务端管理员单接口单事务幂等导入；退役旧浏览器 `inbox` 流程与四张中间表。
- **Toolbox 策略**：PDF 六线谱转 MusicXML 工具箱已冻结现状，移出主导航，保留 `#toolbox` 深链并改为 `React.lazy` 懒加载，不再投入主线精力。

## 2. 当前真实资产与运行环境

- **代码与分支**：`main` 分支已推送至 `origin/main`（最新提交 `3cf7bec`，包含 Step 1.1–1.3 与 Anontraveler 全站自动同步引擎）；本地仅保留少量未提交的文档基线更新与临时本地产物（`.tmp/`、`output/playwright/`）。
- **云端真实资产（香港 ECS `47.86.226.151` 已上线运行）**：
  - 采用全新建库 + Anontraveler 全自动同步（505/505 零失败）：`archive_collections` **505**、`artists` **11,640**、`albums` **15,862**（含封面 15,736、含曲风 13,831）、`archive_items` **25,947**（含乐评 8,617）。
  - 站长账号（`admin`）已创建并完成密码设置；每日 `03:30` 自动 `pg_dump` 备份 cron 与每周一次（168h）Anontraveler 自动增量同步已启用。
  - 实测公网响应：`/api/albums/collections`（505 榜）136 ms，单榜单详情分页 + 曲风筛选 41 ms。
- **云端目标环境**（已部署在线）：
  - 阿里云中国香港 ECS（`47.86.226.151`，`ecs.e-c1m1.large`，2C2G + 40 GiB ESSD + 2 GiB Swap，Alibaba Cloud Linux 3）
  - Docker Compose（`postgres:17-alpine` + `rockroll` + `caddy:2-alpine`）已运行于 `/opt/rockroll`，安全组仅放行 `22 / 80 / 443 / ICMP`（未开放 `5432`）。
  - 免费试用额度 300 元约 1,796 小时（约 74 天），需在约第 70 天前做好迁移或续费决策。

## 3. 当前所处阶段与已完成

- [x] **Step 0**：第一性原理重构方案定稿、新架构/权限/协作文档收口、707 KB 历史流水账归档。
- [x] **Step 1（全部完成并已部署到香港 ECS）**：
  - [x] **1.1 容器与部署编排**：Fastify 同源静态托管 + Docker Compose（PG 17 + Fastify + Caddy）+ 角色初始化与每日自动备份已在香港 ECS 上线运行。
  - [x] **1.2 正式列数据回填与检索索引**：6 条增量迁移已在香港 ECS PostgreSQL 17 应用并通过幂等复验（无 `LATERAL JOIN` 榜单视图、曲风 GIN 与全文搜索索引、Fastify 独占 runtime 权限）。
  - [x] **1.3 极简 Cookie 认证与账号 CLI**：`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me` 与 `accounts-cli` 已上线；站长账号已创建并完成设密。
- [ ] **Step 2（后端 API 全部验收完成，待 Step 2.3 前端切源清场）**：
  - [x] **2.1 唱片库与导入 API**：Anontraveler 全站自动同步引擎（线上已入库 505 榜 / 15,862 专辑 / 11,640 艺人）+ 公开全库搜索 / 详情聚合 + 12 条管理员公开目录写 API（均已通过 Code Review、性能压测与单测）。
  - [x] **2.2 个人练琴与真实文件 API**：`/api/songs`、`/api/practice`、`/api/practice/summary`、`/api/files`（含 `Range 206` 流式播放与本地文件卷隔离）全部实现并通过 190 项后端测试与 TypeScript 构建。
  - [ ] **2.3 前端切源与清场（下一步）**：前端全量切到 `/api/*`，卸载 `@supabase/supabase-js`，删除 `src/lib/supabase.ts`、Demo Mode 与废弃 `inbox`，并与 Step 3 双主题 UI 一并落地。
- [ ] **Step 3（UI 视觉基线已拍板，详见 `docs/DECISIONS.md` 决策 11）**：按**「纸质独立唱片志浅色默认 + 顶栏一键切换深炭黑胶暗色」**完成全站 UI 重构、顶栏收口、左侧 505 榜单目录、封面网格/乐评清单双视图、专辑页多榜单乐评聚合与练琴联动，以及 `toolbox` 懒加载隔离。

## 4. 当前主要风险

- **前端尚未完全切源**：当前线上 `#albums` 与 `#artists` 已读自建 Fastify（505 榜单 / 15,862 专辑实时可用），其余旧页（`#archive` / `#songs` / `#practice` / `#library` / 登录页）仍指向已停用的 Supabase，需在 Step 2.2–2.3 全部切源清场。
- **服务器试用期**：香港试用实例约 74 天到期，每日 `03:30` 自动备份已就绪，迁移前拉回最新备份即可无缝换机。
