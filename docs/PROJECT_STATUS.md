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

- **代码与分支**：`main` 分支已完成 3 组本地回滚基线提交（`438893b`、`1898503`、`9bdaabd`，尚未推送）；当前未提交工作区包含 Step 1.1（容器与同源静态托管）、Step 1.2（正式列回填迁移与 runtime 权限/索引）与 Step 1.3（Cookie Session + `crypto.scrypt` 认证与账号 CLI）改动。
- **已有真实数据**（源库 PostgreSQL `17.6.1.155`，共 15,021 行，已从 Supabase 下载备份）：
  - 公开音乐档案：`artists` 1,587、`albums` 2,318、`archive_collections` 14、`archive_items` 2,614、`external_sources` 6,597
  - 账号与私有记录：`users/profiles` 2（1 admin + 1 user）、`songs` 2、`practice_sessions` 1、`media_assets/storage.objects` 0
- **云端目标环境**（已就绪）：
  - 阿里云中国香港 ECS（`ecs.e-c1m1.large`，2C2G + 40 GiB ESSD + 2 GiB Swap，Alibaba Cloud Linux 3）
  - 已安装 `Docker 26.1.3`、`Docker Compose v2.27.0`、`git 2.43.7`，项目目录 `/opt/rockroll`
  - 安全组仅放行 `22 / 80 / 443 / ICMP`（未开放 `5432`）
  - 免费试用额度 300 元约 1,796 小时（约 74 天），需在约第 70 天前做好迁移或续费决策。

## 3. 当前所处阶段与已完成

- [x] **Step 0**：第一性原理重构方案定稿、新架构/权限/协作文档收口、707 KB 历史流水账归档、3 组本地基线提交（`438893b` / `1898503` / `9bdaabd`）完成。
- [x] **Step 1（代码侧已完成）**：
  - [x] **1.1 容器与部署编排（代码侧完成）**：Fastify 零新增依赖同源静态托管 + `Dockerfile` + `docker-compose.yml`（PG 17 + Fastify + Caddy）+ 角色初始化与备份脚本 + `docs/DEPLOY.md`。
  - [x] **1.2 正式列数据回填与检索索引**：新增增量迁移 `202612100001_catalog_normalization_and_runtime_access`，幂等回填 `albums.cover_url` / `styles` / `artist_id` 与 `archive_items.note`，重建无 `LATERAL JOIN` 的 `album_catalog_entries` 视图，补齐曲风 GIN 与全文搜索索引，并放开 Fastify 独占模式所需的 `rockroll_runtime` 正式业务表与会话表权限。
  - [x] **1.3 极简 Cookie 认证与账号 CLI**：实现 `POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`（`HttpOnly; SameSite=Lax` Cookie + `crypto.scrypt` + 内存指数退避），以及服务端账号管理 CLI（`npm run server:accounts`：`list` / `create` / `set-password` / `set-role` / `revoke-sessions`），不含公开注册与 SMTP。
- [ ] **Step 2（进行中）**：
  - [x] **Anontraveler 自动同步引擎**：已实现服务端 JSON 抓取（修正全站目录 `POST /api/rank/ranks/all/0` `page=1..N` 翻页并过滤专辑榜）、单榜单单事务幂等 upsert、全站限速同步、管理员 API（`/api/admin/import/anontraveler*`）、`server:sync-anontraveler` CLI 与可选低频定时同步。
  - [ ] 其余 Step 2 任务：补齐全库搜索、管理员唱片/艺人/榜单写 API、个人练琴与真实文件 API，并彻底移除前端 Supabase 与 Demo Mode。
- [ ] **Step 3**：产品闭环（合并 `#albums`/`#archive`、补齐 `#artists` 与全库搜索、专辑一键入练琴、真实文件预览/播放、真实首页 `Backstage`、`toolbox` 懒加载隔离）。

## 4. 当前主要风险

- **未提交工作区较大**：在进入 Step 1 大范围改造前，建议先由用户按分类清单打好 Git 基线提交，确保可回退。
- **双运行时过渡期**：当前 Artists / Albums 读取已走 Fastify，其余页面仍在 Supabase，切完 Step 2 前严禁同一模块双写。
- **服务器试用期**：香港试用实例约 74 天到期，部署后需配置每日自动 `pg_dump` 备份。
