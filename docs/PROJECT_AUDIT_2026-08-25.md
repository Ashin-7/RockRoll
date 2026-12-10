# RockRoll 全项目审计与路线图重置

审计日期：2026-08-25  
审计基线：`main` / `7f2ea3b`，与 `origin/main` 同步；工作区包含大量未提交成果  
审计性质：只读代码、文档、构建、测试和浏览器复验；未修改业务逻辑、Migration 或真实数据

## 1. 结论摘要

RockRoll 已经不是“Practice MVP 起步项目”，而是一个同时包含较完整 React/Supabase MVP、编辑部风格 UI，以及自建 Fastify/PostgreSQL 迁移骨架的过渡期项目。方向已经明确，但当前还不是健康、可发布的统一架构基线。

- **整体完成度（按正式可用闭环权重估算）：约 45%**。这不是按文件数量计算；UI 页面与 Supabase MVP 已有较多实现，但目标自建运行时、认证、业务 schema、对象存储、迁移切换和关键数据安全尚未闭环。
- **前端页面与视觉完成度：约 75%**。主要真实路由已统一编辑部风格，桌面与移动端基础响应式可用；但存在数据完整性 bug、不可达页面、mock 首页、权限可见性和交互失败路径缺口。
- **现有 Supabase MVP 能力：约 65%**。Songs、Practice、Archive、Albums、Artists、Library 和 Import 已有较多 service/RLS/测试；但仍有可被直接触发的 RLS、公共载荷、事务和关联完整性缺口。
- **目标 Private Cloud 运行时：约 20%–25%**。当前 Fastify 仅有 health、database health 和 Session 只读解析；目标库只有身份基础表，没有登录写流程、业务 schema/API、Storage 或正式 cutover。
- **架构健康度：偏红的过渡态**。Feature First、严格 TypeScript、统一 UI 原语、错误脱敏和测试基线是健康资产；双运行时、浏览器端多步 Import、未定目标权限模型、未提交的大工作区和过时文档是主要风险。

## 2. 本轮核验范围与证据

### 2.1 仓库与 Git

- 排除 `node_modules` 和 `.git` 后共 219 个文件：80 个 `.ts`、52 个 `.tsx`、43 个 `.md`、21 个 `.css`、14 个 `.sql`。
- 当前分支 `main`，HEAD `7f2ea3b`；相对 `origin/main` 为 `0 ahead / 0 behind`。
- 工作区有 44 个已跟踪修改文件，已跟踪 diff 约 `+5497 / -1148`；另有 27 个未跟踪文件，整个 `server/`、认证/迁移文档、截图和临时日志尚未进入 Git 基线。
- `git diff --check` 通过；仅有 Windows LF/CRLF 转换提示。
- 本轮没有读取 `.env.local`、数据库连接串、Token、Cookie 或私密 payload。

### 2.2 前端与浏览器

- `src/app/routes.tsx` 定义 14 种 route 状态；9 个顶层 hash 入口实际挂载。`ArtistListPage` 未挂载，`#artists` 会回落到 Backstage；完整 `InboxPage` 未挂载，`#inbox` 使用 `InboxDisabledPage`。
- 应用内 Browser 真实复验了 `#backstage`、`#songs`、`#albums`、`#practice`、`#archive`、`#library`、`#toolbox`、`#auth`、`#inbox`。
- `1280x800` 与 `390x844` 下代表页面均能渲染，无整页横向溢出、无控制台 warning/error；移动端导航可操作。
- 发现移动端当前项自动定位后首个导航项被截断、Guest 仍看见 Songs/Library 写表单、Backstage 显示未标注的固定 mock 数据。
- Albums 真实公共列表最终可加载，但本轮一次冷加载约 8 秒；页面有 loading 文案，没有运行时错误。

### 2.3 构建、测试与依赖

使用命令级 Node.js `v20.20.2`、npm `10.8.2`：

| 检查 | 真实结果 |
| --- | --- |
| `npm test -- --run` | **失败**：48/49 文件、445/447 用例通过；Library 两个交互用例在默认并行环境超时/状态错位 |
| `npm test -- --run src/features/library/LibraryPage.test.tsx` | 8/8 通过 |
| `npm test -- --run --maxWorkers=1` | 49/49 文件、447/447 用例通过，约 116 秒 |
| `npm run build` | 通过；主 chunk 约 669.34 kB（gzip 185.90 kB），保留 >500 kB 警告 |
| `npm run server:test` | 4 文件、29 用例通过 |
| `npm run server:build` | 通过 |
| `npm audit --omit=dev` | 0 漏洞 |
| `npm audit` | 2 个 high，均在 Vite 开发依赖链：`postcss@8.5.16`、`nanoid@3.3.15` |

结论：构建和串行测试基线可用，但项目规定的默认完整测试命令目前不是稳定门禁；不能沿用历史“全量测试通过”描述代替本轮真实结果。

## 3. 当前真实架构

```text
当前正式前端
React 18 + Vite
  -> feature services
    -> Supabase Auth / Data API / RLS

正在建设但尚不能替代正式运行时
React（尚未接入）
  -> Fastify API
    -> rockroll_app PostgreSQL
       目前仅 rockroll_auth 身份基础与 Session 只读解析
```

### 健康资产

- React feature 边界清楚，未引入额外状态管理框架；多数页面状态保持局部。
- `Field`、`Button`、`Input`、`Select`、`Panel`、`SectionHeading`、`StatCard`、`ActionBar` 等已有测试基础。
- 主要页面普遍存在 loading、empty、error 状态，不是空白壳。
- Artist、Album、Archive、Import 的 UI/service 已有管理员 guard；主要公共资料表已有 admin-only RLS migration。
- Fastify 已有统一成功/错误结构、401/403 区分、5xx 脱敏、参数化 Session 查询和 Token 哈希。
- 未发现 `dangerouslySetInnerHTML`、`innerHTML`、`eval`、动态 SQL、已跟踪真实密钥或 service-role key。

### 不健康边界

- 前端正式写入仍全部走 Supabase，自建 API 没有业务能力；两套角色、owner 和数据源缺少唯一切换规则。
- Import/Media 等跨表写入仍由浏览器编排，缺少数据库事务、稳定幂等和失败恢复。
- 目标 PostgreSQL 的业务权限模型尚未决定，现有 Supabase migration 又依赖 `auth.uid()`，不能直接复用。
- 当前新后端和大量 UI/文档只存在于未提交工作区，Git HEAD 不能复现本机当前状态。

## 4. Gap Analysis

### P0 — 阻塞问题

| ID | 当前状态与具体问题 | 涉及文件 / 模块 | 为什么必须处理 | 推荐解决方式 | 依赖 / 影响 |
| --- | --- | --- | --- | --- | --- |
| P0-01 | Album Detail 编辑会把现有 `artist_id` 静默写成 `null`，而测试把错误行为固化为预期 | `album.types.ts:39-49`；`AlbumDetailPage.tsx:126-139`；`albums.service.ts:673-682`；对应两个测试 | 管理员只改标题、年份或备注就会破坏专辑-艺人关系，是当前可触发的数据损坏 | 详情 DTO 保留 `artistId`；未显式修改艺人时原值回写；先补 RED 回归测试 | **下一轮唯一任务**；先于 Album、Import 和数据迁移 |
| P0-02 | Library 编辑只读取 `links[0]`，随后“更新资产 → 删除全部 links → 只插入一条”；创建同样分两步 | `LibraryPage.tsx:157-169`；`media.service.ts:153-181,233-265` | 多关联会被静默丢弃；任一步失败会留下孤立资产或无关联资产；Media 权限矩阵又未定义 | 先确认单/多关联和 anon/user/admin 权限；再用 API/RPC 单事务做 asset+links diff，并补失败回滚测试 | 阻塞 Library 正式可用、上传和迁移 |
| P0-03 | `genres` 仍允许 authenticated owner CRUD；`song_artists/song_genres` 只校验关联行 `user_id`，不验证 song owner 和目标实体 | `supabase/migrations/0001_initial_schema.sql:184-194`；`docs/PERMISSIONS.md` | 违反“除 Songs/Practice 外资料库写入仅管理员”；已知 UUID 可污染他人关系并形成存在性侧漏 | 新增 migration，明确 Genre 权限；关联 policy 以 owning song 为核心，补 anon/user/admin SQL 验收 | 在 Supabase 仍在线写入期间必须修；目标 schema 也要移植 |
| P0-04 | public `external_sources` SELECT 暴露整行 `source_url/raw_payload`，Import 又把完整 review payload 写入 public 行 | `0001_initial_schema.sql:111-121`；`20260706034529...sql:76-80,125-129`；`inbox.service.ts:380-388` | 第三方原始响应可能含内部字段、冗余个人信息或不应公开内容；迁移会复制风险 | 先只读审计现有 public payload；公共读取改白名单 view/列级 grant，`raw_payload` 仅 admin | 阻塞公共 API、导出和正式迁移 |
| P0-05 | Import commit 读取管理员全部 review rows，不按 job 隔离；分页无稳定顺序；多轮并发写后删除 job，无事务/可靠幂等 | `inbox.service.ts:753-951` | 失败会留下半提交 Artist/Album/Archive/ExternalSource；重试可能冲突；删除 job 丢审计线索 | 当前正式 commit 冻结；迁入 API 后按单 job、单事务、状态机、幂等键、committed summary 实现 | 依赖目标业务 schema、admin 权限和输入/SSRF限制 |
| P0-06 | Migration 示例仍使用已确认的 superuser/BYPASSRLS `rockroll_admin`；runner 只比较 URL 字符串。运行角色又对 `users/sessions` 获得整表 SELECT | `.env.example:8`；`runner.ts:38-48`；`identity-session-read.ts:11-12`；`AUTH_SECURITY_DESIGN.md:116-122` | 下一次 migration 可能重新使用过高权限或错误库；runtime 可读不必要的 email/token hash 列 | 示例改专用 migrator；数据库侧预检 database/current role/`rolsuper`/`rolbypassrls`/源库拒绝；用安全函数/view或列级 grant | **任何新 migration 或 Login 写流程的硬前置** |
| P0-07 | Supabase 与自建 API 缺少每阶段唯一写入源；目标库只有身份表，现有 Supabase业务 migration 无法直接应用 | `src/lib/supabase.ts`；全部 feature services；`server/src/app.ts:75-140`；`identity-foundation.ts`；`DECISIONS.md:118-133` | 渐进切片若让两端同时写，会分裂角色、owner、外键和回滚状态 | 先写 cutover ADR：每阶段唯一写入源、停写窗口、回滚源、禁止双写、目标 API+DB 权限模型 | 阻塞所有目标业务 migration/API/前端切换 |
| P0-08 | 当前工作区 44 个 tracked 修改 + 27 个 untracked 文件，整个新 `server/` 尚未进入版本基线 | Git 工作区、`server/`、三份状态文档、临时产物 | 当前机器之外不能复现真实项目；继续扩展会让审查、回滚、归责和发布风险快速增加 | 先修 P0-01，随后按 UI/权限、server/migration、docs 分组复核；仅在用户授权后形成逻辑提交/推送，排除日志与截图 | 所有后续开发的工程前置；本轮按要求未提交 |

### P1 — 核心能力缺失

| ID | 当前状态与具体问题 | 涉及文件 / 模块 | 为什么需要处理 | 推荐解决方式 | 依赖 / 影响 |
| --- | --- | --- | --- | --- | --- |
| P1-01 | 自建 Auth 只有 Session 读取；Login/Logout/Logout-all/reset/限流/Argon2/邮件均未实现，idle timeout 也未落地 | `server/src/auth.ts`、`database.ts`、`app.ts`、`AUTH_SECURITY_DESIGN.md` | 不能建立真实用户会话，目标后端无法承载任何私有业务 | 先定浏览器 Token 载体；再分切片实现密码适配器、Session 写入、失败计数、撤销和 reset | 依赖 P0-06/P0-07 与用户确认新增依赖 |
| P1-02 | 目标 Auth 设计漏掉当前开放注册、邮箱验证/重发、Magic Link、匿名登录的兼容决策 | `auth.service.ts:75-173`；`PERMISSIONS.md:96-104`；`AUTH_SECURITY_DESIGN.md:22-31` | 直接切换会无声丢失现有能力，且新用户无法创建/验证 | 明确保留或退役矩阵；若保留开放注册，补 register/verify/resend、一次性 token、防枚举、限流和默认 `role=user` | 先于 Login 实现和前端切换 |
| P1-03 | 目标 `rockroll_app` 没有业务 schema/API；前端所有业务调用仍直连 Supabase | `server/`；`supabase/migrations/`；所有 feature services | Private Cloud First 尚未形成可运行闭环 | 以全新 target migrations 重建业务 schema；按 Public Read → Songs/Practice → Media → Archive/Import 迁移 API | 依赖 P0-07 的权限模型与 cutover ADR |
| P1-04 | Library 只有 bucket/path/URL 元数据表单，没有上传、下载、对象存在性、大小/类型校验或失败清理 | `LibraryPage.tsx`；`media.service.ts`；Storage migrations 缺失 | 视频、音频、曲谱、GP 文件管理这一 MVP 目标尚不可实际使用 | 先完成 Storage adapter/manifest/授权模型，再做上传下载、实体选择器和补偿清理 | 依赖 P0-02、P1-03 |
| P1-05 | `#artists` 未挂路由，详情页返回/删除后进入该 hash 却展示 Backstage；Song/Practice 又硬编码 `Unknown artist` | `routes.tsx:16-45`；`App.tsx:79-93`；`ArtistDetailPage.tsx`；`songs.service.ts`；`practice.service.ts` | ArtistListPage 不可达，歌曲中心模型缺关键艺人上下文 | 先决定 Artist 列表入口；再按现有 song_artists 模型补 typed query/form，不在 UI 临时拼接 | 依赖 P0-01 和目标数据契约 |
| P1-06 | Backstage 展示固定练习/统计/录音/导入 mock，未标 Demo；导入 CTA 指向已暂停 Inbox | `backstage.mock.ts`；`BackstagePage.tsx`；`InboxDisabledPage.tsx` | 首页会把假统计当真实状态，核心 CTA 进入死端 | 在真实聚合 API 前改诚实空态/Demo 标识并隐藏失效 CTA；完成 API 后再接真实数据 | 依赖 P1-03；不应继续只做首页视觉切片 |
| P1-07 | Archive item 的 public policy 不校验父 collection/关联实体同时 public；Profile/Media 权限也有矩阵与 policy 漂移 | `20260706034529...sql`；`20260708064649...sql`；`PERMISSIONS.md` | 可能形成 public 子项指向 private 父项/实体，或权限文档与数据库不一致 | 增加层级一致性校验、列级更新边界和数据审计；同步权限矩阵 | 依赖 P0-03/P0-07 |
| P1-08 | Demo fallback 不一致；Albums/Media 缺 Supabase 环境时会静默使用 localStorage，可能掩盖生产配置错误 | `albums.service.ts`；`media.service.ts`；`README.md` | 用户看到“成功/空数据”但真实后端未配置，迁移验收会得到假阳性 | 集中显式 demo adapter；生产缺配置 fail-fast；localStorage 解析做校验 | 先于自建 API 前端切换 |
| P1-09 | `App` 在 `signOut()` 的 `finally` 无条件清空前端 session；写表单也缺统一会话门控、pending 和成功 reset | `App.tsx:69-75`；Songs/Practice/Library 表单 | 退出失败时 token 仍有效而 UI 显示游客；慢网/双击可能重复写入 | Auth 状态只由成功结果/唯一 context 驱动；表单统一 `isSubmitting`、disabled、reset 和错误提示 | 依赖 P1-01 的新 Session 契约 |

### P2 — 工程质量

| ID | 当前状态与具体问题 | 涉及文件 / 模块 | 为什么需要处理 | 推荐解决方式 | 依赖 / 影响 |
| --- | --- | --- | --- | --- | --- |
| P2-01 | 规定的默认全量测试本轮失败，串行才稳定 | `LibraryPage.test.tsx:83-129`；`vite.config.ts` | CI/交接不能信任，历史“通过”不可复现 | 修交互竞态/timeout 根因；固定可复现的默认门禁，不把 `--maxWorkers=1` 当永久遮掩 | P0 修复后立即建立 |
| P2-02 | 无 lint、独立 typecheck、coverage、e2e、统一 `verify` 或 CI；根 build 不含 server build | `package.json`、README、AGENTS、仓库配置 | 前端绿不能证明 server 绿，关键权限/路由只靠手工验收 | 固化 Node 20.20.2；增加统一 verify 与最小 CI，再逐步加 lint/coverage/e2e | 不新增大依赖；在核心架构稳定后集中处理 |
| P2-03 | 项目级 Node 契约缺失且 AGENTS 默认 Node 8，与 Vite 8 的 Node 20.19+ 要求冲突 | `AGENTS.md:113-119`；`package-lock.json:4573-4590`；`package.json` | 按仓库指令运行会直接失败，后续会话容易误用运行时 | 增加 `engines`/`packageManager`/`.nvmrc` 或等价契约并更新 README/AGENTS | 与 P2-02 同一工程切片 |
| P2-04 | TS 虽 `strict`，中心 Supabase client 返回 `as any`；Practice 生产 DTO 仍定义在 mock 文件 | `src/lib/supabase.ts:16`；`practice.mock.ts` 及其生产引用 | schema 漂移不受 TS 保护，mock 改动会影响生产 | 新 API 一律 typed DTO/runtime schema；旧 Supabase service 随迁移切片消除 any；业务类型移回 types | 依赖 P1-03，不做全仓一次性重构 |
| P2-05 | 异步 action 的 pending/error/确认/竞态处理不一致；数据库错误常被原样透传 UI | Library、Archive、Album List、各 feature services | 可能重复写、旧响应覆盖新筛选、未处理 rejection，并泄露表/policy 细节 | 各 feature 小切片引入稳定业务错误码、request id/Abort、pending/confirm；不要先造大框架 | 随每个 P0/P1 修复完成 |
| P2-06 | 测试覆盖广但失败注入、真实 PostgreSQL grant/policy 和关键数据契约覆盖不足；部分测试验证错误行为 | Album/Library/Import tests；`server/test` | “测试绿”不等于数据安全，真实权限仍依赖历史手工验收 | 优先契约/失败回滚/三角色测试；增加临时 PG 集成层；结构断言只保留必要部分 | 随 P0 修复补齐 |
| P2-07 | 多个文件远超项目建议规模并跨 feature 导入权限能力 | `inbox.service.ts` >1000 行；`ArchivePage.tsx` 803；`albums.service.ts` 735；`AlbumListPage.tsx` 670 | 维护、测试和迁移风险集中；Auth/role 被 Inbox 内部实现绑架 | 先把 auth/role 移到合法公共边界；随 API/页面切片拆分，不做仓库级重构 | 依赖目标 API 边界稳定 |
| P2-08 | 文档已失去当前快照作用；README/BACKEND_PLAN/DATA_MIGRATION_PLAN/PERMISSIONS_AUDIT 均有已过时事实 | `PROJECT_STATUS.md`、`NEXT_TASKS.md`、`SESSION_HANDOFF.md` 及相关 docs | 新会话会从错误阶段开始，历史测试容易被误当当前结果 | 本报告作为新基线；三状态文档 EOF 明确覆盖旧索引；后续独立压缩/归档历史，不混业务改动 | 本轮先完成最小收口 |
| P2-09 | 完整依赖审计有两个开发链 high；生产依赖为 0 | `package-lock.json` 中 postcss/nanoid | 本地 dev server 风险需要处理，但不是线上生产 P0 | 单独做最小 lockfile 升级、全量验证和回滚；不借机升级整套工具链 | 放在稳定门禁之后 |

### P3 — UI / UX

| ID | 当前状态与具体问题 | 涉及文件 / 模块 | 为什么需要处理 | 推荐解决方式 | 依赖 / 影响 |
| --- | --- | --- | --- | --- | --- |
| P3-01 | 390×844 下主导航自动定位当前项后，首个 Backstage 导航只露出尾部，缺少滚动提示 | `AppShell.tsx/.css` | 导航仍可操作，但首项可发现性差 | 调整 initial scroll/scroll padding/边缘渐隐；保留当前项可见且不截断首尾 | 在核心数据问题后处理 |
| P3-02 | Guest 仍看见 Songs 和 Library 写表单；提交后才由 service 拒绝 | `SongListPage.tsx`；`LibraryPage.tsx` | 与权限文档的可见性要求不一致，制造注定失败的交互 | 统一 auth/role context 后按矩阵隐藏或禁用并说明原因 | Library 依赖 P0-02 权限决策 |
| P3-03 | Album hero 在 loading 时显示固定 55，并把任意集合包装成固定“2025 Metal Top N” | `AlbumListPage.tsx` | 统计和语境会误导，和真实 collection 数据脱节 | hero 使用当前 collection metadata；loading 使用未知/骨架，不造数字 | 列表契约稳定后处理 |
| P3-04 | i18n 只覆盖部分界面，Backstage/Auth/Archive/Album hero 仍有硬编码文案 | 对应页面与 `messages.ts` | 中英切换会出现混合语言 | service 输出错误码，页面统一翻译；按页面切片迁移 | P2-05 后更容易统一 |
| P3-05 | `SearchableDropdown` ARIA/listbox 语义不完整，Album 又重复实现两套下拉 | `SearchableDropdown.tsx`；`AlbumListPage.tsx` | 键盘与读屏行为可能漂移 | 明确是 action list 还是 combobox；实现完整 selected/active/keyboard，Album 复用验证组件 | 独立可访问性切片 |
| P3-06 | 设计 token 与基础控件迁移仍半完成，依赖全局 temporary shim 和大量裸控件 | `global.css:56-76`；feature CSS；AGENTS | 当前视觉可用，但主题、Focus 和错误态维护成本较高 | 更新真实技术状态；按页面收敛，不做全仓换色/换控件 | 不先于 P0/P1 |

### P4 — 后续优化

| ID | 当前状态与具体问题 | 涉及文件 / 模块 | 推荐方向 | 依赖 |
| --- | --- | --- | --- | --- |
| P4-01 | 所有 route eager import，主 chunk 约 669 kB | `App.tsx:4-17`、Toolbox/PDF | 增加 ErrorBoundary/loading fallback 后，优先 lazy Toolbox/PDF 和 Archive Import | 核心路由稳定后 |
| P4-02 | `.tmp/`、`output/` 产物策略和换行策略未统一 | `.gitignore`、`.gitattributes`、现有日志/截图 | 独立清理任务明确保留/忽略规则，不删除用户文件；统一换行 | 用户确认后 |
| P4-03 | 开发依赖需最小升级，Import 将来可能需要 Worker/队列与审计留存 | lockfile、未来 server/import | 先最小依赖修复；只有真实后台任务需求出现后才引入队列/Worker | 稳定 API 后 |
| P4-04 | Tauri、MFA、CAPTCHA、高级统计、AI 和推荐均非当前门槛 | 规划文档 | 保持延期；以真实滥用和 Web MVP 稳定为触发条件 | 最后阶段 |

## 5. 文档一致性结论

以下旧事实已明确过时，不能继续作为新会话起点：

- `AGENTS.md` 仍写 Radix 未引入、Supabase 是当前唯一后端、MVP Phase 1 / Practice First，并继承 Node 8 默认；实际已引入 Radix Select、Fastify、自建 PostgreSQL，运行要求 Node 20.20.2。
- `README.md` 仍以 Supabase local setup/Test Login 为主，并称 API Phase 0 只暴露 health；实际已有 database health、migration 和 Session 只读解析。
- `BACKEND_PLAN.md` 的目录、路由、管理员角色来源和阶段状态落后于代码。
- `DATA_MIGRATION_PLAN.md` 仍把 Phase A 真实审计列为下一步，实际本机快照、目标库和两个身份 migration 已推进。
- `PERMISSIONS_AUDIT.md` 关于 Album/Archive 未有 service guard 的结论已被后续代码修复；但 Genres、Media、external_sources 和目标数据库权限尚未纳入。
- 三份状态文档长期 append-only：文件头是旧阶段，真正当前状态只在 EOF。自本报告起，旧“当前任务索引/交接”全部视为历史。

## 6. 新 Roadmap

总依赖：

```text
Phase 0 数据与权限止血
  -> Phase 1 自建架构与身份/数据库基础
    -> Phase 2 核心业务 API 与切换
      -> Phase 3 UI/UX 完整性
        -> Phase 4 工程门禁与文档治理
          -> Phase 5 非必要优化
```

每个行为修复必须在同一任务补定向测试；“测试和工程质量放在 Phase 4”只指统一门禁、CI、覆盖率和系统化治理，不表示前面可以不测试。

### Phase 0：数据与权限止血

| 顺序 | 单会话任务 | 完成定义 | 依赖 |
| --- | --- | --- | --- |
| R0-01 | 修复 Album 编辑清空 `artist_id` | 组件与 service RED→GREEN；编辑非艺人字段保持原关联；定向测试+build 通过 | 无，**唯一下一任务** |
| R0-02 | 定义 Media 权限与关联语义 | `PERMISSIONS.md` 明确 media anon/user/admin；确认单/多关联和事务边界，不先做上传 | R0-01 |
| R0-03 | 修复 Library 多关联与非原子写入 | API/RPC 单事务或明确暂缓写入；失败回滚和多关联测试 | R0-02 |
| R0-04 | 收紧 `external_sources` public 暴露 | 只读审计、白名单公开视图/列级权限、三角色验证 | 无；需数据库授权窗口 |
| R0-05 | 收紧 Genres 与 Song 关联 RLS | 新 migration；跨 owner 污染测试；同步目标权限矩阵 | R0-04 可并行，但一次只做一个 migration |
| R0-06 | 冻结并重设 Import commit 边界 | UI/service 不再执行非事务正式 commit；完成单 job API 事务设计 | R0-04/R0-05 |
| R0-07 | 修复 migration/runtime 最小权限入口 | migrator 示例、DB 侧 preflight、列级 Session 验证权限、catalog tests | 下一条 migration 前 |
| R0-08 | 收口当前工作区版本基线 | 排除临时日志/截图；按逻辑分组复核；仅经用户授权后提交/推送 | R0-01 至 R0-07 按风险分批，不把所有任务堆成一个提交 |

### Phase 1：自建架构与身份/数据库基础

| 顺序 | 单会话任务 | 完成定义 | 依赖 |
| --- | --- | --- | --- |
| R1-01 | 唯一写入源与目标 DB 权限 ADR | 明确 cutover、停写、回滚、API guard+DB约束/RLS、连接池上下文 | R0-07 |
| R1-02 | 可重复 target DB bootstrap | 从空库创建角色、metadata、auth 与业务 schema 基线；不含真实数据 | R1-01 |
| R1-03 | Auth 兼容矩阵与浏览器载体决策 | 注册/验证/Magic Link/anonymous 保留或退役；Bearer 内存或 HttpOnly Cookie+CSRF 定稿 | R1-01 |
| R1-04 | Login/Logout/Logout-all 第一实现切片 | 密码适配器、失败计数、Session 创建/撤销、idle timeout；无真实用户迁移 | R1-03、依赖获用户批准 |
| R1-05 | Register/verify/resend 与 reset 切片 | 默认 user、防枚举、一次性 token、真实邮件适配器；SMTP 未验收不标完成 | R1-04 |
| R1-06 | Storage 目标契约 | 对象键、manifest、SHA-256、权限、上传/下载/删除补偿和迁移演练规则 | R1-01 |

### Phase 2：核心业务 API 与切换

| 顺序 | 单会话任务 | 完成定义 | 依赖 |
| --- | --- | --- | --- |
| R2-01 | Public Artists Read API | anon/user/admin 只读契约、分页、错误和 DB 权限测试 | R1-02/R1-04 |
| R2-02 | Public Albums Read API | 保留 artist/collection/style 关系；前端单读源切换 | R2-01 |
| R2-03 | Public Archive Read API | collection/item/target public 层级一致 | R2-02 |
| R2-04 | Songs 私有 CRUD API | owner 隔离、artist relation、前端单读写源切换 | R1-04/R2-01 |
| R2-05 | Practice 私有 CRUD/History/Statistics API | owner 隔离、songId 统计、提交幂等 | R2-04 |
| R2-06 | Media + Storage API | 上传下载、事务关联、补偿清理、权限矩阵 | R1-06/R0-03 |
| R2-07 | Import preview/review API | SSRF/redirect/timeout/体积/数量/schema 限制；单 job 状态 | R2-03 |
| R2-08 | Import commit API | 单事务、幂等、失败恢复、保留 committed summary | R2-07 |
| R2-09 | 全量迁移演练与正式 cutover | 至少两次可重复演练、数量/校验和/权限/回滚验证；禁止双写 | R2-01 至 R2-08 |

### Phase 3：UI / UX 完整性

- R3-01：恢复或重新定位 Artist 列表真实入口，并补 Song↔Artist / Practice 艺人上下文。
- R3-02：Backstage 使用真实聚合或诚实空态；明确 Inbox 恢复/删除/继续暂停。
- R3-03：统一 Auth context、退出失败、Guest 写表单、重复提交、保存后 reset 和错误提示。
- R3-04：移动导航首尾可发现性与 390×844 回归。
- R3-05：按页面补 i18n、Dropdown a11y、loading/error/empty 统一和基础控件收敛。

### Phase 4：工程门禁与文档治理

- R4-01：修复默认并行全量测试稳定性；固化 Node 20.20.2 与统一 `verify`。
- R4-02：增加最小 CI、lint/typecheck、关键 E2E 和覆盖率策略。
- R4-03：新 API typed client/runtime schema；随迁移消除 Supabase `any`、mock 生产类型和巨型 service/page。
- R4-04：压缩/归档三份历史状态文档，更新 README、AGENTS、BACKEND_PLAN、DATA_MIGRATION_PLAN、PERMISSIONS_AUDIT。

### Phase 5：非必要优化

- R5-01：按路由 lazy load，优先 Toolbox/PDF 和 Import。
- R5-02：最小升级开发依赖并复验；整理 `.tmp/output` 与换行策略。
- R5-03：仅在真实需要时引入后台 Worker/队列、审计留存、MFA/CAPTCHA。
- R5-04：Web MVP 稳定后再评估 Tauri、高级统计、AI、推荐和社区能力。

## 7. 下一轮唯一任务

只执行 **R0-01：修复 Album Detail 编辑时清空现有 `artist_id`**。

范围限制：

- 只读取/修改 Album detail type、page、service 及对应测试。
- 先补能证明“编辑标题/年份/类型/备注不改变 artist relation”的 RED 测试，再做最小修复。
- 不增加艺人选择器，不修改 UI 主题、路由、权限、Migration 或真实数据。
- 使用 Node.js v20.20.2；运行 Album 定向测试与 `npm run build`。
- 当前工作区不干净，必须保留其他所有改动；未经用户要求不提交、不推送。
