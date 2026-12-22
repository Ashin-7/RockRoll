# RockRoll 项目状态

更新时间：2026-12-22
历史记录归档：`docs/archive/2026-12-pre-reset/PROJECT_STATUS.md`

> 本文是当前唯一有效状态快照。请直接维护本页现状，不再无限追加流水账。

## 1. 产品定位与架构基线（2026-12-10 拍板）

- **产品主轴**：以**私人唱片志 / 音乐榜单库**（公开只读 + 站长策展）为主，辅以打通唱片库的**个人练琴工作台**（曲目 + 练琴记录 + 真实文件上传/预览/播放）。
- **用户边界**：公开只读展示 + 仅站长及极少数受邀账号登录写入；**不做公开自助注册与 SMTP 找回密码**，账号与改密由服务端 CLI 管理。
- **目标架构**：单一自建部署（香港 ECS + Docker Compose：**Caddy + 单体 Fastify（同时托管前端 `dist/` 与 `/api/*`）+ PostgreSQL 17 + 宿主机文件卷**），已彻底移除 Supabase 运行时依赖与 Demo Mode。
- **后端权限模型**：Fastify 独占数据库；采用**应用层鉴权中间件（`anon` / `user` / `admin`）+ 显式参数化 SQL 作用域**。
- **认证模型**：`HttpOnly; SameSite=Lax` Cookie Session + Node 内置 `crypto.scrypt`。
- **视觉基线（决策 11）**：**「纸质独立唱片志浅色默认 + 顶栏一键切换深炭黑胶暗色」**双主题语义令牌体系。
- **Toolbox 策略**：PDF 六线谱转 MusicXML 工具箱已冻结现状，移出主导航，保留 `#toolbox` 深链并通过 `React.lazy` 懒加载隔离。

## 2. 当前真实资产与运行环境

- `main` 与本地 `origin/main` 跟踪引用均为 `6da4394`（Batch 9 + Batch 10 已部署至香港 ECS）。Batch 11A 改动位于本地工作区，待用户确认后提交推送并部署。
- **云端真实资产（香港 ECS `47.86.226.151` 已上线运行）**：
  - 全新建库 + Anontraveler 全自动同步（505/505 零失败）：`archive_collections` **505**、`artists` **11,640**、`albums` **15,862**（含封面 15,736、含曲风 13,831）、`archive_items` **25,947**（含乐评 8,617）。
  - 站长账号（`admin`）已创建并设密；每日 `03:30` 自动 `pg_dump` 备份 cron 与每周一次（168h）Anontraveler 自动增量同步已启用。
  - 实测公网响应：`/api/albums/collections`（505 榜）78 ms、单专辑详情 21 ms、艺人详情 19 ms。
- **云端目标环境**：
  - 阿里云中国香港 ECS（`47.86.226.151`，`ecs.e-c1m1.large`，2C2G + 40 GiB ESSD + 2 GiB Swap，Alibaba Cloud Linux 3），Docker Compose 运行于 `/opt/rockroll`，安全组仅放行 `22 / 80 / 443 / ICMP`。
  - 免费试用额度约 74 天，需在约第 70 天前做好迁移或续费决策。

## 3. 当前所处阶段与已完成

- [x] **Step 0**：第一性原理重构方案定稿、新架构/权限/协作文档收口、707 KB 历史流水账归档。
- [x] **Step 1（全部完成并部署至香港 ECS）**：Docker Compose 容器骨架、正式列数据回填与检索索引、极简 Cookie/scrypt 认证与账号 CLI。
- [x] **Step 2（前后端全部完成并通过全量测试与构建）**：
  - [x] **2.1 唱片库与导入 API**：Anontraveler 全站自动同步 + 公开全库搜索/详情聚合 + 12 条管理员公开目录写 API（已上线 ECS）。
  - [x] **2.2 个人练琴与真实文件 API**：`/api/songs`、`/api/practice`、`/api/practice/summary`、`/api/files`（含 `Range 206` 流式播放与本地文件卷隔离，已上线 ECS）。
  - [x] **2.3 前端切源与清场**：全部前端 service 切到自建 `/api/*`，卸载 `@supabase/supabase-js`，删除 `src/lib/supabase.ts`、Demo Mode 与废弃 `inbox`/`archive`/`backstage`；全仓零 `@supabase` / `VITE_SUPABASE_` 残留。
- [ ] **Step 3（3.1–3.3 代码已落地验收，剩余 3.4 线上发布与实机视觉/体验验收）**：
  - [x] **3.1–3.3 双主题 UI 与产品闭环**：浅色纸质默认 + 顶栏一键切换深色暗黑、顶栏收口与 `Ctrl K` 全局搜索、505 榜单左侧可筛选目录、封面网格/乐评清单双视图、专辑多榜单乐评聚合与一键 `+ 加入练琴曲目`、练琴房三栏整合（含 PDF/音视频预览与播放）、`#toolbox` 懒加载隔离（前端主包降至 `295.12 kB`，CSS 降至 `24.28 kB`）。
  - [ ] **3.4 线上部署与真实体验验收**：提交推送最新前端、滚动部署香港 ECS，做桌面端浅/深双主题真实页面截图验收并开启两周真实使用。
- [x] **Batch 5 站长策展工作台**：可维护公开榜单、排名与乐评。支持从公开唱片库生成 AI 提示词，粘贴 JSON 后核验专辑、勾选调序并单事务发布。新增接口均经 Fastify 站长鉴权。
- [x] **Batch 6 AI 自由推荐**：站长可生成不附候选池的提示词。未匹配条目默认勾选，发布时在同一事务内复用或创建公开艺人、专辑，再写入榜单。改动位于 `main` 工作区，保留既有未提交改动。
- [x] **Batch 7.1 站长榜单排序后端**：新增增量迁移、公开目录 `sortOrder` 和站长批量排序接口。排序事务保留榜单更新时间，空数组恢复默认更新时间排序。
- [x] **Batch 7.2 站长榜单排序工作台**：左栏支持拖拽、位次直达和快捷调序，右栏支持 505 榜单多关键词搜索、筛选、加入与定位。保存后刷新公开目录和默认榜单。
- [x] **Batch 8 公开专辑封面缓存**。榜单、专辑详情和艺人详情走同源封面接口，回源时显示骨架，失败时回退黑胶占位。缓存写入已有文件卷的 `covers/`，支持按唯一 URL 批量预热。
- [x] **Batch 9 站长专辑快捷编辑**。站长可在公开详情页编辑专辑资料、搜索和选择候选封面。保存后刷新公开详情和榜单缓存，封面地址变更时立即使用新版本。
- [x] **Batch 10 艺人详情站长编辑 + 榜单缺封面体检/批量补封面**。站长可在艺人详情页编辑艺人基础信息与简介；在榜单页可扫描全榜单缺封面专辑，按 40 条分批检索候选封面并批量保存（已上线 ECS `6da4394`）。
- [x] **Batch 11A 站长全库资料体检与批量补齐**。后端新增 `GET /api/admin/curation/audit-albums`（支持 `cover/styles/year` 缺失筛选、关键词检索、分页与全库计数）；前端顶栏站长区新增「全库体检」工作台，支持批量搜补封面及就地补齐曲风与年份。
- [x] **后续已提交演进（`23d1e44` 及之前）**：酷狗/豆瓣 CJK 封面检索、榜单 JSON 导出替换、公开缓存与 `pg_trgm`/内存搜索索引、照片墙与首页横幅、听歌笔记（十分制小数评分、逐曲阅读器、标签索引与公开只读）。
- [x] **练琴台工作台重构（本次工作区未提交）**：重做为左大看谱区 + 右固定工具栏（节拍器 / 伴奏 Tab 切换、不卸载不断音）+ 顶栏曲目与独立计时栏；支持专注看谱模式、拖拽打开本地曲谱、点击 BPM 直接输入、2/4–12/8 拍号、细分、自定义重音/静音、预备拍、渐进提速、A-B 循环与不变调变速、以及按曲目持久化设置。

## 4. 当前验证结果（Node v20.20.2）

- **Batch 11A 本地沙箱外验收通过**：`npx vitest run server/test/admin-audit.test.ts server/test/admin-curation.test.ts src/features/albums --maxWorkers=2`（**10 files / 144 tests 全部通过**）；`npm run server:build` 与 `npm run build` 均 0 错误，前端主包 `349.72 kB`（gzip `108.15 kB`）。
- **Batch 8 ECS 封面缓存实测通过**：同一公开封面实测 `MISS 1,679 ms -> HIT 5 ms -> 304 HIT`；50 张预热 `{"hit":25,"cached":0,"failed":25}`，`/app/data/files/covers` 当前占用 `320.7 MB`。
- **Batch 9 + Batch 10 本地沙箱外验收并上线 ECS（`6da4394`）**：`artists` + `albums` 10 files / 70 tests 通过，容器 `/health` 返回 ok。
- Batch 8 的后端构建、前端类型检查和进程内 Vite 生产打包已通过。标准 Vitest 遇到 `spawn EPERM`，进程内运行的 22 个定向文件共 182 项通过。预热 CLI 的帮助和非法参数检查通过。
- **Batch 7.2 本地验证**：`npx tsc -b` 通过。标准 Vitest 和 Vite 配置加载遇到 `spawn EPERM`，进程内验证通过 7 个文件、54 项用例及 Vite 生产打包。Chromium 启动受沙箱限制，桌面与窄屏实机验收待完成。
- **Batch 7.1 本地验证**：`npm run server:build` 通过。标准 Vitest 遇到 `spawn EPERM`，改用进程内配置后 177 项通过。专用 PostgreSQL 测试库未配置，4 项集成用例跳过。
- **Batch 6 本地验证**：`npm run server:build`、`npx tsc -b` 均通过。标准 Vitest 启动遇到 `spawn EPERM`，进程内配置运行 3 个定向文件，72 项测试通过。真实 PostgreSQL 和浏览器验收待 Reviewer。
- **Batch 5 全量验收通过**：
  - `npx vitest run --maxWorkers=2`：**50 passed | 1 skipped（51 files）**，**408 项测试全部通过**（3 项真实 PG 条件集成测试因本地未配置测试库跳过）。
  - `npm run build`（`tsc -b && vite build`）：0 错误，前端主包 `317.84 kB`（gzip `99.53 kB`）。
  - `npm run server:build`：0 错误。
- **待线上验证**：部署香港 ECS 后，用站长账号在实机浏览器测试榜单排序、新建榜单、写乐评与 AI 提示词导入发布。

## 5. 当前主要风险

- Batch 9 的 Chromium 启动遇到 `spawn EPERM`，沙箱外审批请求未能发起。浅深主题、窄屏以及站长账号请求真实封面来源的验收待补。
- Batch 8 的 ECS 冷回源、磁盘容量和预热结果待实测。Chromium 启动受沙箱限制，浅深主题和窄屏的浏览器验收待补。
- **服务器试用期**：香港试用实例约 74 天到期，每日 `03:30` 自动备份已就绪。
