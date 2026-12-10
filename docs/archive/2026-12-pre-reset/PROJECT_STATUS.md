# RockRoll 项目状态

更新时间：2026-07-20

## 当前阶段

RockRoll 处于 MVP Phase 1，当前策略仍是 Practice First。

匿名旅行者导入进入新的公共资料库模型：导入后的正式资料面向匿名访问公开可读，但导入、确认计划和正式提交仅允许管理员执行。

## 本轮完成：公共可读资料库与管理员正式导入 MVP

完成范围：

- 新增管理员角色模型：`profiles.role`，默认 `user`，支持 `admin`。
- 新增 `public.is_public_library_admin(user_id uuid)`，用于 RLS 判断管理员权限。
- 给 `artists`、`albums`、`archive_collections`、`archive_items`、`external_sources` 增加 `visibility`，默认 `private`。
- 调整 RLS：`visibility = 'public'` 的正式资料与外部来源映射允许 `anon` / `authenticated` 读取。
- 正式资料和公共外部来源映射的 public 写入仅允许管理员；普通用户不能创建 public 数据。
- 导入工作流表 `import_jobs`、`import_candidates`、`import_drafts`、`import_review_items` 收紧为管理员私有操作。
- 新增 `getCurrentUserImportRole`，从 `profiles.role` 判断当前导入权限。
- 新增 `commitPublicImportReviewPlan`，按 Review plan 顺序将确认项写入公共正式资料：Artist -> Album -> Archive Collection -> Archive Item。
- 正式导入写入 `visibility = 'public'`，并写入 `external_sources.visibility = 'public'` 作为去重映射。
- `skip` 项不会导入；已有公共 external source 会复用，不重复创建。
- Inbox Review plan 增加前端分页，每页 25 条。
- 仅管理员显示 `Commit public import` 按钮；普通用户和匿名用户不显示。
- 未使用 service role key，未绕过 RLS，未做批量抓取、转码、队列或后台 worker。

修改文件：

- `supabase/migrations/20260706034529_public_library_admin_import.sql`
- `src/features/inbox/inbox.types.ts`
- `src/features/inbox/inbox.service.ts`
- `src/features/inbox/inbox.service.test.ts`
- `src/features/inbox/InboxPage.tsx`
- `src/features/inbox/InboxPage.test.tsx`
- `src/features/inbox/InboxPage.css`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：

```powershell
npm test -- --run src/features/inbox
npm run build
```

结果：`src/features/inbox` 4 个测试文件、28 个用例通过；TypeScript build 与 Vite production build 通过。Vite 仍提示 chunk 超过 500 kB，这是既有打包体积提示，不影响本轮功能。

未执行：

- 未执行真实 Supabase 远程写入验证。
- 未执行 migration apply / push。
- 未启动浏览器做本轮视觉截图；本轮主要是权限、service 和分页行为，已用 UI 测试覆盖。

## 追加完成：专辑按导入集合浏览

完成范围：

- `/albums` 暂时屏蔽手动新增专辑表单，专辑入口统一指向导入收件箱。
- `/albums` 改为按导入集合分组展示；每个导入集合使用 `archive_collections.title` 作为大标题。
- 集合内专辑按照 `archive_items.position` 排序。
- 排序必须严格保留来源链接原始排名；年份型榜单也不按发行年份重新排序。
- 专辑卡片展示排名、封面、作者、发行年份、曲风和导入评语。
- 封面、曲风、评语优先从 `external_sources.raw_payload.metadata` 读取；没有导入元数据时回退到条目备注或专辑 notes。
- 新增曲风筛选，当前基于已加载专辑的导入元数据 `styles` 做前端筛选。
- 未新增数据库表，未新增 migration。

设计文档：

- `docs/superpowers/specs/2026-07-06-album-import-collection-view-design.md`

验证：

```powershell
npm test -- --run src/features/albums
```

结果：`src/features/albums` 3 个测试文件、17 个用例通过。

## 追加完成：专辑作者绑定修复与集合内分页

完成范围：

- 修复正式导入专辑时作者被统一绑定到第一位艺人的问题。
- 正式提交现在按专辑导入元数据里的 `artistName` 匹配已创建或已匹配的艺人 ID；匹配不到时保持 `artist_id = null`，不再用第一个艺人兜底。
- `/albums` 每个导入集合增加 25 张 / 页的分页，分页只切片展示，不改变集合内原始排名顺序。
- 分页文案显示当前展示范围与总数，例如“显示第 1-25 张，共 26 张专辑”。
- 恢复 `src/i18n/messages.ts` 为正常 UTF-8 中文文案，并补齐专辑分页与档案条目分页文案。

验证：

```powershell
npm test -- --run src/features/inbox/inbox.service.test.ts
npm test -- --run src/features/albums/AlbumListPage.test.tsx
npm test -- --run src/features/inbox src/features/albums
npm run build
git diff --check -- src/features/inbox/inbox.service.ts src/features/inbox/inbox.service.test.ts src/features/albums/AlbumListPage.tsx src/features/albums/AlbumListPage.test.tsx src/features/albums/AlbumListPage.css src/i18n/messages.ts
```

结果：Inbox / Albums 相关 7 个测试文件、56 个用例通过；生产构建通过。Vite 仍提示 chunk 超过 500 kB，这是既有打包体积提示。`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。

## 追加完成：专辑页排版整理与错绑作者显示修正

完成范围：

- `/albums` 页面重排为紧凑资料库视图：顶部工具栏、集合摘要、分页控制、专辑行式索引分层展示。
- 长来源 URL 不再直接撑开页面，改为“查看来源 / Open source link”短链接。
- 集合描述限制展示行数，避免长文案把首屏挤乱。
- 专辑卡片改为行式布局：排名、封面、标题/作者/年代/曲风、评语分列展示；窄屏下自动堆叠。
- 专辑集合页优先使用导入元数据里的 `artistName` 展示作者，缓解历史数据中 `albums.artist_id` 已经错绑导致的作者显示错误。

验证：

```powershell
npm test -- --run src/features/albums
npm test -- --run src/features/inbox/inbox.service.test.ts
npm run build
```

结果：Albums 相关 3 个测试文件、19 个用例通过；Inbox service 16 个用例通过；生产构建通过。Vite 仍提示 chunk 超过 500 kB。

## 追加完成：Inbox 无草稿一键导入流程

完成范围：

- Inbox 导入页面改为只暴露 `URL 预览 -> 完整导入预览数据` 的主流程。
- 页面不再展示导入草稿列表、候选索引、保存草稿按钮、生成确认计划按钮、Review plan 表格和跳过 / 恢复操作。
- 预览成功后展示艺人、专辑、档案条目、跳过曲目的总数。
- 预览专辑样例限制为 3 张，避免大榜单预览撑开页面。
- 管理员点击完整导入时，前端内部仍按既有安全链路执行：保存候选草稿 -> 生成 Review plan -> 提交公共导入。
- 普通用户和匿名用户仍只能预览，不显示完整导入按钮。
- 提交成功后清空 URL 和预览，显示创建 / 匹配 / 跳过数量摘要。
- 服务层草稿、Review plan、正式提交能力保留，便于后续做状态追踪和失败补偿。

涉及文件：

- `src/features/inbox/InboxPage.tsx`
- `src/features/inbox/InboxPage.test.tsx`
- `src/features/inbox/InboxPage.candidate-index.test.tsx`（删除）
- `src/i18n/messages.ts`

验证：

```powershell
npm test -- --run src/features/inbox/InboxPage.test.tsx
npm test -- --run src/features/inbox
npm run build
```

结果：InboxPage 5 个用例通过；Inbox 5 个测试文件、36 个用例通过；生产构建通过。Vite 仍提示既有 chunk size 警告。

补充验证：

```powershell
npm test -- --run src/features/albums
npm test -- --run src/features/inbox
npm test -- --run src/features/archive
npm run build
git diff --check -- src/features/albums src/features/inbox src/features/archive src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：Albums 3 个测试文件、26 个用例通过；Inbox 5 个测试文件、36 个用例通过；Archive 3 个测试文件、20 个用例通过；生产构建通过。Vite 仍提示既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。

本次验证中发现 Albums 懒加载后集合标题同时出现在下拉选项和页面标题中，导致测试文本查询歧义；已将 `AlbumListPage.test.tsx` 中对应断言收紧为 `heading` 查询，未修改产品逻辑。

## 追加完成：Inbox 大批量导入 Bad Request 与响应速度优化

完成范围：

- 定位导入后 `Bad Request` 的高风险来源：大榜单导入时，候选保存、Review plan 生成和 external source 预取会形成过大的 PostgREST 请求。
- `saveImportCandidatesDraft` 改为按 200 条分块写入 `import_candidates`，避免一次性上传过大 payload。
- `createImportReviewPlan` 改为按 200 条分块 upsert `import_review_items`，并且不再在生成阶段 `.select()` 回传全部 Review plan 明细。当前一键导入页面不需要这些明细，减少大响应和等待时间。
- `findPublicExternalEntityIdsByType` 对 `source_id in (...)` 改为 200 条分块查询，避免 URL 查询参数过长导致 PostgREST 400。
- 删除 import job 时也按 200 条分块执行 `.in('id', ...)`，避免后续多 job 清理时出现同类问题。
- 针对分块后响应变慢的问题，候选保存、Review plan upsert 和 external source 分块预取改为最多 3 路受限并发；保留 200 条分块上限，避免重新放大 PostgREST 请求。
- 新增大批量测试覆盖 401 条候选保存、803 条 Review plan 写入、401 条 external source 预取分块，以及 Review plan 分块写入不再串行排队。

涉及文件：

- `src/features/inbox/inbox.service.ts`
- `src/features/inbox/inbox.service.test.ts`

验证：

```powershell
npm test -- --run src/features/inbox/inbox.service.test.ts
npm test -- --run src/features/inbox
npm test -- --run src/features/albums
npm test -- --run src/features/archive
npm run build
git diff --check -- src/features/inbox src/features/albums src/features/archive src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：Inbox service 24 个用例通过；Inbox 5 个测试文件、39 个用例通过；Albums 3 个测试文件、26 个用例通过；Archive 3 个测试文件、20 个用例通过；生产构建通过。Vite 仍提示既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。

## 追加进展：删除草稿、档案袋展示与专辑集合懒加载

完成范围：

- Inbox 新增删除导入草稿能力，删除 `import_jobs` 记录时依赖现有外键级联删除候选索引和 Review plan，不额外绕过 RLS。
- Inbox 页面增加删除草稿入口，用于清理错误、重复或不需要继续导入的草稿。
- Archive 集合列表的来源列改为展示来源名称，并在存在 `sourceUrl` 时提供短链接，避免长 URL 或长文案撑开列表。
- Archive 集合描述增加行数限制，降低首屏被长描述挤占的问题。
- Albums 服务对大量 album id 的 `.in()` 查询增加分块，避免 PostgREST URL 过长导致 `/albums` 出现 `Bad Request`。
- Albums 已开始改为先加载“榜单分类 / 集合标题”，再按用户选中的标题加载该集合专辑，减少一次性加载大量集合造成的请求和渲染压力。
- 修正 `/albums` 集合分页只在前端展示分页的问题：集合详情现在使用 Supabase `.range()` 按页读取 `archive_items`，首屏只加载当前页 25 条专辑及其 external metadata，同时保留 `count` 显示总数。
- Albums 集合详情中的 album rows 与 external metadata 分块查询改为受限并发，并且两类查询并行启动，避免 496 条集合加载时按 album 分块和 metadata 分块串行排队。
- Albums 曲风筛选已覆盖完整集合：页面使用集合级 `availableStyles` 生成下拉选项，选择曲风后按完整集合 metadata 过滤，再只加载筛选结果当前页的专辑详情。
- 正式提交导入时，若 `archive_item` 已存在且本次 Review plan 带有非空评语，会回填 `archive_items.note`，修复“预览集合有评语，导入后专辑列表显示暂无笔记”的重复导入场景。
- Anontraveler 预览修正无 `_id` 榜单条目的 external id 生成：同专辑跨不同榜单时，专辑实体仍复用，但榜单条目按 `versionId + position + albumExternalId` 独立保留，避免数量被误去重。
- 针对真实链接 `https://www.anontraveler.com/rank/version/5e9fb16311ee091e615c2a7f` 继续修正：即使来源 item 有 `_id`，`archive_item` external id 也会带上榜单命名空间，避免不同榜单复用 item id 时被入库匹配为同一条目。
- 修复同一集合重复导入时触发 `archive_items_collection_id_entity_type_entity_id_key` 的问题：当新版 archive item source id 未命中旧 external source，但同集合已存在同一 album 条目时，提交会复用旧 `archive_items`、更新评语并补写新 external source 映射，不再重复插入。
- 修复大榜单正式提交只读取前 1000 条 Review plan 的问题：提交阶段现在分页读取全部 `import_review_items`，避免大型 Anontraveler 榜单只写入前段 artist/album 后，archive item 只剩少量被处理。
- 已只读核查真实数据：`5e9fb16311ee091e615c2a7f` 预览应有 496 条 album archive item；历史曾出现 Supabase 集合只有 80 条的部分写入状态，当前复核已补齐为 496 条正式 `archive_items`，不是 `/albums` 页面二次去重。

验证状态：

- 删除草稿、Archive 展示修正、Albums Bad Request 分块在本轮早些时候曾使用 Node 20 执行过相关测试和构建，结果通过。
- 评语回填修复已执行 `npm test -- --run src/features/inbox/inbox.service.test.ts`，结果 19 个用例通过。
- 同集合重复导入唯一约束修复已执行 `npm test -- --run src/features/inbox/inbox.service.test.ts`，结果 20 个用例通过。
- 大 Review plan 分页提交修复已执行 `npm test -- --run src/features/inbox/inbox.service.test.ts`，结果 21 个用例通过。
- 同专辑跨榜单条目去重修复已执行 `npm test -- --run src/features/inbox/anontraveler.service.test.ts`，结果 6 个用例通过。
- 针对来源 item `_id` 复用的补充测试已执行 `npm test -- --run src/features/inbox/anontraveler.service.test.ts`，结果 7 个用例通过。
- 已执行 `npm test -- --run src/features/inbox`，结果 6 个测试文件、49 个用例通过。
- 已执行 `npm run build`，生产构建通过；Vite 仍提示既有 chunk size 警告。
- Albums 服务端分页、分块并发与全集合曲风筛选已执行 `npm test -- --run src/features/albums`，结果 3 个测试文件、31 个用例通过。
- 已执行 `npm test -- --run src/features/inbox`，结果 5 个测试文件、39 个用例通过。
- 已执行 `npm test -- --run src/features/archive`，结果 3 个测试文件、20 个用例通过。
- 已执行 `npm run build`，生产构建通过；Vite 仍提示既有 chunk size 警告。

涉及文件：

- `src/features/inbox/inbox.service.ts`
- `src/features/inbox/inbox.service.test.ts`
- `src/features/inbox/InboxPage.tsx`
- `src/features/inbox/InboxPage.test.tsx`
- `src/features/archive/ArchivePage.tsx`
- `src/features/archive/ArchivePage.css`
- `src/features/archive/ArchivePage.test.tsx`
- `src/features/albums/album.types.ts`
- `src/features/albums/albums.service.ts`
- `src/features/albums/albums.service.test.ts`
- `src/features/albums/AlbumListPage.tsx`
- `src/features/albums/AlbumListPage.test.tsx`
- `src/features/albums/AlbumListPage.css`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

## 追加完成：Archive 新增集合 URL 预览导入

完成范围：

- `/archive` 新增集合入口改为优先支持 Anontraveler 榜单 URL 预览导入。
- 输入 URL 后可先预览集合标题、说明、档案条目数、专辑数、跳过曲目数和前 3 条专辑样例。
- 预览专辑样例已展示封面、年代、专辑类型、曲风、作者、标题和评语，便于导入前快速判断数据质量。
- 预览成功后允许在导入前自定义集合标题与说明；自定义内容只覆盖 `archive_collections` 展示元数据，不改变来源 URL、external id 和去重身份。
- 管理员点击导入集合时，页面复用 Inbox 现有导入链路：保存候选 -> 生成 Review plan -> 正式提交公共导入。
- 普通用户和匿名用户仍不能执行导入写入；导入按钮只在管理员角色下展示。
- 手动新增 / 编辑集合能力保留为备用入口，避免丢失非 URL 来源集合的最小维护能力。
- 未新增数据库表，未新增 migration，未引入新的后端或 service role。

涉及文件：

- `src/features/archive/ArchivePage.tsx`
- `src/features/archive/ArchivePage.css`
- `src/features/archive/ArchivePage.test.tsx`
- `src/i18n/messages.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：

```powershell
npm test -- --run src/features/archive/ArchivePage.test.tsx
npm test -- --run src/features/archive
npm test -- --run src/features/inbox
npm test -- --run src/features/albums
npm run build
git diff --check -- src/features/archive src/features/inbox src/features/albums src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：ArchivePage 6 个用例通过；Archive 3 个测试文件、21 个用例通过；Inbox 5 个测试文件、39 个用例通过；Albums 3 个测试文件、31 个用例通过；生产构建通过。Vite 仍提示既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。

## 追加完成：共享导入结果摘要

完成范围：

- Inbox 一键导入成功后新增导入摘要，展示 preview 档案条目数、保存候选数、Review plan 确认项数和最终提交结果数。
- Archive URL 导入成功后使用同一口径展示导入摘要，便于对比两个入口的数量差异。
- 摘要不改变导入链路，只读取现有 `saveImportCandidatesDraft.savedCount`、`createImportReviewPlan.plannedCount` 和 `commitPublicImportReviewPlan` 返回值。
- 这属于最小结果状态追踪：能定位数量差异出现在哪个阶段，但还不是数据库级任务状态或失败恢复机制。

涉及文件：

- `src/features/inbox/InboxPage.tsx`
- `src/features/inbox/InboxPage.test.tsx`
- `src/features/archive/ArchivePage.tsx`
- `src/features/archive/ArchivePage.test.tsx`
- `src/i18n/messages.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：

```powershell
npm test -- --run src/features/inbox/InboxPage.test.tsx
npm test -- --run src/features/archive/ArchivePage.test.tsx
npm test -- --run src/features/inbox
npm test -- --run src/features/archive
```

结果：InboxPage 5 个用例通过；ArchivePage 6 个用例通过；Inbox 5 个测试文件、39 个用例通过；Archive 3 个测试文件、21 个用例通过。

## 追加完成：Archive 档案集合索引卡片化

完成范围：
- `/archive` 档案集合索引从横向表格改为可展开卡片。
- 集合卡片默认不展开，只在摘要行展示标题、来源和集合类型。
- 展开后显示集合说明、来源短链接、打开集合、编辑和删除操作。
- 保留原有集合详情跳转、编辑、删除和 URL 导入能力，不改动数据模型、后端接口或 RLS。

验证：
```powershell
npm test -- --run src/features/archive/ArchivePage.test.tsx
npm test -- --run src/features/archive
npm test -- --run src/features/archive src/features/inbox src/features/albums
npm run build
git diff --check -- src/features/archive src/features/inbox src/features/albums src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：ArchivePage 6 个用例通过；Archive 3 个测试文件、21 个用例通过；Archive / Inbox / Albums 合计 11 个测试文件、91 个用例通过；生产构建通过。`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。浏览器截图检查因本机 Playwright 浏览器二进制缺失未完成，未执行 `npx playwright install`。

## 追加完成：Albums 集合与曲风筛选控件优化

完成范围：
- `/albums` 集合分类从原生下拉框改为可搜索的集合按钮列表。
- 集合列表支持手动上移 / 下移排序；排序仅影响当前页面本地显示顺序，不改数据库顺序或后端接口。
- 点击集合项仍复用现有 `getAlbumCollectionById` 服务端分页加载逻辑，并在切换集合时重置曲风筛选。
- 曲风筛选从原生下拉框改为可搜索的现有曲风按钮列表，保留“全部曲风”入口。
- 控件动画使用轻量 CSS transition，并支持 `prefers-reduced-motion: reduce`，未引入新动画库或 UI 框架。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/albums/AlbumListPage.test.tsx
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/albums
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { node .\node_modules\vite\bin\vite.js build }
git diff --check -- src/features/albums/AlbumListPage.tsx src/features/albums/AlbumListPage.css src/features/albums/AlbumListPage.test.tsx docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：AlbumListPage 14 个用例通过；Albums 3 个测试文件、33 个用例通过；生产构建通过。Vite 仍提示既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。当前受限沙箱下直接运行 `npm test` 会因 Node 访问 `C:\Users\Ashin` 被拒绝，因此本轮验证使用工作区 `.tmp` 作为 HOME / TEMP 并直接调用本地 `node_modules` 命令。

## 追加完成：弱化 Inbox 入口，统一 Archive 导入主路径

完成范围：
- 主导航 / 侧边栏已隐藏 Inbox / 收件箱入口，用户主路径聚焦到 Archive / 档案。
- `#inbox` hash route 保留，但不再打开完整导入页面，改为轻量停用提示页。
- 停用提示明确指向 `Archive / 档案 -> 新增集合` 进行 URL 导入。
- `src/features/inbox/InboxPage.tsx`、`inbox.service.ts`、`anontraveler.service.ts` 和相关测试全部保留。
- Archive 新增集合 URL 导入仍复用 Inbox 底层 service：preview -> candidates -> Review plan -> public commit。
- 未修改 Supabase migration，未修改 RLS，未使用 service role key，未新增依赖。
- 本次没有访问或抓取 `https://www.anontraveler.com/rank`，没有批量导入所有榜单。

Anontraveler 全榜单导入后续规划：
1. 榜单目录扫描：只保存榜单索引，不导入榜单条目。
2. 单榜单导入稳定化：确保 preview / candidates / review plan / committed 数量口径一致。
3. 批量队列导入：围绕 Archive 新增集合入口逐个榜单导入，支持失败记录、重试和幂等，暂不引入复杂 worker / 队列系统。

涉及文件：
- `src/app/shell/AppShell.tsx`
- `src/app/shell/AppShell.test.tsx`
- `src/App.tsx`
- `src/App.test.tsx`
- `src/features/inbox/InboxDisabledPage.tsx`
- `src/i18n/messages.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/app
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/App.test.tsx
```

结果：`src/app` 3 个测试文件、13 个用例通过；`src/App.test.tsx` 4 个用例通过。完整 Archive / Inbox / Albums / build 验证见本轮最终验证记录。

## 追加完成：Anontraveler 榜单目录扫描最小能力

完成范围：
- 新增 Anontraveler 榜单目录索引类型，字段包含 `title`、`versionId`、`sourceUrl`、`itemCount`、`status`、`discoveredAt`、`lastImportedAt`。
- 新增目录状态：`pending`、`imported`、`failed`、`skipped`。
- 新增纯解析能力：从目录 HTML 中识别 `/rank/version/:id` 和 `/rank/rank/:id` 链接，生成待导入目录项。
- 新增合并去重能力：以 `versionId` 为唯一身份，重复扫描只更新标题、来源 URL 和可选数量，不覆盖已有导入状态、首次发现时间和最近导入时间。
- 新增轻量扫描函数，仅支持 `https://www.anontraveler.com/rank` 入口，并且只请求目录页一次。
- 本次未访问真实 `https://www.anontraveler.com/rank`，测试全部使用 mock HTML / mock fetch。
- 本次不导入榜单条目，不调用 candidates / Review plan / commit，不新增 worker / 队列，不新增依赖，不修改 migration 或 RLS。

后续进入单榜单导入的方式：目录项只提供 `sourceUrl`；用户仍需在 Archive / 档案 -> 新增集合中预览并确认后，复用现有单榜单导入链路完成导入。

涉及文件：
- `src/features/inbox/anontraveler.types.ts`
- `src/features/inbox/anontraveler.service.ts`
- `src/features/inbox/anontraveler.service.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/inbox/anontraveler.service.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/inbox
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/archive
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/albums
```

结果：Anontraveler service 11 个用例通过；Inbox 5 个测试文件、43 个用例通过；Archive 3 个测试文件、21 个用例通过；Albums 3 个测试文件、33 个用例通过。

## 追加完成：Archive 新增集合串联 Anontraveler 目录选择

完成范围：
- Archive / 档案 -> 新增集合 的 URL 导入区域新增“扫描 Anontraveler 榜单目录”入口。
- 扫描固定入口 `https://www.anontraveler.com/rank`，复用现有 `scanAnontravelerRankDirectory`。
- 目录结果展示 title、itemCount 和 status。
- 用户选择某个榜单后，只把该项 `sourceUrl` 填入现有 Anontraveler URL 输入框。
- 选择目录项不会自动预览，不会自动导入，不会保存 candidates，不会生成 Review plan，不会 commit。
- 未落库，未修改 Supabase migration / RLS，未新增依赖或 worker / 队列。
- Archive 现有单榜单导入链路保持不变，用户仍需手动点击“预览集合”后再导入。

涉及文件：
- `src/features/archive/ArchivePage.tsx`
- `src/features/archive/ArchivePage.css`
- `src/features/archive/ArchivePage.test.tsx`
- `src/i18n/messages.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/archive/ArchivePage.test.tsx
```

结果：ArchivePage 7 个用例通过。完整 archive / inbox / albums / build 验证见最终验证记录。

最终验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/archive
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/inbox
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/albums
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { node .\node_modules\vite\bin\vite.js build }
git diff --check -- src/features/archive src/features/inbox src/features/albums src/app src/App.tsx src/App.test.tsx src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：Archive 3 个测试文件、22 个用例通过；Inbox 5 个测试文件、43 个用例通过；Albums 3 个测试文件、33 个用例通过；TypeScript build 与 Vite production build 通过。Vite 仍提示既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。

真实目录页验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; $outDir='.tmp\anontraveler-rank-verify'; node .\node_modules\typescript\bin\tsc src\features\inbox\anontraveler.service.ts --target ES2020 --module ES2020 --moduleResolution Node --lib DOM,DOM.Iterable,ES2020 --skipLibCheck --esModuleInterop --allowSyntheticDefaultImports --strict --outDir $outDir --noEmit false
node --input-type=module -e "const service = await import('./.tmp/anontraveler-rank-verify/anontraveler.service.js'); const requested = []; const originalFetch = globalThis.fetch; globalThis.fetch = async (url, options) => { requested.push({ url: String(url), accept: options?.headers?.accept ?? null }); return originalFetch(url, options); }; const items = await service.scanAnontravelerRankDirectory('https://www.anontraveler.com/rank', '2026-07-08T00:00:00.000Z'); console.log(JSON.stringify({ requestCount: requested.length, requested, count: items.length, samples: items.slice(0, 5), hasVersionIdAndSourceUrl: items.every((item) => Boolean(item.versionId && item.sourceUrl)) }, null, 2));"
```

结果：真实 `https://www.anontraveler.com/rank` 请求成功，请求次数为 1，且只请求目录页，未访问任何榜单详情页；当前 parser 解析数量为 0，前 5 条样例为空。因为本次严格只通过现有 `scanAnontravelerRankDirectory` 验证单次请求，未额外保存 HTML 正文；从结果可确认真实页面静态 HTML 中没有被当前 `<a href="/rank/version|rank/...">` 规则命中的目录项，下一步需要在仍只请求目录页一次的前提下捕获 HTML 结构，再按真实页面的数据承载方式最小修正 parser。

## 追加完成：Anontraveler 目录扫描改用真实目录 API

完成范围：
- 确认总榜单页目录数据来自 `https://www.anontraveler.com/api/rank/ranks/all/0`。
- `scanAnontravelerRankDirectory('https://www.anontraveler.com/rank')` 继续作为 Archive UI 的扫描入口，但内部只请求目录 API 一次。
- 从 `data.ranks` 映射目录项，字段使用 `_id` 作为 `versionId`，`title` 作为展示标题，`sourceUrl` 生成 `https://www.anontraveler.com/rank/rank/:id`。
- 本次不访问任何榜单详情页，不自动预览，不自动导入，不批量导入，不落库。
- 未修改 Supabase migration / RLS，未使用 service role key，未新增依赖。

真实 API 观察：
- 请求 URL：`https://www.anontraveler.com/api/rank/ranks/all/0`
- 请求次数：1
- 返回结构：`data.pages.total = 82`，`data.ranks` 当前页 10 条。
- 样例字段：`_id`、`title`、`desc`、`type`、`primary_img`、`ts_updated`、`styles`、`user_created`。
- 前 5 条标题：中国通俗音乐、日本音乐、荒岛余生、史上最佳泛重型专辑、土法炼钢。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/inbox/anontraveler.service.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/inbox
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/archive
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { node .\node_modules\vite\bin\vite.js build }
```

结果：Anontraveler service 12 个用例通过；Inbox 5 个测试文件、44 个用例通过；Archive 3 个测试文件、22 个用例通过；TypeScript build 与 Vite production build 通过。Vite 仍提示既有 chunk size 警告。

## 追加完成：Anontraveler 目录分页加载

完成范围：
- 新增目录分页结果类型，包含 `items`、`total`、`page`、`perPage`、`hasMore`。
- 新增 `scanAnontravelerRankDirectoryPage(page)`，按页请求 `https://www.anontraveler.com/api/rank/ranks/all/:page`。
- Archive 新增集合的目录扫描初始只加载 `/all/0`；点击“加载更多榜单”后逐页加载 `/all/1`、`/all/2`。
- 使用 API 返回的 `data.pages.total` 和 `perPage` 判断是否还有更多页。
- 追加目录项时按 `versionId` 去重，避免跨页重复显示。
- 加载完成后隐藏“加载更多榜单”。
- 用户选择目录项后仍只把 `/rank/rank/:id` 填入现有 URL 输入框。
- 不访问任何榜单详情页，不自动预览，不自动导入，不批量导入，不落库。
- 未修改 Supabase migration / RLS，未使用 service role key，未新增依赖。

验证：见本轮最终验证记录。

最终验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/inbox
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/archive
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/albums
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vite\bin\vite.js build }
```

结果：Inbox 5 个测试文件、46 个用例通过；Archive 3 个测试文件、23 个用例通过；Albums 3 个测试文件、33 个用例通过；TypeScript build 与 Vite production build 通过。Vite 仍提示既有 chunk size 警告。

## 追加完成：Archive 目录选择行为收束

完成范围：
- Archive 新增集合的 Anontraveler 目录选择现在只把榜单 URL 填入 URL 输入框。
- 选择目录项不再自动预览榜单详情，不会触发 candidates、Review plan 或正式导入。
- 选择新目录项时会清空旧预览、导入错误和导入摘要，避免把旧预览误认为当前选择结果。
- 这与当前产品路径保持一致：先扫描目录并选择 URL，再由用户明确点击“预览集合”。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/archive/ArchivePage.test.tsx
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/archive
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vite\bin\vite.js build }
```

结果：ArchivePage 8 个用例通过；Archive 3 个测试文件、23 个用例通过；TypeScript build 与 Vite production build 通过。Vite 仍提示既有 chunk size 警告。已启动本地 Vite 服务并确认 `http://127.0.0.1:5173` 返回 200；Playwright 截图因本机缺少浏览器二进制未完成，未执行 `npx playwright install`。

## 追加完成：权限矩阵收口文档

完成范围：

- 新增 `docs/PERMISSIONS.md`，作为后续 CRUD / 导入 / RLS 收口的最小权限矩阵。
- 明确 `anon`、`authenticated user`、`admin` 三类角色的默认能力。
- 明确 Practice 和 Songs / 曲目是普通登录用户可维护的核心私有 CRUD。
- 明确除 Practice 和 Songs / 曲目外，资料库、导入、确认、提交、匹配、回填、批量处理等写操作默认仅管理员。
- 明确 Archive / 档案正式资料查询可 public 开放，但写入、导入和维护必须管理员。
- 同步 `AGENTS.md`，要求权限变更前必须更新 `docs/PERMISSIONS.md`。
- 本次只做文档和规则收口，未修改运行时代码、migration 或 RLS。

验证：

```powershell
git diff --check -- AGENTS.md docs/PERMISSIONS.md docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：通过，仅有 Windows LF/CRLF 换行提示。

## 已完成能力摘要

- Practice progress fields 已接入 Supabase。
- Practice 正式 UI 已在真实 Supabase session 下通过 CRUD 验证。
- Inbox 支持匿名旅行者单 URL 公开 JSON 预览。
- Inbox 支持把匿名旅行者预览候选保存到 Import Inbox 草稿表。
- Inbox 支持删除导入草稿，并通过级联删除候选索引和 Review plan。
- Inbox 支持生成 Import Review Plan。
- Inbox 支持 Review Plan 跳过 / 恢复 create。
- Inbox 支持 Review Plan 分页。
- 管理员可将 Review Plan 正式提交为匿名可读的公共资料。
- `/archive` 已限制长描述展示，并为来源提供短链接。
- `/archive` 新增集合支持通过 Anontraveler URL 预览后直接导入，并允许导入前自定义标题和说明。
- `/archive` 档案集合索引已从横向表格改为默认折叠的可展开卡片；展开后显示说明、来源链接、打开集合、编辑和删除操作，减少首屏信息拥挤。
- Inbox 与 Archive 导入成功后都会展示同一口径的导入摘要，便于排查 preview / saved candidates / review plan / commit 数量差异。
- `/albums` 已按导入集合分组浏览，支持基于完整集合的曲风筛选。`/albums` 集合分类和曲风筛选控件已改为紧凑下拉选择器，默认只显示当前值，展开后再搜索和选择。
- `/albums` 已支持导入集合内服务端分页；首屏只请求当前页专辑，并保持来源排名顺序。
- `/albums` 已增加大批量 id 查询分块，降低 Bad Request 风险。
- 重复提交已存在导入条目时，Inbox 会用新 Review plan 中的非空评语回填 `archive_items.note`。
- 同一专辑出现在不同 Anontraveler 榜单时，预览会生成不同的 `archive_item` external id，避免跨榜单条目被合并。
- Anontraveler 榜单条目 external id 始终带榜单命名空间，来源 item `_id` 不再作为全局去重键使用。
- 同一集合重复提交时，如果旧 `archive_items` 已存在，会通过 collection + album 兜底匹配并补新 external source 映射，避免唯一约束冲突。
- 正式提交导入会分页读取全部 Review plan，支持超过 Supabase 默认返回上限的大型榜单。

## 当前风险

- 新 migration 需要应用到目标 Supabase 环境后，公共可读和管理员导入策略才会生效。
- 需要手动将管理员用户设置为 `profiles.role = 'admin'`。
- 新增权限边界要求：除 Practice 和 Songs / 曲目外，所有涉及 CRUD、导入、确认、提交、匹配、回填、批量处理的入口，默认仅管理员可见、可触发、可通过 RLS；Archive / 档案正式资料查询可公共开放，但写入必须明确管理员权限。
- 后续新增或调整任何资料库 / 导入相关功能前，必须先确认 anon、authenticated user、admin 的权限矩阵，不能只做前端按钮隐藏。
- 当前正式导入仍是前端顺序写入，多表提交不是数据库事务；如中途失败，可能出现部分写入，需要后续补偿/状态追踪。
- 候选保存、Review plan 生成和 external source 预取已使用 3 路受限并发缓解分块后的网络等待；真正的大幅提速仍需要后续考虑 RPC / 后台任务，把多表提交从前端往返迁移到数据库侧。
- Albums 全集合曲风筛选当前复用 `external_sources.raw_payload.metadata.styles`，筛选时会轻量读取全集合 item ids 与 external metadata；后续如数据规模继续增大，应升级为正式曲风索引表或预聚合字段。
- 历史已导入但缺少评语的 `archive_items` 不会自动批量迁移，需要重新提交对应导入计划或后续执行一次数据修正。
- Inbox 页面操作已简化为预览后一键完整导入；但正式导入仍需在真实 Supabase 环境继续验证大榜单补齐、重复导入和部分失败状态。
- Archive URL 导入复用 Inbox 前端三步链路，因此也继承“前端多表写入不是事务”的部分失败风险；当前摘要只能辅助定位阶段数量，后续仍需要数据库级任务状态和失败恢复。
- 历史已导入且作者绑定错误的专辑不会被本次代码自动修复，需要重新导入或执行一次数据修正。
- `/albums` 集合页已优先展示导入元数据作者，但这只是显示修正；底层 `albums.artist_id` 如果已经错绑，仍需要重新导入或单独数据修正。
- 专辑到艺人的关联当前按 `metadata.artistName` 匹配艺人名称，后续如果来源能提供明确 artist external id，应升级为 album -> artist external id 映射。
- 专辑封面与曲风当前仍来自 `external_sources.raw_payload`，后续如果要作为正式可查询字段，需要补充 schema。
- `match_existing` 的 UI / service 仍未完整实现。
- AI 候选笔记补全已纳入后续评估，但当前项目规则禁止主动开发 AI；实现前必须先确认 provider、隐私边界、权限、额度、审计和用户确认流程。
- 公共数据匿名可读，禁止在 public row 中保存私密字段、真实账号信息、内部备注或 token。

## 下一步建议

建议下一轮优先处理：

0. 权限矩阵已新增到 `docs/PERMISSIONS.md`；下一步对照矩阵盘点 Archive / Albums / Library / Import 的 UI、service、RLS 和测试缺口，再按小步任务落地。
1. 在真实 Supabase 数据上重新提交一次用户提到的榜单，确认旧 `archive_items.note` 被回填后 `/albums` 不再显示“暂无笔记”。
2. 在真实 Supabase 数据上导入两个包含相同专辑的不同榜单，确认 `albums` 可复用但 `archive_items` 数量按榜单条目保留。
3. `https://www.anontraveler.com/rank/version/5e9fb16311ee091e615c2a7f` 已只读验证为 496 条正式 `archive_items`；后续不要再把 80 条当作当前状态。
4. 选择另一个未导入或可安全重复导入的榜单，继续验证重复导入 note 回填、`Bad Request` 是否消失，以及 created / matched / skipped 摘要是否清晰。
5. 对已经报过唯一约束的集合重新提交一次，确认不再出现 `archive_items_collection_id_entity_type_entity_id_key`。
6. 验证 Albums 懒加载和 Archive 相关测试；若失败，先修复回归，再继续新功能。
7. 在真实 Supabase 环境验证 Archive URL 导入入口：同一链接的预览数量、正式写入数量和 `/albums` 展示数量应一致。
8. 排查 Inbox / Archive 共享导入流程：确认数量不一致是预期的 Review plan 项类型增加，还是保存 / 生成 / 提交存在重复或漏写。
9. 基于当前导入摘要做真实环境复测；如果仍出现部分失败，再补数据库级任务状态和失败恢复。
10. `match_existing` 的最小手动匹配 UI / service。
11. 评估 AI 候选笔记补全：仅在缺少来源评语 / 条目备注 / 用户笔记时提供草稿候选，用户确认后才可写入；不得自动覆盖既有笔记，不得发送私密数据。

## 追加完成：Albums 工具栏下拉框简化

完成范围：
- `/albums` 专辑工具栏的集合分类和曲风筛选从常驻展开列表改为紧凑下拉选择器。
- 默认状态只展示当前选择值，展开后显示搜索框和选项列表。
- 移除集合分类里的 Up / Down 手动排序按钮，减少工具栏冗余和首屏占用。
- 保留集合搜索、曲风搜索、选择集合后加载当前集合、选择曲风后按完整集合筛选的既有行为。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/albums/AlbumListPage.test.tsx
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/albums
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vite\bin\vite.js build }
```

结果：AlbumListPage 14 个用例通过；Albums 3 个测试文件、33 个用例通过；TypeScript build 与 Vite production build 通过。Vite 仍提示既有 chunk size 警告。浏览器截图仍受本机 Playwright 浏览器二进制缺失限制。

## 追加完成：权限落地审计

完成范围：
- 新增 `docs/PERMISSIONS_AUDIT.md`，对照 `docs/PERMISSIONS.md` 盘点 Archive / Albums / Import 的 UI、service 和 RLS 缺口。
- 确认 ArchivePage 手动集合 CRUD、集合编辑 / 删除、ArchiveDetailPage 条目 CRUD、AlbumDetailPage 编辑 / 删除仍需要 admin 可见性收口。
- 确认 Archive / Albums 写入 service 仍主要检查登录或 demo session，缺少 admin guard。
- 确认 import_* 写入链路 service 和 RLS 基本已按 admin-only 收口，但读取链路仍建议补显式检查或测试。
- 确认现有 public library RLS 已支持 public read，但 `artists`、`albums`、`archive_collections`、`archive_items`、`external_sources` 仍允许普通用户写 private 行，和新矩阵“资料库 CRUD 默认 admin-only”不一致。
- 本次只更新文档和任务状态，未修改运行时代码、migration 或 RLS。

验证：
```powershell
git diff --check -- docs/PERMISSIONS.md docs/PERMISSIONS_AUDIT.md docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：通过，仅提示 Windows 下 LF/CRLF 换行转换。

## 追加完成：权限落地 P0

完成范围：
- ArchivePage 非 admin 不再显示手动集合 CRUD 表单、集合编辑按钮和集合删除按钮；URL 预览与目录选择仍可用于只读预览，正式导入按钮继续仅 admin 可见。
- ArchiveDetailPage 非 admin 只读展示档案集合条目，不再显示新增 / 编辑 / 删除 archive item 的表单和按钮。
- AlbumDetailPage 非 admin 只读展示专辑详情，不再显示编辑 / 删除专辑入口。
- Archive service 的 collection / item 写函数新增 admin guard；普通登录用户不能通过 service 写入 archive collection 或 archive item。
- Albums service 的 create / update / delete 写函数新增 admin guard；普通登录用户不能通过 service 写入 album。
- Inbox service 的 import candidates、import draft jobs、import review items 读取函数新增 admin guard，避免只依赖 RLS。
- 新增 migration `supabase/migrations/20260708064649_restrict_public_library_writes_to_admin.sql`，收紧 `artists`、`albums`、`archive_collections`、`archive_items`、`external_sources` 写入 policy 为 admin-only，同时保留既有 public read policy。
- Demo mode 仍保留本地演示写入能力；真实 Supabase 路径必须通过 admin guard 和 RLS。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/archive src/features/albums src/features/inbox
```

结果：Archive / Albums / Inbox 合计 11 个测试文件、113 个用例通过。

未执行：
- 未 apply / push 新 migration 到真实 Supabase 环境。
- 未做真实 Supabase 普通用户写入拒绝验证。

## 追加验证：Archive 页面 HTTP 可达

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vite\bin\vite.js --host 127.0.0.1
Invoke-WebRequest -Uri http://127.0.0.1:5174/#archive -UseBasicParsing -TimeoutSec 5
```

结果：Vite 临时启动在 `http://127.0.0.1:5174/`，`/#archive` HTTP 返回 200，随后已停止 dev server。

未完成：当前会话没有可用 Browser 插件，项目也未安装 `playwright` 包；未执行目录扫描的真实点击 / 截图验证，未安装浏览器驱动。

## 追加完成：Archive 目录扫描真实浏览器验证

完成范围：
- 已安装 Playwright 并下载 Chromium 浏览器驱动。
- 使用 Chromium headless 打开 `http://127.0.0.1:5174/#archive`。
- 点击“Scan Anontraveler directory”，确认请求 `https://www.anontraveler.com/api/rank/ranks/all/0`。
- 点击“Load more ranks”，确认追加请求 `/api/rank/ranks/all/1`。
- 选择第一条榜单后，确认只填入 Anontraveler rank URL 输入框。
- 确认选择目录项不会自动预览、不会显示导入按钮、不会请求任何榜单详情页。
- 已补桌面和窄屏截图：`output/playwright/archive-directory-desktop.png`、`output/playwright/archive-directory-mobile.png`。

验证结果：
```json
{
  "firstCount": 10,
  "hasLoadMore": true,
  "optionCountAfterMore": 16,
  "urlValue": "https://www.anontraveler.com/rank/rank/644bca772bf0db963b0b5642",
  "hasPreviewTitle": false,
  "hasPreviewHeading": false,
  "importButtonVisible": false,
  "apiPages": ["/api/rank/ranks/all/0", "/api/rank/ranks/all/1"],
  "detailRequests": []
}
```

窄屏结果：`overflow = false`，扫描按钮和选择按钮均可见。

## 追加完成：共享导入计划数量明细

完成范围：
- `createImportReviewPlan` 返回值新增 `plannedCounts`，按 `artist`、`album`、`archive_collection`、`archive_item`、`song`、`media_asset` 拆分 Review plan 数量。
- Inbox 与 Archive 的一键导入成功摘要追加计划明细，避免 `planned` 数量大于 preview 时无法判断差异来自哪类实体。
- 该改动不改变导入链路、写入顺序、RLS 或 commit 行为，只补充结果状态可解释性。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/inbox src/features/archive src/features/albums
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vite\bin\vite.js build }
```

结果：Archive / Albums / Inbox 合计 11 个测试文件、113 个用例通过；TypeScript build 与 Vite production build 通过。Vite 仍提示既有 chunk size 警告。

当前 P0 / P1 状态：
- P0 权限落地已完成真实 Supabase 验证：`20260708064649_restrict_public_library_writes_to_admin.sql` 已应用到 linked remote，public library 相关表 RLS 已启用，普通 user 写入被 RLS 拒绝，admin 写入探针通过且已 rollback。
- P1 共享导入数量口径的本地可自动化覆盖已完成：preview / saved / planned / committed 摘要、planned 按实体类型拆分、Albums 服务端分页与完整集合曲风筛选均有测试。
- 真实大榜单 `5e9fb16311ee091e615c2a7f` 已完成只读验证：Anontraveler preview 为 496 个 album archive item；按当前映射 saved candidates 为 931（435 artist + 496 album），planned review items 为 1428（435 artist + 496 album + 1 archive_collection + 496 archive_item）；真实 Supabase 目标 collection 当前已有 496 条 album `archive_items`，已不再是历史 80 条部分写入状态。
- 真实大榜单补齐数量已确认；重复导入的 note 回填和 `Bad Request` 写入复测仍建议用另一个未导入或可安全重复验证的榜单继续验证。

真实 Supabase 权限验证：
```powershell
supabase db push --linked --dry-run
supabase db push --linked --yes
supabase migration list --linked
supabase db query --linked --file .tmp\verify-public-library-policies.sql
```

结果：`20260708064649` 已出现在 remote migration history；`artists`、`albums`、`archive_collections`、`archive_items`、`external_sources` 均启用 RLS；旧 owner/private 写入 policy 未残留为写入入口；事务内 RLS 探针显示普通 user 插入 artist / archive_collection 被 `42501` 拒绝，admin 插入 artist / album / archive_collection / archive_item / external_source 均通过；探针最终 rollback，确认测试数据残留为 0。

## 追加完成：`match_existing` service 基础

完成范围：
- 用户已确认新的真实榜单导入正常，当前不提前建设数据库级失败恢复或后台任务。
- 新增 `matchImportReviewItem`，允许管理员把 artist / album Review item 手动绑定到同类型的已有 public 正式实体。
- 匹配前会读取 Review item 的真实实体类型，并验证目标 public 实体仍存在；不允许手动匹配 archive collection / archive item，避免跨榜单误合并。
- 匹配成功后更新 `planned_action = 'match_existing'`、`target_entity_id`，并清空旧 skip / error 状态；后续 commit 继续复用已有正式实体并补 external source 映射。
- 非管理员、目标不存在、Review item 不存在或实体类型不支持时明确失败，不修改 Review item。
- 本次没有新增 migration，没有改变 Archive 一键导入主流程，也没有恢复 Inbox 页面入口。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/inbox/inbox.service.test.ts
```

结果：Inbox service 1 个测试文件、31 个用例通过。

## 追加完成：`match_existing` 最小管理员 UI

完成范围：
- 在 `/archive` 增加仅管理员可见的手动匹配区；Inbox 主入口继续保持停用。
- 该区读取既有 Review item，只展示 artist / album，明确排除 archive collection / archive item。
- 管理员填入已有 public 实体 ID 后，调用既有 `matchImportReviewItem`；匹配完成后显示已匹配目标。
- Archive 的 URL 预览与“一键导入”主流程、提交时机和权限模型均未改变。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/archive/ArchivePage.test.tsx
```

结果：ArchivePage 1 个测试文件、10 个用例通过。

## 进行中：本地 PDF 六线谱工具箱（阶段 1）

已完成：
- 新增 `#toolbox` 路由、主导航入口和中英文页面壳。
- 文件输入明确仅在浏览器本地处理，不上传 Supabase。
- 新增纯函数 PDF 校验与电子六线谱分析核心：20 MB 限制、扫描件拒绝、标题/速度/连续小节编号提取、默认拍号和未识别音符警告。
- 分析器可区分样例中的 8pt 灰色小节编号与 10pt 品位数字；当前尚未接入真实 PDF.js 读取。
- 设计与实施计划：`docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`、`docs/superpowers/plans/2026-07-14-toolbox-pdf-tab-musicxml.md`。

下一阶段：
- 新增并锁定 `pdfjs-dist@4.10.38`，动态读取本地 PDF 为规范化快照。
- 实现安全 MusicXML 骨架与页面下载流程。
- 使用本地 `endless rain.pdf` 验证 4 页、92 BPM、小节 1-18；原始 PDF 不进入仓库。

## 追加完成：本地 PDF 六线谱工具箱 MVP 纵向链路

完成范围：
- 新增锁定的 `pdfjs-dist@4.10.38`，通过 Toolbox 内部动态适配器在浏览器本地读取 PDF；未上传、未持久化原始文件。
- 适配器限制 20 页，归一化 PDF.js 文本、矢量绘图和图片对象数据，提取可见的 `n/n` 拍号文本，并在完成后释放 PDF 文档资源。
- 新增 MusicXML 4.0 安全骨架：标准六弦 E-A-D-G-B-E 调弦、TAB 谱表、速度与拍号、精确小节数量和整小节休止符占位；不会输出专有 `.gp` 或伪造音符识别。
- Toolbox 页面已完成“选择 -> 本地分析 -> 摘要/警告 -> 下载 MusicXML”流程，下载链接使用后立即释放 object URL；失败后可换文件重试。
- 修正真实 PDF 坐标系的读取方向：小节编号按同页从上到下排序，避免把 `endless rain.pdf` 误判为只有 `1, 2` 小节。

只读样本验证：
- 使用 `C:\Users\Ashin\Downloads\endless rain.pdf`，未复制或上传至仓库。
- 结果：4 页、6307 个非图片绘图操作、0 个图片对象、标题 `endless rain`、92 BPM、连续小节 1-18。
- 样本拍号不是可提取文本，因此遵循安全策略使用 4/4 并保留拍号未识别警告。
- 生成的 MusicXML 已经由 XML 解析器成功读取；未执行 Guitar Pro 8 人工打开验证。

验证：7 个测试文件、27 个用例通过；TypeScript 与 Vite production build 通过。Vite 仍提示既有主包超过 500 kB，PDF.js 额外生成独立 worker 资源；本轮未作无关拆包重构。

## 追加完成：Toolbox 字符串 / 品位几何定位

完成范围：
- 新增纯 `tab-geometry.ts`：仅使用 PDF 文本项坐标和既有连续小节编号，在六条近似等距的字符串基线中定位 `0` 至 `24` 的品位文本。
- 定位结果包含页码、小节号、弦序、品位、坐标和 `high` / `medium` 置信度；相邻小节边界上的候选保留为 `medium` 并提示复核。
- 超出品位范围或无法唯一归属到字符串的候选不会写入结果，改为诊断警告。
- `TabScoreAnalysis` 与 Toolbox 页面仅展示定位数量和警告；MusicXML 仍输出阶段 1 的整小节休止骨架，不产生音符、节奏、技巧或 `.gp`。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vite\bin\vite.js build }
```

结果：Toolbox 5 个测试文件、17 个用例通过；TypeScript 与 Vite production build 通过。Vite 仍提示既有主包超过 500 kB。遵循本轮读取范围，未重新读取、复制或上传真实 PDF 样本。

## 追加完成：Toolbox 小节内候选事件列

完成范围：
- 新增纯 `tab-events.ts`，将同页同小节的已定位弦/品位候选按横向坐标归类为从左到右的事件列。
- 每个事件列保留原始候选集合、代表横坐标、列内顺序和 `high` / `medium` 置信度；不会把事件列解释为节拍、时值、音高、和弦或可播放音符。
- 同一事件列内同一弦存在不同品位时，保留全部候选、降为 `medium` 并给出警告。
- 分析摘要与页面增加事件列数量；MusicXML 继续忽略事件列并输出安全休止骨架。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vite\bin\vite.js build }
```

结果：Toolbox 6 个测试文件、19 个用例通过；TypeScript 与 Vite production build 通过。Vite 仍提示既有主包超过 500 kB。本轮未读取、复制或上传真实 PDF 样本。

## 追加完成：Toolbox 矢量六线谱基线定位

完成范围：
- PDF.js 本地快照新增矢量路径中的水平线段；图形变换在浏览器本地还原后再参与分析，PDF 文件不会上传或写入仓库。
- 新增六线谱系统定位：按页合并同一横线的断续片段，识别六条近似等距的基线，并以 `high` / `medium` 标记可靠度。
- 对“其中一条基线被数字分割而较短”的电子谱保留中等置信度系统，而不是直接丢弃；页面与分析摘要新增系统数量和独立复核警告。
- 字符串 / 品位候选可优先使用矢量基线，因此不再要求每根弦都必须有可提取数字文本；MusicXML 仍只生成休止骨架。

本地样本验证：
- 仅在浏览器本地选择 `C:\Users\Ashin\Downloads\endless rain.pdf`，未上传、复制或下载生成文件。
- 得到 4 页、18 小节、92 BPM、3 个六线谱系统、5 个字符串 / 品位位置和 5 个几何事件列。
- 样本仍显示 1 个小节边界候选和 1 个中等置信度谱线系统的复核警告；未进行节奏、技巧或 `.gp` 识别 / 生成。

验证：Node 20.20.2 下 `src/features/toolbox` 7 个测试文件、26 个用例通过；已在本地浏览器完成上述样本流程验证。为遵守本轮限定读取范围，未额外执行全仓构建。

## 追加完成：Toolbox 真实电子谱符号拓扑兼容设计

本轮仅完成设计与实施计划修订，尚未实现节奏识别代码。

设计结论：
- 节奏证据采用“绘制路径拓扑 + 可靠音乐字体字形”双通道，不再假设一条 PDF 路径等于一个音符。
- 路径证据保留复合子路径、闭合、填充规则、绘制方式、可用线宽、变换后坐标和边界；现有六线谱 `lineSegments` 行为保持不变。
- 两类证据先按五线谱间距规范化为局部图元，再通过连接、相交、包含、对齐和从属关系建立拓扑图。
- 支持共享 / 倾斜连梁、局部次梁、单 / 双符尾、多符头共享符干，以及空心符头的孔洞、嵌套轮廓、描边轮廓和可靠字形表达。
- 横坐标只用于图元归组、事件排序、小节归属和 TAB 事件列唯一配对；禁止根据 TAB 横向间距、平均间距或小节宽度推断节奏。
- 字形与路径冲突、未知字形、中等置信度、不支持结构、TAB 配对歧义或小节容量不合法时，整个小节回退为既有整小节休止占位。
- 支持范围仍限定为全、二分、四分、八分、十六分音符 / 休止符和一个附点；连音组、延音线、跨小节连梁、装饰音、多声部、技巧、扫描件、播放、人工时值编辑和 `.gp` 不在范围内。

文档：
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md`

验证：
- 本轮为文档与计划变更，未运行测试或构建。
- 已检查文档范围；未读取、复制或上传真实 PDF，未修改 Supabase、依赖或 `src/features/toolbox`，未生成 `.gp`。

## 追加完成：Toolbox 明确节奏拓扑 Task 1-2

完成范围：
- Task 1 已在 PDF.js 本地快照中保留复合绘制形状：多子路径、连续建路、曲线、矩形、闭合状态、填充规则、绘制方式、线宽、变换后坐标和边界。
- 绘制形状只在 paint 操作发生时输出；`endPath` 丢弃未绘制路径，save / restore 同时恢复变换与线宽。
- 现有 `lineSegments` 提取保持独立，未把线段结果复用为音乐符号证据。
- Task 2 已补充文本字体标识、字体族和音乐字形证据；仅精确 SMuFL PUA 映射与精确字体族白名单组合可产生 `reliable` 语义。
- 未知私有区字符和近似字体族只保留为 `unknown`，普通文本不会成为音乐证据。
- 本轮没有根据 TAB 横向间距推断节奏，没有读取真实 PDF，没有修改 Supabase、依赖或锁文件，也没有生成 `.gp`。

当前状态：
- 分支：`feature/mvp-foundation`，普通检出目录；工作区原有其他未提交改动保持不动。
- 明确节奏计划 Task 1-2 已完成；Task 3 尚未开始。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/pdf.service.test.ts src/features/toolbox/tab-analyzer.test.ts
```

结果：2 个测试文件、12 个用例通过。按本轮约束未运行完整测试、构建或真实 PDF 验证。

风险：`pdf.service.ts` 已承载文本、矢量路径和字形适配职责；后续若继续明显增长再按既有计划评估拆分，本轮不做架构重构。

## 追加完成：Toolbox 明确节奏拓扑 Task 3

完成范围：
- 新增 `PairedStaffSystem` 契约与纯 `staff-tab-alignment.ts`，从人工线段证据中检测恰好五条、近水平、近等长且等距的五线谱系统。
- 配对前排除已识别 TAB 的六条基线；四线、六线、间距不均的候选均拒绝。
- 只接受同页、位于五线谱下方、横向重叠不少于较短系统宽度 80%、且垂直距离不超过 12 个五线谱间距的最近 TAB 系统；最近候选并列时拒绝配对。
- 横坐标只用于系统覆盖判断，没有根据 TAB 横向间距、事件间距或小节宽度推断节奏。
- 未读取、复制或上传真实 PDF，未修改 Supabase、依赖或锁文件，未运行 `npm install`，未生成 `.gp`。

当前状态：
- 分支：`feature/mvp-foundation`，普通检出目录；工作区原有其他未提交改动保持不动。
- 明确节奏计划 Task 1-3 已完成；Task 4 尚未开始。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/staff-tab-alignment.test.ts src/features/toolbox/tab-staff-geometry.test.ts
```

结果：2 个测试文件、11 个用例通过。按本轮约束未运行完整测试、构建或真实 PDF 验证。

风险：配对阈值目前只由人工线段夹具验证，保持保守拒绝策略；真实 PDF 适配留待用户明确允许的后续本地只读验证。

## 追加完成：Toolbox 明确节奏拓扑 Task 4

完成范围：
- 新增内部 `NotationPrimitive` 联合类型与 `normalizeNotationEvidence`，把配对五线谱系统内的绘制路径和音乐字形证据规范化为 `contour`、`segment`、`glyph`、`unknown-glyph`。
- 复合绘制形状只按空间断开的子路径组拆分；嵌套、接触或相交的子路径保留在同一 contour，并结合填充规则、包含关系和绕组方向保留孔洞证据。
- 纯描边与带描边通道的开放线性路径会成为 segment；线宽缺失或不可靠时保持 `uncertain`，不会提升为强音乐证据。
- 可靠 SMuFL 字形保留明确语义，未知字形只生成 `unknown-glyph` 诊断图元。
- 所有局部几何阈值按配对系统的 `averageStaffGap` 缩放；输出 bounds 保持 PDF 原始坐标，不改写后续 TAB 配对坐标。
- 图元必须完整且唯一地归属同页一个配对五线谱系统；跨入 TAB 区域、跨系统或归属不唯一时保守拒绝。
- Bézier 曲线使用谱线间距容差驱动的自适应展平，接触曲线保组，明确断开的曲线仍拆分。
- 本轮没有识别音符或时值，没有根据 TAB 横向间距推断节奏，没有读取、复制或上传真实 PDF，没有修改 Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

当前状态：
- 分支：`feature/mvp-foundation`，普通检出目录；工作区原有其他未提交改动保持不动。
- 明确节奏计划 Task 1-4 已完成；Task 5 尚未开始。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/notation-primitives.test.ts
```

结果：1 个测试文件、11 个用例通过。按本轮约束未运行完整测试、构建或真实 PDF 验证。

风险：`notation-primitives.ts` 当前 566 行，几何职责仍内聚但超过项目建议规模；Task 5 接入前先保持稳定，不在本轮拆分。当前行为只由人工路径、字形和配对系统夹具验证，系统归属采用保守拒绝策略。

## 追加完成：Toolbox 明确节奏拓扑 Task 5

完成范围：
- 新增稳定的 `RhythmDuration` 类型、`RhythmTopologyEvent` / `RhythmTopologyResult` 契约和纯 `recognizeRhythmTopology`。
- 在同页同一配对五线谱系统内建立 `touches`、`intersects`、`contains`、`aligned-with`、`incident-to` 关系；不跨系统连接图元。
- 支持路径空心 / 实心符头、可靠整音符字形、符干唯一连接、多符头共享一根符干，以及孔洞、嵌套轮廓和闭合描边轮廓表达的空心符头。
- 先建立连梁组，再按每根符干实际相接的梁层独立判定八分 / 十六分音符；共享倾斜主梁和局部次梁不会把其他符干的层数复制过来。
- 支持与符干端部明确相接的路径或可靠字形单 / 双符尾；附近但不连接的梁不会改变时值。
- 时值只来自明确拓扑或可靠音乐字形；横坐标只用于事件输出排序，没有读取 TAB 横向间距、相邻事件间距或小节宽度。
- 本轮未实现 Task 6 的双通道冲突融合、休止符和附点，也未进入整小节容量、MusicXML 或页面集成。
- 未读取、复制或上传真实 PDF，未修改 Supabase、依赖或锁文件，未运行 `npm install`，未生成 `.gp`。

当前状态：
- 分支：`feature/mvp-foundation`，普通检出目录；工作区原有其他未提交改动保持不动。
- 明确节奏计划 Task 1-5 已完成；Task 6 尚未开始。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/rhythm-topology.test.ts src/features/toolbox/notation-primitives.test.ts
```

结果：2 个测试文件、21 个用例通过。按本轮约束未运行完整测试、构建或真实 PDF 验证。

风险：`rhythm-topology.ts` 当前 579 行，关系解析职责仍内聚但超过项目建议规模；本轮保持计划文件边界，不为拆分而提前抽象。当前行为只由人工图元和配对系统夹具验证。

## 追加完成：Toolbox 明确节奏拓扑 Task 6

完成范围：
- 同一五线谱系统内的强拓扑与可靠音乐字形会按局部位置融合；语义一致时合并为一个事件并保留双方来源 ID，时值或音符 / 休止属性冲突时不选边、不输出可导出事件。
- 未知字形不会决定时值；装饰音尺寸、未消费路径、疑似延音线、两枚附点候选、断音点歧义和重叠声部都会诊断或降为 `medium`。
- 可靠音乐字形支持全、二分、四分、八分和十六分休止。当前 `NotationPrimitive` 没有可验证的轮廓结构签名，因此仅凭闭合、填充和包围框相似的路径休止不会提升为强证据。
- 一个可靠附点只有在事件右侧、垂直兼容、对事件唯一且候选点也只兼容一个事件时才设置 `dots: 1`；完整音符 / 休止字形没有可靠附点锚点时保守降为 `medium`。
- 同一局部横坐标的多个强事件无论音高距离多远都按不支持的重叠声部拒绝。
- 横坐标只用于五线谱符号的局部融合、事件排序和附点右侧关系；没有读取 TAB 事件、TAB 横向间距、相邻事件间距、平均间距或小节宽度来推断时值。
- 本轮没有读取、复制或上传真实 PDF，没有修改 Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

当前状态：
- 分支：`feature/mvp-foundation`，普通检出目录；工作区原有其他未提交改动保持不动。
- 明确节奏计划 Task 1-6 已完成；Task 7 尚未开始。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox
```

结果：10 个测试文件、68 个用例通过，退出码 0。另检查 `rhythm-topology.ts` 与测试文件，无行尾空白。按用户约束未运行构建或真实 PDF 验证。

风险：`rhythm-topology.ts` 当前 962 行，明显超过项目建议规模但仍保持计划指定的单模块边界；Task 7 会新建独立小节模块，不应继续扩大该文件。路径休止在图元层缺少真实轮廓结构签名前继续回退，不能用包围框近似补齐。

## 追加完成：Toolbox 明确节奏拓扑 Task 7

完成范围：
- 新增稳定的 `RecognizedRhythmEvent` / `MeasureRhythmResult` 契约和纯 `buildMeasureRhythmResults` 小节模块，没有继续扩张 Task 6 的拓扑识别器。
- 非休止节奏事件只有在同页容差内的候选全部属于同一请求小节时，才选择其中唯一最近的 TAB 事件列；跨小节候选、同列重复使用、存在未配对 TAB 列或最近列并列时，整个小节回退。
- 一个 TAB 事件列可保留多个弦 / 品位位置；节奏模块只绑定事件列顺序，不拆分和弦候选。
- 明确休止事件使用 `tabEventOrder: null`；当输入契约没有小节线几何时，只允许归入同页唯一请求小节，不在多个小节之间猜测最近归属。
- 小节容量统一使用三十二分音符整数单位：全音符 32、二分 16、四分 8、八分 4、十六分 2，一个附点增加基础时值的一半；支持容量必须能由三十二分音符整数表示。
- 只有全部节奏 / TAB 事件为高置信度、所有非休止事件与 TAB 列一一配对、没有漏列且事件总容量精确等于拍号容量时返回 `recognized`；其余情况返回空事件的整小节 `fallback`。
- 输出时值和附点直接沿用 Task 6 结果；横向容差只选择 TAB 列和辅助小节归属，从未参与时值判定。
- 本轮未接入分析器、MusicXML 或页面状态，未读取、复制或上传真实 PDF，未修改 Supabase、依赖或锁文件，未运行 `npm install`，未生成 `.gp`。

当前状态：
- 分支：`feature/mvp-foundation`，普通检出目录；工作区原有其他未提交改动保持不动。
- 明确节奏计划 Task 1-7 已完成；Task 8 尚未开始。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/rhythm-measures.test.ts src/features/toolbox/tab-events.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox
```

结果：Task 7 与事件列测试共 2 个测试文件、16 个用例通过；完整 Toolbox 共 11 个测试文件、82 个用例通过，退出码均为 0。按用户约束未运行完整仓库测试、构建或真实 PDF 验证。

风险：当前 Task 7 输入契约没有小节线边界或配对系统几何，因此休止事件的小节归属保持保守；同页存在多个请求小节时直接回退。`rhythm-measures.ts` 当前 372 行，超过项目建议规模，但职责仍限于小节归属、列配对和容量校验；本轮不为缩短文件而引入额外抽象。

## 追加完成：Toolbox 明确节奏拓扑 Task 8

完成范围：
- `TabScoreAnalysis` 新增稳定的 `rhythmMeasures`，旧快照缺少 `lineSegments`、`vectorShapes` 或 `musicGlyphs` 时仍返回逐小节安全回退结果。
- `tab-analyzer` 已按依赖顺序串联五线谱 / TAB 配对、证据图元规范化、节奏拓扑识别和整小节容量验证。
- 分析器保留路径单通道、可靠字形单通道和双通道一致融合；强路径与强字形冲突时不选边，相关小节继续回退。
- 找不到可靠配对系统或最终没有任何 `recognized` 小节时，继续保留既有整小节休止骨架警告；仅剩 `medium` 事件也不会误报为可安全识别。
- 内部图元 / 拓扑 / 小节诊断会先去重并最多暴露 5 条，超出数量只追加汇总，避免真实电子谱产生无界 warnings。
- 横坐标只继续用于图元归组、排序、小节归属和 TAB 列唯一配对，没有参与时值判定。
- 全部新增覆盖使用人工线段、路径、字形和文本夹具；没有读取、复制或上传真实 PDF。
- 本轮没有修改 MusicXML、页面 UI、Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

当前状态：
- 分支：`feature/mvp-foundation`，普通检出目录；工作区原有其他未提交改动保持不动。
- 明确节奏计划 Task 1-8 已完成；Task 9 尚未开始，MusicXML 仍输出既有安全休止骨架。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/tab-analyzer.test.ts src/features/toolbox/tab-events.test.ts src/features/toolbox/tab-geometry.test.ts src/features/toolbox/tab-staff-geometry.test.ts src/features/toolbox/staff-tab-alignment.test.ts src/features/toolbox/notation-primitives.test.ts src/features/toolbox/rhythm-topology.test.ts src/features/toolbox/rhythm-measures.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox
```

结果：计划指定的 8 个纯分析测试文件、78 个用例通过；完整 Toolbox 11 个测试文件、88 个用例通过，退出码均为 0。按用户约束未运行完整仓库测试、构建或真实 PDF 验证。

风险：当前只完成分析结果接入，`musicxml.service.ts` 尚未消费 `rhythmMeasures`，页面也尚未显示识别 / 回退状态。端到端分析测试仍使用人工证据夹具；真实 PDF 兼容性留待用户明确允许的后续只读验证。

## 追加完成：Toolbox 明确节奏拓扑 Task 9

完成范围：
- MusicXML `divisions` 调整为 8，按全 32、二分 16、四分 8、八分 4、十六分 2 序列化明确时值，一个附点增加基础时值的一半。
- 只有唯一的 `recognized` 小节结果、非空高置信事件、精确小节容量和全部可解析 TAB 引用同时成立时，才输出真实音符或显式休止。
- 非休止事件必须按页码、小节号和事件顺序唯一找到高置信 TAB 列；TAB 列为空、重复、缺失、包含非法或不一致品位时，整小节直接回退为既有 measure rest，不输出局部真实事件。
- 同一 TAB 列的第一个弦 / 品位输出普通音符，后续位置使用 `<chord/>`；每个音符包含标准调弦加品位计算的 pitch 及 string / fret technical notation。
- 显式休止符保持自身时值和一个可选 `<dot/>`，不查找 TAB 列；运行时回退小节与分析阶段 fallback 小节都会写入 MusicXML credit 的小节编号列表。
- 运行时只接受 `dots = 0 | 1`；非法附点数量、容量不匹配、重复 TAB 匹配或低置信位置都会整小节回退。
- 标题 / 警告 XML 转义、标准六弦调弦、速度、拍号、文件名和页面现有下载调用保持不变。
- 本轮没有修改页面 UI，没有读取、复制或上传真实 PDF，没有修改 Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

当前状态：
- 分支：`feature/mvp-foundation`，普通检出目录；工作区原有其他未提交改动保持不动。
- 明确节奏计划 Task 1-9 已完成；Task 10 页面状态尚未开始。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/musicxml.service.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/tab-analyzer.test.ts src/features/toolbox/tab-events.test.ts src/features/toolbox/tab-geometry.test.ts src/features/toolbox/tab-staff-geometry.test.ts src/features/toolbox/staff-tab-alignment.test.ts src/features/toolbox/notation-primitives.test.ts src/features/toolbox/rhythm-topology.test.ts src/features/toolbox/rhythm-measures.test.ts src/features/toolbox/musicxml.service.test.ts
```

结果：MusicXML 1 个测试文件、6 个用例通过；最终 Toolbox 定向套件 9 个测试文件、86 个用例通过，退出码均为 0。按用户约束未运行完整仓库测试、构建或真实 PDF 验证。

风险：真实音符导出目前只由人工 `rhythmMeasures` / `fretEvents` 夹具验证，尚未用真实 PDF 或 Guitar Pro 8 手工验证；页面仍未展示逐小节 recognized / fallback 状态，留给 Task 10。

## 追加完成：Toolbox 明确节奏拓扑 Task 10-11

完成范围：
- 页面新增紧凑的节奏检查区，显示已检查、`recognized`、`fallback` 小节数量，以及逐小节文字状态和简短回退原因。
- 页面明确提示 fallback 小节会导出为整小节休止占位；已有下载按钮条件保持为“已有分析结果且当前未分析中”。
- 中英文文案已同步；没有新增编辑、播放、动画或 UI 框架，也没有重新修改 Task 9 的 MusicXML 序列化语义。
- 最终生产构建发现并修复了 `notation-primitives.ts` 的既有 TypeScript 联合类型收窄问题；只增加明确的 `curve` 类型守卫，曲线采样算法和运行时结果不变。
- 明确节奏拓扑实施计划 Task 1-11 已全部完成。时值只来自明确符号拓扑或可靠音乐字形语义，TAB 横向距离从未用于推断时值。
- 支持全、二分、四分、八分、十六分音符 / 休止符和一个附点；只有整小节高置信、TAB 配对唯一且容量精确时导出真实事件，否则整小节原子回退。
- 本轮没有读取、复制或上传真实 PDF，没有修改 Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

当前状态：
- 分支：`feature/mvp-foundation`，普通检出目录；工作区原有其他未提交改动保持不动。
- 计划内的 Toolbox 明确节奏识别、混合安全导出与页面状态均已完成；下一步不是继续扩功能，而是由用户明确授权后进行真实 PDF 浏览器本地只读验收和 Guitar Pro 8 手工打开验证，或返回 Archive / Import 主线。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox
$node20Directory = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2'; $env:PATH="$node20Directory;$env:PATH"; npm run build
git diff --check -- src/features/toolbox src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md
```

结果：Toolbox 11 个测试文件、95 个用例通过；TypeScript 与 Vite 生产构建通过。构建保留既有的主应用 chunk 超过 500 kB 警告；范围 diff 无空白错误，仅有工作区 LF 转 CRLF 提示。

剩余边界：尚未用真实 PDF / Guitar Pro 8 做端到端验收；仍按设计不支持连音组、延音线、跨小节连梁、装饰音、多声部重叠、演奏技巧、扫描件、播放、人工时值编辑和直接 `.gp` 输出。这些是当前产品边界，不是 Task 1-11 的遗漏。

## 追加状态：真实导入当前无明显问题

- 用户确认现有 Archive / Import 导入流程在当前实际测试中没有发现明显问题；该结论来自用户手工测试，本轮没有再次执行真实 Supabase 写入，也没有补造精确的 `preview` / `saved` / `planned` / `committed` 数字。
- 真实导入数量与失败恢复不再作为当前阻塞项。除非后续再次出现 `Bad Request`、数量不一致、备注未回填、重复写入或部分提交，否则暂不新增数据库级任务状态、RPC、后台 worker 或队列系统。
- Archive / Import 后续推荐进入既有队列中的 Review plan 明细可读性：在不改变一键导入提交时机和权限模型的前提下，为管理员展示专辑封面、点评、年代与风格，便于提交前检查。
- Toolbox 明确节奏拓扑 Task 1-11 仍为已完成；真实 PDF / Guitar Pro 8 验收保持可选，未经明确授权不读取真实 PDF。
- 当前分支为 `main`，跟踪 `origin/main`。工作区原有 `.playwright-cli` 未跟踪文件保持不动。

本轮仅更新状态文档，没有修改业务代码、Supabase、依赖或锁文件，因此未运行测试或构建。

## 追加完成：Archive Review plan 专辑来源明细

- `/archive` 现有管理员 Review plan / 手动匹配区域已补充专辑封面、来源点评、发行年份与风格展示；无封面时沿用现有占位文案。
- `listImportReviewItems` 继续使用原有查询，只把 `review_payload.metadata` 中已有的 `coverUrl`、`note`、`releaseYear`、`styles` 和艺人名映射到页面摘要，没有新增请求或数据库字段。
- Review plan 区域仍只对管理员可见，service 的 admin guard 保持不变；现有 artist / album 手动匹配范围与 `match_existing` 语义未改变。
- Archive 仍是一键导入主入口；没有恢复 Inbox 主导航，没有改变生成 Review plan 后立即提交的既有时机。
- 没有执行真实导入，没有修改 Supabase、migration、RLS、RPC、worker、任务状态、批量队列、依赖或锁文件。
- 先新增页面与 service 失败测试，分别确认页面缺少专辑明细、映射层丢弃 metadata，再完成最小实现。

当前状态：
- 分支：`main`；限定范围内保留已有未提交文档改动，并叠加本轮代码、测试和文案修改。
- `docs/PERMISSIONS.md` 权限矩阵未变化，无需修改。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/archive/ArchivePage.test.tsx src/features/inbox/inbox.service.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/archive src/features/inbox
git diff --check -- src/features/archive src/features/inbox src/i18n/messages.ts
```

结果：首轮 GREEN 为 2 个测试文件、43 个用例通过；Archive / Inbox 定向回归为 8 个测试文件、83 个用例通过；范围 diff 无空白错误，仅有工作区 LF 转 CRLF 提示。未运行完整仓库测试、构建或真实导入。

风险：Review plan 仍沿用现有手动加载与 artist / album 过滤，一次读取当前管理员可见的全部 Review item；本轮没有新增分页、搜索或提交前暂停步骤。

## 追加完成：专辑封面与曲风正式字段化

- 新增 CLI 生成的 additive migration：`supabase/migrations/20260717073327_add_album_cover_and_styles.sql`，仅增加 `albums.cover_url text` 与 `albums.styles text[] not null default '{}'::text[]`。
- 新导入专辑在原有单次 album insert 中写入清洗后的正式字段：封面去除首尾空格并把空值写为 `null`；曲风去除首尾空格、过滤空值并按首次出现顺序做区分大小写的精确去重。
- `external_sources.raw_payload` 继续保存来源原文；手动 `match_existing` 和已有 external source 自动复用均不更新目标专辑正式字段。
- Albums 集合卡片、完整集合曲风选项与筛选采用正式字段优先、raw payload 回退；正式曲风按 200 条分块、最多 3 路并发读取。
- Archive 集合详情按 200 条分块读取正式专辑封面与曲风，禁止逐条 N+1；发行年份和来源点评继续沿用 raw payload。
- `albums` 新列继承现有 public-read 与 admin-only write grants/RLS，没有新增 policy、grant、RPC、trigger、索引或回填任务，`docs/PERMISSIONS.md` 无需修改。
- Archive 主入口、Inbox 停用导航、一键导入提交时机、Review plan、导入数量口径和 artist / album `match_existing` 语义均未改变。
- 未执行真实导入、历史数据回填、远端 migration apply、角色探针或 `npm install`。

当前状态：
- 分支：`codex/album-cover-styles-normalization`，普通检出目录；分支保留开始本任务前已有的 Review plan 明细相关未提交修改。
- migration 只存在于本地。远端应用前不能先部署依赖新列的前端代码；远端 apply 与 anon / user / admin 角色探针需要用户另行明确授权。

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/inbox/album-metadata.test.ts src/features/inbox/inbox.service.test.ts src/features/albums/albums.service.test.ts src/features/archive/archive.service.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/archive src/features/inbox src/features/albums
$node20Directory = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2'; $env:PATH="$node20Directory;$env:PATH"; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\npm.cmd run build
git diff --check -- supabase/migrations src/features/archive src/features/inbox src/features/albums docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md docs/superpowers/specs/2026-07-17-album-cover-styles-normalization-design.md docs/superpowers/plans/2026-07-17-album-cover-styles-normalization.md
```

结果：核心 4 个测试文件、66 个用例通过；Archive / Inbox / Albums 回归 12 个测试文件、125 个用例通过；Node 20 下 TypeScript 与 Vite production build 通过。Vite 保留既有主 chunk 超过 500 kB 警告；范围 diff 无空白错误，仅提示 Windows 下 LF 转 CRLF。

## 追加决策：Web MVP 开放注册与上线边界

- 首发继续采用 Web MVP + Supabase，不引入桌面壳、新后端、任务队列或新依赖。
- 注册入口保持开放。新注册账号必须默认为普通 `user`，不能自行修改 `profiles.role`，管理员只能由数据库侧人工授予。
- 开放注册不扩大资料库权限：资料库新增、编辑、删除、导入、提交、匹配、回填和批量处理入口仅管理员可见，service guard 与 Supabase RLS / RPC 必须同时拒绝非管理员调用。
- 匿名用户和普通用户可按既有策略读取明确 public 的 Archive 等正式资料；普通用户只在 Practice 和 Songs / 曲目范围维护自己的私有数据。
- 产品主线聚焦 Practice、Archive 和 Toolbox。当前导航变更仍仅限屏蔽艺人列表，艺人列表暂不开发；没有继续屏蔽其他模块，也没有恢复 Inbox 主导航。
- CAPTCHA、自定义 SMTP 和关闭注册不作为首发阻塞项；邮箱确认、登录、退出和找回密码链路仍需在上线前完成冒烟验证。若实际出现垃圾注册或邮件额度问题，再启用对应防护。
- 上线前 P0 门槛是三角色权限验收、Auth 冒烟、生产构建、部署环境变量与 Supabase 重定向配置核对，以及生产只读/私有数据隔离验证。
- 本轮仅更新计划与权限文档，没有修改业务代码、Supabase、migration、依赖或锁文件，没有执行真实导入、测试、构建或部署。

当前工作区：

- 分支为 `main`，相对 `origin/main` ahead 2。
- 既有专辑正规化设计文档修改与 `.playwright-cli` 未跟踪文件保持不动，不纳入本轮文档修改。

## 追加完成：Toolbox 谱线几何兼容最小移植

- 从当前 `main` 新建 `codex/toolbox-geometry-compat` 工作树分支，没有整体合并旧 `codex/toolbox-explicit-rhythm`。
- TAB 六线谱候选新增横向区间覆盖率与本页相对跨度过滤：覆盖率低于 80% 或跨度低于本页最大跨度 15% 的行不参与六线谱判定。
- 标准五线谱候选同样过滤相对过短的横线，避免谱内记号把五条正式谱线拆散。
- 五线谱/TAB 配对距离同时保留现有 `12 * averageStaffGap` 边界，并加入 `7 * averageStringGap` 兼容边界，覆盖已确认的 6.6 TAB 弦距布局。
- Toolbox 节奏摘要在数量为 1 时使用英文单数 `1 checked measure`；复数与中文文案保持现有语义。
- 全部新增行为先通过失败测试确认 RED，再完成最小实现；没有移植旧节奏识别器。
- 未读取、复制或上传真实 PDF，未生成 `.gp`，未修改 Supabase、Archive、Inbox、导入流程、依赖或锁文件，未运行 `npm install`。

验证：

```powershell
node node_modules/vitest/vitest.mjs --run src/features/toolbox/ToolboxPage.test.tsx src/features/toolbox/tab-staff-geometry.test.ts src/features/toolbox/staff-tab-alignment.test.ts
node node_modules/vitest/vitest.mjs --run src/features/toolbox
npm run build
git diff --check -- src/features/toolbox src/i18n/messages.ts docs/superpowers/plans/2026-07-17-toolbox-geometry-compat.md
```

结果：RED 阶段 5 个新增用例全部按预期失败；GREEN 阶段定向 3 个文件、20 个用例通过；完整 Toolbox 11 个文件、100 个用例通过；TypeScript 与 Vite production build 通过。构建仅保留既有主 chunk 超过 500 kB 警告。

剩余事项：旧 `codex/toolbox-explicit-rhythm` 工作树仍包含未提交历史成果，必须等本分支合并并推送后再由用户明确确认是否删除。

## 追加完成：Web MVP 上线收尾预检（2026-07-20）

- `codex/toolbox-geometry-compat` 已合并并推送到 `main`；GitHub 默认分支已改为 `main`，远程旧 `feature/mvp-foundation` 已删除。
- 旧 `codex/toolbox-explicit-rhythm` 的 10 个未提交文件已保存为本地提交 `abd8218`；该分支与工作树继续保留，未合并、未推送、未删除。
- `.playwright-cli/` 已加入 `.gitignore`；`dist/` 没有被 Git 跟踪。专辑正规化设计文档的工作树哈希与索引哈希一致，确认只是伪修改后恢复干净，没有制造无内容提交。
- 仓库内字面路径 `%SystemDrive%/` 仅包含 2 个搜狗输入法误写缓存文件（约 22.3 MB），现有 `.gitignore` 已忽略；本机安全策略拒绝删除命令，目录仍保留但不影响 Git。
- 使用既有 Node 20 运行 Auth、Practice、Archive、Toolbox、Albums、Inbox 定向回归：29 个测试文件、284 个用例通过。
- `tsc -b && vite build` 通过；仅保留既有主 chunk 超过 500 kB 警告。没有运行 `npm install`、完整仓库测试、真实导入或真实 PDF 验收。
- Supabase linked 项目状态为 `ACTIVE_HEALTHY`；运行环境 URL 与 linked 项目一致，前端 anon key 已配置，未发现前端或本地 service role key。
- 远端已存在 `albums.cover_url text` 与 `albums.styles text[] not null default '{}'::text[]`，Albums RLS 已启用，public read 与 admin-only insert / update / delete policy 保持生效。
- 远端 migration history 与仓库文件现已统一为 `20260717073327_add_album_cover_and_styles`；本地仅重命名文件，SQL 内容与哈希未变，没有重复执行 DDL、repair 或 push。
- Supabase Auth 当前保持开放注册、邮箱 provider 启用、匿名登录关闭和 `email_autoconfirm = true`；用户已确认首发继续自动确认，本轮没有修改远端 Auth 配置。

当前上线 P0 阻塞项：

1. Migration history 对齐与 Auth 自动确认策略已经确认并完成收口。
2. anon / 普通用户 / admin 三角色 RLS 探针已经在单个事务内完成并回滚，无测试数据残留。
3. 真实注册 / 登录 / 退出 / 找回密码仍待执行；当前应用缺少找回密码闭环，且真实邮件验证需要测试邮箱与残留清理方式。

## 追加完成：P0 migration、RLS 与匿名页面验收（2026-07-20）

- 本地专辑 migration 已纯重命名为 `supabase/migrations/20260717073327_add_album_cover_and_styles.sql`，重命名前后 SHA-256 均为 `D98A3A54498B902AD0664AEE3731EADE9656E21D487D11A84D2B5E5EBBAB2743`；远端未执行 SQL、migration repair 或 push。
- 使用 linked Supabase 在单个事务内完成 8 项 RLS 探针：admin 可写 public artist；普通用户可读 public artist、可写/读自己的 Practice、不能写资料库、不能自升 admin；anon 只能读 public artist、不能写资料库。事务最终 rollback，复核 admin profile 仍为 1、普通 user profile 与探针数据均为 0。
- 本地浏览器以 Guest 身份确认 Archive 可公开读取 14 个既有榜单，没有执行预览、扫描或导入。
- 冒烟发现 Archive 的 URL 预览、目录扫描与新增区未按角色隐藏。根因是外层管理区无条件渲染；现已统一由 `canManageArchive` 控制，并增加 anonymous / user 双角色回归测试。编辑、删除、Review plan 与 `match_existing` 语义未改变。
- `docs/PERMISSIONS.md` 已同步将 URL 预览导入与目录扫描入口明确为 admin-only；RLS / policy 已满足边界，因此没有新增数据库 migration。
- Auth 页面现有注册、密码登录、Magic Link 和退出基础，但缺少 `resetPasswordForEmail` / 回链后设置新密码的完整找回密码流程；页面还显示远端已禁用的“Anonymous test login”。实现前需确认最小 Auth 交互方案和测试邮箱。

验证：

```powershell
$env:PATH='C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:PATH; npm test -- --run src/features/archive
$env:PATH='C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:PATH; npm run build
```

结果：Archive 3 个测试文件、31 个用例通过；production build 通过，仅保留既有主 chunk 超过 500 kB 警告；匿名浏览器确认 14 个 public collection 可见且管理入口全部隐藏。没有运行 `npm install`、真实导入、真实注册、邮件发送或部署。

## 追加完成：Auth 找回密码最小闭环（2026-07-20）

- 未登录 Auth 页面新增“Forgot password?”入口，可调用 Supabase `resetPasswordForEmail` 发送恢复链接；成功提示不泄露邮箱是否已注册。
- Supabase 客户端改为 PKCE flow，恢复链接返回 `/#auth` 后通过 `PASSWORD_RECOVERY` 事件进入设置新密码表单，再由当前恢复 session 调用 `updateUser({ password })` 更新自己的密码。
- 页面已移除远端禁用且无效的“Anonymous test login”；注册、密码登录、Magic Link、确认邮件重发和测试邮箱填充行为保持不变，service 中原匿名方法保留以避免无关兼容性破坏。
- 权限边界未扩大：找回密码是账号自助能力，管理员也不能替其他用户设置密码；资料库写入、导入、匹配和批处理仍仅管理员可见、可触发，并由既有 service guard 与 RLS / RPC 约束。
- 未修改 Supabase schema、migration、RLS 或远端 Auth 配置；未发送真实邮件、创建账号、执行真实导入或部署。生产 / 预览环境仍需把对应 `/#auth` 地址加入 Supabase Redirect URLs 后再做真实邮件冒烟。

验证：

```powershell
$env:PATH='C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:PATH; npm test -- --run src/features/auth src/lib/supabase.test.ts
$env:PATH='C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:PATH; npm run build
git diff --check -- src/features/auth src/lib/supabase.ts src/lib/supabase.test.ts docs/PERMISSIONS.md docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：Auth 与 Supabase 客户端 3 个测试文件、43 个用例通过；TypeScript 与 Vite production build 通过，仅保留既有主 chunk 超过 500 kB 警告；本地浏览器确认忘记密码页进入/返回正常、匿名登录入口不存在、控制台无错误。

## 追加完成：Web MVP P0 真实 Auth 与角色页面验收（2026-07-20）

- 只读核对 Supabase Auth：当前 Site URL 与 Redirect allow list 仅包含 `http://localhost:5173` 及其通配地址；预览和生产 `/#auth` 尚未配置，远端配置未修改。
- 使用普通测试账号 `1757182755@qq.com` 完成真实注册/自动确认、密码登录、退出、恢复邮件、PKCE 回链、设置新密码、再次登录与最终退出；账号按约定保留，没有记录密码、token 或 cookie。
- 修复 Auth 登录后缺少 `profiles` 行：注册获得 session、密码登录及恢复当前 session 时，均幂等插入默认 `role = 'user'`；冲突时不更新，不能覆盖或提升已有管理员角色。
- 远端只读复核普通账号 profile 唯一且为 `user`，`is_public_library_admin = false`；管理员账号 `15779799065@163.com` profile 为 `admin`，管理员判断为 true。
- 普通用户浏览器确认 Archive 14 个公开集合可读，新增、编辑、删除、URL 导入、目录扫描、Review plan 与 Match existing 均不可见；Practice / Songs 私有列表为空且登录用户表单可见。
- 管理员浏览器确认 Archive 管理表单、集合编辑/删除、URL 预览、目录扫描和 Review plan 入口可见；未点击任何导入、提交或匹配按钮。
- 发现管理员退出后同页会暂留旧权限 UI，刷新后才消失。现使用 Auth 用户 ID 作为当前页面 React key，身份变化时重新挂载页面并清除旧角色/表单状态；已新增 App 回归测试。
- 没有执行真实榜单导入、远端配置修改、schema / migration / RLS 变更、Inbox 导航恢复、艺人列表开发或 `npm install`。

验证：

```powershell
$env:PATH='C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:PATH; npm test -- --run src/App.test.tsx src/features/auth src/features/practice src/features/archive src/features/toolbox src/lib/supabase.test.ts
$env:PATH='C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:PATH; npm run build
```

结果：22 个测试文件、205 个用例通过；TypeScript 与 Vite production build 通过，仅保留既有 chunk size 警告。

剩余 P0：预览/生产 URL 确定后补 Supabase Redirect URLs 并执行预览部署冒烟；另需单独确认 Guest 是否应隐藏 Songs / Practice 新增表单（当前 RLS 会拒绝未登录写入，但 UI 仍显示）。

## 追加状态：UI 重构分支整理与阶段交接（2026-07-20）

- UI 重构在独立 worktree `E:\Code\RcokRoll-ui-tokens`、分支 `ui/tokens-rebuild` 中继续，不与上线 P0 的 `main` 工作目录混写。
- 分支已 rebase 到本地最新 `main` 提交 `c5207ad`，已包含密码恢复、profile 幂等初始化及 Auth 身份变化后页面状态清理；rebase 无冲突。
- 第 1 期设计令牌重建已完成：扩展语义令牌、把全局 button/input 降为 reset、替换 feature 与 AppShell 的硬编码颜色，并修正 Practice History 遗留色值。
- 第 2 期已开始：新增 `Panel`、`SectionHeading`、`StatCard`，Songs hero 已迁移；AlbumDetail 与 ArchiveDetail 的操作按钮已迁移到既有 `Button` 原语。
- `docs/UI_REFACTOR_PLAN.md` 已正式保存在 UI 分支；`main` 工作目录中的同哈希未跟踪副本已清理，避免后续合并被阻塞。
- UI 分支当前没有远端 upstream；旧 Toolbox worktree 与分支保持不动。
- 本轮没有运行 `npm install`，没有修改 Supabase、导入流程、Inbox 导航、一键导入或 `match_existing`。

阶段验证：

```powershell
npm test -- --run src/components/ui/ui.test.tsx src/features/songs/SongListPage.test.tsx src/features/albums/AlbumDetailPage.test.tsx src/features/archive/ArchiveDetailPage.test.tsx
npm run build
```

rebase 前结果：4 个测试文件、19 个用例通过；生产构建通过。rebase 后组合回归为 7 个测试文件、67 个用例通过；生产构建再次通过，仅保留既有 chunk size 警告。

## 追加完成：UI 第 2 期首个页面切片（2026-07-20）

- 已移除 UI 分支误加的 `@testing-library/dom` 直接依赖，并把 `package.json`、`package-lock.json` 恢复到 `main` 的依赖基线；未运行 `npm install`。
- 为 `Panel`、`SectionHeading`、`StatCard` 增加语义元素、标题层级、可访问名称、变体和对齐方式的表征测试。
- Songs hero 已删除由 `Panel` / `StatCard` 统一提供的重复边框、背景、圆角、阴影、内边距和文字样式，保留页面布局与窄屏左对齐规则。
- Album Detail hero 已按 TDD 迁移到 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`，编辑、删除、角色可见性和路由行为未改变。
- 本地浏览器在 `1280x720` 检查 `/#songs`：共享 hero 无双重表面、计数卡右对齐、无重叠。因本地没有 Supabase 配置/Album 数据且当前浏览器不能调整实际 viewport，Album 与窄屏未做伪造的视觉结论，分别由结构测试、构建和既有响应式 CSS 覆盖。
- 未修改 Supabase、Auth、导入、Inbox 导航、一键导入、`match_existing` 或艺人列表。

## 追加完成：Albums 筛选样式修复与 Archive Detail hero 迁移（2026-07-20）

- UI 分支已 fast-forward 合并回本地 `main`；当前 UI 重构继续在 `main` 工作区推进，尚未推送远端。
- 修复 Albums 集合/曲风下拉选项被全局裸按钮兼容样式覆盖的问题：显式退出兼容层，恢复紧凑透明选项，仅当前项高亮；筛选、滚动和服务调用逻辑未变。
- Archive Detail hero 已按 TDD 迁移到 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`，公开读取、管理员可见性、分页及条目 CRUD 未改变。
- 浏览器只读检查真实公开 Archive Detail：共享 hero 正常，长标题和长说明无水平溢出；未点击编辑、删除、导入或匹配入口。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、Inbox 导航、一键导入、`match_existing` 或艺人列表。

## 追加完成：Album List hero / summary 原语迁移（2026-07-20）

- `AlbumListPage` hero 已迁移到 `Panel as="header" variant="hero"`，专辑总数摘要已迁移到 `StatCard align="right"`。
- 删除 Album List 中由共享原语统一提供的 hero 底边框、内边距及摘要卡表面/字号重复样式，保留页面布局类与现有移动端左对齐规则。
- Albums 集合/曲风筛选兼容修复、集合加载、分页和说明展开行为未改；Supabase、Auth、导入、权限与 `match_existing` 均未触碰。
- TDD 结构用例先因共享原语结构缺失而失败，迁移后 Albums + UI 原语 4 个测试文件、46 个用例通过；production build 通过，仅保留既有 chunk size 警告。
- 本地 `/#albums` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，hero / summary 无双重表面或溢出；本地数据停留在 loading，未伪造集合数据或执行写操作。
- 未运行 `npm install`，未提交或推送 Git。

## 追加完成：Backstage hero 原语迁移（2026-07-20）

- 在避开 Archive / Inbox / Artists 限制范围后，选择静态 `BackstagePage` 作为下一张低风险页面切片。
- Backstage 左侧 hero copy 已迁移到 `Panel as="header" variant="hero"`，eyebrow + h1 已迁移到 `SectionHeading as="h1"`。
- 删除共享 `Panel` 已承担的边框、圆角、背景、阴影、内边距与定位重复样式；两栏布局、装饰圆环、右侧 amp panel、signal cards 和 mock 数据未改。
- TDD 结构用例先因共享原语结构缺失而失败；修正测试中的既有英文标题假设后，Backstage + UI 原语 2 个测试文件、8 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；本地 `/#backstage` 在 `1280x720` 与 `390x844` 只读视觉冒烟通过，无横向溢出。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送 Git。

## 追加完成：Backstage signal cards 原语迁移（2026-07-22）

- `BackstagePage` 的 3 个 `signal-card` 已直接迁移到既有 `StatCard`，`archiveSignals` 数据、文字、顺序与 key 保持不变。
- `signal-grid` 仍负责桌面三列与窄屏单列布局；旧 `signal-card` 的重复表面和文字 CSS 已删除，tape / draft cards 未迁移。
- 结构测试按 TDD 先因共享卡片缺失而失败，迁移后 Backstage + UI 原语 2 个测试文件、8 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 的 LF/CRLF 转换。
- 本地 `/#backstage` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟：卡片分别为三列 / 单列，顺序正确，无横向溢出，控制台无 warning / error。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送 Git。

## 追加完成：Backstage section headings 原语迁移与分支收口（2026-07-22）

- recent tapes / import inbox 两组标题已迁移到既有 `SectionHeading`，保留 eyebrow、`h2` 语义和原始文案。
- tape / draft cards、mock 数据、渲染顺序、两栏/单栏响应式容器均未修改；页面级标题类只抵消共享组件与现有 grid gap 的重复底部间距。
- 结构测试按 TDD 先因共享标题缺失而失败，迁移后 Backstage 定向测试通过；production build 与目标文件 `git diff --check` 通过，仅保留既有 chunk size 和 LF/CRLF 提示。
- 为避免直接在领先远端 21 个提交的本地 `main` 上继续提交，当前工作已切换到 `codex/ui-phase-2-slices`；既有 `ui/tokens-rebuild` worktree 保持干净且未修改。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未推送远端。

## 追加完成：Song Detail hero 原语迁移（2026-07-22）

- `SongDetailPage` hero 已按 TDD 迁移到 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`。
- 状态标签、编辑 / 删除动作、加载与错误状态、编辑表单、数据读取和移动端纵向布局均未改变；未迁移按钮体系，未新增 `EntityCard`。
- 删除共享原语已承担的 hero 边框、圆角、背景、阴影、内边距及通用标题样式，只保留详情页标题尺寸、artist 文案、动作区和响应式布局规则。
- 新增结构测试先因共享原语缺失而失败；迁移后 Songs + UI 原语 4 个测试文件、31 个用例通过，production build 通过，仅保留既有 chunk size 警告。
- 本地 `/#songs` 可正常打开且控制台无 warning / error；Guest 环境歌曲数为 0，无法进入真实详情页，因此未声称完成 Song Detail 桌面 / 窄屏视觉验收。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送。

## 追加完成：Library 统计卡与 Artist List hero 原语迁移（2026-07-22）

- `LibraryPage` 的 3 项媒体统计已按 TDD 迁移到既有 `StatCard`；统计数据、文案、顺序和响应式网格保持不变，表单、表格与媒体 CRUD 未修改。
- `ArtistListPage` hero 已按 TDD 迁移到 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`，艺人总数已迁移到 `StatCard align="right"`；新增表单、列表加载和表格未修改。
- 两个结构测试均先因共享原语缺失出现预期 RED，迁移后共享 UI 与当前未提交页面共 6 个测试文件、45 个用例通过。
- production build 与目标文件 `git diff --check` 通过；仅保留既有 chunk size 与 Windows LF/CRLF 提示。
- `/#library` 在 `1280x720` 为三列统计卡，在 `390x844` 为单列；两个视口均无横向溢出，控制台无 warning / error。
- `ArtistListPage` 当前没有可访问的 hash 路由，`#artists` 会回落到 Backstage，因此未为视觉验收临时改路由或伪造页面。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送。

## 追加完成：Practice History hero 原语迁移（2026-07-22）

- 在核对未提交 Song Detail 切片后，选择 `PracticeHistoryPage` 作为下一张单页面切片。
- Practice History hero 已按 TDD 迁移到 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`。
- 删除共享原语已承担的边框、圆角、背景、阴影、内边距及通用标题样式，只保留页面标题尺寸和间距覆盖。
- 练习 session 加载、登录态、表单、统计、筛选、排序、编辑、删除和响应式列表均未修改；未新增 `EntityCard`。
- 新增结构测试先因共享原语结构缺失而失败；迁移后 Songs、Practice History 与 UI 原语共 5 个测试文件、42 个用例通过，production build 通过，仅保留既有 chunk size 警告。
- 本地 `/#practice` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，hero 无双重表面或横向溢出；控制台仅有既有 `/favicon.ico` 404，无应用 warning。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送。

## 追加完成：Toolbox hero 原语迁移（2026-07-22）

- 在核对 Song Detail 与 Practice History 未提交切片后，选择静态 `ToolboxPage` 作为下一张低风险单页面切片。
- Toolbox hero 已按 TDD 迁移到 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`。
- 删除共享原语已承担的 hero 表面和通用标题样式，只保留两列/单列布局、标题尺寸、说明与 local-only badge 样式。
- PDF 选择、本地分析、MusicXML 下载、节奏识别状态、错误重试和响应式 workbench 均未修改；未新增 `EntityCard`。
- 结构测试先因共享原语结构缺失而失败；迁移后 Songs、Practice History、Toolbox 与 UI 原语共 4 个测试文件、31 个用例通过，production build 通过，仅保留既有 chunk size 警告。
- 本地 `/#toolbox` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，两种视口均无横向溢出，控制台无 warning / error；未选择或上传文件。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送。

## 追加完成：Library hero 原语迁移（2026-07-22）

- 在保留 Song Detail、Practice History 与 Toolbox 三个未提交切片的前提下，选择 `LibraryPage` 作为下一张单页面 UI 切片。
- Library hero 已按 TDD 迁移到 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`。
- 三项媒体统计、媒体 CRUD、加载 / 错误状态、表单、表格和响应式工作区均未修改；未迁移统计卡，未新增 `EntityCard`。
- 结构测试先因共享原语结构缺失而失败；迁移后四个未提交页面与 UI 原语共 5 个测试文件、39 个用例通过。
- production build 与目标文件 `git diff --check` 通过；仅保留既有 chunk size 与 Windows LF/CRLF 提示。
- 本地 `/#library` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，两种视口均无横向溢出；控制台仅有既有 `/favicon.ico` 404。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送。

## 追加完成：Artist Detail hero 原语迁移（2026-07-22）

- `ArtistDetailPage` hero 已按 TDD 迁移到既有 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`。
- 编辑 / 删除按钮、编辑表单、数据加载、保存、删除确认与返回艺人列表路由行为保持不变；未迁移按钮体系，未新增 `EntityCard`。
- 删除由共享 `Panel` 重复承担的 hero 边框、圆角、背景、阴影和内边距，只保留详情页布局、标题尺寸与响应式规则。
- 新增结构测试先因共享原语结构缺失出现预期 RED；迁移后 `ArtistDetailPage.test.tsx` 6 个用例通过，production build 通过。
- `git diff --check` 通过，仅提示 Windows LF/CRLF 转换；production build 仍只有既有主 chunk 超过 500 kB 警告。
- 当前没有可直接访问 Artist Detail 的已知路由 / 数据条件，因此未伪造数据做视觉验收；未运行完整测试或 `npm install`。
- 当前分支仍为 `codex/ui-phase-2-slices`；既有未提交 UI 切片和三份状态文档保持未提交，未推送或合并。

## 追加完成：Artist Detail 只读信息面板原语迁移（2026-07-22）

- `ArtistDetailPage` 的 Timeline、Notes、Related 三个只读信息面板已按 TDD 迁移到既有 `Panel as="section" variant="card"`。
- 三个标题、正文、渲染顺序及 `.artist-detail-panels` 的桌面三列 / 窄屏单列布局保持不变。
- 删除共享 `Panel` 已承担的面板边框、背景、圆角和内边距重复 CSS；统计网格、编辑表单和按钮体系均未迁移。
- 新增结构断言先因缺少 `ui-panel ui-panel--card` 出现预期 RED；迁移后 `ArtistDetailPage.test.tsx` 6 个用例通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；未运行完整测试或 `npm install`。
- 未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`；当前切片仍未提交或推送。

## 追加完成：Album Detail 只读信息面板原语迁移（2026-07-22）

- 从 UI 计划中选择 `AlbumDetailPage` 作为新的单页面小切片，仅迁移 Archive notes 与 Related 两个只读信息面板。
- 两个面板已按 TDD 迁移到既有 `Panel as="section" variant="card"`，标题、正文、顺序及桌面两列 / 窄屏单列布局保持不变。
- 删除共享 `Panel` 已承担的面板边框、背景、圆角和内边距重复 CSS；统计网格、编辑表单、按钮和权限判断均未修改。
- 新增结构断言先因找不到 `ui-panel--card` 出现预期 RED；迁移后 Album Detail 与共享 UI 共 2 个测试文件、11 个用例通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；未运行完整测试、浏览器视觉验收或 `npm install`。
- 未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`；当前全部 UI 切片仍未提交或推送。

## 追加完成：Practice History 统计区域 Panel 迁移（2026-07-22）

- 在不继续扩大 Album Detail 的前提下，选择 `PracticeHistoryPage` 的 Practice Statistics 外层区域作为下一单页面小切片。
- 统计区域已按 TDD 迁移到既有 `Panel as="section" variant="card"`；五项统计数据、`dl/dt/dd` 语义、排列顺序与五列 / 单列响应式网格保持不变。
- 删除共享 `Panel` 已承担的边框、背景、圆角和内边距重复 CSS；统计项卡片、登录态、表单、筛选、排序和 CRUD 均未修改。
- `Panel` 仅补充标准 `aria-labelledby` 属性类型，以保留统计区域原有标题关联；组件渲染逻辑和视觉样式未改。
- 新增结构断言先因统计区域缺少 `ui-panel--card` 出现预期 RED；迁移后 Practice History 与共享 UI 共 2 个测试文件、18 个用例通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；未运行完整测试、浏览器视觉验收或 `npm install`。
- 未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`；当前全部 UI 切片仍未提交或推送。

## 追加完成：Toolbox workbench 双面板原语迁移（2026-07-22）

- 在不继续扩大 Practice History 的前提下，选择 `ToolboxPage` 的 workbench 输入 / 输出双面板作为下一单页面小切片。
- 输入 `<section>` 与输出 `<aside>` 已按 TDD 迁移到既有 `Panel variant="card"`，语义元素、内容顺序和两列 / 单列响应式布局保持不变。
- 删除两个面板重复的边框与圆角 CSS；各自背景、响应式内边距、文件选择、本地分析、MusicXML 下载、错误状态和节奏识别均未修改。
- 新增结构断言先因 workbench 下找不到 card Panel 出现预期 RED；迁移后 Toolbox 与共享 UI 共 2 个测试文件、13 个用例通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；`/#toolbox` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，双面板分别为左右 / 上下布局，无横向溢出。
- 浏览器控制台无应用 warning，仅有既有 `/favicon.ico` 404；未选择或上传文件，未运行完整测试或 `npm install`。
- 未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`；当前全部 UI 切片仍未提交或推送。

## 追加完成：Song Detail Notes / Related 双面板原语迁移（2026-07-22）

- 在不继续扩大 Toolbox 的前提下，选择 `SongDetailPage` 的 Notes / Related 两个只读内容块作为下一单页面小切片。
- Notes 内容块与 Related `aside` 已按 TDD 迁移到既有 `Panel variant="card"`；标题、正文、顺序、Related 可访问名称及两列 / 单列响应式布局保持不变。
- 删除两个内容块重复的边框、背景、圆角和内边距 CSS；三项元数据、状态标签、加载 / 错误状态、编辑表单和歌曲 CRUD 均未修改。
- 新增结构断言先因 Notes 区域找不到 card Panel 出现预期 RED；迁移后 Song Detail 与共享 UI 共 2 个测试文件、14 个用例通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；本地没有可访问的歌曲详情数据，因此未伪造浏览器视觉结论。
- 未运行完整测试或 `npm install`，未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`；当前全部 UI 切片仍未提交或推送。

## 追加完成：Backstage amp 面板原语迁移（2026-07-22）

- 上一批 UI 第 2 期切片已统一提交为 `6dc1720 refactor: migrate ui phase 2 page slices`，并推送到 `origin/codex/ui-phase-2-slices`；本轮从干净且已跟踪远端的分支继续。
- `BackstagePage` 的 amp `article` 已按 TDD 迁移到既有 `Panel variant="card"`；practice focus 数据、`dl/dt/dd` 语义、内容顺序及可访问名称保持不变。
- 删除共享 `Panel` 已承担的边框结构、圆角和内边距 CSS；保留强边框颜色、横向设备纹理、舞台阴影、meter 和响应式布局。
- 新增结构断言先因 amp article 缺少 `ui-panel--card` 出现预期 RED；迁移后 Backstage 与共享 UI 共 2 个测试文件、8 个用例通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；`/#backstage` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，无横向溢出。
- 浏览器控制台无应用 warning，仅有既有 `/favicon.ico` 404；未运行完整测试或 `npm install`。
- 未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`；本轮 Backstage 小切片尚未提交或推送。

## 追加完成：UI 第 2 期切片分支本地合并（2026-07-22）

- Backstage amp 小切片已提交为 `82abfd0 refactor: migrate backstage amp panel`，并推送到 `origin/codex/ui-phase-2-slices`。
- 本地 `main` 在确认相对 `origin/main` 为 ahead 21 / behind 0 后，以 fast-forward 方式合并 `codex/ui-phase-2-slices`，合并点为 `82abfd0`，无冲突。
- 合并后的 `main` 已运行全量测试：45 个测试文件、391 个用例全部通过；production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- 本地 `main` 当前包含既有未推送提交与本次 UI 合并，尚未推送 `origin/main`；本轮未创建 PR，也未删除远端功能分支。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

## 追加完成：Song List 列表外壳 Panel 迁移（2026-07-22）

- 从最新本地 `main` 创建 `codex/ui-phase-2-panels`，没有继续在主分支累积开发改动。
- `SongListPage` 的 `song-board` 外层列表容器已按 TDD 迁移到既有 `Panel variant="card"`；`role="list"`、可访问名称、表头、歌曲顺序和单曲卡片保持不变。
- `Panel` 仅补充标准 `AriaRole` 属性类型，继续通过剩余属性透传到语义元素；删除列表外壳中由共享原语承担的边框、背景、圆角和内边距 CSS。
- 新增结构断言先因列表缺少共享 Panel 类出现预期 RED；迁移后 Song List 与共享 UI 共 2 个测试文件、13 个用例通过，production build 通过。
- `/#songs` 在 `1280x720` 与 `390x844` 完成只读冒烟且无横向溢出；Guest 数据为空，未渲染列表，因此未宣称完成本次列表面板的视觉验收。控制台仅有既有 `/favicon.ico` 404。
- 未运行 `npm install`，未新增 `EntityCard`，未修改歌曲创建 / 加载逻辑、Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`；当前切片尚未提交或推送。

## 追加完成：Toolbox 输出标题 SectionHeading 迁移（2026-07-22）

- 在保留 Song List 未提交切片的前提下，选择 `ToolboxPage` 输出面板的 eyebrow + `h2` 作为新的单页面小切片。
- `MUSICXML / GP` 与 `MusicXML for Guitar Pro` 已迁移到既有 `SectionHeading as="h2"`；文字、标题层级、顺序与输出面板布局保持不变。
- 页面级 `.toolbox-output-heading` 仅抵消共享组件的额外底部间距；输入面板、步骤列表、文件分析、MusicXML 下载、错误状态与动态 Rhythm 区域均未修改。
- 新增结构断言先因输出标题缺少共享标题容器出现预期 RED；迁移后 Toolbox 与共享 UI 共 2 个测试文件、13 个用例通过，production build 通过。
- `/#toolbox` 在 `1280x720` 与 `390x844` 完成桌面 / 窄屏视觉冒烟，共享输出标题清晰且无横向溢出；控制台仅有既有 `/favicon.ico` 404。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`；当前分支累计两张小切片，均尚未提交或推送。

## 追加完成：Album List hero 标题 SectionHeading 迁移（2026-07-22）

- 在保留 Song List 与 Toolbox 两张未提交切片的前提下，选择 `AlbumListPage` hero 标题作为新的单页面小切片。
- `Album library` eyebrow 与 `Albums` 标题已按 TDD 迁移到既有 `SectionHeading as="h1"`；标题文字、层级、字号、间距及 hero 响应式布局保持不变。
- 新增结构断言先因缺少共享标题容器出现预期 RED；迁移后 Album List 单文件 17 个用例通过。
- 累计页面与共享 UI 的 4 个定向测试文件、36 个用例全部通过；production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- `/#albums` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，hero 标题和统计卡无截断或横向溢出，控制台无 warning / error。
- 未运行 `npm install`，未新增 `EntityCard`，未修改集合加载、搜索、筛选、分页、Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`；当前分支累计三张小切片，均尚未提交或推送。

## 追加完成：Practice History 筛选标题 SectionHeading 迁移（2026-07-22）

- 在保留 Song List、Toolbox 与 Album List 三张未提交切片的前提下，选择 `PracticeHistoryPage` 筛选区标题作为新的单页面小切片。
- 筛选区 `h2` 已按 TDD 迁移到既有 `SectionHeading as="h2"`；标题文字、层级、筛选布局及 `aria-labelledby` 关联保持不变。
- `SectionHeading` 仅新增可选 `headingId` 透传能力，用于维持标题与所属区域的可访问名称关联；未改变默认渲染与视觉样式。
- RED 阶段 2 个目标断言按预期失败；GREEN 后 Practice History 与共享 UI 共 2 个测试文件、18 个用例通过，累计五个页面 / 共享 UI 定向测试文件、47 个用例通过；production build 与目标差异检查通过，仅保留既有主 chunk 超过 500 kB 和 Windows LF/CRLF 提示。
- 本地 `/#practice` Guest 数据为空，筛选区不会渲染；页面可正常打开且控制台无 warning / error，但未声称完成目标标题的桌面 / 窄屏视觉验收。
- 未运行 `npm install`，未新增 `EntityCard`，未修改练习数据、筛选行为、CRUD 或受限业务范围；当前分支累计四张小切片，均尚未提交或推送。

## 追加完成：Backstage 内容列 Panel 迁移（2026-07-30）

- 在保留 Song List、Toolbox、Album List 与 Practice History 四张未提交切片的前提下，选择静态 `BackstagePage` 的 Recent tapes / Import inbox 两个内容列外壳作为新的单页面小切片。
- 两个 `article` 已按 TDD 迁移到既有 `Panel variant="card"`；标题、mock 数据、内容顺序、文章语义及桌面两列 / 窄屏单列布局保持不变。
- 删除由共享 Panel 承担的边框、背景、圆角和内边距 CSS；保留 Backstage 专属阴影、内部 tape / draft card 样式与录音棚视觉语言。
- 结构断言先因内容列找不到 card Panel 出现预期 RED；GREEN 后累计 6 个定向测试文件、48 个用例全部通过。
- production build 与目标差异检查通过；仅保留既有主 chunk 超过 500 kB 和 Windows LF/CRLF 提示。
- `/#backstage` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟：目标面板分别保持两列 / 单列，无横向溢出，控制台无 warning / error。
- 验证使用 Node.js `v20.20.2` / npm `10.8.2`；未运行 `npm install`，未新增 `EntityCard`，未修改 Supabase、Auth、CRUD、导入或权限范围。
- 当前分支 `codex/ui-phase-2-panels` 累计五张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Album Detail 元数据 StatCard 迁移（2026-07-30）

- 在保留此前五张未提交 UI 切片的前提下，选择 `AlbumDetailPage` 的发行年份、专辑类型与艺人三项只读元数据卡作为新的单页面小切片。
- 三项元数据已按 TDD 迁移到既有 `StatCard`；数据、文案、顺序、三列 / 单列布局及原有字号、颜色和间距保持不变。
- 结构断言先在 Node.js `v20.20.2` 下因 0 个 `StatCard` 出现预期 RED；GREEN 后 Album Detail 4 个用例通过，累计 7 个定向测试文件、52 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- Guest 环境下 Album Detail / Album List 均停留在既有加载状态，目标统计卡未渲染；控制台无 warning / error，未伪造目标视觉验收。
- 未运行 `npm install`，未新增 `EntityCard`，未修改数据加载、编辑 / 删除权限、CRUD、Supabase、Auth、导入或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计六张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Library 分区标题 SectionHeading 迁移（2026-07-30）

- 在保留此前六张未提交 UI 切片的前提下，选择 `LibraryPage` 的分区标题作为新的单页面小切片。
- `Library sections` 二级标题已按 TDD 迁移到既有 `SectionHeading as="h2"`；标题文字、层级、分类卡顺序及响应式布局保持不变。
- 结构断言在 Node.js `v20.20.2` 下先因缺少共享标题容器出现预期 RED；GREEN 后 Library 8 个用例通过，累计 8 个定向测试文件、60 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- `/#library` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟：标题与分类卡对齐正常，窄屏无横向溢出，控制台无 warning / error。
- 未运行 `npm install`，未新增 `EntityCard`，未修改表单、CRUD、service、Supabase、Auth、导入、权限或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计七张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Song Detail 元数据 StatCard 迁移（2026-07-30）

- 在保留此前七张未提交 UI 切片的前提下，选择 `SongDetailPage` 的难度、发行年份与 BPM 三项只读元数据卡作为新的单页面小切片。
- 三项元数据已按 TDD 迁移到既有 `StatCard`；数据、文案、顺序、三列 / 单列布局及原有字号、颜色和间距保持不变。
- 结构断言在 Node.js `v20.20.2` 下先因 0 个 `StatCard` 出现预期 RED；GREEN 后 Song Detail 7 个用例通过，累计 9 个定向测试文件、67 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- Guest 环境没有可渲染的歌曲详情数据，因此未伪造目标统计卡的浏览器视觉验收。
- 未运行 `npm install`，未新增 `EntityCard`，未修改歌曲加载、编辑 / 删除、CRUD、service、Supabase、Auth、导入、权限或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计八张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Auth 页面标题 SectionHeading 迁移（2026-07-30）

- 在保留此前八张未提交 UI 切片的前提下，选择 `AuthPage` 的页面 eyebrow + `h1` 作为新的单页面小切片。
- 页面标题已按 TDD 迁移到既有 `SectionHeading as="h1"`；文案、标题层级及所有认证状态、表单、按钮、回调与 Supabase 调用保持不变。
- 新增结构断言先准确因标题缺少共享容器出现预期 RED；GREEN 后 Auth 18 个用例通过，累计 10 个定向测试文件、85 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- `/#auth` 在桌面与窄屏完成只读视觉冒烟：共享标题清晰、页面无横向溢出，控制台无 warning / error；未执行登录、注册或表单提交。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Auth 业务逻辑、Supabase、CRUD、导入、权限或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计九张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Artist Detail 编辑标题 SectionHeading 迁移（2026-07-30）

- 在保留此前九张未提交 UI 切片的前提下，选择 `ArtistDetailPage` 编辑表单的 eyebrow + `h2` 作为新的单页面小切片。
- 原计划评估迁移三项统计卡，但现有统计区使用 `dl/dt/dd`，当前 `StatCard` 无法保持定义列表语义；本轮因此收窄为编辑标题迁移，没有扩展共享原语 API。
- 编辑标题已按 TDD 迁移到既有 `SectionHeading as="h2"`；文案、标题层级、未保存提示、表单字段、按钮、保存 / 删除回调与数据加载均保持不变。
- 新增结构断言先准确因编辑标题缺少共享容器出现预期 RED；GREEN 后 Artist Detail 6 个用例通过，累计 11 个定向测试文件、91 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；本轮未执行浏览器视觉验收。
- 验证使用 Node.js `v20.20.2` 直接运行本地依赖；未运行 `npm install`，未新增 `EntityCard`，未修改 Artist CRUD 业务行为、Supabase、Auth、导入、权限或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计十张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Artist List 新增表单标题 SectionHeading 迁移

- 在保留此前十张未提交 UI 切片的前提下，选择 `ArtistListPage` 新增表单的 eyebrow + `h2` 作为新的单页面小切片。
- 新增表单标题已按 TDD 迁移到既有 `SectionHeading as="h2"`；标题文案、层级、1.6rem 字号、窄屏堆叠、表单字段与 Artist 加载 / 创建行为均保持不变。
- 新增结构断言先准确因标题缺少共享容器出现预期 RED；GREEN 后 Artist List 6 个用例通过，累计 12 个定向测试文件、97 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- 浏览器核对确认 `ArtistListPage` 当前未挂载到 App，`#artists` 按既有路由测试回退 Backstage，因此未伪造目标页面的视觉验收，也未为验收新增路由。
- 验证通过临时 PATH 使用既有 Node.js `v20.20.2`；终端默认仍为 Node.js `v8.17.0`。未运行 `npm install`，未新增 `EntityCard`，未修改 Artist CRUD、service、Supabase、Auth、导入、权限或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计十一张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Inbox Disabled hero Panel 迁移

- 在保留此前十一张未提交 UI 切片的前提下，选择实际挂载到 `#inbox` 的 `InboxDisabledPage` hero 外壳作为新的单页面小切片。
- hero 已按 TDD 迁移到既有 `Panel variant="hero"`；禁用标题、说明、Archive 链接、导入按钮不可见状态及 Inbox 专属酒红纹理均保持不变。
- 新增结构断言先准确因缺少共享 hero 类出现预期 RED；GREEN 后 App 6 个用例通过，累计 13 个定向测试文件、103 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- `/#inbox` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟：hero 布局正常、标题无截断、无横向溢出，控制台无 warning / error。
- 验证通过临时 PATH 使用既有 Node.js `v20.20.2`；未运行 `npm install`，未新增 `EntityCard`，未修改 Inbox 导航、可见性、service、Supabase、导入、权限或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计十二张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Practice Statistics 标题 SectionHeading 迁移（2026-07-30）

- 在保留此前十二张未提交 UI 切片的前提下，选择实际挂载到 `#practice` 的 Practice Statistics 标题作为新的单页面小切片。
- 统计标题已按 TDD 迁移到既有 `SectionHeading as="h2"`；标题文案、层级、`id`、统计区 `aria-labelledby` 及 `dl/dt/dd` 定义列表语义均保持不变。
- 新增结构断言先准确因标题缺少共享容器出现预期 RED；GREEN 后 Practice History 11 个用例通过，累计 13 个定向测试文件、103 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；目标差异 `git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- 本地 5173 / 5174 均无可复用服务，后台启动又被桌面环境策略拒绝，因此本轮未完成浏览器视觉冒烟，也未伪造视觉结论。
- 验证通过临时 PATH 使用既有 Node.js `v20.20.2`；未运行 `npm install`，未新增 `EntityCard`，未修改 Practice 数据加载、CRUD、Supabase、Auth、导入、权限或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计十三张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Archive hero Panel 迁移（2026-07-31）

- 在保留此前十三张未提交 UI 切片的前提下，选择实际挂载到 `#archive` 的 `ArchivePage` hero 外壳作为新的单页面小切片。
- hero 已按 TDD 迁移到既有 `Panel as="header" variant="hero"`；`header` 语义、标题、集合计数、文案及桌面 / 窄屏布局保持不变。
- 新增结构断言先准确因缺少共享 hero 类出现预期 RED；GREEN 后 ArchivePage 12 个用例通过，累计 14 个定向测试文件、115 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；目标差异 `git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- `/#archive` 在 `1280x720` 与 `390x844` 完成 Guest 只读视觉冒烟：hero 标题无截断、无横向溢出，控制台无 warning / error。
- 验证通过临时 PATH 使用既有 Node.js `v20.20.2`；未运行 `npm install`，未新增 `EntityCard`，未修改角色判断、管理员入口可见性、Archive CRUD、导入、service、Supabase、Auth、权限或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计十四张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Song List 新增表单标题 SectionHeading 迁移（2026-07-31）

- 在保留此前十四张未提交 UI 切片的前提下，选择实际挂载到 `#songs` 的 Song List 新增表单标题作为新的单页面小切片；没有继续扩大 Archive 范围。
- 新增表单的 `h2` 已按 TDD 迁移到既有 `SectionHeading as="h2"`；标题文案、层级、字号、表单字段、提交逻辑及五列 / 单列响应式布局保持不变。
- 结构断言在校正文案查询后准确因缺少共享标题容器出现预期 RED；GREEN 后 Song List 7 个用例通过，累计 14 个定向测试文件、116 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；目标差异 `git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- `/#songs` 在 `1280x720` 与 `390x844` 完成 Guest 只读视觉冒烟：新增表单标题清晰、无截断、页面无横向溢出，控制台无 warning / error。
- 验证通过临时 PATH 使用既有 Node.js `v20.20.2`；未运行 `npm install`，未新增 `EntityCard`，未修改 Song 数据加载、创建逻辑、service、Supabase、Auth、Archive、导入、权限或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计十五张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Archive Detail 条目索引标题 SectionHeading 迁移（2026-07-31）

- 在保留此前十五张未提交 UI 切片的前提下，选择实际挂载到 `#archive/:id` 的 `ArchiveDetailPage` 条目索引标题作为新的单页面小切片；没有继续扩大 Song List 范围。
- 手写 eyebrow + `h2` 已按 TDD 迁移到既有 `SectionHeading as="h2"`；标题文案、层级、`id`、条目区 `aria-labelledby`、分页、数据加载及管理员操作保持不变。
- 新增结构断言先准确因标题缺少共享容器出现预期 RED；校正文案断言后 GREEN，Archive Detail 6 个用例通过，累计 15 个定向测试文件、122 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；目标差异 `git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- 浏览器连接到真实 `/#archive` 后，Guest 环境显示 0 个集合且列表持续停在加载态，无法进入实际详情页渲染目标标题；控制台无 warning / error，本轮未伪造目标视觉验收。
- 权限矩阵保持不变：匿名与普通用户只读 public Archive，只有管理员可见并触发新增、编辑、删除；未修改 UI 权限判断、service guard、Supabase、RLS 或 CRUD。
- 验证通过临时 PATH 使用既有 Node.js `v20.20.2`；未运行 `npm install`，未新增 `EntityCard`。
- 当前分支 `codex/ui-phase-2-panels` 累计十六张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Album List 集合容器 Panel 迁移（2026-07-31）

- 在保留此前十六张未提交 UI 切片的前提下，选择实际挂载到 `#albums` 的集合容器作为新的单页面小切片；没有继续扩大 Archive Detail 范围。
- 集合 `<section>` 已按 TDD 迁移到既有 `Panel as="section" variant="card"`；集合标题、来源、描述展开、数量、专辑列表、分页、筛选与数据加载行为保持不变。
- 结构断言先准确因集合容器缺少共享 panel 类出现预期 RED；GREEN 后 Album List 17 个用例通过，累计 15 个定向测试文件、122 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；目标差异 `git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- 浏览器连接到真实 `/#albums` 后，桌面 1280 宽与窄屏 `390x844` 均无横向溢出，控制台无 warning / error；但 Guest 环境持续停在加载态且没有集合数据，目标集合 Panel 未完成真实内容视觉验收，也未注入假数据。
- 验证通过临时 PATH 使用既有 Node.js `v20.20.2`；未运行 `npm install`，未新增 `EntityCard`，未修改 Album 数据加载、筛选、分页、service、Supabase、Auth、Archive、导入、权限或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计十七张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：Inbox Disabled hero 标题 SectionHeading 迁移（2026-07-31）

- 在保留此前十七张未提交 UI 切片的前提下，选择实际挂载到 `#inbox` 的禁用说明页 hero 标题作为新的单页面小切片；没有继续扩大 Album List 范围。
- 手写 eyebrow + `h1` 已按 TDD 迁移到既有 `SectionHeading as="h1"`；标题文案、层级、Inbox 禁用说明、Archive 链接及 hero 专属视觉保持不变。
- 新增结构断言先准确因标题缺少共享容器出现预期 RED；GREEN 后 App 与共享 UI 共 2 个测试文件、13 个用例通过，累计 15 个定向测试文件、122 个用例全部通过。
- production build 通过，仅保留既有主 chunk 超过 500 kB 警告；目标差异 `git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- `/#inbox` 在 `1280x800` 与 `390x844` 完成 Guest 只读视觉冒烟：标题和描述清晰、无截断、页面无横向溢出，控制台无 warning / error。
- 验证通过临时 PATH 使用既有 Node.js `v20.20.2`；未运行 `npm install`，未新增 `EntityCard`，未修改 Inbox 导入、导航、权限、service、Supabase 或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计十八张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加完成：UI Phase 2 现有原语安全迁移集中收口（2026-07-31）

- 按用户“所有剩余切片一次迭代完成后再交接”的要求，在此前十八张未提交 UI 切片基础上，集中完成实际挂载页面中仍可安全复用既有 `Panel`、`SectionHeading`、`StatCard` 的十三类结构迁移。
- Song List 完成 hero 标题；Archive 完成 hero 标题、集合计数 StatCard 与集合索引标题；Practice 完成登录提示 / 编辑入口 Panel 与标题。
- Song Detail 完成编辑标题及 Notes / Related 面板标题；Album Detail 完成编辑标题及 Notes / Related 面板标题；Artist Detail 完成三个只读信息面板标题；Library 完成资产表单与资产列表标题。
- 7 个页面新增结构断言后出现准确 RED：9 个目标断言失败、原有 47 个用例通过；GREEN 后 7 个测试文件、56 个用例全部通过。
- 累计定向回归为 15 个测试文件、123 个用例全部通过；最终 production build 通过，仅保留既有主 chunk 超过 500 kB 警告；目标 `git diff --check` 无错误，仅提示 Windows 下 LF / CRLF 转换。
- 源码收口审计后，实际挂载页面剩余原生 `h2` 仅属于业务实体卡片标题、Archive 管理员 CRUD 表单与 Auth 条件流程；这些内容不属于本轮安全机械迁移范围。
- 真实 `#songs`、`#archive`、`#practice`、`#library` 在 1280×800 与 390×844 下均完成 Guest 只读视觉冒烟：目标原语存在、无横向溢出，控制台无 warning / error。
- Song / Album / Artist Detail 在 Guest 环境没有可用真实详情数据，目标面板仅由定向测试覆盖；未新增临时路由或注入假数据。
- 未运行 `npm install`，未新增 `EntityCard`，未修改业务数据、路由、Supabase、Auth、导入、权限或 RLS。
- 当前分支 `codex/ui-phase-2-panels` 累计三十一张未提交 UI 切片，HEAD 仍为 `b67e861`；本轮未提交、推送或合并。

## 追加审查：UI Phase 2 累计切片统一复核（2026-07-31）

- 已逐文件复核 31 张记录切片的源码、样式和定向测试范围；未发现路由、数据请求、事件处理、角色判断、导入、Supabase 或 RLS 行为改动。
- 其中 29 张共享 `Panel / SectionHeading / StatCard` 迁移可保留。
- 撤回 Album Detail 与 Song Detail 两张元数据 `StatCard` 迁移：两处原本都是 `dl / dt / dd` 定义列表，`StatCard` 会改成 `article / p / strong`，不满足语义结构保持不变的审查标准。
- 两个 Detail 页面继续保留编辑标题及 Notes / Related 标题的 `SectionHeading` 迁移；展示内容、CRUD 和权限可见性没有变化。
- 修复后重新运行累计 15 个定向测试文件，123 个用例全部通过；未运行 `npm install`。
- Git 只读盘点确认远端默认分支为 `main`，本地 `main` 跟踪 `origin/main`；旧 `codex/toolbox-explicit-rhythm` 含 23 个未纳入 `main` 的提交，并与 `main` 当前明确节奏拓扑实现存在大量同文件冲突，整合前需要用户选择，不擅自选边。

## 追加完成：本地 Git 分支统一收口（2026-07-31）

- 已审 UI Phase 2 成果以提交 `c3b8b34` 纳入本地 `main`；29 张安全切片保留，Album Detail 与 Song Detail 的两张元数据 `StatCard` 切片继续保持撤回。
- 用户确认以 `main` 的 `notation-primitives / rhythm-topology` 为唯一 Toolbox 实现。
- 旧 `codex/toolbox-explicit-rhythm` 的恢复点 `abd8218` 已保存为本地标签 `archive/toolbox-explicit-rhythm-20260731`。
- 使用 `ours` 合并提交 `fe77937` 只记录旧分支祖先关系；合并前后 Git tree 完全一致，没有把旧 `rhythm-symbols` 文件树覆盖到 `main`。
- 其余五个本地分支均在确认已被 `main` 包含且 worktree 干净后，通过普通 `git branch -d` 删除；当前仅保留本地分支 `main`。
- 原 worktree 目录均保留并切为 detached，没有删除目录或未提交文件；主 Codex worktree 当前承载 `main`。
- 未推送、未删除远端分支、未修改远端默认分支。
- 验证结果：UI 15 个测试文件、123 个用例通过；当前 `main` Toolbox 11 个测试文件、101 个用例通过；旧恢复分支 Toolbox 10 个测试文件、134 个用例通过；production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- 未运行 `npm install`，未新增依赖，未修改业务数据、路由、权限、导入、Supabase 或 RLS。

## 追加完成：首页与全局导航编辑部视觉重构（2026-08-14）

- 以已确认的编辑部 / 唱片内页方向重构 `#backstage`：蓝色档案馆标题、红色今日练习单、音箱旋钮、数据横条、近期录音带与导入草稿清单形成同一套视觉语言，不再呈现后台管理仪表盘气质。
- 首页继续使用既有 mock 数据与真实路由，没有增加 Dashboard、推荐、播放器或虚构业务区块；近期练习和导入草稿入口分别保持指向 `#practice` 与 `#inbox`。
- 全局 AppShell 采用顶部横向导航；`#backstage` 与 Album 页面共用纸张主题。修复了首页同时激活“后台”和“资料库”的状态错误，Album 路由仍正确归入“资料库”。
- Backstage 与 AppShell 新增结构和导航回归断言；定向 3 个测试文件、12 个用例通过，TypeScript build 与 production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- `#backstage` 在 `1536x1024` 与 `390x844` 完成真实浏览器验收：无横向溢出、无 Vite error overlay，首页仅“后台”处于激活状态，近期练习点击后可进入 `#practice`。
- 未运行 `npm install`，未新增依赖；未修改 Supabase、Auth、数据 service、导入、权限或 RLS。当前 `main` 为 `822aabf`，领先 `origin/main` 54 个提交，本轮未提交或推送；未跟踪目录 `.tmp/archive-import-validation/` 保持未动。

## 当前状态复核（2026-08-17）

- 当前仍为 `main` 分支，HEAD `822aabf`，相对 `origin/main` 领先 54 个提交、落后 0 个提交；本次仅整理交接，没有新增业务代码、提交或推送。
- 未提交实现仍集中在 AppShell、Album List 与 Backstage，共 10 个源码 / 样式 / 测试文件；另有本轮交接前已修改的三份状态文档。
- `.tmp/archive-import-validation/` 仍是既有未跟踪目录，仅包含本地 Vite 日志；本次未读取、修改或清理。
- 最近一次已记录验证仍为 2026-08-14 的 3 个定向测试文件、12 个用例、TypeScript build、production build 与桌面 / 手机浏览器验收；本次文档整理未重复运行测试或构建。
- 当前直接后续任务为 Practice 页面视觉重构；Archive / Import 真实大列表验证仍属于未完成主线，恢复时必须先确认 Supabase 可达且已有管理员会话，不绕过 RLS。

## 追加完成：Practice 页面编辑部视觉重构（2026-08-17）

- `#practice` 已纳入 AppShell editorial（纸张）主题，与 `#backstage`、`#albums` 统一编辑部 / 唱片档案视觉语言；导航激活状态与路由归属保持不变。
- Practice hero 重构为蓝色大标题 + 黄色标签 + 底部蓝线；统计区改为蓝色数据横条账本（保留 `dl / dt / dd` 语义）；历史列表改为纸张账本行式（点线分隔、蓝字表头、Georgia 斜体复盘文本）；表单与筛选改为无边框区块 + 下划线输入，hero 保持紧凑，以练习记录的可读性和操作效率为先。
- 表单控件补 `ui-input / ui-select / ui-textarea`、按钮补 `ui-button-unstyled`，沿用 Album List 绕过全局 shim 样式的既有机制；未改变任何 CRUD、数据契约、Supabase、Auth、权限或 RLS，也未改 i18n 文案。
- 先补断言后改页面：AppShell 新增 `#practice` editorial 断言先 RED 后 GREEN；Practice 页新增结构回归断言（统计区定义列表语义、hero eyebrow、控件 `ui-*` 类）先 RED 后 GREEN。
- 验证：AppShell 6 个用例通过；practice / shell / App 合计 6 个测试文件、38 个用例全部通过；TypeScript build 与 Vite production build 通过，仅保留既有主 chunk 超过 500 kB 警告；`git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- 未运行 `npm install`，未新增依赖；本轮 UI 改动已拆分为 `510a0f2`（AppShell / Backstage / Albums）与 `e1afa3b`（Practice）两个提交并推送 `origin/main`；`.tmp/archive-import-validation/` 未清理。分支与远端同步，标签与辅助 worktree 均已清理，仅保留 `main`。

## 追加完成：Archive 页面编辑部视觉重构（2026-08-17）

- `#archive` 已纳入 AppShell editorial（纸张）主题；hero 重构为蓝色大标题 + 黄色标签 + 集合数黄色便签（`StatCard` 保留 `ui-stat-card` 结构）；Artists / Albums / Genres 分区改为蓝字标题 + Georgia 斜体说明的账本横条。
- 集合索引改为纸张账本：`details` 保持 `open` 默认展开，summary 黄字/蓝色计数 pill，卡片行式点线分隔；管理员表单、Anontraveler 目录下拉、URL 导入预览与手动匹配全部改为无边框区块 + 下划线输入 + 蓝底 / 蓝描边按钮。
- 表单输入补 `ui-input / ui-textarea`（沿用既有绕过全局 shim 的机制）；`Button`（`ui-button`）与 `SearchableDropdown` 由 `ArchivePage.css` 作用域覆盖为编辑风格，未改动组件本身。
- 先补断言后改页面：AppShell 新增 `#archive` editorial 断言与 Archive 页 hero / metric / 输入框结构断言；未改变任何导入、CRUD、数据契约、Supabase、Auth、权限或 RLS，也未改 i18n 文案。
- 验证：AppShell 7 个用例通过；archive / practice / shell / App 合计 9 个测试文件、71 个用例全部通过；TypeScript build 与 Vite production build 通过，仅保留既有主 chunk 超过 500 kB 警告；`git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- 恢复依赖说明：本轮运行 `npm ci` 恢复了被清空的 `node_modules`（152 个包，`package-lock.json` 未变）；未新增依赖；`.tmp/archive-import-validation/` 未清理。

## 追加完成：Archive Detail 页面编辑部视觉重构（2026-08-17）

- `#archive/:id`（`ArchiveDetailPage`）已纳入 AppShell editorial（纸张）主题：`isEditorial` 从只匹配 `#archive` 扩展为同时匹配 `#archive/` 前缀路由，解决从档案首页点进集合详情时主题瞬间切回暗色录音棚的视觉断层。
- 页面整页重写为纸张编辑部主题：hero 蓝色大标题 + 黄色标签 + 底部蓝线 + 返回链接；来源 / 条目数 / 来源 URL 三格统计改为蓝字表头 + display 字号的账本横条；条目索引改为账本行式（点线分隔、封面框、Georgia 斜体评语、黄色曲风标签）；管理员条目表单改为无边框区块 + 下划线输入 + 蓝底 / 蓝描边按钮。
- 表单输入补 `ui-input / ui-textarea` 类（沿用既有绕过全局 shim 的机制）；`Button`（`ui-button`）由 `ArchiveDetailPage.css` 作用域覆盖为编辑风格，未改动组件本身。
- 先补断言后改页面：AppShell 新增 `#archive/:id` editorial 断言、ArchiveDetailPage 新增管理员表单输入 `ui-*` 类断言，均先 RED 后 GREEN；未改变任何导入、CRUD、数据契约、Supabase、Auth、权限或 RLS，也未改 i18n 文案。
- 验证：AppShell 8 个用例、ArchiveDetailPage 6 个用例通过；archive / app / App 合计 6 个测试文件、53 个用例全部通过；TypeScript build 与 Vite production build 通过，仅保留既有主 chunk 超过 500 kB 警告；`git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- 真实浏览器视觉冒烟：以真实公开集合 `c408ee43-7578-4308-890e-ee3b9e653fd0` 在 `1280x720` 与 `390x844` 打开 `/#archive/:id`，editorial 主题生效、hero 渲染、两种视口均无横向溢出、控制台无 warning / error；截图保存到 `output/playwright/archive-detail-desktop.png` 与 `output/playwright/archive-detail-mobile.png`。
- 未运行 `npm install`，未新增依赖；本轮改动尚未提交或推送；`.tmp/archive-import-validation/` 未清理。

## Archive Detail 页面收口复验与提交（2026-08-24）

- Archive Detail 编辑部主题实现已以提交 `f7c2cd6` 收口；提交仅包含 AppShell 的 `#archive/` editorial 路由、ArchiveDetailPage 页面与样式、两处对应测试，共 5 个文件。
- 使用命令级 Node.js `v20.20.2` 重新运行 archive / app / App 相关 6 个测试文件，53 个用例全部通过；TypeScript build 与 Vite production build 通过，仅保留既有主 chunk 超过 500 kB 警告；`git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- 2026-08-24 浏览器复验确认 `1280x720` 与 `390x844` 下 `#archive/:id` 均进入 editorial 壳、无横向溢出、控制台无 warning / error；点击 Archive 导航后进入 `#archive` 且激活状态正确。
- 当前 Guest 会话中的真实详情请求持续停在 `Loading archive collection...`，因此本次没有把 2026-08-17 的详情 hero / 条目内容截图冒充为新验证；该现象留待 Archive / Import 主线恢复 Supabase 连通性和管理员会话后继续核对。
- 未运行 `npm install`，未新增依赖，未修改 CRUD、数据契约、Supabase、Auth、权限或 RLS；`.tmp/archive-import-validation/` 与两张既有 `output/playwright/archive-detail-*.png` 均未提交、未清理。

## 追加完成：Library 页面与首批 RockRoll UI 控件（2026-08-24）

- 项目主线已按用户最新决策调整为：完成剩余页面视觉统一 → 响应式 / 滚动 / 表格 / 页面高度收口 → 完整 UI 回归并形成稳定基线；随后才进入 Albums 查询、封面 Storage 自有化、Archive / Import 验证与 Node Worker 评估。
- `#library` 已纳入 AppShell editorial 纸张主题；hero、统计横条、资料分区、媒体资产表单、空状态和横向表格统一为蓝 / 黄 / 黑编辑部视觉，保留原有媒体 CRUD、数据类型、文案与语义结构。
- 新增首批 RockRoll UI 薄封装：`Input`、`Textarea`、Radix `Select`；补齐 `Button` 的 primary / secondary / ghost 状态，以及 `Field` 的 label、hint、error、`aria-describedby`、`aria-invalid` 关联。业务页面不直接组合 Radix Primitive。
- 新增唯一运行时依赖 `@radix-ui/react-select@2.3.7`，用于受控值、键盘导航、Focus 管理和 Portal 弹层；未引入 shadcn、Tailwind、图标库或其他 UI 框架。`npm audit --omit=dev` 为 0 个漏洞。
- 验证：组件 / AppShell / Library 3 个测试文件、27 个用例全部通过；TypeScript 与 production build 通过；`1280x800`、`390x844` 均无页面横向溢出、控制台无错误，Radix Select 的鼠标与键盘选择均在真实浏览器通过。
- production build 仍有主 chunk 超过 500 kB 警告，当前约 `666.05 kB`（gzip `185.39 kB`）；按当前 UI 阶段不扩展为性能重构。未修改 Supabase、Auth、权限、RLS、Albums 查询、封面 Storage 或 Archive / Import。

## 追加完成：Songs 页面视觉与控件收口（2026-08-24）

- `#songs` 已完成页面级纸张编辑部视觉收口：hero 改为蓝色 Georgia 斜体标题、黄色档案标签与蓝色 rotation 计数；新增表单和空状态改为纸张账本结构；曲目列表改为带顺序编号、点线分隔和状态标签的目录行。
- 新增歌曲表单已迁移到现有 RockRoll `Field / Input / Select / Button / ActionBar`，状态与难度使用既有 Radix `Select`；未新增共享组件、依赖或搜索控件，创建参数、刷新流程、列表链接及 i18n 文案保持不变。
- 页面自身补齐纸张画布、首屏高度、长文本换行、桌面 / 移动响应式、Focus 与 reduced-motion 处理；未修改 AppShell 或其他页面。
- 验证：共享 UI + Song List 共 2 个测试文件、19 个用例通过；TypeScript 与 production build 通过；build 主 chunk 仍约 `665.86 kB`（gzip `185.41 kB`），仅保留既有超过 500 kB 警告。
- Browser 在 `1280x800` 与 `390x844` 验证无横向溢出、无错误层、控制台无 warning / error；状态鼠标选择与难度 `ArrowDown / Enter` 键盘选择通过。Guest 数据为空，真实曲目行未完成实数视觉验收。
- 未运行 `npm install`，未修改 Supabase、权限、Albums 查询、Storage、Archive / Import 或 Node Worker；本轮代码与文档尚未提交、推送。

## 追加完成：Song Detail 页面视觉与控件收口（2026-08-24）

- `#songs` 与 `#song/:id` 已统一进入 AppShell editorial 壳；Song Detail 路由继续激活 Songs 导航，修复列表进入详情时的主题断层。
- Song Detail hero、三格 `dl / dt / dd` 元数据账本、Notes / Related 批注区与编辑表单已统一为蓝 / 黄 / 黑纸张编辑部视觉；长标题、长文本与 760px 移动断点同步收口。
- 编辑表单复用现有 `FormSection / Field / Input / Select / Textarea / Button / ActionBar`；状态与难度迁移到既有 Radix `Select`，更新参数、重载、删除确认、返回路由、i18n 与 Song service 均未改变。
- 验证：共享 UI、AppShell、Song List、Song Detail 共 4 个测试文件、36 个用例通过；production build 通过，主 chunk 约 `665.50 kB`（gzip `185.40 kB`），保留既有超过 500 kB 警告；`git diff --check` 无空白错误。
- 应用内 Browser 控制运行时在本会话不可调用，回退到项目已有 Playwright；`1280x800` 与 `390x844` 下 editorial 壳、Songs 激活、返回导航、无横向溢出、无错误层与控制台健康均通过。Guest 无可访问真实 Song，仅验证到 `Song not found.`；真实 hero / 表单视觉与 Select 浏览器交互未伪造结论。
- 未运行 `npm install`，未新增依赖，未修改 Supabase、Auth、权限、RLS、Albums 查询、Storage、Archive / Import 或 Node Worker；Songs 列表与详情两轮代码及文档仍未提交、未推送。

## 追加完成：Album Detail 页面视觉与控件收口（2026-08-24）

- `#album/:id` 沿用既有 AppShell editorial 壳与 Library 导航激活逻辑；新增显式 AppShell 回归断言，未修改路由实现。
- Album Detail 已统一为“专辑封套内页”式纸张编辑部视觉：蓝色 Georgia 斜体 hero、黄色类型标签、三格发行资料账本、Notes / Related 批注区，以及桌面 / 移动端长文本与空态收口。
- 管理员编辑表单复用现有 `FormSection / Field / Input / Select / Textarea / Button / ActionBar`；类型选择迁移到既有 Radix `Select`。更新参数、重载、删除确认、返回 Albums、管理员判断与 i18n 均未改变。
- 验证：共享 UI、AppShell、Album Detail 共 3 个测试文件、25 个用例通过；TypeScript 与 production build 通过，主 chunk 约 `665.26 kB`（gzip `185.39 kB`），仅保留既有超过 500 kB 警告。
- 应用内 Browser 在 `1280x800` 与 `390x844` 验证 editorial 壳、Library 激活、返回 `#albums`、无横向溢出、无错误层与控制台健康。Guest 无可访问真实 Album，仅验证到 `Album not found.`；完整 hero、管理员表单和 Select 浏览器交互未伪造结论，相关结构与行为由定向测试覆盖。
- 未运行 `npm install`，未新增依赖，未修改 Albums 查询契约、封面 Storage、Supabase、Auth、权限、RLS、Archive / Import 或 Node Worker；本轮改动未提交、未推送。

## 追加完成：Artist Detail 页面视觉与控件收口（2026-08-24）

- `#artist/:id` 已纳入 AppShell editorial 壳；Artist Detail 的蓝色斜体 hero、黄色国家标签、三格生涯资料账本、Timeline / Notes / Related 批注区与加载、空、错误状态完成纸张编辑部视觉收口。
- 编辑表单复用现有 `FormSection / Field / Input / Textarea / Button / ActionBar`；更新参数、重载、删除确认、返回 `#artists`、i18n 与 Artist service 均未改变。
- 验证：先 RED 后 GREEN；共享 UI、AppShell、Artist Detail 共 3 个测试文件、28 个用例通过。TypeScript 与 production build 通过，主 chunk 约 `665.14 kB`（gzip `185.34 kB`），仅保留既有超过 500 kB 警告；`git diff --check` 无空白错误。
- 应用内 Browser 使用真实 public Artist `13th Floor Elevators` 在 `1280x800` 与 `390x844` 验证：editorial 壳、真实详情、长标题换行、移动端布局、编辑表单结构、无页面横向溢出、控制台无 warning / error；返回 `#artists` 后按现有路由进入 Backstage。
- 权限核对发现既有缺口：Guest 仍可看到 Artist Edit / Delete，且 Artist service 只依赖数据库拒绝，没有与 `docs/PERMISSIONS.md` 一致的管理员 service guard。本轮按限定范围未修改 Auth、权限、RLS 或 service；后续应作为独立权限任务按 UI / service / RLS 三层修复并测试。
- 未运行 `npm install`，未新增依赖；本轮与此前 Songs / Album Detail / AppShell / 文档累计改动均未提交、未推送。

## Artist 写权限三层收口（2026-08-24）

- Artist List 新增表单与 Artist Detail Edit / Delete 已改为仅 `admin` 可见；角色加载失败按 anonymous 只读处理。
- `createArtist`、`updateArtist`、`deleteArtist` 在 Supabase 写入前校验 session 和 `profiles.role = 'admin'`；Guest、普通用户及无可验证管理员身份的 demo 环境统一返回“无权执行此操作”。
- 现有 migration `20260708064649_restrict_public_library_writes_to_admin.sql` 已覆盖 artists admin-only INSERT / UPDATE / DELETE，UPDATE 同时包含 `USING` / `WITH CHECK`，本轮未新增或修改 migration。
- RED 阶段 3 个权限用例按预期失败；GREEN 后 Artist 3 个测试文件、24 个用例通过；production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- 本轮只修改 Artist 相关实现、测试和权限 / 状态文档；既有 Songs、Album Detail、AppShell 与 Artist 视觉改动保持不动。分支仍为 `main`，未提交、未推送。

## 追加完成：Auth 页面最小 UI 切片（2026-08-24）

- `#auth` 已纳入 AppShell editorial 壳；Auth 页面以“私人音乐档案登记页”为方向完成桌面双栏、移动单栏、状态提示与登录后账户区的纸张编辑部视觉收口。
- 登录、注册、找回密码、Magic Link、密码恢复、登出和 Supabase smoke test 的现有分支与回调保持不变；表单只迁移到既有 `Field / Input / Button / ActionBar / SectionHeading`，未修改 Auth service 或数据契约。
- RED 阶段新增的 editorial 壳与公共控件断言按预期失败；GREEN 后 AuthPage、AppShell 共 2 个测试文件、32 个用例通过。
- `npm run build` 通过，主 chunk 约 `666.42 kB`（gzip `185.46 kB`），仅保留既有超过 500 kB 警告；目标 `git diff --check` 无空白错误，仅提示 Windows LF / CRLF 转换。
- 应用内 Browser 在 `1280x800` 与 `390x844` 验证 editorial 壳、桌面 / 移动布局、无页面横向溢出、无错误层、控制台无 warning / error；注册模式切换后的 `aria-pressed` 与 Create account 按钮可见状态正确。未提交任何认证表单。
- 未运行 `npm install`，未修改 Supabase、RLS、Archive / Import、Auth service 或数据契约；本轮及此前累计工作区改动均未提交、未推送。

## 追加完成：Toolbox 页面最小 UI 切片（2026-08-24）

- `#toolbox` 已纳入 AppShell editorial 壳，Toolbox 导航在当前路由保持激活；页面 hero、三步流程、PDF 输入区、MusicXML 检查区、分析结果和错误状态统一为蓝 / 黄 / 黑纸张编辑部视觉。
- 文件输入与操作区复用既有 `Input / Button / ActionBar / Field`；PDF 读取、六线谱分析、节奏检查、MusicXML 生成与下载、错误重试和 i18n 文案均未改变。
- RED 阶段新增的 editorial 壳与公共控件断言按预期失败；GREEN 后 AppShell、ToolboxPage 共 2 个测试文件、20 个用例通过。
- `npm run build` 通过，主 chunk 约 `666.42 kB`（gzip `185.46 kB`），仅保留既有超过 500 kB 警告；目标 `git diff --check` 无空白错误，仅提示 Windows LF / CRLF 转换。
- 应用内 Browser 在 `1280x800` 与 `390x844` 验证页面身份、非空内容、editorial 壳、Toolbox 激活、无错误层、控制台无 warning / error；首次发现的移动端横向溢出已修复，最终 `scrollWidth === clientWidth`。选择本地最小 PDF 后分析按钮启用，无可靠小节时正确显示可重试错误且下载保持禁用。
- 已用 `view_image` 对照既有 Archive Detail 视觉基线与最终桌面 / 移动截图；纸张底色、蓝色主标题、黄色标签、黑色账本分隔和开放式容器一致，首屏未新增文案。未运行 `npm install`，未修改 Toolbox 业务计算、数据结构、Supabase、Auth、权限、RLS 或 Archive / Import。
- 当前分支 `main`，HEAD `7f2ea3b` 与 `origin/main` 同步；Toolbox 本轮及此前累计工作区改动均未提交、未推送，既有 `.tmp/archive-import-validation/` 与 `output/playwright/archive-detail-*.png` 未处理。

## 追加完成：AppShell 移动端激活导航自动可见（2026-08-24）

- AppShell 在 `900px` 及以下视口进入或切换实际路由时，会将当前 `aria-current="page"` 导航项以 `inline: nearest` 滚入横向导航可视区；导航顺序、路由归属、CSS 布局和桌面端滚动位置均未改变。
- 新增窄屏行为断言先 RED 后 GREEN；AppShell 15 个定向用例通过，`npm run build` 通过。主 chunk 约 `666.63 kB`（gzip `185.55 kB`），仅保留既有超过 500 kB 警告。
- 应用内 Browser 在 `390x844` 验证直接进入 `#toolbox` 后 Toolbox 完整可见（导航 `scrollLeft=65`），点击 Backstage 后导航回到 `scrollLeft=0`；`1280x800` 桌面导航保持 `scrollLeft=0`。两种视口均无页面横向溢出、Vite 错误层或 console warning / error。
- 本轮只新增 AppShell 导航引用、窄屏 effect 与对应测试；未修改业务页面、Supabase、Auth、权限、RLS、Archive / Import 或数据契约，未运行 `npm install`，未提交、未推送。

## 追加完成：Practice 桌面统计横条溢出修复（2026-08-25）

- 用户已明确暂时不需要移动端；后续 UI 收口改为桌面优先，本轮只验证 `1280x800`，未继续移动端页面高度或滚动任务。
- 桌面主路由轻量冒烟发现仅 `#practice` 存在页面级横向滚动：五列统计横条的 “No practice yet” 被 `white-space: nowrap` 撑出网格，文档宽度达到 `1283px`，超过 `1265px` 的 clientWidth。
- 统计值新增 `practice-statistics__value` 样式钩子，允许长值在网格内收缩换行；统计模型、`dl / dt / dd` 语义、五列布局和 Practice CRUD 均未改变。修复后文档宽度与 clientWidth 均为 `1265px`，最后一项完整位于统计网格内。
- RED 用例准确因缺少统计值样式钩子失败；GREEN 后 PracticeHistoryPage 12 个用例通过，`npm run build` 通过。应用内 Browser 完成 Songs → Practice 桌面导航交互，无横向溢出、Vite 错误层或 console warning / error。
- 未运行 `npm install`，未修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未提交、未推送，既有工作区改动保持不动。

## 追加完成：Library 桌面表格键盘滚动区域（2026-08-25）

- 用户仍明确暂时不需要移动端；本轮只验证 `1280x800` 桌面布局，没有恢复移动端适配或测试。
- `#library` 的媒体资源表格已有 `54rem` 最小宽度和内部横向滚动，但滚动容器原先不能通过键盘直接聚焦，也没有可访问名称；有数据时键盘用户难以进入该区域滚动宽表格。
- 表格容器现使用本地化的 “Media assets” 标题作为可访问名称，声明为 `region` 并允许 `tab` 聚焦；新增 `focus-visible` 轮廓。表格列、媒体数据、创建表单、服务调用和权限边界均未改变。
- RED 断言准确因缺少命名 region 失败；GREEN 后 LibraryPage 8 个用例通过，`npm run build` 通过，仅保留既有主 chunk 超过 500 kB 警告；目标 `git diff --check` 无空白错误。
- 应用内 Browser 在 `1280x800` 验证 Archive → Library 导航、输入焦点环和页面无横向溢出（`1265px === 1265px`）。当前 Guest 数据为 0，真实表格未渲染；未注入假数据，表格区域的可聚焦结构由含数据测试夹具验证。
- 未运行 `npm install`，未修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未提交、未推送，既有工作区改动保持不动。

## 追加完成：Albums 桌面筛选器交互重做（2026-08-25）

- 根据浏览器批注重做 `#albums` 的合集分类与曲风筛选：原本把当前值、搜索和打开入口混在同一个原生搜索框中，点击后当前值立即清空，目标区域和状态反馈都不清楚。
- 两个筛选器现拆为“始终显示当前条件的选择按钮 + 弹层内独立搜索框”；打开态使用蓝底、黄色投影和旋转箭头，已选项带勾选与 `aria-pressed`，按钮目标高度提升至约 `43px`。
- 弹层打开后搜索框自动获得焦点，支持输入过滤、无结果提示、点击外部关闭与 `Escape` 关闭并把焦点交还触发按钮；两个筛选器互斥打开。合集加载、曲风过滤、分页和 service 参数均未改变。
- RED 阶段 7 个新交互预期按计划失败、11 个旧用例通过；GREEN 后 AlbumListPage 18 个用例通过。`npm run build` 通过，主 chunk 约 `669.24 kB`（gzip `185.91 kB`），仅保留既有超过 500 kB 警告；目标 `git diff --check` 无空白错误。
- 应用内 Browser 在 `http://localhost:5173/#albums`、`1280x720` 使用真实 14 个合集和真实曲风完成复验：搜索空结果、Esc 焦点回退、选择“厄运金属”并恢复“全部曲风”均通过；弹层底部 `713.8px <= 720px`，页面无横向溢出，console 无 warning / error。
- 用户仍暂时不需要移动端，本轮未做移动端验证；未运行 `npm install`，未修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约，未提交、未推送。

## 追加完成：Albums 筛选器中文界面统一（2026-08-25）

- 按桌面稳定基线先检查 `#songs` 与 `#archive`：Songs 当前 Guest 无真实列表可验证且首屏表单无溢出；Archive 的集合搜索属于新增功能，因此均遵守“无明确问题不改”。
- 最终收口 `#albums` 的明确问题：中文界面中合集筛选仍硬编码显示 `Collection category / Browse / Search collections / Choose one`，与相邻已中文化的曲风筛选不一致。
- 合集与曲风筛选新增完整中英文消息键，覆盖标签、操作词、搜索框、选项数量、选择提示和空结果；ARIA 名称与可见文案共用同一消息源。筛选状态、请求参数、服务与结果均未改变。
- RED：新增中文界面断言按预期失败，18 个旧用例通过；GREEN：AlbumListPage 19 个用例通过。`npm run build` 通过，主 chunk 约 `670.44 kB`（gzip `186.05 kB`），仅保留既有超过 500 kB 警告；目标 `git diff --check` 无空白错误。
- 应用内 Browser 在 `http://localhost:5173/#albums`、`1280x720` 使用真实 14 个合集验证中文标签、“2000”搜索、中文空结果与 Esc 焦点回退；新开页面无错误层、无 console warning / error，文档宽度与 clientWidth 均为 `1265px`。
- 用户仍暂时不需要移动端，本轮未做移动端验证；未运行 `npm install`，未修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约，未提交、未推送。

## 追加完成：Albums 筛选器 Element 风格收敛（2026-08-25）

- 根据用户对 Albums 筛选器 UI 与交互的批注，参考 Element Plus Select 的筛选、箭头与选中反馈原则，在现有 React / CSS 内完成收敛，未引入 Element UI、Element Plus 或新依赖。
- 两个筛选器移除“浏览 / 筛选”、选项数量与“选择一项”等重复提示；触发器改为白底细边框、轻量打开焦点环和明确箭头，弹层改为中性阴影、紧凑搜索框与轻量 hover / selected 状态。
- 独立搜索、自动聚焦、两个面板互斥、Esc 关闭与焦点回退、外部关闭、选择后更新合集或曲风等既有逻辑保持不变；合集加载、分页、service 参数和数据契约未改变。
- RED 断言准确因旧动作词与统计提示仍存在而失败；GREEN 后 AlbumListPage 19 个用例通过。`npm run build` 通过，主 chunk 约 `669.34 kB`（gzip `185.90 kB`），仅保留既有超过 500 kB 警告；目标 `git diff --check` 无空白错误。
- 应用内 Browser 使用真实数据在桌面端验证：搜索“200”命中两个合集，选择“2000年度专辑”后触发器更新、面板关闭、页面切换为 33 张专辑；未观察到 Vite 错误层。用户暂时不需要移动端，本轮未做移动端验证。
- 未运行 `npm install`，未修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；当前分支 `main`，累计工作区改动未提交、未推送。

## 追加完成：自研服务端 Phase 0 骨架（2026-08-25）

- 项目主线新增 RockRoll API：Node.js 20 + TypeScript + Fastify，第一阶段继续使用 Supabase PostgreSQL、Auth、Storage 与现有 RLS；前端现有业务调用尚未迁移。
- 新增独立 `server/` 构建边界、`GET /health`、统一 `{ data }` / `{ error: { code, message, requestId } }` 响应、仅本机监听的默认配置与内部错误脱敏。真实临时进程在 `127.0.0.1:8787` 返回 `rockroll-api / ok` 后已关闭。
- 权限方向固定：Archive / Import 的 preview、候选、Review plan、commit、match、backfill 和 batch 均为 admin-only；下一切片接入 Supabase JWT 与 `profiles.role = 'admin'`，API guard 和 RLS 必须同时生效，禁止 service role key。
- 新增 `fastify@5.12.1`；开发依赖新增 `tsx@4.23.12` 与匹配 Node 20 的 `@types/node@20.19.43`。运行 `npm install` 更新 `package-lock.json`；未引入 ORM、队列、Redis、Docker 编排或其他服务端框架。
- 服务端 5 个用例与 AlbumListPage 19 个回归用例通过；`npm run server:build`、前端 `npm run build` 通过。生产依赖 `npm audit --omit=dev` 为 0；完整审计仍有 Vite 既有传递依赖 `nanoid@3.3.15`、`postcss@8.5.16` 的 2 个 high，HEAD 原锁文件已是相同版本，本轮未擅自升级前端工具链。
- 当前分支 `main`；本轮服务端、依赖、测试和文档与此前累计工作区改动均未提交、未推送。

## 追加完成：脱离 Supabase 的数据迁移计划（2026-08-25）

- 用户确认目标不再是长期保留 Supabase 基础设施；最终架构改为 RockRoll API + 自建 PostgreSQL + 自建用户 / Session + 自建或 S3 兼容对象存储。Supabase 仅在迁移期作为只读迁移源和回滚源。
- 新增 `docs/DATA_MIGRATION_PLAN.md`，覆盖身份、业务表、Import 临时数据、Storage、权限矩阵、只读审计、两次演练、正式停写切换、完整校验、观察期和回滚。
- 用户 UUID、业务 owner、管理员名单、Archive rank 与文件 key 必须保留；密码默认通过安全重置建立，匿名账号禁止自动合并，Supabase Auth / Storage 系统 schema 不整体复制。
- 默认采用“短暂停写 + 最终全量快照”，只有只读审计证明窗口不可接受时才评估增量同步；禁止未经设计的双端写入或临时双写。
- `docs/BACKEND_PLAN.md` 已将下一阶段调整为只读迁移审计；`docs/DECISIONS.md` 新增决策 8，并标记“Supabase 作为长期基础设施”的过渡决策已被取代。
- 本轮仅修改文档，没有读取或移动真实数据，没有连接 Supabase，没有创建目标库、用户或文件副本，没有修改权限、migration、代码或依赖；因此未运行测试和构建。累计工作区改动未提交、未推送。

## 追加完成：Data Migration Phase A 离线审计设计（2026-08-25）

- 新增 `server/src/migration-audit/readonly-audit.sql`：面向 `psql` 的只读事务脚本，采集 PostgreSQL 结构、RLS / policy、逐表数量与时间范围、owner / visibility / status 分布、Auth 数量、管理员 UUID、Storage bucket 级聚合及关键异常数量。
- 新增 `server/src/migration-audit/report.ts`：定义脱敏审计快照和 Markdown 报告格式；递归拒绝凭据、私有路径字段及连接 URL / JWT 形态值，离线 fixture 会明确标记为不能代表真实源库状态。
- 新增 `docs/DATA_MIGRATION_AUDIT_FORMAT.md`，固定报告章节、允许与禁止输出、异常级别、只读角色要求和真实审计前置检查。
- 新增 5 个离线用例，覆盖报告章节、聚合结果、Markdown 转义、敏感字段 / 值拦截以及 SQL 的只读事务和无写语句约束；定向测试与 `npm run server:build` 均通过。
- 本轮未连接数据库或 Storage，未读取、复制或修改真实数据，未创建目标用户，未移动或下载文件，未修改 migration、权限、依赖或现有 API；没有运行 `npm install`。
- 当前分支 `main`；本任务文件与开始前已有累计工作区改动均未提交、未推送。真实源库结构、数量、Schema 漂移、匿名账号、Storage 体量及停写窗口仍待用户通过本地环境变量提供只读凭据后审计。

## Data Migration Phase A 真实审计预检准备（2026-08-25）

- 新增 `server/src/migration-audit/readonly-role-preflight.sql`：在只读事务中检查当前角色及其可继承角色不是 superuser、没有 `BYPASSRLS`，不是目标 relation owner，具备正式审计所需 `SELECT`，且没有目标 table / sequence / schema / database 写能力。
- 预检只输出布尔值和授权数量，不输出角色名、连接信息或对象明细；只有 `preflight_passed = t` 才允许继续运行正式聚合审计。
- `docs/DATA_MIGRATION_AUDIT_FORMAT.md` 已补充标准 libpq `PG*` 环境变量、Git 外私有输出目录和失败即停止的执行边界；未修改权限矩阵、RLS、历史 migration 或依赖。
- 定向测试 1 个文件、6 个用例通过；`npm run server:build` 通过；目标 `git diff --check` 通过。
- 当前机器未发现审计数据库环境变量，且没有 `psql`；Storage 元数据只读访问方式也未确认。因此本轮没有连接真实数据库或 Storage，没有读取、复制、下载或修改真实数据。
- 当前分支仍为 `main`；本轮文件与开始前已有累计工作区改动均未提交、未推送。

## 追加完成：自建 PostgreSQL 正式库接入第一刀（2026-08-25）

- Supabase 云端完整只读导出已恢复到本机 Docker PostgreSQL 的 `rockroll_migration`；备份归档通过 `pg_restore --list` 校验，52 张数据表逐表数量一致，43 条 RLS policy 一致。`vault.secrets` 源端为 0 行，本机缺少 Supabase Vault 扩展未造成数据丢失；`storage.objects` 源端同样为 0 行。
- 同一 PostgreSQL 容器新增干净的正式数据库 `rockroll_app`。迁移快照继续保留，不作为应用运行库；`rockroll_runtime` 只能连接正式库，不能连接迁移快照，且不是 superuser、不能建库、不能建角色、没有 `BYPASSRLS`。
- RockRoll API 新增最小 PostgreSQL 连接模块和 `GET /health/database`。连接成功只返回数据库组件健康状态；未配置或连接失败统一返回脱敏的 `503 / DATABASE_UNAVAILABLE`，不会回显连接串、密码或内部主机信息。
- 新增运行依赖 `pg` 和开发类型 `@types/pg`，未引入 ORM、迁移框架、队列或 Docker 编排；`.env.example` 只增加占位连接格式，没有保存真实密码。
- 服务端数据库健康测试与配置测试共 8 个用例通过，`npm run server:build` 通过；真实临时 API 进程连接 `rockroll_app` 后，`/health` 与 `/health/database` 均返回 `ok`，进程随后已关闭。
- 本轮没有修改前端调用，没有在 `rockroll_app` 创建业务表、用户或 Session，也没有删除 Supabase 云端或本机迁移快照。下一步进入自建身份结构与数据库 migration，不再实现 Supabase JWT 接入。
- 当前分支仍为 `main`；本轮文件与此前累计工作区改动均未提交、未推送。

## 追加完成：自建身份数据库基础 migration（2026-08-25）

- 新增不依赖 ORM 或 migration 框架的最小迁移执行器：只接受专用 `ROCKROLL_MIGRATION_DATABASE_URL`，不会回退到 API 运行连接；所有 migration 在 advisory lock 与事务内执行，并通过 `rockroll_meta.schema_migrations` 记录 SHA-256 校验和，已执行文件发生漂移时会回滚并失败。
- 首个 migration 新建 `rockroll_auth.users`、`credentials`、`sessions`、`password_reset_tokens`：用户表可保留源 UUID、邮箱验证时间、创建时间和 `user / admin` 角色；默认角色固定为 `user`，迁移用户可暂时没有 credentials，后续安全密码重置成功后才创建密码哈希。
- Session 与密码重置表只保存 32 字节 Token 哈希，包含过期、撤销或单次使用状态及必要约束、索引；未保存原始 Token，也未复制 Supabase password hash。
- 身份 schema 和 migration ledger 明确撤销 `public` 权限；本轮尚未实现身份 API，因此没有提前向 `rockroll_runtime` 授予 schema 或身份表权限，也没有改变 Archive / Import、Songs / Practice 或前端权限。
- RED 阶段测试因 migration 模块不存在而准确失败；GREEN 后 `server/test` 4 个测试文件、19 个用例通过，`npm run server:build` 通过，目标 `git diff --check` 无空白错误。
- 已使用本机管理角色把 migration 真实执行到 `rockroll_app`：首次 `1 applied`，再次执行 `0 applied / 1 skipped`；数据库存在 1 条 64 位校验和账本记录和 4 张身份表。权限实查确认 `public` 无 schema usage，`rockroll_runtime` 无 schema usage、users SELECT 或 sessions INSERT。
- 本轮没有从 `rockroll_migration` 复制两个源用户，没有创建 credentials / session / reset token 数据，也没有修改或删除云端数据与本机迁移快照。当前分支 `main`、HEAD `7f2ea3b`，累计工作区改动未提交、未推送。

## 追加完成：自建 Session 最小只读验证切片（2026-08-25）

- 新增服务端 Bearer Session 解析：没有 Authorization 时建立 `anon` 上下文；Bearer Token 只在进程内计算 SHA-256，数据库查询只接收 32 字节哈希，不保存、返回或记录原始 Token。
- 新增 `GET /auth/session` 与可复用的 authenticated / admin guard。缺失、格式错误、未命中、过期或已撤销 Session 统一返回脱敏 `401 / AUTHENTICATION_REQUIRED`；普通用户访问 admin guard 返回 `403 / FORBIDDEN`；有效 Session 建立 `user / admin` 请求上下文。
- `/health` 与 `/health/database` 明确保持公开且不触发 Session 查询；携带无效 Authorization 也不会改变既有健康检查契约。
- PostgreSQL 查询只联结 `rockroll_auth.sessions` 与 `users`，只读取用户 UUID、角色、过期和撤销状态；没有读取 credentials、password reset、邮箱或其他账号字段。
- 新增第二个 migration `202608250002_identity_session_read`：先撤销 `rockroll_runtime` 在身份 schema 的既有授权，再只授予 `rockroll_auth` usage 与 `users / sessions` SELECT；不授予写入、序列、函数、migration ledger、credentials 或 password reset 权限。
- RED 阶段新增用例因 Session 实现和第二个 migration 不存在而准确失败；健康检查兼容性回归也先准确复现 503。GREEN 后 `npm test -- --run server/test` 为 4 个测试文件、29 个用例通过，`npm run server:build` 通过，目标服务端文件尾随空白扫描通过。
- 本轮没有可用的 `ROCKROLL_MIGRATION_DATABASE_URL`，容器也没有可用的默认 `postgres` 角色；为避免猜测凭据或绕过管理连接，第二个 migration 尚未在本轮真实应用。未创建用户、credentials、Session 或 reset token，未修改前端、Supabase、Archive / Import、云端数据或迁移快照。
- 当前分支仍为 `main`、HEAD `7f2ea3b`；本轮与此前累计工作区改动均未提交、未推送。

## 追加完成：第二个身份 migration 真实应用与运行权限实查（2026-08-25）

- 因原本机连接凭据未保留，先只读确认 `rockroll_app`、`rockroll_migration`、现有角色与对象 owner；发现既有 owner `rockroll_admin` 是 superuser 且带 `BYPASSRLS`，未将其连接交给 migration runner。
- 新建专用 owner `rockroll_migrator`，限定为非 superuser、非 `BYPASSRLS`、不能建库或建角色，只拥有 `rockroll_app` 及 `rockroll_meta / rockroll_auth` 对象；migration 完成后已禁用登录并清空密码，且不能连接 `rockroll_migration`。高权限本地 socket 仅用于本次凭据轮换和 owner 交接。
- `rockroll_runtime` 已轮换随机本机密码；运行连接仅保存于当前 Windows 用户环境的 `ROCKROLL_DATABASE_URL`，仓库和输出未保存连接串。`ROCKROLL_MIGRATION_DATABASE_URL` 未持久化。
- 真实 migration 首次执行为 `1 applied / 1 skipped`，只新增账本 `202608250002_identity_session_read`；重复执行为 `0 applied / 2 skipped`，两个账本校验和长度均为 64。
- catalog 与真实运行连接共同确认：`rockroll_runtime` 有 `rockroll_auth` usage、`users / sessions` SELECT；没有 schema CREATE、credentials / password reset / migration ledger SELECT、任何身份表写权限、序列或函数权限，也不能连接迁移快照。
- 使用运行连接验证 `/health/database` 返回 200；缺 Token 与无效 Token 均返回 `401 / AUTHENTICATION_REQUIRED`。`rockroll_auth.users / sessions` 仍均为 0 行，没有创建真实用户、credentials、Session 或 reset token，也没有进入登录、注册或密码重置写流程。
- `npm run server:build` 通过；未运行 `npm install`，未修改前端、Supabase、Archive / Import、云端数据或迁移快照。当前分支仍为 `main`，累计工作区改动未提交、未推送。

## 追加完成：自建认证写流程安全契约设计（2026-08-25）

- 新增 `docs/AUTH_SECURITY_DESIGN.md`，完成登录、登出、全 Session 撤销、密码重置请求与确认的接口、失败响应、事务边界、Token 生命周期和 anon / user / admin 权限矩阵；本轮没有实现认证写接口。
- 方案沿用现有不透明 Bearer Session：Session 与 reset Token 均为 32 字节随机值，数据库只保存 SHA-256；Session 绝对 30 天、空闲 7 天，reset Token 30 分钟、单次使用，改密成功撤销全部 Session 且不自动登录。
- 密码哈希首选兼容 Node 20 的 `@node-rs/argon2@2.1.0`，参数不低于 Argon2id `m=19456 KiB, t=2, p=1`；`argon2` 当前最新版因只测试 Node 22+ 不采用。限流建议 `@fastify/rate-limit@11.2.0` 加 PostgreSQL 账号失败计数，不引入 Redis。
- 运行角色后续仍按列级最小授权，不得更新 `users.role / email / email_verified_at`；管理员身份不获得替他人登录、改密或撤销 Session 的能力，migration owner 继续按任务临时启用、完成后恢复 `NOLOGIN`。
- SMTP 方式尚未确认，因此本轮只定义邮件适配器边界，不选择或安装邮件依赖；没有创建或迁移用户、credentials、Session、reset token，没有运行数据库 migration、测试、构建或 `npm install`。
- 当前分支仍为 `main`，已有累计工作区改动保持不动；本轮只新增认证设计文档并追加三份状态文档，未提交、未推送。

## 全项目审计后的当前唯一状态（2026-08-25）

> 本节是截至 2026-08-25 的当前快照；本节以前的“当前状态 / 追加完成”均作为历史执行记录，不再单独代表项目现状。完整证据见 `docs/PROJECT_AUDIT_2026-08-25.md`。

### 当前完成度与架构判断

- 按正式可用闭环权重估算，项目整体约完成 **45%**：前端页面与视觉约 75%，现有 Supabase MVP 约 65%，目标 Private Cloud 运行时约 20%–25%。比例用于表达成熟度，不是按文件数量计算。
- 现有 React/Supabase 路径仍承载全部正式 Auth 与业务读写；Fastify 只实现 health、database health 与 Session 只读解析，目标 `rockroll_app` 只有身份基础，没有业务 schema/API、认证写流程或 Storage。
- Feature First、严格 TS、主要页面状态、UI 原语、主要公共资料管理员 guard、Fastify 错误脱敏和测试基线可保留；项目整体仍是偏红的双运行时过渡态，不能继续按旧的 Practice First 或纯 UI 主线推进。

### 当前最高风险

`R0-01` 的 Album `artist_id` 静默清空问题已完成修复，验证记录见本文末尾。当前剩余最高风险为：

1. Library 编辑会丢弃多关联，资产与关联的创建/更新不是事务；Media 权限矩阵已由 R0-02 定义，但 UI/service/RLS 尚未按契约收口。
2. 在线 Supabase 仍存在 Genres/歌曲关联 RLS、public `external_sources.raw_payload` 与 Archive 可见性层级缺口。
3. 浏览器端 Import commit 不按 job 隔离、无稳定顺序、无事务/可靠幂等，失败会产生半提交；正式 commit 应冻结，等待 API 单事务实现。
4. 自建端缺少唯一写入源/cutover 与目标 DB 权限模型；migration 示例仍指向已知 superuser/BYPASSRLS 角色，runner 也没有数据库侧安全预检。
5. 当前大量 tracked / untracked 工作区内容尚未形成可复现 Git 基线，整个新 `server/` 仍为未跟踪内容。

### 本轮真实验证

- `npm test -- --run`：失败，48/49 文件、445/447 用例通过；Library 两个交互用例在默认并行环境不稳定。
- Library 测试单跑 8/8 通过；`npm test -- --run --maxWorkers=1` 为 49/49 文件、447/447 用例通过，约 116 秒。
- `npm run build`、`npm run server:build` 通过；`npm run server:test` 为 4 文件、29 用例通过。
- production dependencies audit 为 0；完整 audit 有 2 个 high，均在 Vite 开发依赖链。主 chunk 约 669.34 kB，保留 >500 kB 警告。
- 应用内 Browser 在 `1280x800` 与 `390x844` 复验 9 个顶层路由：均可渲染，无整页横向溢出或控制台 warning/error；发现移动导航首项截断、Guest 写表单可见、Backstage 未标注 mock。
- `git diff --check` 通过，仅有 LF/CRLF 提示。

### 本轮修改边界

- 新增 `docs/PROJECT_AUDIT_2026-08-25.md`，并重置三份状态文档末尾的当前状态、路线图和交接提示词。
- 未修改源码、业务逻辑、Migration、真实数据库、Supabase 数据或环境变量；未运行 `npm install`；未提交、未推送。

### 唯一下一任务

执行新 Roadmap 的 `R0-03`：只收口 Library 私有 Media 的多关联保持、三层权限与原子写入；若当前路径无法提供真实数据库事务，先冻结不安全写入口。不要同时处理上传、Public Media、Storage 或 `R0-04`。

## R0-01 Album 关系数据完整性完成状态（2026-08-25）

- 根因已确认并修复：Album detail DTO 与查询未携带 `artist_id`，编辑表单也未初始化该关系，submit 又固定发送 `artistId: null`；service 随后忠实把数据库关系写成 `NULL`。
- `AlbumDetail` 现在显式包含 `artistId: string | null`；Supabase 详情查询使用独立列集合读取 `artist_id`，详情 mapper 保留它，列表查询契约未改变。
- Album Detail 进入编辑时把当前 `artistId` 写入表单 state，保存时提交该 state；当前 UI 没有 Artist 选择器，因此本轮没有新增修改/清空控件或改变视觉。
- `updateAlbum` 继续显式写入调用方提交的 `artistId`：非空新 ID 会更新关系，只有明确提交 `null` 才会清空；没有通过忽略字段掩盖问题。
- 权限边界不变：公开读取保持不变，页面与 service 仍仅允许管理员写入；未修改 Supabase、RLS、Migration、真实数据或其他 feature。
- RED：Album 两个测试文件为 3 个失败、21 个通过，准确复现详情缺字段与页面固定提交 `null`。GREEN：同两文件 24/24 通过。
- `npm run build` 通过，包含 `tsc -b`；Vite 主 chunk 约 `669.54 kB`（gzip `185.90 kB`），仅保留既有 >500 kB 警告。目标文件 `git diff --check` 通过，仅有 LF/CRLF 提示。
- 未运行全量测试；未运行 `npm install`；未提交、未推送。

## R0-02 Media 权限与关联语义决策完成状态（2026-08-25）

- 已基于真实 Library 页面、类型、service、测试及两份 Media migration 完成只读核对；未把旧权限文档当实现事实。
- 当前 `media_assets / media_links` 正式定义为 owner 私有附件：anon 不可见；authenticated owner 可 CRUD 自己的数据；admin 对私有 Media 不默认跨 owner。未来 Public Media 必须显式建模，发布写入仍仅 admin。
- 一个 Asset 明确定义为零到多 Links；同一目标关联不得重复。Asset 元数据编辑不改变 Links，Link 的新增、更新、删除必须显式，完整关联集合采用 diff 而非 replace-all。
- Own Song / Practice 可作为私有 Link 目标；Artist / Album 必须为明确 public 或 owner 自己拥有的 legacy/private 记录。关联 public 目标不会公开 Asset、Link、Storage path 或 notes。
- Asset + 初始 Links、或一次完整 link diff 必须单事务、全成全败并可安全重试；数据库对象删除与未来 Storage 对象清理采用级联/补偿边界，不能用客户端回滚冒充原子性。
- 当前实现仍不符合契约：Guest 可见写表单，service 权限/错误语义不足，Asset 编辑只取 `links[0]` 并执行“更新 → 删除全部 → 插入一条”，RLS 也不允许 owner 关联另一管理员维护的 public Artist / Album。
- 已更新 `PERMISSIONS.md`、`PERMISSIONS_AUDIT.md` 与 `DECISIONS.md`；本轮没有修改源码、测试、schema、Migration、RLS、真实数据或依赖，因此未运行测试和 build。
- 当前累计工作区仍有此前未提交成果；本轮未运行 `npm install`，未提交、未推送。

## 当前有效状态：自建业务库基线与本地全量导入（2026-08-25）

> 本节覆盖此前把 `R0-03` 设为唯一下一任务的执行焦点。用户已明确将优先级切换为“最快安全移除 Supabase”；Media 契约仍有效，但实现暂缓。

- `rockroll_app` 已新增 17 张最终态业务表，owner 外键统一指向 `rockroll_auth.users`，不再依赖 `auth.users`、`auth.uid()` 或 Supabase 的 `anon / authenticated` 数据库角色。
- 17/17 张业务表已启用 RLS，但当前 policy 数为 0；`rockroll_runtime` 对业务表没有 SELECT / INSERT / UPDATE / DELETE，只有 `public` schema USAGE、没有 CREATE。这是 API 切换前的主动 write fence，不代表业务 API 已完成。
- 导入器使用源 `REPEATABLE READ READ ONLY`、目标单事务与 advisory lock、显式 18 关系计数清单、UUID/owner/FK/多态目标/自然键校验、稳定 SHA-256、写后逐表数量与 checksum 复核以及 ledger 幂等。
- 两次只读审查在真实执行前发现源 RLS 子集读取、匿名账号转换、时间/JSON 精度和同库误写风险；现已改为本地快照专用的 18 个列白名单 definer view、匿名账号硬失败、审计计数锚点、文本保真类型解析，以及源/目标同名和 `rockroll_migration` 目标硬拒绝。
- 首次真实导入演练因多态索引的单复数映射错误安全失败，目标事务回滚且业务行/导入 ledger 均为 0；补回归测试后第二次演练成功。临时 `rockroll_snapshot_reader` 与 `rockroll_export` schema 已清理，源业务行未修改。
- 本地目标库现有 2 个用户和 15,019 条业务记录，共 15,021 行：profiles 2、artists 1,587、albums 2,318、songs 2、practice_sessions 1、archive_collections 14、archive_items 2,614、external_sources 6,597、import_jobs 3、import_candidates 1,881，其余 7 张业务表为 0。
- 导入记录为 `202608250001_supabase_snapshot_v1`，源 checksum 为 `aaac90339d9cd64543032850e2dcd831c0fb9ab1601a14bcfee3e10a4b532ea7`；首次为 applied，重复执行为同 checksum skipped。schema migration 共 3 条，业务 migration checksum 已固定。
- `credentials / sessions / password_reset_tokens` 均为 0；没有复制 Supabase 密码哈希、Token、Session 或 metadata。两个目标用户与 profiles 角色一致，管理员角色保持 1 个。
- `rockroll_migrator` 已恢复 `NOLOGIN`，不是 superuser、没有 `BYPASSRLS`；临时源 reader 已删除。`rockroll_runtime` 不能连接 `rockroll_migration`。
- 最终 `npm run server:test` 为 5/5 文件、51/51 用例通过；Data Import 定向测试 10/10、Migration + Import 定向测试 28/28；`npm run server:build` 与前端 `npm run build` 均通过，前端仅保留既有主 chunk >500 kB 警告。
- 重要边界：数据已迁入自建 PostgreSQL，但前端业务 service 和 Auth 仍直接调用 Supabase，因此“数据迁移完成”不等于“应用已切源”。现在不能删除 Supabase SDK、环境变量或云端回滚源。
- 当前分支仍为 `main`、HEAD `7f2ea3b`；未运行 `npm install`，未提交、未推送，既有累计工作区改动均保留。
- 唯一下一任务改为 `CUT-02`：Public Artists Read API + 前端读取切源；在自建 admin 写 API 完成前冻结 Artist 写入口，禁止形成 Supabase 写 / 自建库读的双源状态。

## CUT-02 Public Artists Read API 与前端切源完成状态（2026-08-25）

### 成果

- Fastify 新增 `GET /api/artists` 与 `GET /api/artists/:artistId`；database 层只选择安全字段，并在 RLS 之外再次显式过滤 `visibility = 'public'`。非法、private 与不存在详情统一进入 404 边界。
- 第 4 条 migration `202608250004_public_artists_read` 已追加并应用到 `rockroll_app`，checksum 为 `866bc9808aa845640e6d733679732533a7f2ce611b94bba192db89b918acd6de`；前三条 migration 未修改。
- Artist list/detail service 已只读 `/api/artists`，没有 Supabase 或 local demo fallback；Artist 新增、编辑、删除 UI 全部冻结，兼容写函数稳定拒绝且不发网络请求。
- Vite 开发服务器将 `/api` 代理到独立 Fastify；README 与 `.env.example` 已同步本地双进程启动和代理目标。Albums、Archive、Auth、Songs、Practice、Media、Import 与 Storage 未迁移。

### Git 状态

- 当前分支 `main`、HEAD 仍为 `7f2ea3b`；工作区继续包含此前累计未提交成果，`server/` 仍整体未跟踪。本轮只做 path-scoped 增量，没有清理、覆盖、提交或推送。

### 验证

- RED：目标 6 文件出现 16 个预期失败、38 个既有用例通过，准确命中 API、database、migration、切源与冻结提示缺口。
- GREEN：同 6 文件 54/54 通过；`npm run server:build` 与 `npm run build` 通过，前端仅保留既有主 chunk >500 kB 警告。
- 真实 catalog：runtime SELECT=true，INSERT/UPDATE/DELETE=false；policy 仅 `rockroll_runtime / SELECT / visibility='public'`。事务探针 public=1、private=0，回滚后探针数据=0。
- Browser 插件可用，但本地没有可用的 runtime 明文连接配置；创建临时只读探针角色与后台服务的准备被本机执行策略在执行前拦截。已确认临时角色不存在、API 服务未启动；未用 mock 冒充真实 Browser 验收。

### 风险与下一步

- 自建 admin Artist 写 API 尚未实现，管理员 Artist 写能力当前有意不可用；不得恢复 Supabase 写入口。
- 未运行全量测试；未在真实浏览器完成 API→列表→详情冒烟。下一唯一任务为 `CUT-03`：Public Albums Read API + Album 前端读取切源，并按同一原则冻结未迁移 Album 写入口。

## CUT-03 专辑读取切源（2026-12-01，本地实现，待数据库验收）

公开专辑列表、详情、榜单、全榜曲风、筛选后总数与排名分页已接入 Fastify。专辑直接写入与旧导入正式提交已在新版应用中冻结，预览仍可用。新增第 5 条 migration，保留前四条文件与 checksum。

分支 main，已有未提交工作保留。前后端构建和定向回归通过；前端构建仍有主包体积提示。Docker 引擎启动超时，真实目标库未应用本轮 migration，真实数据与浏览器端到端验收待完成。

定向测试 117 项通过，独立 PostgreSQL 回滚用例 1 项跳过。已用无头 Edge 在桌面 1280×800 和手机 390×844 上验证生产构建的曲风选择、翻页、详情跳转和只读状态，浏览器使用本地榜单样例。
