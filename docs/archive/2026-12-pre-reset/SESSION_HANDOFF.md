# RockRoll 会话交接

更新时间：2026-07-20

## 本轮完成内容

追加：已新增 `docs/PERMISSIONS_AUDIT.md`，完成权限落地盘点。当前缺口已按 UI、service、RLS 拆分：Archive / Albums 的写入口需要 admin 可见性与 service guard，public library 表的写策略还需要后续 migration 收紧为 admin-only，import_* 写入链路基本已具备 admin 约束但仍建议补测试。

追加：权限落地 P0 已完成代码侧收口。ArchivePage、ArchiveDetailPage、AlbumDetailPage 非 admin 不再显示资料库写入口；Archive / Albums service 写函数已补 admin guard；Inbox import_* 读取函数已补 admin guard；新增 `20260708064649_restrict_public_library_writes_to_admin.sql` 收紧 public library 表写入 policy 为 admin-only。

追加：已临时启动 Vite 并确认 `http://127.0.0.1:5174/#archive` HTTP 返回 200；当前会话没有 Browser 插件且项目未安装 `playwright` 包，因此未完成目录扫描真实点击 / 截图验证，未安装浏览器驱动。

追加：Playwright 已安装并完成 Archive 目录扫描真实浏览器验证。桌面与窄屏截图位于 `output/playwright/archive-directory-desktop.png` 和 `output/playwright/archive-directory-mobile.png`；验证结果确认扫描第一页、加载更多、选择榜单只填 URL，不自动预览、不自动导入、不请求榜单详情页。

追加：已新增 `docs/PERMISSIONS.md`，完成 MVP 阶段最小权限矩阵收口。该文档明确 `anon`、`authenticated user`、`admin` 三类角色；Practice 和 Songs / 曲目为普通登录用户私有 CRUD；Archive public 查询开放；其余资料库、导入、确认、提交、匹配、回填、批量处理默认管理员。

本轮继续围绕匿名旅行者导入、档案袋和专辑资料库做增量修正。

核心结果：

- Inbox 新增删除导入草稿功能，删除 `import_jobs` 时依赖现有外键级联删除候选索引和 Review plan。
- Archive 集合列表来源列修正为正常展示来源名称，并在存在来源 URL 时显示短链接。
- Archive 集合描述增加行数限制，避免长描述把列表撑得过大。
- Albums 服务对大量 id 的 `.in()` 查询增加分块，降低 `/albums` 因 URL 查询参数过长出现 `Bad Request` 的风险。
- Albums 已开始实现按“榜单分类 / 集合标题”懒加载：先加载集合标题，再按选中的标题加载对应专辑。
- 修正 Albums 集合内分页只做前端展示分页的问题：集合详情现在按页请求 `archive_items`，首屏只加载当前页 25 条专辑及对应 metadata，总数通过 Supabase count 保留。
- Albums 集合详情的大量 album / external metadata 分块查询已改为 3 路受限并发，并且 album rows 与 metadata rows 并行启动。
- Albums 曲风筛选已覆盖完整集合：曲风选项来自集合级 `availableStyles`，选择曲风后用完整集合 metadata 计算命中项，再只加载当前页详情。
- 修复重复导入已存在榜单条目时，Review plan 中的新评语没有回填到 `archive_items.note` 的问题；这会导致预览集合有评语，但专辑列表显示“暂无笔记”。
- 修复无 `_id` 榜单条目使用 album id 作为 `archive_item` external id 的问题；同专辑跨不同榜单时，现在会生成不同榜单条目 id，不再把不同榜单里的相同专辑误合并。
- 针对 `https://www.anontraveler.com/rank/version/5e9fb16311ee091e615c2a7f` 进一步修正：来源 item `_id` 也不再作为全局去重键，`archive_item` external id 始终带榜单命名空间。
- 修复同一集合重复导入时的 `archive_items_collection_id_entity_type_entity_id_key`：当旧 archive item 已存在但新 source id 尚未映射时，会按 collection + album 复用旧条目、更新 note，并补新 external source 映射。
- 修复大型 Review plan 提交只读前 1000 条的问题：`commitPublicImportReviewPlan` 现在分页读取全部确认项，避免大榜单只写入少量 archive item。
- 已再次核查真实数据：`5e9fb16311ee091e615c2a7f` 当前 Supabase 集合已有 496 条 album `archive_items`，与 Anontraveler preview 496 条一致；80 条只是历史部分写入状态，不应再作为当前待补齐依据。
- 用户反馈 Inbox 导入流程仍有 bug：步骤繁琐，生成计划后档案袋未成功 push 或数量不对，下一轮需要优先排查。
- 已确认并实现新的 Inbox 主流程：页面只保留 URL 预览和管理员一键完整导入，草稿、候选索引、Review plan 不再暴露给用户。
- 修复导入后 `Bad Request` 的高风险请求模式：候选保存、Review plan upsert、external source `.in()` 预取和 import job 删除均改为 200 条分块。
- 针对分块后响应变慢的问题，候选保存、Review plan upsert 和 external source 分块预取改为最多 3 路受限并发；保留 200 条分块上限，避免重新放大 PostgREST 请求。
- Review plan 生成阶段不再 `.select()` 回传全部明细，减少大榜单生成计划时的大响应和等待时间。
- 已实现 Archive 新增集合 URL 预览导入：输入 Anontraveler 榜单 URL 后先确认数量和 3 条样例，允许自定义集合标题 / 说明，再复用 Inbox 保存候选、生成 Review plan、正式提交的链路写入公共资料。
- Archive URL 导入预览样例现在展示封面、年代、专辑类型、曲风、作者、标题和评语。
- Archive 手动新增 / 编辑集合仍保留为备用入口；URL 导入写入仍限制为管理员角色。
- Archive 档案集合索引已从横向表格调整为默认折叠的可展开卡片；展开后显示说明、来源链接、打开集合、编辑和删除操作，减少集合列表在首屏的占用。
- 已给 Inbox 与 Archive 的导入成功结果增加同一口径摘要：preview 档案条目数、保存候选数、Review plan 确认项数和提交结果数。下一轮真实环境验证时优先记录这四个数字。
- Albums 集合分类控件已从原生下拉框改为可搜索按钮列表，并支持本地手动上移 / 下移排序；曲风筛选控件已改为可搜索的现有曲风按钮列表，保留全部曲风入口。
- 主导航已隐藏 Inbox / 收件箱入口，`#inbox` 深链保留但显示停用提示。
- 当前用户主导入入口统一为 `Archive / 档案 -> 新增集合 -> URL 预览导入`。
- Inbox 底层 service、`InboxPage` 和 Review plan / commit 逻辑全部保留，继续供 Archive 导入流程复用。
- 文档已记录 Anontraveler 全榜单导入三阶段：榜单目录扫描、单榜单导入稳定化、批量队列导入。
- 本轮没有抓取 `https://www.anontraveler.com/rank`，没有批量导入所有榜单，没有新增依赖、migration、RLS 或复杂后台队列。
- 追加实现 Anontraveler 榜单目录扫描最小能力：目录项类型、状态枚举、mock HTML 目录解析、`versionId` 去重合并和只请求 `/rank` 一次的扫描函数。
- 目录扫描当前只发现榜单索引，不导入榜单条目，不调用 candidates / Review plan / commit，不落库。
- Archive 新增集合 URL 导入区域已串联 Anontraveler 榜单目录选择入口；用户选择榜单后只填入现有 URL 输入框，不自动预览、不自动导入、不保存目录状态。
- 已完成真实目录页单次请求验证：`https://www.anontraveler.com/rank` 请求成功且只请求目录页 1 次，当前 parser 解析数量为 0。
- 已确认目录 API 为 `https://www.anontraveler.com/api/rank/ranks/all/0`；Archive 目录扫描现在只请求该 API 一次，映射当前页 `data.ranks` 为可选择榜单 URL。
- Archive 目录扫描已支持分页加载：初始 `/all/0`，点击“加载更多榜单”后逐页请求 `/all/1`、`/all/2`，按 `versionId` 去重，加载完隐藏按钮。
- Archive 目录选择行为已收束：用户选择榜单后只把 URL 填入输入框，不自动预览、不自动保存 candidates、不生成 Review plan、不提交导入；用户仍需明确点击“预览集合”。
- 选择新目录项时会清空旧预览、导入错误和导入摘要，避免旧状态误导当前选择。

## 修改文件列表

本次权限审计新增 / 更新：
- `docs/PERMISSIONS_AUDIT.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

本次权限落地新增 / 更新：
- `src/features/archive/ArchivePage.tsx`
- `src/features/archive/ArchivePage.test.tsx`
- `src/features/archive/ArchiveDetailPage.tsx`
- `src/features/archive/ArchiveDetailPage.test.tsx`
- `src/features/archive/archive.service.ts`
- `src/features/archive/archive.service.test.ts`
- `src/features/albums/AlbumDetailPage.tsx`
- `src/features/albums/AlbumDetailPage.test.tsx`
- `src/features/albums/albums.service.ts`
- `src/features/albums/albums.service.test.ts`
- `src/features/inbox/inbox.service.ts`
- `src/features/inbox/inbox.service.test.ts`
- `supabase/migrations/20260708064649_restrict_public_library_writes_to_admin.sql`

本轮业务改动涉及：

- `src/features/inbox/inbox.service.ts`
- `src/features/inbox/inbox.service.test.ts`
- `src/features/inbox/inbox.service.ts`（本轮分块优化）
- `src/features/inbox/InboxPage.tsx`
- `src/features/inbox/InboxPage.test.tsx`
- `src/features/inbox/InboxPage.candidate-index.test.tsx`（删除）
- `src/features/archive/ArchivePage.tsx`
- `src/features/archive/ArchivePage.css`
- `src/features/archive/ArchivePage.test.tsx`
- `src/i18n/messages.ts`
- `src/features/albums/album.types.ts`
- `src/features/albums/albums.service.ts`
- `src/features/albums/albums.service.test.ts`
- `src/features/albums/AlbumListPage.tsx`
- `src/features/albums/AlbumListPage.test.tsx`
- `src/features/albums/AlbumListPage.css`
- `src/app/shell/AppShell.tsx`
- `src/app/shell/AppShell.test.tsx`
- `src/App.tsx`
- `src/App.test.tsx`
- `src/features/inbox/InboxDisabledPage.tsx`
- `src/features/inbox/anontraveler.types.ts`
- `src/features/inbox/anontraveler.service.ts`
- `src/features/inbox/anontraveler.service.test.ts`
- `docs/NEXT_TASKS.md`
- `docs/PROJECT_STATUS.md`
- `docs/SESSION_HANDOFF.md`

本次交接文档更新涉及：

- `docs/PERMISSIONS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

注意：工作区还有此前公共资料库、管理员导入、Albums 分组展示、作者显示修正等相关改动；不要误删或回滚。

## 验证命令和结果

本轮早些时候曾在 Node 20 下执行过相关验证：

```powershell
npm test -- --run src/features/inbox
npm test -- --run src/features/archive
npm test -- --run src/features/albums
npm run build
```

已知结果：

- 删除草稿相关 Inbox 测试通过。
- Archive 来源展示与描述限制相关测试通过。
- Albums Bad Request 分块相关测试通过。
- 当时生产构建通过，Vite 仍有既有 chunk size 警告。

本轮补充验证：

```powershell
npm test -- --run src/features/albums
npm test -- --run src/features/inbox
npm test -- --run src/features/archive
npm run build
git diff --check -- src/features/albums src/features/inbox src/features/archive src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：Albums 3 个测试文件、26 个用例通过；Inbox 5 个测试文件、36 个用例通过；Archive 3 个测试文件、20 个用例通过；生产构建通过。Vite 仍有既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。

本轮补充验证：

```powershell
npm test -- --run src/features/inbox/inbox.service.test.ts
npm test -- --run src/features/inbox
npm test -- --run src/features/albums
npm test -- --run src/features/archive
npm run build
git diff --check -- src/features/inbox src/features/albums src/features/archive src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：Inbox service 24 个用例通过；Inbox 5 个测试文件、39 个用例通过；Albums 3 个测试文件、29 个用例通过；Archive 3 个测试文件、20 个用例通过；生产构建通过。Vite 仍有既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。

验证中发现 Albums 懒加载后集合标题同时出现在下拉选项和页面标题中，导致测试文本查询歧义；已将 `AlbumListPage.test.tsx` 中对应断言改为 heading 查询，未修改产品逻辑。

Archive URL 导入补充验证：

```powershell
npm test -- --run src/features/archive/ArchivePage.test.tsx
npm test -- --run src/features/archive
npm test -- --run src/features/inbox
npm test -- --run src/features/albums
npm run build
git diff --check -- src/features/archive src/features/inbox src/features/albums src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：ArchivePage 6 个用例通过；Archive 3 个测试文件、21 个用例通过；Inbox 5 个测试文件、39 个用例通过；Albums 3 个测试文件、31 个用例通过；生产构建通过。Vite 仍提示既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。

共享导入结果摘要补充验证：

```powershell
npm test -- --run src/features/inbox/InboxPage.test.tsx
npm test -- --run src/features/archive/ArchivePage.test.tsx
npm test -- --run src/features/inbox
npm test -- --run src/features/archive
```

结果：InboxPage 5 个用例通过；ArchivePage 6 个用例通过；Inbox 5 个测试文件、39 个用例通过；Archive 3 个测试文件、21 个用例通过。

Archive 集合索引卡片化补充验证：
```powershell
npm test -- --run src/features/archive/ArchivePage.test.tsx
npm test -- --run src/features/archive
npm test -- --run src/features/archive src/features/inbox src/features/albums
npm run build
git diff --check -- src/features/archive src/features/inbox src/features/albums src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：ArchivePage 6 个用例通过；Archive 3 个测试文件、21 个用例通过；Archive / Inbox / Albums 合计 11 个测试文件、91 个用例通过；生产构建通过。`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。浏览器截图检查因本机 Playwright 浏览器二进制缺失未完成，未执行 `npx playwright install`。

Albums 集合与曲风筛选控件补充验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/albums/AlbumListPage.test.tsx
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/albums
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { node .\node_modules\vite\bin\vite.js build }
git diff --check -- src/features/albums/AlbumListPage.tsx src/features/albums/AlbumListPage.css src/features/albums/AlbumListPage.test.tsx docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：AlbumListPage 14 个用例通过；Albums 3 个测试文件、33 个用例通过；生产构建通过。Vite 仍提示既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。当前受限沙箱下直接运行 `npm test` 会因 Node 访问 `C:\Users\Ashin` 被拒绝，本轮改用工作区 `.tmp` 作为 HOME / TEMP 并直接调用本地 `node_modules` 命令。

Inbox 入口弱化补充验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/app
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/App.test.tsx
```

结果：`src/app` 3 个测试文件、13 个用例通过；`src/App.test.tsx` 4 个用例通过。完整 Archive / Inbox / Albums / build 验证见本轮最终验证。

Anontraveler 目录扫描补充验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/inbox/anontraveler.service.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/inbox
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/archive
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/albums
```

结果：Anontraveler service 11 个用例通过；Inbox 5 个测试文件、43 个用例通过；Archive 3 个测试文件、21 个用例通过；Albums 3 个测试文件、33 个用例通过。

Archive 目录选择 UI 补充验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/archive/ArchivePage.test.tsx
```

结果：ArchivePage 7 个用例通过。完整 Archive / Inbox / Albums / build 验证见本轮最终验证。

本轮最终验证：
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

结果：真实目录页请求成功；请求次数 1；请求 URL 为 `https://www.anontraveler.com/rank`，Accept 为 `text/html`；未访问任何榜单详情页；当前 parser 解析数量 0，前 5 条样例为空。

目录 API 数据源验证与接入：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\.tmp\analyze-anontraveler-ranks-api.mjs
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/inbox/anontraveler.service.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/inbox
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/archive
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { node .\node_modules\vite\bin\vite.js build }
```

结果：`/api/rank/ranks/all/0` 请求成功，返回 `data.pages.total = 82`、`data.ranks` 当前页 10 条；Anontraveler service 12 个用例通过；Inbox 5 个测试文件、44 个用例通过；Archive 3 个测试文件、22 个用例通过；TypeScript build 与 Vite production build 通过。

目录分页加载验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/inbox/anontraveler.service.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/archive/ArchivePage.test.tsx
```

结果：Anontraveler service 14 个用例通过；ArchivePage 8 个用例通过。完整 inbox / archive / albums / build 验证见本轮最终验证。

Archive 目录选择行为收束验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/archive/ArchivePage.test.tsx
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/archive
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vite\bin\vite.js build }
```

结果：ArchivePage 8 个用例通过；Archive 3 个测试文件、23 个用例通过；TypeScript build 与 Vite production build 通过。Vite 仍提示既有 chunk size 警告。已启动本地 Vite 服务并确认 `http://127.0.0.1:5173` 返回 200；Playwright 截图因本机缺少浏览器二进制未完成，未执行 `npx playwright install`。

本轮最终验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/inbox
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/archive
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/albums
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vite\bin\vite.js build }
```

结果：Inbox 5 个测试文件、46 个用例通过；Archive 3 个测试文件、23 个用例通过；Albums 3 个测试文件、33 个用例通过；TypeScript build 与 Vite production build 通过。Vite 仍提示既有 chunk size 警告。

当前未完成验证：

- 真实 Supabase 环境中，建议导入两个包含相同专辑的不同榜单，确认 `archive_items` 数量按榜单条目保留。
- `5e9fb16311ee091e615c2a7f` 已只读验证为 496 条正式 `archive_items`，与预览一致；后续无需再围绕该链接做 80 -> 496 补齐验证。
- 真实 Supabase 环境中，建议选择另一个未导入或可安全重复导入的榜单，从 `/archive` 新增集合入口验证自定义标题 / 说明、重复导入 note 回填、`Bad Request` 是否消失，以及数量摘要是否清晰。
- 对已报过唯一约束的集合，建议重新提交一次导入计划，确认不会再触发 `archive_items_collection_id_entity_type_entity_id_key`。
- Albums 按集合标题懒加载、服务端分页、分块并发、全集合曲风筛选、集合搜索 / 本地排序、曲风搜索已通过 `src/features/albums` 自动化测试；仍建议做浏览器桌面 / 窄屏视觉检查。

下一轮推荐先执行：

```powershell
npm test -- --run src/features/inbox/inbox.service.test.ts
npm test -- --run src/features/inbox/anontraveler.service.test.ts
npm test -- --run src/features/inbox
npm test -- --run src/features/albums
npm test -- --run src/features/archive
npm run build
```

## 当前风险

- 新增全局权限边界：除 Practice 和 Songs / 曲目外，所有 CRUD、导入、确认、提交、匹配、回填、批量处理入口默认仅管理员可见可操作；Archive 正式资料查询可以 public 开放，但写入必须由管理员权限和 RLS 保证。
- 后续任何资料库 / 导入相关功能开发前，必须先写清楚 anon、authenticated user、admin 的权限矩阵，不能只靠前端隐藏按钮。
- Albums 懒加载与新筛选控件已通过自动化测试；仍有桌面 / 窄屏浏览器视觉检查风险未覆盖，尤其是集合按钮列表和曲风按钮列表在真实数据量下的滚动表现。
- Inbox 导入数量不一致需要拆分排查：preview candidates、saved candidates、Review plan items、commit 后 public rows 的口径可能不同。
- Review plan 数量可能包含 artist、album、archive_collection、archive_item 多种实体，不能直接和候选专辑数量等同。
- 同一专辑跨不同榜单时，专辑实体应复用，但档案条目不能按专辑去重；后续排查数量时必须分开看 `albums` 和 `archive_items`。
- Anontraveler 来源 item `_id` 也可能不足以代表“某榜单中的某一条”；导入去重应使用带榜单命名空间的 archive item source id。
- 同集合重复导入时，需要允许新版 source id 与旧 archive item 建立映射；兜底匹配范围只能是同一个 archive collection + 同一个 album，不能跨榜单合并。
- 大型 Review plan 会超过 Supabase 默认返回上限，提交阶段必须分页读取；否则 artist/album 会占掉前 1000 条，archive item 只会部分写入。
- 重复导入已存在榜单时，代码现在会回填非空评语；但历史数据不会自动迁移，需要用户重新提交导入计划或后续补 SQL 修正。
- 生成计划后档案袋未成功 push 可能来自权限 / RLS、commit 流程失败、external source 冲突、或 UI 未刷新。
- Inbox 一键导入目前仍复用前端顺序三步提交链路；页面摘要能帮助定位数量差异阶段，但还不能恢复部分失败。
- Inbox 页面已从主导航隐藏，后续不要优先增强 Inbox 页面 UI；如果需要恢复旧入口，应先确认产品主路径是否仍以 Archive 新增集合为准。
- 目录扫描解析依赖 Anontraveler 目录页 HTML 结构，后续真实接入前需要确认实际页面是否能稳定提供榜单链接、标题和数量；当前测试未访问真实 URL。
- 真实目录页已确认可访问，但当前 parser 未命中目录项；最小修复前需要先保存 / 观察一次目录 HTML 或 hydration 数据结构。
- 目录扫描现在支持按用户点击逐页加载目录 API；仍不自动访问任何榜单详情页，不预览、不导入、不落库。
- 目录扫描当前没有持久化，刷新后状态不会保留；下一步应先决定前端暂存还是新增正式表，再讨论 migration / RLS。
- Archive 目录选择 UI 只负责填入 URL；用户仍需手动点击预览和导入，避免误触发批量导入。
- Archive 目录选择的自动化行为已验证；真实桌面 / 窄屏截图仍缺失，原因是本机 Playwright 浏览器二进制缺失。
- Archive URL 导入复用同一条前端顺序三步链路，因此数据库级任务状态、部分失败恢复和耗时优化应作为共享能力处理，避免两个入口各自修一遍。
- 分块优化降低了 PostgREST 大请求导致 `Bad Request` 的风险，但正式提交仍是前端逐条多表写入，大榜单速度仍可能受网络往返和 RLS 检查影响。
- 受限并发已经缓解候选保存、Review plan 生成和 external source 预取的串行等待；如果真实环境仍慢，根因大概率在正式提交阶段的前端多表往返，需要评估 RPC / 后台任务。
- Albums 全集合曲风筛选当前复用 `external_sources.raw_payload.metadata.styles`，筛选时会轻量读取全集合 item ids 与 external metadata；后续如果集合规模继续增长，建议升级为正式曲风索引表或预聚合字段。
- AI 候选笔记补全已作为后续评估项记录：只能生成待确认草稿，不能自动覆盖既有笔记或 public row，且实现前必须确认 provider、隐私、权限、额度和审计策略。
- 当前正式导入仍是前端顺序多表写入，不是数据库事务；中途失败会有部分写入风险。

## 下一轮推荐任务

最新状态：P0 / P1 的本地代码、自动化测试项和真实 Supabase 权限验证已完成。下一轮不要重复做 UI/service/RLS 收口；优先做真实大榜单导入验证，或在真实导入仍失败时进入 P2 的数据库级导入任务状态追踪。

真实 Supabase 权限验证已完成：`20260708064649` 已应用到 remote，RLS 探针确认普通 user 写入 artist / archive_collection 被拒绝，admin 写入 artist / album / archive_collection / archive_item / external_source 可用，探针 rollback 后无测试数据残留。


优先级 0：真实大榜单导入验证。

- `5e9fb16311ee091e615c2a7f` 已完成只读验证：preview 496，saved 931，planned 1428，真实库 committed 侧 collection 1 / archive_items 496。
- 下一步选择另一个未导入或可安全重复导入的榜单，记录 Archive 导入摘要：preview、saved、planned、planned breakdown、committed，并验证 repeated import 的 matched / note 回填。

优先级 1：数据库级导入任务状态追踪和失败恢复。

- 在真实导入验证仍出现部分失败、重复点击或阶段不清时，再设计最小数据库级状态字段 / 表。
- 先记录失败阶段、错误信息、可重试范围和幂等键，不要直接上后台 worker。

优先级 2：验证 Inbox 一键导入流程。

注意：Inbox 页面入口已停用，验证应优先通过 Archive 新增集合 URL 导入入口完成；Inbox service 测试仍保留，用于确保底层能力不回归。

- 复现用户提到的“生成计划后档案袋没有成功 push”。
- 使用 `/archive` 新增集合 URL 导入入口复测同一链接，确认自定义标题 / 说明和数量结果。
- 记录两个入口导入成功后的摘要：preview、saved、planned、committed 四个数字。
- 使用两个包含同一专辑的不同榜单，验证专辑复用但档案条目分别保留。
- 不再使用 `5e9fb16311ee091e615c2a7f` 作为补齐验证对象；该链接当前真实库已为 496 条。
- 使用另一个大榜单重新生成 Review plan 后提交，确认超过 1000 条确认项时 commit 仍会分页读取全部项目。
- 重试已报唯一约束的提交路径，确认同集合同专辑会复用旧 archive item 并补映射。
- 对比一键导入内部各阶段数量口径。
- 查清是否是数据没有写入、写入后列表未刷新、权限失败，还是 Review plan 数量本来包含多实体。
- 在确认根因后，补正式结果状态追踪，避免部分失败后用户看不清导入阶段。

优先级 3：继续 `match_existing`。

- 在导入流程稳定后，再做最小手动匹配 UI / service。

优先级 4：AI 候选笔记补全评估。

- 仅作为后续评估，不在当前 MVP 主线实现。
- 触发场景是 `/albums` 显示“暂无笔记”且没有来源评语 / 条目备注 / 用户笔记。
- 推荐设计是生成候选草稿，用户编辑确认后再写入。
- 实现前必须先处理真实导入 note 回填和导入状态追踪，避免用 AI 掩盖数据导入缺失。

## 下一轮推荐提示词

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PERMISSIONS.md
- docs/PERMISSIONS_AUDIT.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/features/albums
- src/features/inbox
- src/features/archive
- src/app/shell/AppShell.tsx
- src/App.tsx
- 如涉及权限或 schema，再读取最小必要的 supabase/migrations

P0 / P1 的本地代码与自动化测试项已完成。不要重新做权限 UI/service/RLS 收口。
优先处理 docs/NEXT_TASKS.md 中的真实大榜单导入数量验证；权限验证不要重复做。
如果没有真实 Supabase 管理员账号或无法 apply migration，则进入 P2：数据库级导入任务状态追踪和失败恢复的最小设计。
不要扫描整个仓库。
不要运行 npm install。
不要做架构重构。
不要引入新的 UI 框架。
不要自建完整后端。
不要做批量抓取、转码、队列或后台 worker。
不要优先增强 Inbox 页面 UI。
不要把所有 Anontraveler 榜单一次性导入。
不要使用 service role key。
不要绕过 RLS。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Library 统计卡与 Artist List hero 迁移后）

本轮完成：

- 当前分支确认是 `codex/ui-phase-2-slices`；保留 Song Detail、Practice History、Toolbox 与 Library hero 的既有未提交切片。
- `LibraryPage` 的 3 个统计卡按 TDD 迁移到既有 `StatCard`，没有触碰表单、表格或媒体 CRUD。
- `ArtistListPage` hero / summary 按 TDD 迁移到既有 `Panel`、`SectionHeading`、`StatCard`，没有触碰新增表单、数据加载或表格。
- 两个切片都完成预期 RED / GREEN；共享 UI 与当前未提交页面共 6 个测试文件、45 个用例通过。
- production build 与目标文件 `git diff --check` 通过；仅保留既有 chunk size 与 Windows LF/CRLF 提示。
- `/#library` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，分别为三列/单列统计卡，无横向溢出，控制台无 warning / error。
- `ArtistListPage` 当前没有可访问的 hash 路由，`#artists` 会回落到 Backstage，未为验收修改路由。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送。

本轮新增修改：

- `src/features/library/LibraryPage.tsx`
- `src/features/library/LibraryPage.css`
- `src/features/library/LibraryPage.test.tsx`
- `src/features/artists/ArtistListPage.tsx`
- `src/features/artists/ArtistListPage.css`
- `src/features/artists/ArtistListPage.test.tsx`
- 三份状态 / 交接文档

仍未提交的更早切片：

- `src/features/songs/SongDetailPage.{tsx,css,test.tsx}`
- `src/features/practice/PracticeHistoryPage.{tsx,css,test.tsx}`
- `src/features/toolbox/ToolboxPage.{tsx,css,test.tsx}`

未完成事项：

1. Song Detail、Practice History、Toolbox、Library 与 Artist List 切片均尚未提交、推送或合并。
2. 下一步只迁移 `ArtistDetailPage` hero 到既有 `Panel` / `SectionHeading`，不扩大到按钮、表单或业务数据流。
3. UI 第 2 期尚未全部完成；继续保持一次一个小切片。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/components/ui/Panel.tsx
- src/components/ui/Panel.css
- src/components/ui/SectionHeading.tsx
- src/components/ui/SectionHeading.css
- src/features/artists/ArtistDetailPage.tsx
- src/features/artists/ArtistDetailPage.css
- src/features/artists/ArtistDetailPage.test.tsx

Library 统计卡与 Artist List hero / summary 已完成共享原语迁移；当前聚合 45 个用例、production build 与 Library 桌面/窄屏视觉冒烟通过。
先核对分支和未提交改动，再按 TDD 只迁移 ArtistDetailPage hero 到既有 Panel / SectionHeading，保留编辑/删除按钮、表单、数据加载和路由行为。
不要扫描整个仓库，不运行 npm install，不迁移按钮体系，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 追加交接：Toolbox 明确节奏拓扑 Task 10-11

本轮完成：
- 页面新增节奏检查摘要，显示已检查、`recognized`、`fallback` 数量，以及逐小节状态和简短回退原因。
- fallback 小节明确提示会导出为整小节休止占位；已有下载按钮条件保持不变。
- 中英文状态文案已补齐；未增加编辑、播放、动画或新 UI 框架，未重新修改 Task 9 的 MusicXML 语义。
- 生产构建发现 `notation-primitives.ts` 对曲线命令的既有 TypeScript 收窄失败；以明确 `curve` 类型守卫修复，现有曲线行为测试保持通过。
- 明确节奏拓扑实施计划 Task 1-11 已全部完成。时值只来自明确拓扑或可靠音乐字形，任何小节不能完整安全确认时整体回退。
- 没有读取、复制或上传真实 PDF，没有修改 Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

本轮修改文件：
- `src/features/toolbox/ToolboxPage.tsx`
- `src/features/toolbox/ToolboxPage.css`
- `src/features/toolbox/ToolboxPage.test.tsx`
- `src/features/toolbox/notation-primitives.ts`
- `src/i18n/messages.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox
$node20Directory = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2'; $env:PATH="$node20Directory;$env:PATH"; npm run build
git diff --check -- src/features/toolbox src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md
```

结果：Toolbox 11 个测试文件、95 个用例通过；Node 20 下 TypeScript / Vite 构建通过。首次构建命令因 PATH 中默认 Node 8.17.0 在启动 TypeScript 前失败，确认根因后只在构建进程内将 Node 20.20.2 置于 PATH 首位。最终构建保留既有主应用 chunk 超过 500 kB 警告；范围 diff 无空白错误，仅有 LF 转 CRLF 提示。

当前风险与边界：
- 自动化结果全部来自人工证据夹具；尚未用真实 PDF 和 Guitar Pro 8 验证端到端兼容性。
- 连音组、延音线、跨小节连梁、装饰音、多声部重叠、演奏技巧、扫描件、播放、人工时值编辑和直接 `.gp` 输出仍明确不支持。
- 这些限制属于已确认的 MVP 产品边界；计划内 Task 1-11 没有未完成实现。

下一轮建议：
- 如用户要继续验证 Toolbox，必须先明确允许浏览器本地只读指定真实 PDF，并由用户配合确认 Guitar Pro 8 打开结果；不得复制、上传或提交 PDF。
- 若没有真实文件验收授权，停止扩展 Toolbox，返回 Archive / Import 主线。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- 当前任务相关目录

Toolbox 明确节奏拓扑 Task 1-11 已完成。
如继续 Toolbox，请先确认是否允许浏览器本地只读真实 PDF 和 Guitar Pro 8 手工验收；未经允许不要读取、复制或上传真实 PDF。
否则继续 docs/NEXT_TASKS.md 中的 Archive / Import 主线任务。
不要扫描整个仓库。
不要运行 npm install。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 追加交接：Toolbox 明确节奏拓扑 Task 9

本轮完成：
- MusicXML 已从纯休止骨架升级为混合安全导出：只消费完整合法的 `recognized` 小节，其余小节继续输出既有 measure rest。
- `divisions = 8`，全 / 二分 / 四分 / 八分 / 十六分与一个附点均有精确 duration / type；显式休止不会查找 TAB 列。
- 非休止事件按页码、小节号和 `tabEventOrder` 唯一解析高置信 TAB 列，并输出标准调弦 pitch、string / fret technical notation；同列额外位置使用 `<chord/>`。
- 任一 TAB 引用缺失、重复、空列、非法品位、置信度失效或容量不完整时，整个小节回退，不会先写局部真实音符再补休止。
- 运行时会拒绝 `dots` 不是 0 / 1 的事件；测试也覆盖容量不足、重复 TAB 匹配和低置信位置的整小节原子回退。
- 分析阶段 fallback 与运行时 lookup 回退的小节编号都会加入 MusicXML credit。
- 没有修改页面 UI，没有读取、复制或上传真实 PDF，没有修改 Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

修改文件：
- `src/features/toolbox/toolbox.types.ts`
- `src/features/toolbox/tab-analyzer.ts`
- `src/features/toolbox/tab-analyzer.test.ts`
- `src/features/toolbox/musicxml.service.ts`
- `src/features/toolbox/musicxml.service.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/musicxml.service.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/tab-analyzer.test.ts src/features/toolbox/tab-events.test.ts src/features/toolbox/tab-geometry.test.ts src/features/toolbox/tab-staff-geometry.test.ts src/features/toolbox/staff-tab-alignment.test.ts src/features/toolbox/notation-primitives.test.ts src/features/toolbox/rhythm-topology.test.ts src/features/toolbox/rhythm-measures.test.ts src/features/toolbox/musicxml.service.test.ts
```

结果：MusicXML 1 个测试文件、6 个用例通过；最终 Toolbox 定向套件 9 个测试文件、86 个用例通过，退出码均为 0。未运行完整仓库测试、构建或真实 PDF 验证。

风险：
- 真实音符导出仍只由人工分析结果夹具验证，没有读取真实 PDF，也没有在 Guitar Pro 8 中手工打开验证。
- 页面尚未展示逐小节 recognized / fallback 状态或混合导出说明；Task 10 尚未开始。

未完成事项：
- Task 10：页面显示节奏检查统计、逐小节状态和 fallback 休止占位提示。
- Task 11：最终 Toolbox 定向验证、构建和交接；是否允许真实 PDF / Guitar Pro 8 手工验证需由用户另行确认。

下一轮提示词：

```text
继续 RockRoll Toolbox 开发。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md
- docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md
- src/features/toolbox
- src/i18n/messages.ts

按明确节奏拓扑计划继续 Task 10，先写页面失败测试，再显示已检查、recognized、fallback 小节数量、逐小节状态和 fallback 休止占位提示。
保持既有下载按钮条件，不增加编辑、播放、动画或新 UI 框架；不要重新修改 Task 9 的 MusicXML 语义。
不要读取、复制或上传真实 PDF，不修改 Supabase，不运行 npm install，不生成 .gp。
只运行 Toolbox 定向测试，完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 追加交接：Toolbox 明确节奏拓扑 Task 8

本轮完成：
- `TabScoreAnalysis` 新增 `rhythmMeasures`，分析器会为每个已识别小节编号输出 `recognized` 或 `fallback`。
- `tab-analyzer` 已按配对系统、规范化图元、拓扑识别、整小节验证的依赖顺序完成接入。
- 路径与可靠字形可以分别独立识别；双通道一致时融合，强证据冲突时不选边并回退。
- 缺少新快照可选字段、找不到可靠五线谱 / TAB 配对或没有强节奏证据时，继续保留既有安全休止骨架。
- 只有已有强事件但某个小节失败时，才追加该小节的简短原因，避免把候选误当作可导出结果。
- 横坐标只用于归组、排序、小节归属和 TAB 列唯一配对，没有决定时值。
- 没有读取、复制或上传真实 PDF，没有修改 MusicXML、页面 UI、Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

修改文件：
- `src/features/toolbox/toolbox.types.ts`
- `src/features/toolbox/tab-analyzer.ts`
- `src/features/toolbox/tab-analyzer.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/tab-analyzer.test.ts src/features/toolbox/tab-events.test.ts src/features/toolbox/tab-geometry.test.ts src/features/toolbox/tab-staff-geometry.test.ts src/features/toolbox/staff-tab-alignment.test.ts src/features/toolbox/notation-primitives.test.ts src/features/toolbox/rhythm-topology.test.ts src/features/toolbox/rhythm-measures.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox
```

结果：8 个纯分析测试文件、78 个用例通过；完整 Toolbox 11 个测试文件、88 个用例通过，退出码均为 0。未运行完整仓库测试、构建或真实 PDF 验证。

风险：
- `musicxml.service.ts` 尚未消费 `rhythmMeasures`，因此当前下载结果仍是安全休止骨架。
- 页面尚未显示逐小节识别 / 回退状态；Task 10 仍未开始。
- 当前端到端分析链只由人工证据夹具验证，未做真实 PDF 兼容验证。

未完成事项：
- Task 9：只把完整合法的 recognized 小节序列化为 MusicXML，任一 lookup 失败时整小节回退。
- Task 10：页面显示识别 / 回退统计和原因。
- Task 11：最终 Toolbox 定向验证、构建和交接。

下一轮提示词：

```text
继续 RockRoll Toolbox 开发。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md
- docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md
- src/features/toolbox

按明确节奏拓扑计划继续 Task 9，先写失败测试，再让 MusicXML 只序列化完整合法的 recognized 小节；任一 TAB 事件查找失败时整小节回退为既有休止占位。
本轮不要修改页面 UI，不读取真实 PDF，不修改 Supabase，不运行 npm install，不生成 .gp。
只运行 Toolbox 定向测试，完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 追加交接：Toolbox 明确节奏拓扑 Task 3

本轮完成：
- 新增 `PairedStaffSystem` 与 `findPairedStaffSystems`，识别恰好五条的五线谱并与下方唯一最近 TAB 系统配对。
- 覆盖四线 / 六线拒绝、间距不均、跨页、横向重叠不足 80%、垂直距离过大和最近候选并列等拒绝条件。
- 配对只使用系统上下关系、五线谱间距和横向覆盖；没有使用 TAB 事件横向间距推断节奏。
- 没有读取、复制或上传真实 PDF，没有修改 Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

修改文件：
- `src/features/toolbox/toolbox.types.ts`
- `src/features/toolbox/staff-tab-alignment.ts`
- `src/features/toolbox/staff-tab-alignment.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/staff-tab-alignment.test.ts src/features/toolbox/tab-staff-geometry.test.ts
```

结果：2 个测试文件、11 个用例通过。未运行完整测试或构建。

未完成事项：
- 明确节奏计划 Task 4：把配对系统内的路径与字形证据规范化为局部图元。
- Task 5 及后续拓扑识别、整小节验证、MusicXML 和页面集成均未开始。

下一轮提示词：

```text
继续 RockRoll Toolbox 开发。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md
- docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md
- src/features/toolbox

按明确节奏拓扑计划继续 Task 4，先写失败测试并实现系统内证据规范化图元。
不得根据 TAB 横向间距推断节奏。
不要读取、复制或上传真实 PDF。
不修改 Supabase，不运行 npm install，不生成 .gp。
只运行 Toolbox 定向测试，完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 追加交接：Toolbox 明确节奏拓扑 Task 1-2

本轮完成：
- `PdfDocumentSnapshot.vectorShapes` 已保留 PDF.js 复合绘制形状，覆盖多子路径、连续建路、曲线、矩形、闭合、fill / eoFill / stroke / fillStroke、线宽、save / restore、`endPath` 和资源释放。
- `PdfDocumentSnapshot.musicGlyphs` 已加入保守音乐字体证据；精确字体族白名单和精确 SMuFL PUA 映射共同决定 reliable，其他 PUA 为 unknown，普通文本不产生证据。
- 现有六线谱 `lineSegments` 与普通标题、速度、小节分析保持兼容。
- 没有读取、复制或上传真实 PDF，没有使用 TAB 横向间距推断节奏，没有修改 Supabase 或依赖，没有生成 `.gp`。

修改文件：
- `src/features/toolbox/toolbox.types.ts`
- `src/features/toolbox/pdf.service.ts`
- `src/features/toolbox/pdf.service.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/pdf.service.test.ts src/features/toolbox/tab-analyzer.test.ts
```

结果：2 个测试文件、12 个用例通过。未运行完整测试或构建。

未完成事项：
- 明确节奏计划 Task 3：五线谱与 TAB 系统配对。
- Task 4 及后续规范化图元、拓扑识别、整小节验证、MusicXML 和页面集成均未开始。

下一轮提示词：

```text
继续 RockRoll Toolbox 开发。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md
- docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md
- src/features/toolbox

按明确节奏拓扑计划继续 Task 3，先写失败测试并实现五线谱与 TAB 系统唯一配对。
不得根据 TAB 横向间距推断节奏。
不要读取、复制或上传真实 PDF。
不修改 Supabase，不运行 npm install，不生成 .gp。
只运行 Toolbox 定向测试，完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 追加交接：新榜单导入正常与 `match_existing` service 基础

- 用户已确认新的真实榜单导入正常；当前不需要因历史部分失败提前建设数据库级失败恢复、后台队列或 worker。
- 已新增 `matchImportReviewItem`，仅允许管理员手动匹配 artist / album Review item 到同类型已有 public 实体。
- service 会验证 Review item 实体类型和目标 public 实体存在性；不支持 archive collection / archive item 手动匹配，避免跨榜单误合并。
- 匹配成功后写入 `planned_action = 'match_existing'` 和 `target_entity_id`，后续沿用现有 commit 逻辑复用正式实体并补 external source 映射。
- Inbox service 定向测试通过：1 个测试文件、31 个用例。
- 下一步是确定最小手动匹配 UI 的位置。优先保持 Archive 一键导入不变，不恢复 Inbox 主入口；如无法在不破坏主流程的情况下接入，应先做短设计再实施。

## 追加交接：`match_existing` 最小 UI 已接入

- `/archive` 现在有仅管理员可见的手动匹配区；加载既有 Review item 后，只显示 artist / album。
- 管理员输入已有 public 实体 ID 即可执行 `match_existing`，archive collection / archive item 不会展示或匹配。
- URL 预览和 Archive 一键导入链路没有变化，Inbox 主入口继续停用。
- 本轮修改：`src/features/archive/ArchivePage.tsx`、`src/features/archive/ArchivePage.css`、`src/features/archive/ArchivePage.test.tsx`、三个状态文档。
- 定向验证：`ArchivePage.test.tsx` 10 个用例通过。
- 后续如要改善体验，可单独设计目标 artist / album 名称搜索；当前不要把该能力扩展为 Inbox 页面或改变一键导入时机。

## 追加交接：PDF 六线谱工具箱阶段 1

- 用户已确认：先支持类似 `endless rain.pdf` 的清晰电子六线谱；全程浏览器本地处理；输出 `.musicxml`，再由 Guitar Pro 8 另存为 `.gp`。
- 已提交设计与实施计划，提交为 `06caa1f docs: plan local PDF tab toolbox`。
- 已完成计划 Task 1：`#toolbox` 路由、导航、App 接入、中英文页面和响应式谱架工作台样式。
- 已完成计划 Task 2：`validatePdfFile`、`analyzeTabScore` 和类型；拒绝非 PDF、超过 20 MB、扫描件及无可靠小节序列的文件。
- 定向验证：路由/壳/App/ToolboxPage 共 4 个测试文件、15 个用例通过；分析器 1 个测试文件、5 个用例通过。
- 尚未修改 `package.json` / lockfile，尚未安装 PDF.js，尚未生成 MusicXML。
- 下一轮只读取：`AGENTS.md`、三个状态文档、上述设计/计划、`src/features/toolbox`、`src/app/routes.tsx`、`src/app/shell/AppShell.tsx`、`src/App.tsx`、`src/i18n/messages.ts`、`package.json`。
- 下一步从计划 Task 3 开始：安装锁定的 `pdfjs-dist@4.10.38`，先写失败测试，再实现动态 PDF 快照适配器。

## 追加交接：PDF 六线谱工具箱 Task 3-6 已完成

- `pdfjs-dist@4.10.38` 已加入 `package.json` 与 lockfile；`pdf.service.ts` 动态加载 PDF.js，在浏览器本地读取并释放文档，不上传或保存 PDF。
- `musicxml.service.ts` 只导出安全的 MusicXML 4.0 骨架：标准六弦调弦、TAB 谱表、拍号/速度、正确的小节数与休止符占位。不会生成 `.gp`，也不会声称已识别音符。
- Toolbox 页面已可选择 PDF、本地分析、查看摘要/警告、下载 MusicXML，并覆盖错误恢复和 object URL 释放。
- 真实只读样本 `C:\Users\Ashin\Downloads\endless rain.pdf` 验证：4 页、6307 个非图片绘图操作、0 图片对象、标题 `endless rain`、92 BPM、小节 1-18；拍号未以文本形式出现，所以安全回退至 4/4 并显示警告。XML 解析器验证通过，Guitar Pro 8 手工打开验证尚未执行。
- 本轮文件：`package.json`、`package-lock.json`、`src/features/toolbox/*`（新增 PDF/MusicXML service 及测试，更新页面/分析器）、`src/i18n/messages.ts`、三个状态文档。
- 验证：`npm test -- --run src/features/toolbox src/app/routes.test.tsx src/app/shell/AppShell.test.tsx src/App.test.tsx`，7 文件 27 用例通过；`npm run build` 通过；`git diff --check` 通过。Vite 仍有既有主包超过 500 kB 警告。

下一轮只读取：`AGENTS.md`、`docs/PROJECT_STATUS.md`、`docs/NEXT_TASKS.md`、`docs/SESSION_HANDOFF.md`、Toolbox 设计/计划、`src/features/toolbox`、`src/i18n/messages.ts`、`package.json`。如继续功能，先单独设计“字符串/品位几何定位”，不要开始节奏、技巧或 `.gp` 生成。

## 追加交接：Toolbox 字符串 / 品位几何定位

- 已新增 `src/features/toolbox/tab-geometry.ts` 与测试：从已归一化的 `PdfTextItem` 坐标中识别六条近似等距的字符串基线，并输出 `TabFretPosition`。
- 结果仅包含页码、小节号、弦序、品位、坐标与 `high` / `medium` 置信度；品位范围限定为 `0` 至 `24`。
- 跨弦歧义、超范围数字和小节边界候选会保留诊断信息，不会伪装为高置信度结果。
- `tab-analyzer` 只将候选加入摘要，`ToolboxPage` 只显示数量；`musicxml.service.ts` 未改动，依旧输出休止骨架，未识别节奏、技巧或 `.gp`。
- 本轮验证：Node 20.20.2 下 Toolbox 5 个测试文件、17 个用例通过；`tsc -b` 与 Vite production build 通过。Vite 仍有既有 >500 kB chunk 警告。
- 未读取、复制或上传 `endless rain.pdf`；没有 Supabase、依赖或 PDF 适配器改动。
- 如继续，先只设计“候选在小节内的时序模型”；不得直接进入节奏时值、技巧符号、扫描件或 `.gp` 生成。

## 追加交接：Toolbox 小节内候选事件列

- 已新增 `src/features/toolbox/tab-events.ts` 与测试：只将同页同小节的 `TabFretPosition` 按横向位置分组为从左到右的 `TabFretEvent`。
- 每列包含原始候选、代表 `x` 坐标、顺序和置信度；不会把列解释为节奏、时值、音高或和弦。
- 同一事件列内同一弦出现不同品位时，事件降为 `medium`，保留所有候选并输出诊断警告。
- `tab-analyzer` 已附加 `fretEvents`，页面只增加数量展示；MusicXML 仍忽略事件列并导出整小节休止骨架。
- 本轮验证：Node 20.20.2 下 Toolbox 6 个测试文件、19 个用例通过；`tsc -b` 与 Vite production build 通过。Vite 仍有既有 >500 kB chunk 警告。
- 本轮没有读取、复制或上传 `endless rain.pdf`，没有 Supabase、依赖、PDF 适配器、节奏识别、技巧识别或 `.gp` 改动。
- 该旧建议已由后文“真实电子谱符号拓扑兼容设计”替代：首版不增加人工时值编辑器，只读取五线谱明确符号；仍禁止从横向事件列自动推断时值。

## 追加交接：Toolbox 矢量六线谱基线定位

- 已在 `pdf.service.ts` 从 PDF.js operator list 提取变换后的水平路径线段；所有处理仍在浏览器本地，PDF 不上传、不持久化。
- 新增 `tab-staff-geometry.ts`：逐页合并断续水平线段，以六条近似等距的基线定位 `TabStaffSystem`；其中一条较短时可保留为 `medium`，避免数字切断线条导致整组丢失。
- `tab-geometry.ts` 会优先采用匹配的矢量系统定位稀疏品位文本；中等系统产生独立复核警告，不再误称为小节边界问题。
- `TabScoreAnalysis` 与 Toolbox 页面已显示六线谱系统数量；`musicxml.service.ts` 未改，仍输出安全的整小节休止骨架。
- 本地浏览器只读验证 `C:\Users\Ashin\Downloads\endless rain.pdf`：4 页、18 小节、92 BPM、3 个系统、5 个位置、5 个事件列；未上传或复制 PDF，未下载 MusicXML。
- 定向验证：Node 20.20.2 下 `src/features/toolbox` 7 个测试文件、26 个用例通过；浏览器本地流程通过。未执行全仓构建，以遵守用户限定读取范围。

该交接建议已被下方“真实电子谱符号拓扑兼容设计”替代：首版不提供人工时值编辑器，只识别五线谱明确符号；仍不得根据横坐标猜测节奏，也不做技巧识别、扫描件、Supabase 改动、PDF 上传或直接 `.gp` 生成。

## 追加交接：Toolbox 真实电子谱符号拓扑兼容设计

本轮完成：
- 修订 Toolbox 阶段 5 设计，将节奏识别从固定矢量外形模板升级为“矢量路径拓扑 + 可靠音乐字体字形”双通道。
- 设计统一的规范化图元与系统内拓扑关系，兼容复合子路径、多个绘制操作组成一个符号、共享 / 倾斜连梁、局部次梁、多符头共享符干和多种空心符头表达。
- 定义强拓扑、强字形和弱证据等级；未知字形不能决定时值，字形与路径冲突时整小节回退。
- 定义横坐标用途边界：只允许归组、排序、小节归属和 TAB 列唯一配对，禁止用 TAB 间距推断节奏。
- 重写明确节奏实施计划，拆为复合绘制形状、音乐字体证据、五线谱 / TAB 配对、规范化图元、节奏拓扑、整小节验证、分析集成、MusicXML、页面状态和交接 11 个任务。

修改文件：
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

未修改：
- `src/features/toolbox`
- Supabase、RLS、migration、依赖和锁文件
- 真实 PDF 与 MusicXML / `.gp` 输出

验证：
- 本轮仅修改设计、计划和状态文档，因此未运行测试或构建。
- 后续实施从计划 Task 1 开始，先以人工 PDF.js operator 夹具验证复合绘制形状，不读取真实 PDF。

下一轮提示词：

```text
继续 RockRoll Toolbox 开发。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md
- docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md
- src/features/toolbox

按明确节奏拓扑计划从 Task 1 开始，先写失败测试并实现复合绘制形状提取。
不得根据 TAB 横向间距推断节奏。
不要读取、复制或上传真实 PDF。
不修改 Supabase，不运行 npm install，不生成 .gp。
只运行 Toolbox 定向测试，完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 追加交接：Toolbox 明确节奏拓扑 Task 4

本轮完成：
- 新增 `notation-primitives.ts`，将配对五线谱系统内的路径与字形证据转换为 contour、segment、可靠 glyph 和 unknown glyph。
- 复合路径按空间连通关系分组；嵌套轮廓保留 containment / hole 候选，Bézier 接触使用按谱线间距缩放的自适应几何容差。
- 开放线性 `stroke` / `fill-stroke` 规范化为 segment，未知线宽保持 `uncertain`。
- 图元必须完整且唯一归属同页一个配对五线谱系统；跨 TAB 区域、跨系统或归属歧义时拒绝。
- 输出 bounds 保持源坐标；没有根据 TAB 横向间距推断节奏，没有开始音符时值识别。
- 没有读取、复制或上传真实 PDF，没有修改 Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

修改文件：
- `src/features/toolbox/notation-primitives.ts`
- `src/features/toolbox/notation-primitives.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/notation-primitives.test.ts
```

结果：1 个测试文件、11 个用例通过，退出码 0。未运行完整测试或构建。

风险：
- `notation-primitives.ts` 当前 566 行，超过项目建议规模；本轮保持 Task 4 文件边界，没有为拆分而新增抽象。
- 当前只使用人工路径、字形和配对系统夹具验证，未做真实 PDF 验证。
- 系统归属和曲线接触采用保守容差；不确定证据会被拒绝或降级，不会直接成为可导出节奏。

未完成事项：
- Task 5：符头、符干、共享 / 倾斜连梁、局部次梁和单 / 双符尾的关系优先拓扑。
- Task 6 及后续休止符 / 附点、整小节验证、分析集成、MusicXML 和页面状态均未开始。

下一轮提示词：

```text
继续 RockRoll Toolbox 开发。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md
- docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md
- src/features/toolbox

按明确节奏拓扑计划继续 Task 5，先写失败测试并实现符头、符干、连梁和符尾的关系优先拓扑。
时值只能来自明确拓扑关系或可靠音乐字形，不得根据 TAB 横向间距推断节奏。
不要读取、复制或上传真实 PDF。
不修改 Supabase，不运行 npm install，不生成 .gp。
只运行 Toolbox 定向测试，完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 追加交接：Toolbox 明确节奏拓扑 Task 5

本轮完成：
- 新增 `RhythmDuration`、`RhythmTopologyEvent`、`RhythmTopologyResult` 与 `recognizeRhythmTopology`。
- 同页同系统内先建立 `touches`、`intersects`、`contains`、`aligned-with`、`incident-to` 关系，再解析符头、符干、梁组和符尾。
- 路径证据支持孔洞、嵌套轮廓、闭合描边轮廓、实心符头、共享符干、共享倾斜梁、两层梁和局部次梁。
- 可靠音乐字形可直接提供全 / 二分 / 四分 / 八分 / 十六分音符语义；可靠字形或路径符尾仍必须与符干端部明确相接。
- 每根符干独立计算实际连接的梁层 / 符尾；附近但不连接的梁不会改变时值。
- 横坐标只用于事件排序；没有使用 TAB 横向间距、相邻事件间距、平均间距或小节宽度推断节奏。
- 没有读取、复制或上传真实 PDF，没有修改 Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

修改文件：
- `src/features/toolbox/toolbox.types.ts`
- `src/features/toolbox/rhythm-topology.ts`
- `src/features/toolbox/rhythm-topology.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/rhythm-topology.test.ts src/features/toolbox/notation-primitives.test.ts
```

结果：2 个测试文件、21 个用例通过，退出码 0。未运行完整测试或构建。

风险：
- `rhythm-topology.ts` 当前 579 行，超过项目建议规模；本轮保持 Task 5 单模块边界，没有提前拆分抽象。
- 当前只使用人工图元和配对系统夹具验证，未做真实 PDF 验证。
- Task 6 的路径 / 字形冲突融合、休止符、附点和不支持结构诊断尚未实现；当前结果还没有接入整小节或 MusicXML。

未完成事项：
- Task 6：双通道冲突融合、全至十六分休止符和一个附点的唯一局部附着。
- Task 7 及后续整小节容量、分析集成、MusicXML 和页面状态均未开始。

下一轮提示词：

```text
继续 RockRoll Toolbox 开发。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md
- docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md
- src/features/toolbox

按明确节奏拓扑计划继续 Task 6，先写失败测试，再实现路径 / 字形强证据冲突融合、可靠休止符和一个附点的唯一局部附着。
时值只能来自明确拓扑关系或可靠音乐字形，不得根据 TAB 横向间距推断节奏。
不要读取、复制或上传真实 PDF。
不修改 Supabase，不运行 npm install，不生成 .gp。
只运行 Toolbox 定向测试，完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 追加交接：Toolbox 明确节奏拓扑 Task 6

本轮完成：
- 同一局部事件的路径强拓扑与可靠音乐字形语义一致时融合为一个事件，并保留双方来源 ID；时值或音符 / 休止类型冲突时不选边、不输出事件。
- 可靠音乐字形支持全、二分、四分、八分和十六分休止；未知字形不能决定时值。
- 仅有闭合、填充和包围框尺寸的路径休止无法证明真实轮廓拓扑，因此保持诊断，不提升为高置信休止。
- 一个可靠附点只在事件右侧、垂直兼容、事件侧候选唯一且候选点侧事件唯一时附着；两枚候选、断音点歧义或完整字形缺少可靠附点锚点时降为 `medium`。
- 同一局部横坐标的多声部无论纵向距离多远都会拒绝；装饰音尺寸、疑似延音线和未消费路径保持诊断。
- 横坐标只用于五线谱系统内局部融合、事件排序和附点右侧关系，没有使用 TAB 横向间距、相邻事件间距、平均间距或小节宽度推断节奏。
- 没有读取、复制或上传真实 PDF，没有修改 Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

修改文件：
- `src/features/toolbox/rhythm-topology.ts`
- `src/features/toolbox/rhythm-topology.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox
```

结果：10 个测试文件、68 个用例通过，退出码 0。未运行完整仓库测试、构建或真实 PDF 验证。

风险：
- `rhythm-topology.ts` 当前 962 行，超过项目建议规模；Task 7 应新建独立小节模块，不继续扩张拓扑模块。
- 路径休止只有在后续图元契约能保留可验证轮廓结构签名后才能安全支持；当前回退优先于包围框猜测。
- 当前结果仍未接入整小节容量、TAB 唯一配对、分析器或 MusicXML。

未完成事项：
- Task 7：把高 / 中置信拓扑事件与 TAB 事件列唯一配对，并严格校验整小节容量。
- Task 8 及后续分析集成、MusicXML 和页面状态均未开始。

下一轮提示词：

```text
继续 RockRoll Toolbox 开发。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md
- docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md
- src/features/toolbox

按明确节奏拓扑计划继续 Task 7，先写失败测试，再实现节奏事件与 TAB 事件列唯一配对、三十二分音符整数容量校验和整小节回退。
时值只能来自 Task 6 已确认的明确拓扑关系或可靠音乐字形；横向容差只能选择 TAB 列，不得决定时值。
不要读取、复制或上传真实 PDF。
不修改 Supabase，不运行 npm install，不生成 .gp。
只运行 Toolbox 定向测试，完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 追加交接：Toolbox 明确节奏拓扑 Task 7

本轮完成：
- 新增 `RecognizedRhythmEvent` / `MeasureRhythmResult` 稳定契约和独立 `rhythm-measures.ts`，没有继续扩张 Task 6 的拓扑模块。
- 非休止事件只有在同页容差内候选全部属于同一请求小节时，才选择其中唯一最近的 TAB 列；跨小节候选、同列重复使用、TAB 漏列、并列最近或无法定位都会使整个小节回退。
- 一个 TAB 事件列可保留多个弦 / 品位；明确休止事件不绑定 TAB 列，输出 `tabEventOrder: null`。
- 三十二分音符整数容量为：全 32、二分 16、四分 8、八分 4、十六分 2；一个附点增加基础时值的一半。容量无法整数表示、总量不足或超出都会回退。
- 只有高置信节奏 / TAB 事件、非休止事件与 TAB 列一一配对、没有漏列且容量精确的小节可以输出 `recognized`；回退小节清空候选事件。
- 时值和附点直接复制 Task 6 结果；横坐标只用于选列和辅助小节归属，没有根据 TAB 间距、相邻事件间距、平均间距或小节宽度推断时值。
- 没有读取、复制或上传真实 PDF，没有修改 Supabase、依赖或锁文件，没有运行 `npm install`，没有生成 `.gp`。

修改文件：
- `src/features/toolbox/toolbox.types.ts`
- `src/features/toolbox/rhythm-measures.ts`
- `src/features/toolbox/rhythm-measures.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox/rhythm-measures.test.ts src/features/toolbox/tab-events.test.ts
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=$env:HOME; $env:TEMP=$env:HOME; $env:TMP=$env:HOME; C:\Users\Ashin\AppData\Local\nvm\v20.20.2\node.exe .\node_modules\vitest\vitest.mjs --run src/features/toolbox
```

结果：2 个定向测试文件、16 个用例通过；完整 Toolbox 11 个测试文件、82 个用例通过，退出码均为 0。未运行完整仓库测试、构建或真实 PDF 验证。

风险：
- 当前输入契约没有小节线边界或配对系统几何；休止事件只有在同页仅有一个请求小节时才保留，否则整小节回退。
- `rhythm-measures.ts` 当前 372 行，超过项目建议规模；职责仍集中于小节归属、TAB 配对和容量验证，Task 8 不应继续向该文件加入分析器编排。
- 当前结果尚未接入分析器、MusicXML 或页面状态。

未完成事项：
- Task 8：把配对系统、规范化图元、拓扑事件和 Task 7 小节结果按依赖顺序接入 `tab-analyzer`，并保留安全骨架回退。
- Task 9-11：MusicXML、页面状态与最终定向验证仍未开始。

下一轮提示词：

```text
继续 RockRoll Toolbox 开发。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md
- docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md
- src/features/toolbox

按明确节奏拓扑计划继续 Task 8，先写失败测试，再把配对系统、规范化图元、拓扑识别和整小节结果按依赖顺序接入 tab-analyzer。
无可靠配对系统、无强节奏证据或任一小节失败时保留既有安全休止骨架和简短诊断；本轮不要修改 MusicXML 或页面 UI。
时值只能来自 Task 6 的明确拓扑关系或可靠音乐字形；横向坐标只能用于归组、排序、小节归属和 TAB 列唯一配对，不得决定时值。
不要读取、复制或上传真实 PDF。
不修改 Supabase，不运行 npm install，不生成 .gp。
只运行 Toolbox 定向测试，完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前交接索引（2026-07-17，Task 11 后）

- 当前有效交接为本文“追加交接：Toolbox 明确节奏拓扑 Task 10-11”章节；计划 Task 1-11 已完成。
- 下一步是可选的真实 PDF / Guitar Pro 8 端到端验收；未经用户明确授权不得读取真实 PDF。若不验收，则返回 Archive / Import 主线。

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- 当前任务相关目录

Toolbox 明确节奏拓扑 Task 1-11 已完成。
如继续 Toolbox，请先确认是否允许浏览器本地只读真实 PDF 和 Guitar Pro 8 手工验收；未经允许不要读取、复制或上传真实 PDF。
否则继续 docs/NEXT_TASKS.md 中的 Archive / Import 主线任务。
不要扫描整个仓库。
不要运行 npm install。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前交接索引（2026-07-17，导入验证反馈后）

本轮完成：
- 用户确认现有 Archive / Import 实际测试暂无明显问题；真实导入不再是当前阻塞项。
- 没有再次写入 Supabase，也没有把用户手工结论伪装成自动化测试或精确阶段计数。
- 下一项推荐功能收束为 Review plan 明细可读性：管理员提交前查看专辑封面、来源点评、年代与风格。
- 数据库级任务状态、RPC、worker 与批量队列保持延后；只有真实失败再次出现时才恢复导入诊断。
- Toolbox Task 1-11 仍已完成；真实 PDF / Guitar Pro 8 验收保持可选且需要另行授权。

修改文件：
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

验证：
- 本轮仅修改状态文档，未运行代码测试或构建。
- 当前分支为 `main`，跟踪 `origin/main`；原有 `.playwright-cli` 未跟踪文件未修改。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- src/features/archive
- src/features/inbox
- src/i18n/messages.ts

现有 Archive / Import 实际测试暂无明显问题，不要重复执行真实导入，也不要新增数据库任务状态、RPC、worker 或批量队列。
继续 Review plan 明细展示任务：保持 Archive 为主入口和 admin-only 权限，先写页面失败测试，再最小展示专辑封面、来源点评、年代与风格。
不要恢复 Inbox 主导航，不改变一键导入提交时机或 match_existing 语义，不扫描整个仓库，不运行 npm install，不引入新 UI 框架。
只运行 Archive / Inbox 定向测试，完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-17，Review plan 明细完成后）

- `/archive` 管理员 Review plan 已展示专辑封面、来源点评、发行年份与风格；复用现有 `review_payload.metadata`，没有新增查询或写入。
- Archive 主入口、Inbox 停用导航、一键导入提交时机、artist / album `match_existing` 和 admin-only 权限均未改变。
- 修改：`ArchivePage.tsx/.css/.test.tsx`、`inbox.types.ts`、`inbox.service.ts/.test.ts`、`messages.ts` 及三份状态 / 交接文档。
- 验证命令：Node 20 下 `vitest --run src/features/archive src/features/inbox`，以及限定范围 `git diff --check`。
- Archive / Inbox 定向测试为 8 个文件、83 个用例通过；未执行真实导入、完整测试或构建。
- 风险：Review plan 仍一次读取管理员的全部 Review item，并沿用 artist / album 过滤；未新增分页或搜索。
- 下一轮不要重复本任务。若继续专辑封面与曲风正规化，先确认最小 schema、migration、兼容性与 admin-only 权限影响；未确认前不修改 Supabase。

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- src/features/archive
- src/features/inbox
- src/i18n/messages.ts

Review plan 专辑封面、来源点评、年代与风格明细已完成，Archive / Inbox 定向测试 83 个用例通过。
不要重复真实导入，不恢复 Inbox 主导航，不改变一键导入提交时机或 match_existing 语义，不新增数据库任务状态、RPC、worker 或批量队列。
如继续专辑封面与曲风正规化，先明确最小 schema、migration、兼容性与 admin-only 权限影响；未确认前不要修改 Supabase。
不要扫描整个仓库，不运行 npm install，不引入新 UI 框架。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-17，专辑封面与曲风正式字段化完成后）

本轮完成：
- 通过 Supabase CLI 生成 `supabase/migrations/20260717073327_add_album_cover_and_styles.sql`，只增加 `albums.cover_url` 和 `albums.styles`；未应用远端。
- 新导入专辑在现有单次 insert 中写正式封面与曲风，同时保留 external source raw payload。
- Albums 与 Archive 使用正式字段优先、raw payload 回退；Albums 完整集合曲风读取保持 200 条分块和最多 3 路并发，Archive 正式元数据按 200 条分块且无 N+1。
- 手动 `match_existing` 与已有来源自动复用不会更新目标专辑正式字段。
- public-read/admin-only write 权限沿用现有 Albums grants/RLS；没有新增 policy，`docs/PERMISSIONS.md` 未修改。
- 没有真实导入、历史回填、远端 apply、角色探针、Inbox 主导航恢复、依赖安装或语义扩张。

本任务新增 / 修改：
- `supabase/migrations/20260717073327_add_album_cover_and_styles.sql`
- `src/features/inbox/album-metadata.ts`
- `src/features/inbox/album-metadata.test.ts`
- `src/features/inbox/inbox.service.ts`
- `src/features/inbox/inbox.service.test.ts`
- `src/features/albums/albums.service.ts`
- `src/features/albums/albums.service.test.ts`
- `src/features/archive/archive.service.ts`
- `src/features/archive/archive.service.test.ts`
- `docs/superpowers/specs/2026-07-17-album-cover-styles-normalization-design.md`
- `docs/superpowers/plans/2026-07-17-album-cover-styles-normalization.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

分支与既有修改：
- 当前分支为 `codex/album-cover-styles-normalization`，普通检出目录。
- 建立分支时已存在 Review plan 明细任务留下的 `ArchivePage.tsx/.css/.test.tsx`、`inbox.types.ts`、`messages.ts` 与状态文档修改；本任务保留且未回退这些改动。

验证：
- 核心 service / normalizer：4 个测试文件、66 个用例通过。
- Archive / Inbox / Albums 回归：12 个测试文件、125 个用例通过。
- Node 20 下 `tsc -b && vite build` 通过；Vite 仍有既有主 chunk 超过 500 kB 警告。
- migration 内容、既有 Albums grants/RLS 与限定范围 `git diff --check` 已静态核对；无空白错误，仅有 LF 转 CRLF 提示。
- 默认 Node 8 无法解析当前 TypeScript CLI；验证时仅临时把既有 Node 20 目录置于当前进程 PATH，没有修改系统环境或安装依赖。

风险与下一步：
- 远端 migration 尚未应用，因此不能先部署依赖新列的代码。
- 远端 apply、anon / 普通用户 / admin 角色探针必须由用户另行明确授权；不得使用 service role 绕过 RLS。
- 不自动回填旧专辑，不重复真实导入；旧数据继续依赖 raw payload 回退。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- supabase/migrations/20260717073327_add_album_cover_and_styles.sql
- src/features/archive/archive.service.ts
- src/features/albums/albums.service.ts
- src/features/inbox/album-metadata.ts
- src/features/inbox/inbox.service.ts

专辑封面与曲风正式字段化代码已完成，本地 migration 尚未应用远端。
不要重复真实导入，不自动回填旧专辑，不恢复 Inbox 主导航，不改变一键导入或 match_existing 语义，不运行 npm install。
如需应用远端 migration 或执行 anon / 普通用户 / admin 角色探针，必须先得到我的明确授权；未授权时只做只读审查。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-17，Web MVP 上线计划确认后）

本轮确认：

- 注册保持开放；新账号默认普通用户，不能自行升级为管理员。管理员只允许数据库侧人工授予。
- 资料库新增、编辑、删除、导入、Review plan、Commit、Match existing、回填和批处理仅管理员可见；前端隐藏、service guard、Supabase RLS / RPC 三层必须一致。
- public Archive 等正式资料继续按既有策略只读开放；普通用户只维护自己的 Practice 和 Songs / 曲目。
- 当前只屏蔽艺人列表并暂停开发，不继续调整其他导航；Archive 仍是导入主入口，Inbox 不恢复主导航。
- 首发门槛改为 Auth 冒烟、三角色权限验收、生产构建、环境与重定向配置核对和预览部署冒烟。关闭注册、CAPTCHA 与自定义 SMTP 不是首发阻塞项。
- 本轮只修改 `docs/PROJECT_STATUS.md`、`docs/NEXT_TASKS.md`、`docs/SESSION_HANDOFF.md` 与 `docs/PERMISSIONS.md`；没有修改业务代码、Supabase 或依赖，没有执行真实导入、测试、构建、远端写入或部署。

当前工作区：

- 分支：`main`，跟踪 `origin/main`，当前 ahead 2。
- 既有专辑正规化设计文档修改与 `.playwright-cli` 未跟踪文件未改动。

下一轮提示词：

```text
继续 RockRoll Web MVP 上线准备。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- 当前 P0 验收涉及的最小 feature / 配置文件

注册保持开放，新账号必须默认为普通用户且不能自行升级管理员。
资料库写入、导入、提交、匹配、回填和批处理入口仅管理员可见，并由 service 与 Supabase RLS / RPC 拒绝非管理员请求。
先执行 docs/NEXT_TASKS.md 的 P0 Auth 冒烟与三角色权限验收计划；开始远端写入、角色探针或部署前先说明具体影响范围。
不要重复真实导入，不恢复 Inbox 主导航，不改变一键导入或 match_existing 语义，不开发艺人列表，不扫描整个仓库，不运行 npm install。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-17，Toolbox 几何兼容移植完成后）

本轮完成：

- 只读审计确认旧 `codex/toolbox-explicit-rhythm` 不能整体合并，并发现其未提交的真实样例兼容增量。
- 从当前 `main` 创建 `codex/toolbox-geometry-compat`，按 TDD 最小移植短横线过滤、稀疏覆盖拒绝、6.6 TAB 弦距配对边界和英文单数摘要。
- 当前节奏架构、MusicXML、安全整小节回退、Archive / Inbox、导入与权限语义均未改变。
- 没有读取真实 PDF，没有修改 Supabase，没有运行 `npm install`。

修改文件：

- `src/features/toolbox/tab-staff-geometry.ts`
- `src/features/toolbox/tab-staff-geometry.test.ts`
- `src/features/toolbox/staff-tab-alignment.ts`
- `src/features/toolbox/staff-tab-alignment.test.ts`
- `src/features/toolbox/ToolboxPage.tsx`
- `src/features/toolbox/ToolboxPage.test.tsx`
- `src/i18n/messages.ts`
- `docs/superpowers/plans/2026-07-17-toolbox-geometry-compat.md`
- 三份状态 / 交接文档

验证：

- RED：5 个新增用例全部因缺少对应行为而失败。
- GREEN：定向 3 个测试文件、20 个用例通过。
- 回归：Toolbox 11 个测试文件、100 个用例通过。
- `npm run build` 通过，仅保留既有 chunk size 警告。
- 限定范围 `git diff --check` 通过，仅提示 Windows LF / CRLF 转换。

未完成事项：

- 提交、合并并推送 `codex/toolbox-geometry-compat`。
- 旧 `codex/toolbox-explicit-rhythm` 工作树和分支继续保留；完成推送后必须由用户明确确认，才能执行删除。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- 当前任务相关的最小目录

Toolbox 几何兼容最小移植已完成：短横线过滤、稀疏覆盖拒绝、6.6 TAB 弦距边界和英文单数摘要。
先确认 codex/toolbox-geometry-compat 已合并推送；旧 codex/toolbox-explicit-rhythm 工作树未经明确确认不得删除。
之后继续 Web MVP 上线 P0 的 Auth 冒烟与三角色权限验收。
不要读取真实 PDF，不运行 npm install，不重复真实导入，不恢复 Inbox 主导航，不改变一键导入或 match_existing 语义。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-20，Web MVP 上线收尾预检后）

本轮完成：

- 清理 Git 状态：新增 `.playwright-cli/` 忽略规则，确认 `dist/` 未跟踪，确认专辑设计文档没有内容差异。
- `%SystemDrive%/` 下只有 2 个误写搜狗缓存文件，已被忽略；删除被本机安全策略拒绝，磁盘目录仍保留。
- Node 20 下 Auth、Practice、Archive、Toolbox、Albums、Inbox 共 29 个测试文件、284 个用例通过；生产构建通过，仅有既有 chunk size 警告。
- Supabase 只读核对确认专辑正式列与 Albums RLS / admin-only 写策略已经在远端生效；没有执行 migration、DDL、角色探针或真实导入。
- 已确认 migration history 曾存在版本不一致：远端 `20260717073327`、本地原为 `20260717064514`，名称和 SQL 完全相同；后续已纯重命名本地文件完成对齐。
- 公开 Auth 设置显示注册开放、邮箱 provider 启用、匿名登录关闭、邮箱自动确认开启。未创建测试账号，未修改远端 Auth 配置。
- GitHub 默认分支和远程分支清理已完成；本轮开始时 `main` 对齐 `origin/main`，创建收尾提交后将暂时领先 1 个提交，是否推送待用户确认。旧 `codex/toolbox-explicit-rhythm` 成果已提交为 `abd8218`，仍仅保存在本地。

本轮修改：

- `.gitignore`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

未完成事项：

1. 由用户确认是否把本地专辑 migration 文件重命名为远端版本号；不得重复 apply SQL。
2. 由用户确认开放注册采用自动确认还是邮箱确认。
3. 确认后再执行真实 Auth 冒烟、三角色权限探针和预览部署；这些步骤会产生外部状态，需先说明账号、数据与清理范围。

下一轮提示词：

```text
继续 RockRoll Web MVP 上线 P0。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- supabase/migrations/20260717073327_add_album_cover_and_styles.sql
- src/features/auth
- 当前权限探针涉及的最小 feature / service / test 文件

上线收尾预检已通过：29 个测试文件、284 个用例及生产构建通过。
远端与本地专辑 migration 版本现均为 20260717073327，SQL 完全一致；不要重复 apply、repair 或执行远端 DDL。
Auth 当前开放注册且邮箱自动确认开启；先确认是否保持自动确认，再执行真实注册、登录、退出、找回密码和三角色权限探针。
不要运行 npm install，不重复真实导入，不恢复 Inbox 主导航，不改变一键导入或 match_existing，不开发艺人列表，不读取真实 PDF。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-20，P0 migration / RLS / 匿名页面验收后）

本轮完成：

- 本地 `20260717064514_add_album_cover_and_styles.sql` 已纯重命名为 `20260717073327_add_album_cover_and_styles.sql`，SQL 与 SHA-256 未变；未修改远端 migration history，未执行 DDL、repair 或 push。
- linked Supabase 的 8 项 anon / user / admin RLS 探针全部通过；所有临时 profile 角色变化和探针数据位于同一事务并已 rollback，独立复核无残留。
- Guest 浏览器确认 Archive 公开读取 14 个已导入榜单正常；没有扫描目录、预览或提交任何导入。
- 修复 `ArchivePage` 管理区可见性：anonymous / user 现在看不到新增集合、URL 预览、目录扫描、编辑、删除、Review plan 与 Match existing；admin 路径、一键导入和 `match_existing` 语义未变。
- `docs/PERMISSIONS.md` 已同步 URL 预览导入与目录扫描的 admin-only 边界。
- Archive 3 个测试文件、31 个用例通过；production build 通过，仅保留既有 chunk size 警告；没有运行 `npm install`。
- Auth 保持开放注册、邮箱 provider、自动确认与禁用匿名登录，远端配置未变。代码审查与页面冒烟确认当前没有找回密码入口，仍显示无效的“Anonymous test login”。

本轮修改：

- `supabase/migrations/20260717073327_add_album_cover_and_styles.sql`（由旧时间戳纯重命名）
- `src/features/archive/ArchivePage.tsx`
- `src/features/archive/ArchivePage.test.tsx`
- `docs/PERMISSIONS.md`
- 三份状态 / 交接文档

未完成事项：

1. 确认并实现 Auth 找回密码最小闭环：发送重置邮件 + 恢复链接建立 session 后设置新密码。
2. 确认是否移除“Anonymous test login”或仅在明确 demo 配置下显示。
3. 用户提供或确认可用测试邮箱及测试账号残留清理方式后，再做真实注册 / 登录 / 退出 / 找回密码冒烟；不得记录密码、token 或 cookie。
4. 补普通用户与 admin 的浏览器页面可见性冒烟，再运行 Auth / Practice / Archive / Toolbox 定向回归与生产构建。

下一轮提示词：

```text
继续 RockRoll Web MVP 上线 P0。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- src/features/auth
- src/features/archive/ArchivePage.tsx
- src/features/archive/ArchivePage.test.tsx

Migration 名称已与远端 20260717073327 对齐，没有执行远端 SQL；三角色 RLS 探针 8/8 通过且无残留；Guest Archive 可读取 14 个榜单，管理入口已经全部隐藏。
下一步先确认 Auth 找回密码完整闭环和无效匿名测试登录入口的处理，再按 TDD 实现。真实邮件冒烟前必须确认测试邮箱与账号清理方式。
不要运行 npm install，不重复真实导入，不恢复 Inbox 主导航，不改变一键导入或 match_existing，不开发艺人列表，不读取真实 PDF。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-20，Auth 找回密码闭环完成后）

本轮完成：

- Auth service 新增 `sendPasswordResetEmail` 与 `updatePassword`；Auth 状态订阅现在保留 Supabase 事件，以识别 `PASSWORD_RECOVERY`。
- Supabase 浏览器客户端启用 PKCE flow；重置邮件回跳地址为当前 origin 的 `/#auth`，兼容现有 hash 路由。
- Auth 页面新增忘记密码发送页和恢复 session 下的新密码确认表单，成功提示不暴露账号存在性；无效匿名测试登录入口已移除。
- 注册、密码登录、Magic Link、确认邮件重发、测试邮箱填充和既有退出流程保持不变；未修改 schema、migration、RLS、远端 Auth 配置或依赖。
- `docs/PERMISSIONS.md` 已明确自助密码恢复不提供管理员代改能力，也不影响资料库 admin-only 写权限。
- Auth / Supabase 客户端 3 个测试文件、43 个用例通过；production build 通过；本地 `#auth` 浏览器冒烟通过且无控制台错误。
- 没有运行 `npm install`、发送真实邮件、创建真实账号、执行真实导入、恢复 Inbox 主导航、修改一键导入或 `match_existing`。

本轮修改：

- `src/features/auth/AuthPage.tsx`
- `src/features/auth/AuthPage.test.tsx`
- `src/features/auth/auth.service.ts`
- `src/features/auth/auth.service.test.ts`
- `src/lib/supabase.ts`
- `src/lib/supabase.test.ts`
- `docs/PERMISSIONS.md`
- 三份状态 / 交接文档

未完成事项：

1. 只读确认预览与生产 `/#auth` 是否已列入 Supabase Redirect URLs；变更远端配置前需再次确认。
2. 用户提供测试邮箱并确认账号残留清理方式后，再做真实注册 / 登录 / 退出 / 找回密码冒烟。
3. 补普通用户与 admin 的浏览器页面可见性验收；不得执行真实榜单导入。
4. P0 通过后再进入预览部署。

下一轮提示词：

```text
继续 RockRoll Web MVP 上线 P0。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- src/features/auth
- 当前角色页面冒烟涉及的最小文件

Auth 找回密码最小闭环已完成：发送恢复邮件、PKCE 回链、PASSWORD_RECOVERY 设置新密码；匿名测试登录页面入口已移除。
先只读确认预览与生产 /#auth Redirect URLs，再约定测试邮箱和账号清理方式后执行真实 Auth 冒烟；远端配置变化前必须明确确认。
资料库写入、导入、匹配和批处理仍仅管理员可见、可触发；不要运行 npm install，不重复真实导入，不恢复 Inbox 主导航，不改变一键导入或 match_existing，不开发艺人列表，不读取真实 PDF。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-20，P0 真实 Auth 与角色页面验收后）

本轮完成：

- Supabase Auth 配置只读核对完成：localhost 回链已允许，预览/生产 `/#auth` 尚未配置；远端配置未修改。
- 普通账号 `1757182755@qq.com` 真实 Auth 全链路通过并已退出；账号按约定保留，无业务数据、密码、token 或 cookie 留档。
- Auth service 新增幂等 profile 初始化，新账号/会话默认建立 `role = 'user'`，冲突不更新，管理员角色不会被覆盖。
- 普通账号远端确认为非管理员；真实管理员 `15779799065@163.com` 远端确认为管理员。
- Archive 的 Guest、普通用户、管理员页面权限入口均完成浏览器验收；管理员写入/导入/匹配按钮只观察未点击，没有重复真实导入。
- 修复管理员退出后旧权限 UI 暂留：`App` 以 Auth 用户 ID 为当前页面 key，会话身份改变时重新挂载并清除旧页面状态。
- 定向回归 22 个测试文件、205 个用例通过；production build 通过，仅有既有 chunk size 警告。

本轮代码修改：

- `src/features/auth/auth.service.ts`
- `src/features/auth/auth.service.test.ts`
- `src/App.tsx`
- `src/App.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. 预览与生产 origin 尚未确定，因此 Supabase Redirect URLs 仍缺对应 `/#auth`；修改远端配置前必须确认准确地址。
2. 预览部署及其 Auth / 权限冒烟尚未执行。
3. Guest 当前仍能看到 Songs / Practice 新增表单；RLS 会拒绝未登录写入，但是否隐藏入口需单独确认。

下一轮提示词：

```text
继续 RockRoll Web MVP 上线 P0。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- src/features/auth
- 当前预览部署或 Guest 表单任务必需的最小文件

真实 Auth 与三角色页面验收已完成；普通测试账号 1757182755@qq.com 已退出并保留，管理员账号 15779799065@163.com 已只读确认。
Auth profile 幂等初始化与退出后旧权限 UI 清理已修复，定向 205 个用例和 production build 通过。
下一步先确认预览/生产准确 origin，再决定是否修改 Supabase Redirect URLs 并执行预览部署冒烟；任何远端配置变化前先说明并确认。
不要重复真实 Auth 或真实导入，不运行 npm install，不恢复 Inbox 主导航，不改变一键导入或 match_existing，不开发艺人列表，不读取真实 PDF。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-20，UI 重构分支整理后）

本轮完成：

- 确认 UI 工作位于 `E:\Code\RcokRoll-ui-tokens` 的 `ui/tokens-rebuild`，不是 `main` 上的未跟踪文档草稿。
- 保存 `main` 的 Auth/profile 与身份切换修复为 `c5207ad`。
- 保存 UI worktree 的 AlbumDetail / ArchiveDetail Button 迁移，并将 UI 分支无冲突 rebase 到 `c5207ad`。
- 第 1 期令牌重建已完成；第 2 期已有 `Panel`、`SectionHeading`、`StatCard` 和首批页面迁移。
- 清理 `main` 中与 UI 分支完全相同的未跟踪 `docs/UI_REFACTOR_PLAN.md` 副本。
- 旧 `codex/toolbox-explicit-rhythm` 与 `codex/toolbox-geometry-compat` worktree未删除、未修改。

分支状态：

- `main`：本地最新为 `c5207ad`，跟踪 `origin/main`。
- `ui/tokens-rebuild`：已基于 `c5207ad` 重放 UI 提交，尚无远端 upstream。
- UI 分支含一个待合并前审查项：`@testing-library/dom` 被增加为直接 devDependency，同时 lockfile 出现 Vite/Vitest 间接版本漂移。

验证：

- rebase 前 UI 定向测试 4 个文件、19 个用例通过。
- rebase 后 Auth + UI 组合回归 7 个测试文件、67 个用例通过。
- rebase 前后 production build 均通过，仅有既有 chunk size 警告；三份状态 / 交接文档的 `git diff --check` 通过。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll-ui-tokens 的 ui/tokens-rebuild 分支工作。
只读取：
- AGENTS.md
- docs/UI_REFACTOR_PLAN.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/styles
- src/components/ui
- 当前迁移的单个 feature 页面及测试

UI 分支已 rebase 到包含完整 Auth P0 的本地 main。
先补 Panel / SectionHeading / StatCard 最小测试，并审查 @testing-library/dom 与 lockfile 漂移；之后每次只迁移一个页面。
不要扫描整个仓库，不运行 npm install，不引入 UI 框架，不修改 Supabase、导入、Inbox 导航或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-20，UI 第 2 期首个页面切片后）

本轮完成：

- UI 分支依赖清单恢复到 `main` 基线，清除直接 `@testing-library/dom` 与 lockfile 间接版本漂移；没有安装依赖。
- 共享显示原语新增 3 个表征测试。
- Songs hero 完成重复表面 CSS 去除。
- Album Detail hero 按 TDD 迁移到 `Panel` / `SectionHeading`；新增结构测试先红后绿，业务动作未改。
- 定向测试与生产构建通过；本地 `/#songs` 在 `1280x720` 视觉冒烟通过。Album 无本地数据、浏览器无法切换实际 viewport，未声称完成对应视觉验收。
- 没有触碰 Supabase、真实 Auth、真实导入、Inbox 导航、一键导入、`match_existing` 或艺人列表。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll-ui-tokens 的 ui/tokens-rebuild 分支工作。
只读取：
- AGENTS.md
- docs/UI_REFACTOR_PLAN.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/components/ui
- src/features/archive/ArchiveDetailPage.tsx
- src/features/archive/ArchiveDetailPage.css
- src/features/archive/ArchiveDetailPage.test.tsx

UI 第 2 期首个切片已完成：原语测试、依赖漂移清理、Songs hero CSS 收口、Album Detail hero 原语迁移。
下一步按 TDD 只迁移 Archive Detail hero / panel 重复样式，不改变 Archive 权限或导入行为。
不要运行 npm install，不修改 Supabase、Auth、Inbox 导航、一键导入或 match_existing，不开发艺人列表。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-20，Archive Detail hero 迁移后）

本轮完成：

- `ui/tokens-rebuild` 已 fast-forward 合并回本地 `main`；未推送远端，外部 UI worktree 仍保留。
- Albums 集合/曲风筛选选项增加全局裸按钮兼容层 opt-out，修复紫色胶囊样式覆盖；筛选行为未变。
- Archive Detail hero 按 TDD 迁移到 `Panel` / `SectionHeading`；公开读取、管理员入口、分页和 CRUD 未变。
- Albums / Archive Detail / UI 原语定向测试、production build 与浏览器只读冒烟通过；仅保留既有 chunk size 警告。
- 没有运行 `npm install`，没有修改 Supabase、真实 Auth、真实导入、Inbox 导航、一键导入、`match_existing` 或艺人列表。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 main 分支工作。
只读取：
- AGENTS.md
- docs/UI_REFACTOR_PLAN.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/components/ui
- src/features/albums/AlbumListPage.tsx
- src/features/albums/AlbumListPage.css
- src/features/albums/AlbumListPage.test.tsx

Albums 筛选样式覆盖已修复，Archive Detail hero 已完成共享原语迁移。
下一步按 TDD 只迁移 Album List hero/summary 到 Panel/StatCard，保留两个筛选下拉与集合加载行为。
不要运行 npm install，不修改 Supabase、Auth、导入、Inbox 导航、一键导入或 match_existing，不开发艺人列表。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-20，Album List hero / summary 迁移后）

本轮完成：

- `AlbumListPage` hero 迁移到 `Panel as="header" variant="hero"`，总数摘要迁移到 `StatCard align="right"`。
- 只移除共享原语已承担的重复表面与摘要文字样式；保留 hero / summary 页面布局类和移动端响应式规则。
- 新增结构测试并完成 RED / GREEN；Albums 筛选兼容修复、集合/曲风筛选、集合加载、分页与说明展开行为未变。
- Albums + UI 原语定向回归 4 个测试文件、46 个用例通过；production build 通过，仅有既有 chunk size 警告。
- 本地 `/#albums` 在 `1280x720` 和 `390x844` 只读冒烟通过；本地数据停留在 loading，未执行写操作。
- 没有运行 `npm install`，没有修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，没有提交或推送。

本轮新增修改：

- `src/features/albums/AlbumListPage.tsx`
- `src/features/albums/AlbumListPage.css`
- `src/features/albums/AlbumListPage.test.tsx`
- 三份状态 / 交接文档

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 main 分支工作。
只读取：
- AGENTS.md
- docs/UI_REFACTOR_PLAN.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/components/ui
- 下一次准备迁移的单个 feature 页面及测试

Album List hero / summary 已完成 Panel / StatCard 迁移，Albums 筛选修复与集合加载行为保持不变。
先审查当前 main 未提交 UI 切片，再从 UI 第 2 期选择一个页面，只迁移一个 hero / panel 重复样式；先 RED 后 GREEN。
不要运行 npm install，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing，不开发艺人列表。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-20，Backstage hero 迁移后）

本轮完成：

- 从未迁移 hero 候选中排除 Archive / Inbox / Artists，选择静态 Backstage 页面作为低风险切片。
- Backstage 左侧 hero copy 迁移到 `Panel as="header" variant="hero"`，标题组合迁移到 `SectionHeading as="h1"`。
- 只删除共享原语已承担的 hero 表面样式；两栏布局、装饰圆环、amp panel、signal cards、tape / draft cards 和 mock 数据均未改。
- 新增结构测试并完成预期 RED；迁移后发现测试误用了不存在的英文标题，已按真实 i18n 文案修正，Backstage + UI 原语 2 个测试文件、8 个用例通过。
- production build 通过，仅有既有 chunk size 警告；`/#backstage` 在 `1280x720` 与 `390x844` 只读视觉冒烟通过。
- 没有运行 `npm install`，没有修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，没有提交或推送。

本轮新增修改：

- `src/features/backstage/BackstagePage.tsx`
- `src/features/backstage/BackstagePage.css`
- `src/features/backstage/BackstagePage.test.tsx`
- 三份状态 / 交接文档

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 main 分支工作。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/components/ui/StatCard.tsx
- src/components/ui/StatCard.css
- src/features/backstage/BackstagePage.tsx
- src/features/backstage/BackstagePage.css
- src/features/backstage/BackstagePage.test.tsx

Backstage hero 已完成 Panel / SectionHeading 迁移。
下一步按 TDD 只迁移 3 个 signal-card 到 StatCard，保留数据、顺序和响应式布局，不迁移 tape / draft cards。
不要运行 npm install，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Backstage signal cards 迁移后）

本轮完成：

- `BackstagePage` 的 3 个 `signal-card` 已迁移到共享 `StatCard`；`archiveSignals` 数据、文字、顺序和响应式容器保持不变。
- 删除旧 `signal-card` 的重复表面与文字 CSS，未迁移 tape / draft cards，未修改 amp panel 或业务数据流。
- 新增结构断言并完成预期 RED / GREEN；Backstage + UI 原语 2 个测试文件、8 个用例通过。
- production build 与 `git diff --check` 通过；仅保留既有 chunk size 和 Windows LF/CRLF 提示。
- `/#backstage` 在 `1280x720` 与 `390x844` 只读视觉冒烟通过：三列 / 单列布局正确，无横向溢出，控制台无 warning / error。
- 没有运行 `npm install`，没有修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，没有提交或推送。

本轮新增修改：

- `src/features/backstage/BackstagePage.tsx`
- `src/features/backstage/BackstagePage.css`
- `src/features/backstage/BackstagePage.test.tsx`
- 三份状态 / 交接文档

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 main 分支工作。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/components/ui/SectionHeading.tsx
- src/components/ui/SectionHeading.css
- src/features/backstage/BackstagePage.tsx
- src/features/backstage/BackstagePage.css
- src/features/backstage/BackstagePage.test.tsx

Backstage hero 与 3 个 signal cards 已完成共享原语迁移。
下一步按 TDD 只迁移 recent tapes / import inbox 的两组 section-heading 到既有 SectionHeading，保留 tape / draft cards、数据、顺序和响应式布局。
不要运行 npm install，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Backstage section headings 迁移与提交后）

本轮完成：

- recent tapes / import inbox 两组 `.section-heading` 已按 TDD 迁移到既有 `SectionHeading`。
- tape / draft cards、mock 数据、顺序和响应式容器未改；新增页面级布局类避免共享标题 margin 与 grid gap 重复。
- Backstage 定向测试、production build 与目标文件 `git diff --check` 通过；仅有既有 chunk size 和 Windows LF/CRLF 提示。
- 当前工作区已从本地 `main` 切换到 `codex/ui-phase-2-slices`，避免直接污染主分支；`ui/tokens-rebuild` 仍在独立干净 worktree 中。
- UI 第 2 期累积改动按 Archive、Albums、Backstage、文档四个逻辑边界提交；未推送远端。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

修改文件：

- `src/styles/global.css`
- `src/features/archive/ArchiveDetailPage.tsx`
- `src/features/archive/ArchiveDetailPage.css`
- `src/features/archive/ArchiveDetailPage.test.tsx`
- `src/features/albums/AlbumListPage.tsx`
- `src/features/albums/AlbumListPage.css`
- `src/features/albums/AlbumListPage.test.tsx`
- `src/features/backstage/BackstagePage.tsx`
- `src/features/backstage/BackstagePage.css`
- `src/features/backstage/BackstagePage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. 当前分支尚未推送或合并；后续操作需由用户明确选择。
2. UI 第 2 期仍应每次只迁移一个页面，不开始 EntityCard 或范围外业务改造。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 下一次准备迁移的单个 feature 页面、测试和对应共享 UI 原语

UI 第 2 期的 Archive Detail、Album List 与 Backstage 共享原语切片已按逻辑提交；当前分支尚未推送或合并。
先核对分支状态，再从计划中选择一个未迁移页面，只迁移一个重复 hero / panel / heading 样式；先 RED 后 GREEN。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Song Detail hero 迁移后）

本轮完成：

- 当前分支确认是 `codex/ui-phase-2-slices`，工作开始前干净；该分支相对本地 `main` 领先 4 个既有 UI 提交、无落后提交。
- `SongDetailPage` hero 按 TDD 迁移到既有 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`。
- 状态标签、编辑 / 删除动作、加载 / 错误状态、编辑表单、数据流与移动端布局均未改；未迁移按钮体系，未新增 `EntityCard`。
- 结构测试完成预期 RED / GREEN；Songs + UI 原语 4 个测试文件、31 个用例通过，production build 通过，仅保留既有 chunk size 警告。
- 本地 `/#songs` 打开正常且控制台无 warning / error；Guest 环境无歌曲数据，未进入真实 Song Detail，因此详情页桌面 / 窄屏视觉验收仍待有数据环境补做。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送。

本轮修改：

- `src/features/songs/SongDetailPage.tsx`
- `src/features/songs/SongDetailPage.css`
- `src/features/songs/SongDetailPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. 当前 Song Detail 切片尚未提交、推送或合并。
2. 有可读取歌曲详情数据的环境时，可补桌面 / 窄屏只读视觉验收；不得为此创建或修改真实数据。
3. UI 第 2 期继续保持一次一个页面，不新增 `EntityCard` 或扩大业务范围。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- src/features/songs/SongDetailPage.tsx
- src/features/songs/SongDetailPage.css
- src/features/songs/SongDetailPage.test.tsx
- 下一次准备迁移的单个 feature 页面、测试和对应共享 UI 原语

Song Detail hero 已完成 Panel / SectionHeading 迁移，当前切片尚未提交；定向 31 个用例与 production build 通过，本地无详情数据所以未声称完成视觉验收。
先核对本次未提交切片，再从计划中选择一个未迁移页面，只迁移一个重复 hero / panel / heading 样式；先 RED 后 GREEN。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Practice History hero 迁移后）

本轮完成：

- 当前分支确认是 `codex/ui-phase-2-slices`；开始时只有 Song Detail 三个源码文件和三份状态文档未提交，与上轮交接一致。
- 保留并复核 Song Detail hero 的 `Panel` / `SectionHeading` 迁移，没有改写或提交该切片。
- `PracticeHistoryPage` hero 按 TDD 迁移到既有 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`。
- 练习 session 加载、登录态、表单、统计、筛选、排序、编辑、删除和响应式列表均未改；未新增 `EntityCard`。
- 结构测试完成预期 RED / GREEN；Songs、Practice History 与 UI 原语共 5 个测试文件、42 个用例通过，production build 通过，仅保留既有 chunk size 警告。
- 本地 `/#practice` 在 `1280x720` 与 `390x844` 只读视觉冒烟通过，无横向溢出；控制台仅有既有 `/favicon.ico` 404。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送。

本轮新增修改：

- `src/features/practice/PracticeHistoryPage.tsx`
- `src/features/practice/PracticeHistoryPage.css`
- `src/features/practice/PracticeHistoryPage.test.tsx`
- 三份状态 / 交接文档

仍未提交的上轮修改：

- `src/features/songs/SongDetailPage.tsx`
- `src/features/songs/SongDetailPage.css`
- `src/features/songs/SongDetailPage.test.tsx`

未完成事项：

1. Song Detail 与 Practice History 两个切片均尚未提交、推送或合并。
2. Song Detail 在有可读取详情数据的环境时仍可补只读视觉验收；不得为此创建或修改真实数据。
3. UI 第 2 期继续保持一次一个页面，不新增 `EntityCard` 或扩大业务范围。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- src/features/songs/SongDetailPage.tsx
- src/features/songs/SongDetailPage.css
- src/features/songs/SongDetailPage.test.tsx
- src/features/practice/PracticeHistoryPage.tsx
- src/features/practice/PracticeHistoryPage.css
- src/features/practice/PracticeHistoryPage.test.tsx
- 下一 UI 切片涉及的单个页面、测试和对应共享 UI 原语

Song Detail 与 Practice History hero 已完成 Panel / SectionHeading 迁移，但尚未提交；聚焦 42 个用例与 production build 通过。
先核对分支和未提交改动，再继续下一个单页面 UI 切片；只迁移一个重复 hero / panel / heading 样式，先 RED 后 GREEN。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Toolbox hero 迁移后）

本轮完成：

- 当前分支确认是 `codex/ui-phase-2-slices`；开始时未提交内容仅为 Song Detail、Practice History 与三份状态文档，与上轮交接一致。
- 保留并复核前两张未提交切片，没有改写或提交它们。
- `ToolboxPage` hero 按 TDD 迁移到既有 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`。
- PDF 选择、本地分析、MusicXML 下载、节奏识别状态、错误重试、工具面板和响应式布局均未改；未新增 `EntityCard`。
- 结构测试完成预期 RED / GREEN；Songs、Practice History、Toolbox 与 UI 原语共 4 个测试文件、31 个用例通过，production build 通过，仅保留既有 chunk size 警告。
- 本地 `/#toolbox` 在 `1280x720` 与 `390x844` 只读视觉冒烟通过，无横向溢出，控制台无 warning / error；未选择或上传文件。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送。

本轮新增修改：

- `src/features/toolbox/ToolboxPage.tsx`
- `src/features/toolbox/ToolboxPage.css`
- `src/features/toolbox/ToolboxPage.test.tsx`
- 三份状态 / 交接文档

仍未提交的上轮修改：

- `src/features/songs/SongDetailPage.tsx`
- `src/features/songs/SongDetailPage.css`
- `src/features/songs/SongDetailPage.test.tsx`
- `src/features/practice/PracticeHistoryPage.tsx`
- `src/features/practice/PracticeHistoryPage.css`
- `src/features/practice/PracticeHistoryPage.test.tsx`

未完成事项：

1. Song Detail、Practice History 与 Toolbox 三个切片均尚未提交、推送或合并。
2. Song Detail 在有可读取详情数据的环境时仍可补只读视觉验收；不得为此创建或修改真实数据。
3. UI 第 2 期继续保持一次一个页面，不新增 `EntityCard` 或扩大业务范围。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- src/features/songs/SongDetailPage.tsx
- src/features/songs/SongDetailPage.css
- src/features/songs/SongDetailPage.test.tsx
- src/features/practice/PracticeHistoryPage.tsx
- src/features/practice/PracticeHistoryPage.css
- src/features/practice/PracticeHistoryPage.test.tsx
- src/features/toolbox/ToolboxPage.tsx
- src/features/toolbox/ToolboxPage.css
- src/features/toolbox/ToolboxPage.test.tsx
- 下一 UI 切片涉及的单个页面、测试和对应共享 UI 原语

Song Detail、Practice History 与 Toolbox hero 已完成 Panel / SectionHeading 迁移，但尚未提交；定向 31 个用例与 production build 通过。
先核对分支和未提交改动，再继续下一个单页面 UI 切片；只迁移一个重复 hero / panel / heading 样式，先 RED 后 GREEN。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Library hero 迁移后）

本轮完成：

- 当前分支确认是 `codex/ui-phase-2-slices`；保留并复核 Song Detail、Practice History 与 Toolbox 三个未提交切片。
- `LibraryPage` hero 按 TDD 迁移到既有 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`。
- 三项统计、媒体 CRUD、加载 / 错误状态、表单、表格和响应式工作区均未改；未迁移统计卡，未新增 `EntityCard`。
- 结构测试完成预期 RED / GREEN；四个页面与 UI 原语共 5 个测试文件、39 个用例通过。
- production build 与目标文件 `git diff --check` 通过；仅保留既有 chunk size 与 Windows LF/CRLF 提示。
- 本地 `/#library` 在 `1280x720` 与 `390x844` 只读视觉冒烟通过，无横向溢出；控制台仅有既有 `/favicon.ico` 404。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`，未提交或推送。

本轮新增修改：

- `src/features/library/LibraryPage.tsx`
- `src/features/library/LibraryPage.css`
- `src/features/library/LibraryPage.test.tsx`
- 三份状态 / 交接文档

仍未提交的上轮修改：

- `src/features/songs/SongDetailPage.tsx`
- `src/features/songs/SongDetailPage.css`
- `src/features/songs/SongDetailPage.test.tsx`
- `src/features/practice/PracticeHistoryPage.tsx`
- `src/features/practice/PracticeHistoryPage.css`
- `src/features/practice/PracticeHistoryPage.test.tsx`
- `src/features/toolbox/ToolboxPage.tsx`
- `src/features/toolbox/ToolboxPage.css`
- `src/features/toolbox/ToolboxPage.test.tsx`

未完成事项：

1. Song Detail、Practice History、Toolbox 与 Library 四个切片均尚未提交、推送或合并。
2. 下一步只迁移 Library 三个统计卡到既有 `StatCard`，不扩大到表单、表格或业务数据流。
3. UI 第 2 期继续保持一次一个小切片，不新增 `EntityCard`。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/components/ui/StatCard.tsx
- src/components/ui/StatCard.css
- src/features/library/LibraryPage.tsx
- src/features/library/LibraryPage.css
- src/features/library/LibraryPage.test.tsx

Library hero 已完成 Panel / SectionHeading 迁移；四个未提交页面与 UI 原语共 39 个用例及 production build 通过。
先核对分支和未提交改动，再按 TDD 只把 Library 的 3 个统计卡迁移到既有 StatCard，保留数据、文字、顺序和响应式布局。
不要扫描整个仓库，不运行 npm install，不迁移表单 / 表格，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Artist Detail hero 迁移后）

本轮完成：

- 当前分支确认是 `codex/ui-phase-2-slices`；保留已有未提交 UI 切片，没有提交、推送或合并。
- `ArtistDetailPage` hero 按 TDD 迁移到既有 `Panel as="header" variant="hero"` 与 `SectionHeading as="h1"`。
- 编辑 / 删除按钮、编辑表单、数据加载、保存、删除确认和返回艺人列表路由行为均未改；未迁移按钮体系，未新增 `EntityCard`。
- 结构测试完成预期 RED / GREEN；Artist Detail 目标测试 6 个用例通过，production build 通过，仅保留既有 chunk size 警告。
- 目标文件 `git diff --check` 通过，仅提示 Windows LF/CRLF 转换。
- 当前没有可直接访问 Artist Detail 的已知路由 / 数据条件，未伪造数据做视觉验收。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

本轮新增修改：

- `src/features/artists/ArtistDetailPage.tsx`
- `src/features/artists/ArtistDetailPage.css`
- `src/features/artists/ArtistDetailPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. 当前全部 UI 第 2 期切片仍未提交、推送或合并。
2. 下一步只迁移 Artist Detail 的三个只读信息面板，不扩大到统计网格、编辑表单或按钮体系。
3. UI 第 2 期继续保持一次一个小切片，不新增 `EntityCard`。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/components/ui/Panel.tsx
- src/components/ui/Panel.css
- src/features/artists/ArtistDetailPage.tsx
- src/features/artists/ArtistDetailPage.css
- src/features/artists/ArtistDetailPage.test.tsx

Artist Detail hero 已完成 Panel / SectionHeading 迁移；目标 6 个用例、production build 与差异检查通过，当前切片尚未提交。
先核对分支和未提交改动，再按 TDD 只把 Artist Detail 的三个只读信息面板迁移到既有 Panel variant="card"，保留标题、正文、顺序和响应式布局。
不要扫描整个仓库，不运行 npm install，不迁移统计网格、编辑表单或按钮体系，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Artist Detail 只读信息面板迁移后）

本轮完成：

- 当前分支确认是 `codex/ui-phase-2-slices`；保留已有未提交 UI 切片，没有提交、推送或合并。
- `ArtistDetailPage` 的 Timeline、Notes、Related 三个只读信息面板按 TDD 迁移到既有 `Panel as="section" variant="card"`。
- 标题、正文、顺序和 `.artist-detail-panels` 的桌面三列 / 窄屏单列布局保持不变；统计网格、编辑表单和按钮体系未修改。
- 结构测试完成预期 RED / GREEN；Artist Detail 目标测试 6 个用例通过，production build 通过，仅保留既有 chunk size 警告。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

本轮新增修改：

- `src/features/artists/ArtistDetailPage.tsx`
- `src/features/artists/ArtistDetailPage.css`
- `src/features/artists/ArtistDetailPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. 当前全部 UI 第 2 期切片仍未提交、推送或合并。
2. 下一轮开始前应先确认新的单页面小切片，不继续扩大 Artist Detail 范围。
3. UI 第 2 期继续保持一次一个小切片，不新增 `EntityCard`。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 下一单页面切片涉及的组件、样式、测试和对应共享 UI 原语

Artist Detail hero 与三个只读信息面板已完成共享原语迁移；目标 6 个用例和 production build 通过，当前 UI 切片仍未提交。
先核对分支和未提交改动，再从 UI 计划中选择一个新的单页面小切片，先 RED 后 GREEN，一次只迁移一种重复样式。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Album Detail 只读信息面板迁移后）

本轮完成：

- 当前分支确认是 `codex/ui-phase-2-slices`；保留已有未提交 UI 切片，没有提交、推送或合并。
- 从 UI 计划中选择 `AlbumDetailPage`，仅将 Archive notes / Related 两个只读面板迁移到既有 `Panel as="section" variant="card"`。
- 标题、正文、顺序及 `.album-detail-panels` 的桌面两列 / 窄屏单列布局保持不变；统计网格、编辑表单、按钮和权限判断未修改。
- 结构测试完成预期 RED / GREEN；Album Detail 与共享 UI 共 2 个测试文件、11 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；未运行完整测试、浏览器视觉验收或 `npm install`。
- 未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

本轮新增修改：

- `src/features/albums/AlbumDetailPage.tsx`
- `src/features/albums/AlbumDetailPage.css`
- `src/features/albums/AlbumDetailPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. 当前全部 UI 第 2 期切片仍未提交、推送或合并。
2. 下一轮开始前应选择另一个新的单页面小切片，不继续扩大 Album Detail 范围。
3. UI 第 2 期继续保持一次一个小切片，不新增 `EntityCard`。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 下一单页面切片涉及的组件、样式、测试和对应共享 UI 原语

Album Detail 的两个只读信息面板已完成 Panel card 迁移；Album Detail 与共享 UI 共 11 个用例和 production build 通过，当前 UI 切片仍未提交。
先核对分支和未提交改动，再从 UI 计划中选择一个新的单页面小切片，先 RED 后 GREEN，一次只迁移一种重复样式。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Practice History 统计区域 Panel 迁移后）

本轮完成：

- 当前分支确认是 `codex/ui-phase-2-slices`；保留已有未提交 UI 切片，没有提交、推送或合并。
- 选择 `PracticeHistoryPage` 的 Practice Statistics 外层区域，将其迁移到既有 `Panel as="section" variant="card"`。
- 五项统计数据、`dl/dt/dd` 语义、顺序及五列 / 单列响应式布局保持不变；统计项卡片、登录态、表单、筛选、排序和 CRUD 未修改。
- `Panel` 仅补充标准 `aria-labelledby` 属性类型，保留统计区域现有的可访问标题关联。
- 结构测试完成预期 RED / GREEN；Practice History 与共享 UI 共 2 个测试文件、18 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；未运行完整测试、浏览器视觉验收或 `npm install`。
- 未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

本轮新增修改：

- `src/components/ui/Panel.tsx`
- `src/features/practice/PracticeHistoryPage.tsx`
- `src/features/practice/PracticeHistoryPage.css`
- `src/features/practice/PracticeHistoryPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. 当前全部 UI 第 2 期切片仍未提交、推送或合并。
2. 下一轮开始前应选择另一个新的单页面小切片，不继续扩大 Practice History 范围。
3. UI 第 2 期继续保持一次一个小切片，不新增 `EntityCard`。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 下一单页面切片涉及的组件、样式、测试和对应共享 UI 原语

Practice History 的统计区域外层已完成 Panel card 迁移；Practice History 与共享 UI 共 18 个用例和 production build 通过，当前 UI 切片仍未提交。
先核对分支和未提交改动，再从 UI 计划中选择一个新的单页面小切片，先 RED 后 GREEN，一次只迁移一种重复样式。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Toolbox workbench 双面板迁移后）

本轮完成：

- 当前分支确认是 `codex/ui-phase-2-slices`；保留已有未提交 UI 切片，没有提交、推送或合并。
- 选择 `ToolboxPage` 的 workbench 输入 / 输出双面板，将其迁移到既有 `Panel variant="card"`。
- 输入区继续使用 `section`，输出区继续使用 `aside`；各自背景、响应式内边距及桌面两列 / 窄屏单列布局保持不变。
- 文件选择、本地分析、MusicXML 下载、错误状态和节奏识别均未修改。
- 结构测试完成预期 RED / GREEN；Toolbox 与共享 UI 共 2 个测试文件、13 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；`/#toolbox` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，无横向溢出，控制台仅有既有 `/favicon.ico` 404。
- 未选择或上传文件，未运行完整测试或 `npm install`；未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

本轮新增修改：

- `src/features/toolbox/ToolboxPage.tsx`
- `src/features/toolbox/ToolboxPage.css`
- `src/features/toolbox/ToolboxPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. 当前全部 UI 第 2 期切片仍未提交、推送或合并。
2. 下一轮开始前应选择另一个新的单页面小切片，不继续扩大 Toolbox 范围。
3. UI 第 2 期继续保持一次一个小切片，不新增 `EntityCard`。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 下一单页面切片涉及的组件、样式、测试和对应共享 UI 原语

Toolbox workbench 双面板已完成 Panel card 迁移；Toolbox 与共享 UI 共 13 个用例、production build 和桌面 / 窄屏视觉冒烟通过，当前 UI 切片仍未提交。
先核对分支和未提交改动，再从 UI 计划中选择一个新的单页面小切片，先 RED 后 GREEN，一次只迁移一种重复样式。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Song Detail Notes / Related 双面板迁移后）

本轮完成：

- 当前分支确认是 `codex/ui-phase-2-slices`；保留已有未提交 UI 切片，没有提交、推送或合并。
- 选择 `SongDetailPage` 的 Notes / Related 两个只读内容块，将其迁移到既有 `Panel variant="card"`。
- Notes 继续使用 `div`，Related 继续使用带可访问名称的 `aside`；标题、正文、顺序及桌面两列 / 窄屏单列布局保持不变。
- 三项元数据、状态标签、加载 / 错误状态、编辑表单和歌曲 CRUD 均未修改。
- 结构测试完成预期 RED / GREEN；Song Detail 与共享 UI 共 2 个测试文件、14 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；本地没有可访问的歌曲详情数据，未伪造视觉验收。
- 未运行完整测试或 `npm install`；未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

本轮新增修改：

- `src/features/songs/SongDetailPage.tsx`
- `src/features/songs/SongDetailPage.css`
- `src/features/songs/SongDetailPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. 当前全部 UI 第 2 期切片仍未提交、推送或合并。
2. 下一轮开始前应选择另一个新的单页面小切片，不继续扩大 Song Detail 范围。
3. UI 第 2 期继续保持一次一个小切片，不新增 `EntityCard`。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 下一单页面切片涉及的组件、样式、测试和对应共享 UI 原语

Song Detail 的 Notes / Related 双面板已完成 Panel card 迁移；Song Detail 与共享 UI 共 14 个用例和 production build 通过，当前 UI 切片仍未提交。
先核对分支和未提交改动，再从 UI 计划中选择一个新的单页面小切片，先 RED 后 GREEN，一次只迁移一种重复样式。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Backstage amp Panel 迁移后）

本轮完成：

- 上一批 UI 第 2 期切片已提交为 `6dc1720 refactor: migrate ui phase 2 page slices` 并推送到 `origin/codex/ui-phase-2-slices`；本轮从干净分支继续。
- 选择 `BackstagePage` 的 amp article，将其迁移到既有 `Panel variant="card"`。
- practice focus 数据、`dl/dt/dd` 语义、内容顺序及可访问名称保持不变；强边框颜色、横向设备纹理、舞台阴影和 meter 均保留。
- 结构测试完成预期 RED / GREEN；Backstage 与共享 UI 共 2 个测试文件、8 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；`/#backstage` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，无横向溢出，控制台仅有既有 `/favicon.ico` 404。
- 未运行完整测试或 `npm install`；未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

本轮新增修改：

- `src/features/backstage/BackstagePage.tsx`
- `src/features/backstage/BackstagePage.css`
- `src/features/backstage/BackstagePage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. 本轮 Backstage amp 小切片尚未提交、推送或合并。
2. 下一轮开始前应选择另一个新的单页面小切片，不继续扩大 Backstage 范围。
3. UI 第 2 期继续保持一次一个小切片，不新增 `EntityCard`。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-slices 分支工作。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 下一单页面切片涉及的组件、样式、测试和对应共享 UI 原语

上一批 UI 切片已提交并推送为 6dc1720；Backstage amp article 已完成 Panel card 迁移，Backstage 与共享 UI 共 8 个用例、production build 和桌面 / 窄屏视觉冒烟通过，本轮切片尚未提交。
先核对分支和未提交改动，再从 UI 计划中选择一个新的单页面小切片，先 RED 后 GREEN，一次只迁移一种重复样式。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 match_existing。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 集中收口执行记录（2026-07-31，UI Phase 2 现有原语安全迁移）

本轮完成：

- 用户要求“一次迭代完所有后再进行交接”，因此本轮在第十八张切片后继续完成全部剩余安全机械迁移，再统一交接。
- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`；累计三十一张 UI 切片均尚未提交或推送。
- 集中完成 7 个实际挂载页面、十三类既有原语迁移：
  - Song List：hero 标题。
  - Archive：hero 标题、集合计数 StatCard、集合索引标题。
  - Practice：登录提示 / 编辑入口 Panel 与标题。
  - Song Detail：编辑标题、Notes / Related 面板标题。
  - Album Detail：编辑标题、Notes / Related 面板标题。
  - Artist Detail：三个只读信息面板标题。
  - Library：资产表单标题、资产列表标题。
- 新增结构断言后的 RED 为 7 个测试文件中 9 个目标失败、47 个原有用例通过；GREEN 后 7 个测试文件、56 个用例通过。
- 累计定向回归为 15 个测试文件、123 个用例通过；最终 production build 通过，仅保留既有 chunk size 警告；目标差异检查无错误。
- 源码收口审计确认剩余原生 `h2` 均属于明确排除的业务实体标题、Archive 管理员 CRUD 表单或 Auth 条件流程。
- 真实 `#songs`、`#archive`、`#practice`、`#library` 在 1280×800 与 390×844 下无横向溢出，控制台无 warning / error。
- Song / Album / Artist Detail 在 Guest 环境没有可用真实数据，仅由定向测试覆盖；未新增临时路由或假数据。
- 未运行 `npm install`，未新增 `EntityCard`，未修改业务数据、路由、Supabase、Auth、导入、权限或 RLS。

本轮集中新增修改：

- `src/features/songs/SongListPage.tsx`
- `src/features/songs/SongListPage.css`
- `src/features/songs/SongListPage.test.tsx`
- `src/features/archive/ArchivePage.tsx`
- `src/features/archive/ArchivePage.css`
- `src/features/archive/ArchivePage.test.tsx`
- `src/features/practice/PracticeHistoryPage.tsx`
- `src/features/practice/PracticeHistoryPage.css`
- `src/features/practice/PracticeHistoryPage.test.tsx`
- `src/features/songs/SongDetailPage.tsx`
- `src/features/songs/SongDetailPage.css`
- `src/features/songs/SongDetailPage.test.tsx`
- `src/features/albums/AlbumDetailPage.tsx`
- `src/features/albums/AlbumDetailPage.css`
- `src/features/albums/AlbumDetailPage.test.tsx`
- `src/features/artists/ArtistDetailPage.tsx`
- `src/features/artists/ArtistDetailPage.css`
- `src/features/artists/ArtistDetailPage.test.tsx`
- `src/features/library/LibraryPage.tsx`
- `src/features/library/LibraryPage.css`
- `src/features/library/LibraryPage.test.tsx`
- 三份状态 / 交接文档

验证命令与结果：

```powershell
$env:Path = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:Path
npm test -- --run src/features/songs/SongListPage.test.tsx src/features/archive/ArchivePage.test.tsx src/features/practice/PracticeHistoryPage.test.tsx src/features/songs/SongDetailPage.test.tsx src/features/albums/AlbumDetailPage.test.tsx src/features/artists/ArtistDetailPage.test.tsx src/features/library/LibraryPage.test.tsx
npm test -- --run src/components/ui/ui.test.tsx src/App.test.tsx src/features/songs/SongListPage.test.tsx src/features/toolbox/ToolboxPage.test.tsx src/features/albums/AlbumListPage.test.tsx src/features/practice/PracticeHistoryPage.test.tsx src/features/backstage/BackstagePage.test.tsx src/features/albums/AlbumDetailPage.test.tsx src/features/library/LibraryPage.test.tsx src/features/songs/SongDetailPage.test.tsx src/features/auth/AuthPage.test.tsx src/features/artists/ArtistDetailPage.test.tsx src/features/artists/ArtistListPage.test.tsx src/features/archive/ArchivePage.test.tsx src/features/archive/ArchiveDetailPage.test.tsx
npm run build
git diff --check -- src/features/songs/SongListPage.tsx src/features/songs/SongListPage.css src/features/songs/SongListPage.test.tsx src/features/archive/ArchivePage.tsx src/features/archive/ArchivePage.css src/features/archive/ArchivePage.test.tsx src/features/practice/PracticeHistoryPage.tsx src/features/practice/PracticeHistoryPage.css src/features/practice/PracticeHistoryPage.test.tsx src/features/songs/SongDetailPage.tsx src/features/songs/SongDetailPage.css src/features/songs/SongDetailPage.test.tsx src/features/albums/AlbumDetailPage.tsx src/features/albums/AlbumDetailPage.css src/features/albums/AlbumDetailPage.test.tsx src/features/artists/ArtistDetailPage.tsx src/features/artists/ArtistDetailPage.css src/features/artists/ArtistDetailPage.test.tsx src/features/library/LibraryPage.tsx src/features/library/LibraryPage.css src/features/library/LibraryPage.test.tsx
```

结果：RED 阶段 9 个目标断言失败且原有 47 个用例通过；GREEN 后 7 个页面测试文件、56 个用例通过；累计 15 个定向测试文件、123 个用例通过；最终 production build 通过；目标差异检查无错误。

风险与未完成事项：

1. 当前三十一张 UI 切片仍全部未提交、未推送，统一提交前必须审查工作区范围。
2. Song / Album / Artist Detail 的目标标题没有真实 Guest 数据可做浏览器视觉验收；测试覆盖已通过，但不伪造视觉结论。
3. 现有 `Panel / SectionHeading / StatCard` 的安全机械迁移已收口；Auth、管理员 CRUD、业务实体卡片与新原语不在本轮范围。
4. 当前主线仍是 Archive / Import；如不先同步 UI 分支，下一轮应返回该主线。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- 当前分支状态
- 本轮修改的 7 个页面目录

当前分支是 codex/ui-phase-2-panels，已有三十一张未提交 UI 切片。
现有 Panel / SectionHeading / StatCard 的安全机械迁移已经集中收口。
累计 15 个定向测试文件、123 个用例和 production build 通过。
请先统一审查 git status 与本轮范围，并与我确认是否提交、推送当前分支；不要自行提交或推送。
如暂不进行 Git 同步，则返回 Archive / Import 主线。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，UI 第 2 期分支本地合并后）

本轮完成：

- Backstage amp 小切片已提交为 `82abfd0 refactor: migrate backstage amp panel`，并推送到 `origin/codex/ui-phase-2-slices`。
- 本地 `main` 相对 `origin/main` 没有落后提交，已 fast-forward 合并 `codex/ui-phase-2-slices`，合并点为 `82abfd0`，无冲突。
- 合并后的全量测试为 45 个测试文件、391 个用例全部通过；production build 通过，仅保留既有 chunk size 警告。
- 本地 `main` 尚未推送 `origin/main`；远端功能分支保留，本轮未创建 PR。
- 未运行 `npm install`，未修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

本轮合并后新增修改：

- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

未完成事项：

1. 本地 `main` 包含既有未推送提交与本次 UI 合并，推送主分支前必须复核全部领先提交范围并取得用户确认。
2. 远端 `origin/codex/ui-phase-2-slices` 尚未删除。
3. 如继续开发，应从最新 `main` 创建新的 `codex/` 功能分支，不直接在 `main` 累积改动。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前任务相关目录

UI 第 2 期切片已通过 82abfd0 推送到 origin/codex/ui-phase-2-slices，并 fast-forward 合并到本地 main；合并后全量 391 个用例和 production build 通过。main 尚未推送 origin/main。
继续开发前，从最新 main 创建新的 codex/ 功能分支；不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改受限业务范围。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Song List 列表外壳 Panel 迁移后）

本轮完成：

- 从最新本地 `main` 创建新分支 `codex/ui-phase-2-panels`，主分支仍未推送 `origin/main`。
- `SongListPage` 的 `song-board` 外层列表已迁移到既有 `Panel variant="card"`，保留 `role="list"`、可访问名称、表头、歌曲顺序和单曲卡片。
- `Panel` 补充标准 `AriaRole` 类型；列表外壳删除共享原语已承担的边框、背景、圆角和内边距重复 CSS。
- 结构测试完成预期 RED / GREEN；Song List 与共享 UI 共 13 个用例通过，production build 通过，仅保留既有 chunk size 警告。
- `/#songs` 在 `1280x720` 与 `390x844` 无横向溢出；Guest 数据为空，未伪造列表面板视觉验收。控制台仅有既有 favicon 404。
- 未运行 `npm install`，未新增 `EntityCard`，未修改歌曲业务逻辑或受限业务范围；本轮切片尚未提交或推送。

本轮修改：

- `src/components/ui/Panel.tsx`
- `src/features/songs/SongListPage.tsx`
- `src/features/songs/SongListPage.css`
- `src/features/songs/SongListPage.test.tsx`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

未完成事项：

1. 当前 `codex/ui-phase-2-panels` 上的 Song List 小切片尚未提交或推送。
2. 本地 `main` 仍领先 `origin/main`；除非用户明确要求并复核领先范围，不推送主分支。
3. 下一轮应选择另一个单页面小切片，不继续扩大 Song List 范围。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-panels 分支工作。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 下一单页面切片涉及的组件、样式、测试和对应共享 UI 原语

Song List 列表外壳已完成 Panel card 迁移；目标 13 个用例和 production build 通过，当前切片尚未提交或推送。
先核对分支和未提交改动，再选择另一个单页面小切片，先 RED 后 GREEN，一次只迁移一种重复样式。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改受限业务范围。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Toolbox 输出标题 SectionHeading 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，保留上一张 Song List 未提交切片。
- `ToolboxPage` 输出面板的 `MUSICXML / GP` 与 `MusicXML for Guitar Pro` 已迁移到既有 `SectionHeading as="h2"`。
- 标题文字、层级、顺序和响应式输出面板布局保持不变；输入面板、文件分析、下载、错误状态与动态 Rhythm 区域未修改。
- 结构测试完成预期 RED / GREEN；Toolbox 与共享 UI 共 13 个用例通过，production build 通过，仅保留既有 chunk size 警告。
- `/#toolbox` 在 `1280x720` 与 `390x844` 完成视觉冒烟，共享输出标题无截断或横向溢出；控制台仅有既有 favicon 404。
- 未运行 `npm install`，未新增 `EntityCard`，未修改受限业务范围；当前累计两张切片均尚未提交或推送。

本轮新增修改：

- `src/features/toolbox/ToolboxPage.tsx`
- `src/features/toolbox/ToolboxPage.css`
- `src/features/toolbox/ToolboxPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计 Song List 与 Toolbox 两张未提交切片。
2. 本地 `main` 仍领先 `origin/main`；除非用户明确要求并复核领先范围，不推送主分支。
3. 下一轮应选择另一个页面的小切片，不继续扩大 Toolbox 范围。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-panels 分支工作。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 下一单页面切片涉及的组件、样式、测试和对应共享 UI 原语

当前分支累计两张未提交切片：Song List 列表外壳 Panel 迁移、Toolbox 输出标题 SectionHeading 迁移。Toolbox 与共享 UI 共 13 个用例、production build 和桌面 / 窄屏视觉冒烟通过。
先核对分支和未提交改动，再选择另一个页面的小切片，先 RED 后 GREEN，一次只迁移一种重复样式。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改受限业务范围。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Album List hero 标题 SectionHeading 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，保留 Song List 与 Toolbox 两张未提交切片。
- `AlbumListPage` hero 的 `Album library` 与 `Albums` 已迁移到既有 `SectionHeading as="h1"`。
- 标题文字、层级、字号、间距和桌面 / 窄屏 hero 布局保持不变；集合加载、搜索、曲风筛选、分页与权限行为未修改。
- 结构测试完成预期 RED / GREEN；累计页面与共享 UI 共 4 个测试文件、36 个用例通过。
- production build 与目标文件差异检查通过；仅保留既有 chunk size 与 Windows LF/CRLF 提示。
- `/#albums` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，标题和统计卡无截断或横向溢出，控制台无 warning / error。
- 测试与构建使用当前已有 Node.js `v20.20.2` / npm `10.8.2` 环境；未切换运行时、未运行 `npm install`。
- 未新增 `EntityCard`，未修改受限业务范围；当前累计三张切片均尚未提交或推送。

本轮新增修改：

- `src/features/albums/AlbumListPage.tsx`
- `src/features/albums/AlbumListPage.css`
- `src/features/albums/AlbumListPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计 Song List、Toolbox 与 Album List 三张未提交切片。
2. 本地 `main` 仍领先 `origin/main`；除非用户明确要求并复核领先范围，不推送主分支。
3. 下一轮应选择另一个页面的小切片，不继续扩大 Album List 范围。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-panels 分支工作。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 下一单页面切片涉及的组件、样式、测试和对应共享 UI 原语

当前分支累计三张未提交切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading。累计页面与共享 UI 共 4 个测试文件、36 个用例、production build 和 Album List 桌面 / 窄屏视觉冒烟通过。
先核对分支和未提交改动，再选择另一个页面的小切片，先 RED 后 GREEN，一次只迁移一种重复样式。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改受限业务范围。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-22，Practice History 筛选标题 SectionHeading 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，保留 Song List、Toolbox 与 Album List 三张未提交切片。
- `PracticeHistoryPage` 筛选区标题已迁移到既有 `SectionHeading as="h2"`，并通过可选 `headingId` 保留 `aria-labelledby` 关联。
- 标题文字、层级、筛选区布局、筛选行为、练习数据和 CRUD 均未改变。
- 结构测试完成预期 RED / GREEN；Practice History 与共享 UI 共 2 个测试文件、18 个用例通过，累计五个定向测试文件、47 个用例、production build 与目标差异检查通过。
- 本地 `/#practice` Guest 数据为空，目标筛选区不渲染；页面控制台无 warning / error，但未伪造桌面 / 窄屏目标视觉验收。
- 未运行 `npm install`，未新增 `EntityCard`，未修改受限业务范围；当前累计四张切片均尚未提交或推送。

本轮新增修改：

- `src/components/ui/SectionHeading.tsx`
- `src/components/ui/ui.test.tsx`
- `src/features/practice/PracticeHistoryPage.tsx`
- `src/features/practice/PracticeHistoryPage.css`
- `src/features/practice/PracticeHistoryPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计四张未提交 UI 切片。
2. 未经用户要求不要提交、推送或合并。
3. 下一轮应选择另一个页面的小切片，不继续扩大 Practice History 范围。

下一轮提示词：

```text
继续 RockRoll UI 重构。
请在 E:\Code\RcokRoll 的 codex/ui-phase-2-panels 分支工作。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 下一单页面切片涉及的组件、样式、测试和对应共享 UI 原语

当前分支累计四张未提交切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading。累计 5 个定向测试文件、47 个用例与 production build 通过；Practice History Guest 空数据下筛选区不渲染，未伪造目标视觉验收。
先核对分支和未提交改动，再选择另一个页面的小切片，先 RED 后 GREEN，一次只迁移一种重复样式。
不要扫描整个仓库，不运行 npm install，不新增 EntityCard，不修改受限业务范围。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-30，Backstage 内容列 Panel 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前四张未提交 UI 切片。
- `BackstagePage` 的 Recent tapes / Import inbox 两个内容列外壳已迁移到既有 `Panel variant="card"`。
- 标题、mock 数据、内容顺序、文章语义、桌面两列 / 窄屏单列布局及页面专属阴影保持不变。
- 结构测试完成预期 RED / GREEN；累计 6 个定向测试文件、48 个用例通过。
- production build 与目标差异检查通过；仅保留既有 chunk size 与 Windows LF/CRLF 提示。
- `/#backstage` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟，目标面板无截断或横向溢出，控制台无 warning / error。
- 验证使用当前已有 Node.js `v20.20.2` / npm `10.8.2`；未运行 `npm install`。
- 未新增 `EntityCard`，未修改 Supabase、Auth、CRUD、导入或权限范围；当前累计五张切片均尚未提交或推送。

本轮新增修改：

- `src/features/backstage/BackstagePage.tsx`
- `src/features/backstage/BackstagePage.css`
- `src/features/backstage/BackstagePage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计五张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 已保持稳定；如继续 UI 第 2 期，下一轮应选择另一个页面的小切片，不继续扩大 Backstage 范围。

下一轮提示词：

```text
Continue RockRoll project development.
Read only:
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- current task related directory

Current main line: Archive/Import. Keep the real large-list import pipeline stable.
The current branch is codex/ui-phase-2-panels with five uncommitted UI slices; first verify the branch and existing changes.
Continue the next UI Phase 2 task in docs/NEXT_TASKS.md with one small page slice, RED before GREEN.
Do not scan the whole repository.
Do not run npm install.
Do not add EntityCard or modify permission-sensitive business behavior.
Do not do architecture refactoring.
Summarize in Chinese when done.
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-30，Album Detail 元数据 StatCard 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前五张未提交 UI 切片。
- `AlbumDetailPage` 的发行年份、专辑类型与艺人三项只读元数据已迁移到既有 `StatCard`。
- 数据、文案、顺序、三列 / 单列响应式布局及页面原有字号、颜色和间距保持不变。
- 结构测试在 Node.js `v20.20.2` 下完成预期 RED / GREEN；Album Detail 4 个用例通过，累计 7 个定向测试文件、52 个用例通过。
- production build 通过，仅保留既有 chunk size 警告。
- Guest 环境下 Album Detail / Album List 均停留在既有加载状态，目标统计卡未渲染；控制台无 warning / error，因此未伪造目标视觉验收。
- 未运行 `npm install`，未新增 `EntityCard`，未修改数据加载、编辑 / 删除权限、CRUD、Supabase、Auth、导入或 RLS。
- 当前累计六张切片均尚未提交或推送。

本轮新增修改：

- `src/features/albums/AlbumDetailPage.tsx`
- `src/features/albums/AlbumDetailPage.css`
- `src/features/albums/AlbumDetailPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计六张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个页面的小切片，不继续扩大 Album Detail 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有六张未提交 UI 切片；先核对分支和现有改动。
Album Detail 三项元数据已完成 StatCard 迁移；累计 7 个定向测试文件、52 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-30，Library 分区标题 SectionHeading 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前六张未提交 UI 切片。
- `LibraryPage` 的 `Library sections` 二级标题已迁移到既有 `SectionHeading as="h2"`。
- 标题文字、层级、分类卡顺序、网格跨列及响应式布局保持不变。
- 结构测试在 Node.js `v20.20.2` 下完成预期 RED / GREEN；Library 8 个用例通过，累计 8 个定向测试文件、60 个用例通过。
- production build 通过，仅保留既有 chunk size 警告。
- `/#library` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟：目标标题清晰、分类卡布局正常、无横向溢出，控制台无 warning / error。
- 未运行 `npm install`，未新增 `EntityCard`，未修改表单、CRUD、service、Supabase、Auth、导入、权限或 RLS。
- 当前累计七张切片均尚未提交或推送。

本轮新增修改：

- `src/features/library/LibraryPage.tsx`
- `src/features/library/LibraryPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计七张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard、Library 分区标题 SectionHeading。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个页面的小切片，不继续扩大 Library 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有七张未提交 UI 切片；先核对分支和现有改动。
Library 分区标题已完成 SectionHeading 迁移；累计 8 个定向测试文件、60 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-30，Song Detail 元数据 StatCard 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前七张未提交 UI 切片。
- `SongDetailPage` 的难度、发行年份与 BPM 三项只读元数据已迁移到既有 `StatCard`。
- 数据、文案、顺序、三列 / 单列响应式布局及页面原有字号、颜色和间距保持不变。
- 结构测试在 Node.js `v20.20.2` 下完成预期 RED / GREEN；Song Detail 7 个用例通过，累计 9 个定向测试文件、67 个用例通过。
- production build 通过，仅保留既有 chunk size 警告。
- Guest 环境没有可渲染的歌曲详情数据，因此未伪造目标统计卡的浏览器视觉验收。
- 未运行 `npm install`，未新增 `EntityCard`，未修改歌曲加载、编辑 / 删除、CRUD、service、Supabase、Auth、导入、权限或 RLS。
- 当前累计八张切片均尚未提交或推送。

本轮新增修改：

- `src/features/songs/SongDetailPage.tsx`
- `src/features/songs/SongDetailPage.css`
- `src/features/songs/SongDetailPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计八张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard、Library 分区标题 SectionHeading、Song Detail 元数据 StatCard。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个页面的小切片，不继续扩大 Song Detail 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有八张未提交 UI 切片；先核对分支和现有改动。
Song Detail 三项元数据已完成 StatCard 迁移；累计 9 个定向测试文件、67 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-30，Auth 页面标题 SectionHeading 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前八张未提交 UI 切片。
- `AuthPage` 的页面 eyebrow + `h1` 已迁移到既有 `SectionHeading as="h1"`。
- 标题文案、层级及认证状态、表单、按钮、回调与 Supabase 调用均未改变。
- 结构测试在 Node.js `v20.20.2` 下完成准确的预期 RED / GREEN；Auth 18 个用例通过，累计 10 个定向测试文件、85 个用例通过。
- production build 通过，仅保留既有 chunk size 警告。
- `/#auth` 在桌面与窄屏完成只读视觉冒烟：共享标题清晰、页面无横向溢出，控制台无 warning / error；未执行登录、注册或表单提交。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Auth 业务逻辑、Supabase、CRUD、导入、权限或 RLS。
- 当前累计九张切片均尚未提交或推送。

本轮新增修改：

- `src/features/auth/AuthPage.tsx`
- `src/features/auth/AuthPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计九张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard、Library 分区标题 SectionHeading、Song Detail 元数据 StatCard、Auth 页面标题 SectionHeading。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个页面的小切片，不继续扩大 Auth 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有九张未提交 UI 切片；先核对分支和现有改动。
Auth 页面标题已完成 SectionHeading 迁移；累计 10 个定向测试文件、85 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-30，Artist Detail 编辑标题 SectionHeading 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前九张未提交 UI 切片。
- `ArtistDetailPage` 编辑表单的 eyebrow + `h2` 已迁移到既有 `SectionHeading as="h2"`。
- 标题文案、层级、未保存提示、表单字段、按钮、加载、保存 / 删除回调与 Artist CRUD 行为均未改变。
- 原计划评估的三项统计卡使用 `dl/dt/dd`；为保留定义列表语义，本轮没有迁移统计卡，也没有扩展共享 `StatCard` API。
- 结构测试在 Node.js `v20.20.2` 下完成准确的预期 RED / GREEN；Artist Detail 6 个用例通过，累计 11 个定向测试文件、91 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；本轮未执行浏览器视觉验收。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Supabase、Auth、导入、权限或 RLS。
- 当前累计十张切片均尚未提交或推送。

本轮新增修改：

- `src/features/artists/ArtistDetailPage.tsx`
- `src/features/artists/ArtistDetailPage.css`
- `src/features/artists/ArtistDetailPage.test.tsx`
- 三份状态 / 交接文档

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计十张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard、Library 分区标题 SectionHeading、Song Detail 元数据 StatCard、Auth 页面标题 SectionHeading、Artist Detail 编辑标题 SectionHeading。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个页面的小切片，不继续扩大 Artist Detail 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有十张未提交 UI 切片；先核对分支和现有改动。
Artist Detail 编辑标题已完成 SectionHeading 迁移；累计 11 个定向测试文件、91 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-30，Artist List 新增表单标题 SectionHeading 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前十张未提交 UI 切片。
- `ArtistListPage` 新增表单的 eyebrow + `h2` 已迁移到既有 `SectionHeading as="h2"`。
- 标题文案、层级、1.6rem 字号、窄屏堆叠、表单字段、按钮、加载 / 创建回调与 Artist CRUD 行为均未改变。
- 结构测试在 Node.js `v20.20.2` 下完成准确的预期 RED / GREEN；Artist List 6 个用例通过，累计 12 个定向测试文件、97 个用例通过。
- production build 通过，仅保留既有 chunk size 警告。
- 浏览器核对确认 `ArtistListPage` 当前未挂载到 App，`#artists` 按既有路由测试回退 Backstage；因此未伪造目标视觉验收，也未为验收新增路由。
- 终端默认 Node.js 为 `v8.17.0`，验证命令通过临时 PATH 使用既有 `v20.20.2`；未运行 `npm install`。
- 未新增 `EntityCard`，未修改 service、Supabase、Auth、导入、权限或 RLS。
- 当前累计十一张切片均尚未提交或推送。

本轮新增修改：

- `src/features/artists/ArtistListPage.tsx`
- `src/features/artists/ArtistListPage.css`
- `src/features/artists/ArtistListPage.test.tsx`
- 三份状态 / 交接文档

验证命令与结果：

```powershell
$env:Path = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:Path
npm test -- --run src/features/artists/ArtistListPage.test.tsx
npm test -- --run src/components/ui/ui.test.tsx src/features/songs/SongListPage.test.tsx src/features/toolbox/ToolboxPage.test.tsx src/features/albums/AlbumListPage.test.tsx src/features/practice/PracticeHistoryPage.test.tsx src/features/backstage/BackstagePage.test.tsx src/features/albums/AlbumDetailPage.test.tsx src/features/library/LibraryPage.test.tsx src/features/songs/SongDetailPage.test.tsx src/features/auth/AuthPage.test.tsx src/features/artists/ArtistDetailPage.test.tsx src/features/artists/ArtistListPage.test.tsx
npm run build
```

结果：Artist List 6 个用例通过；累计 12 个定向测试文件、97 个用例通过；production build 通过，仅保留既有 chunk size 警告。

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计十一张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard、Library 分区标题 SectionHeading、Song Detail 元数据 StatCard、Auth 页面标题 SectionHeading、Artist Detail 编辑标题 SectionHeading、Artist List 新增表单标题 SectionHeading。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个实际挂载页面的小切片，不继续扩大 Artist List 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前路由映射的最小相关片段
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有十一张未提交 UI 切片；先核对分支和现有改动。
Artist List 新增表单标题已完成 SectionHeading 迁移；累计 12 个定向测试文件、97 个用例和 production build 通过。
ArtistListPage 当前未挂载到 App；下一刀请选择另一个实际挂载页面，不要为视觉验收临时新增路由。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-30，Inbox Disabled hero Panel 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前十一张未提交 UI 切片。
- 路由映射确认 `InboxDisabledPage` 实际挂载到 `#inbox`；本轮没有新增或修改路由。
- 禁用说明页的 hero 外壳已迁移到既有 `Panel variant="hero"`；标题、说明、Archive 链接、导入按钮不可见状态与 Inbox 专属背景均未改变。
- 结构测试在 Node.js `v20.20.2` 下完成准确的预期 RED / GREEN；App 6 个用例通过，累计 13 个定向测试文件、103 个用例通过。
- production build 通过，仅保留既有 chunk size 警告。
- `/#inbox` 在 `1280x720` 与 `390x844` 完成只读视觉冒烟：hero 布局正常、标题无截断、无横向溢出，控制台无 warning / error。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Inbox 导航、可见性、service、Supabase、导入、权限或 RLS。
- 当前累计十二张切片均尚未提交或推送。

本轮新增修改：

- `src/App.test.tsx`
- `src/features/inbox/InboxDisabledPage.tsx`
- `src/features/inbox/InboxPage.css`
- 三份状态 / 交接文档

验证命令与结果：

```powershell
$env:Path = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:Path
npm test -- --run src/App.test.tsx
npm test -- --run src/components/ui/ui.test.tsx src/App.test.tsx src/features/songs/SongListPage.test.tsx src/features/toolbox/ToolboxPage.test.tsx src/features/albums/AlbumListPage.test.tsx src/features/practice/PracticeHistoryPage.test.tsx src/features/backstage/BackstagePage.test.tsx src/features/albums/AlbumDetailPage.test.tsx src/features/library/LibraryPage.test.tsx src/features/songs/SongDetailPage.test.tsx src/features/auth/AuthPage.test.tsx src/features/artists/ArtistDetailPage.test.tsx src/features/artists/ArtistListPage.test.tsx
npm run build
```

结果：App 6 个用例通过；累计 13 个定向测试文件、103 个用例通过；production build 通过，仅保留既有 chunk size 警告。

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计十二张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard、Library 分区标题 SectionHeading、Song Detail 元数据 StatCard、Auth 页面标题 SectionHeading、Artist Detail 编辑标题 SectionHeading、Artist List 新增表单标题 SectionHeading、Inbox Disabled hero Panel。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个实际挂载页面的小切片，不继续扩大 Inbox 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前路由映射的最小相关片段
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有十二张未提交 UI 切片；先核对分支和现有改动。
Inbox Disabled hero 已完成 Panel 迁移；累计 13 个定向测试文件、103 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
请选择实际挂载页面，不要为视觉验收临时新增路由。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-30，Practice Statistics 标题 SectionHeading 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前十二张未提交 UI 切片。
- 路由映射确认 `PracticeHistoryPage` 实际挂载到 `#practice`；本轮没有新增或修改路由。
- Practice Statistics 的 `h2` 已迁移到既有 `SectionHeading as="h2"`；标题文案、层级、`id`、`aria-labelledby` 与 `dl/dt/dd` 定义列表语义保持不变。
- 结构测试在 Node.js `v20.20.2` 下完成准确的预期 RED / GREEN；Practice History 11 个用例通过，累计 13 个定向测试文件、103 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；目标差异检查通过，仅提示 Windows 下 LF / CRLF 转换。
- 本地 5173 / 5174 无可复用服务，后台启动被桌面环境策略拒绝，因此本轮未完成浏览器视觉冒烟。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Practice 数据加载、CRUD、Supabase、Auth、导入、权限或 RLS。
- 当前累计十三张切片均尚未提交或推送。

本轮新增修改：

- `src/features/practice/PracticeHistoryPage.tsx`
- `src/features/practice/PracticeHistoryPage.css`
- `src/features/practice/PracticeHistoryPage.test.tsx`
- 三份状态 / 交接文档

验证命令与结果：

```powershell
$env:Path = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:Path
npm test -- --run src/features/practice/PracticeHistoryPage.test.tsx
npm test -- --run src/components/ui/ui.test.tsx src/App.test.tsx src/features/songs/SongListPage.test.tsx src/features/toolbox/ToolboxPage.test.tsx src/features/albums/AlbumListPage.test.tsx src/features/practice/PracticeHistoryPage.test.tsx src/features/backstage/BackstagePage.test.tsx src/features/albums/AlbumDetailPage.test.tsx src/features/library/LibraryPage.test.tsx src/features/songs/SongDetailPage.test.tsx src/features/auth/AuthPage.test.tsx src/features/artists/ArtistDetailPage.test.tsx src/features/artists/ArtistListPage.test.tsx
npm run build
git diff --check -- src/features/practice/PracticeHistoryPage.tsx src/features/practice/PracticeHistoryPage.css src/features/practice/PracticeHistoryPage.test.tsx
```

结果：Practice History 11 个用例通过；累计 13 个定向测试文件、103 个用例通过；production build 通过，仅保留既有 chunk size 警告；目标差异检查无错误。

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计十三张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard、Library 分区标题 SectionHeading、Song Detail 元数据 StatCard、Auth 页面标题 SectionHeading、Artist Detail 编辑标题 SectionHeading、Artist List 新增表单标题 SectionHeading、Inbox Disabled hero Panel、Practice Statistics 标题 SectionHeading。
2. 未经用户明确要求，不提交、推送或合并。
3. 本轮浏览器视觉冒烟因本地服务启动被环境策略阻止而未完成；当前主线 Archive / Import 保持稳定。如继续 UI 第 2 期，下一轮应选择另一个实际挂载页面的小切片，不继续扩大 Practice History 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前路由映射的最小相关片段
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有十三张未提交 UI 切片；先核对分支和现有改动。
Practice Statistics 标题已完成 SectionHeading 迁移；累计 13 个定向测试文件、103 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
请选择另一个实际挂载页面，不要为视觉验收临时新增路由。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-31，Archive hero Panel 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前十三张未提交 UI 切片。
- 路由映射确认 `ArchivePage` 实际挂载到 `#archive`；本轮没有新增或修改路由。
- Archive hero 已迁移到既有 `Panel as="header" variant="hero"`；标题、集合计数、文案、`header` 语义及桌面 / 窄屏布局保持不变。
- 结构测试在 Node.js `v20.20.2` 下完成准确的预期 RED / GREEN；ArchivePage 12 个用例通过，累计 14 个定向测试文件、115 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；目标差异检查通过，仅提示 Windows 下 LF / CRLF 转换。
- `/#archive` 在 `1280x720` 与 `390x844` 完成 Guest 只读视觉冒烟：hero 标题无截断、无横向溢出，控制台无 warning / error。
- 未运行 `npm install`，未新增 `EntityCard`，未修改角色判断、管理员入口可见性、Archive CRUD、导入、service、Supabase、Auth、权限或 RLS。
- 当前累计十四张切片均尚未提交或推送。

本轮新增修改：

- `src/features/archive/ArchivePage.tsx`
- `src/features/archive/ArchivePage.test.tsx`
- 三份状态 / 交接文档

验证命令与结果：

```powershell
$env:Path = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:Path
npm test -- --run src/features/archive/ArchivePage.test.tsx
npm test -- --run src/components/ui/ui.test.tsx src/App.test.tsx src/features/songs/SongListPage.test.tsx src/features/toolbox/ToolboxPage.test.tsx src/features/albums/AlbumListPage.test.tsx src/features/practice/PracticeHistoryPage.test.tsx src/features/backstage/BackstagePage.test.tsx src/features/albums/AlbumDetailPage.test.tsx src/features/library/LibraryPage.test.tsx src/features/songs/SongDetailPage.test.tsx src/features/auth/AuthPage.test.tsx src/features/artists/ArtistDetailPage.test.tsx src/features/artists/ArtistListPage.test.tsx src/features/archive/ArchivePage.test.tsx
npm run build
git diff --check -- src/features/archive/ArchivePage.tsx src/features/archive/ArchivePage.test.tsx
```

结果：ArchivePage 12 个用例通过；累计 14 个定向测试文件、115 个用例通过；production build 通过，仅保留既有 chunk size 警告；目标差异检查无错误。

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计十四张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard、Library 分区标题 SectionHeading、Song Detail 元数据 StatCard、Auth 页面标题 SectionHeading、Artist Detail 编辑标题 SectionHeading、Artist List 新增表单标题 SectionHeading、Inbox Disabled hero Panel、Practice Statistics 标题 SectionHeading、Archive hero Panel。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个实际挂载页面的小切片，不继续扩大 Archive 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前路由映射的最小相关片段
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有十四张未提交 UI 切片；先核对分支和现有改动。
Archive hero 已完成 Panel 迁移；累计 14 个定向测试文件、115 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
请选择另一个实际挂载页面，不要为视觉验收临时新增路由。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-31，Song List 新增表单标题 SectionHeading 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前十四张未提交 UI 切片。
- 路由映射确认 `SongListPage` 实际挂载到 `#songs`；本轮没有新增或修改路由，也没有继续扩大 Archive 范围。
- Song List 新增表单的 `h2` 已迁移到既有 `SectionHeading as="h2"`；标题文案、层级、字号、表单字段、提交逻辑及五列 / 单列响应式布局保持不变。
- 结构测试在校正文案查询后完成准确的预期 RED / GREEN；Song List 7 个用例通过，累计 14 个定向测试文件、116 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；目标差异检查通过，仅提示 Windows 下 LF / CRLF 转换。
- `/#songs` 在 `1280x720` 与 `390x844` 完成 Guest 只读视觉冒烟：新增表单标题无截断、页面无横向溢出，控制台无 warning / error。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Song 数据加载、创建逻辑、service、Supabase、Auth、Archive、导入、权限或 RLS。
- 当前累计十五张切片均尚未提交或推送。

本轮新增修改：

- `src/features/songs/SongListPage.tsx`
- `src/features/songs/SongListPage.css`
- `src/features/songs/SongListPage.test.tsx`
- 三份状态 / 交接文档

验证命令与结果：

```powershell
$env:Path = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:Path
npm test -- --run src/features/songs/SongListPage.test.tsx
npm test -- --run src/components/ui/ui.test.tsx src/App.test.tsx src/features/songs/SongListPage.test.tsx src/features/toolbox/ToolboxPage.test.tsx src/features/albums/AlbumListPage.test.tsx src/features/practice/PracticeHistoryPage.test.tsx src/features/backstage/BackstagePage.test.tsx src/features/albums/AlbumDetailPage.test.tsx src/features/library/LibraryPage.test.tsx src/features/songs/SongDetailPage.test.tsx src/features/auth/AuthPage.test.tsx src/features/artists/ArtistDetailPage.test.tsx src/features/artists/ArtistListPage.test.tsx src/features/archive/ArchivePage.test.tsx
npm run build
git diff --check -- src/features/songs/SongListPage.tsx src/features/songs/SongListPage.css src/features/songs/SongListPage.test.tsx
```

结果：Song List 7 个用例通过；累计 14 个定向测试文件、116 个用例通过；production build 通过，仅保留既有 chunk size 警告；目标差异检查无错误。

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计十五张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard、Library 分区标题 SectionHeading、Song Detail 元数据 StatCard、Auth 页面标题 SectionHeading、Artist Detail 编辑标题 SectionHeading、Artist List 新增表单标题 SectionHeading、Inbox Disabled hero Panel、Practice Statistics 标题 SectionHeading、Archive hero Panel、Song List 新增表单标题 SectionHeading。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个实际挂载页面的小切片，不继续扩大 Song List 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前路由映射的最小相关片段
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有十五张未提交 UI 切片；先核对分支和现有改动。
Song List 新增表单标题已完成 SectionHeading 迁移；累计 14 个定向测试文件、116 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
请选择另一个实际挂载页面，不要为视觉验收临时新增路由。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-31，Archive Detail 条目索引标题 SectionHeading 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前十五张未提交 UI 切片。
- 路由映射确认 `ArchiveDetailPage` 实际挂载到 `#archive/:id`；本轮没有新增或修改路由，也没有继续扩大 Song List 范围。
- Archive Detail 条目索引的 eyebrow + `h2` 已迁移到既有 `SectionHeading as="h2"`，并通过 `headingId="archive-detail-items-title"` 保持条目区的 `aria-labelledby` 关联。
- 结构测试准确完成预期 RED / GREEN；Archive Detail 6 个用例通过，累计 15 个定向测试文件、122 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；目标差异检查通过，仅提示 Windows 下 LF / CRLF 转换。
- 浏览器连接到真实 `/#archive` 后，Guest 环境显示 0 个集合且列表持续停在加载态，无法进入实际详情页渲染目标标题；控制台无 warning / error，本轮未伪造视觉结论。
- 权限矩阵保持不变：匿名与普通用户只读 public Archive，只有管理员可见并触发 Archive item 新增、编辑、删除；未修改 UI 可见性、service、Supabase、RLS 或 CRUD。
- 未运行 `npm install`，未新增 `EntityCard`，未修改数据加载、分页、导入、Auth 或权限敏感业务行为。
- 当前累计十六张切片均尚未提交或推送。

本轮新增修改：

- `src/features/archive/ArchiveDetailPage.tsx`
- `src/features/archive/ArchiveDetailPage.css`
- `src/features/archive/ArchiveDetailPage.test.tsx`
- 三份状态 / 交接文档

验证命令与结果：

```powershell
$env:Path = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:Path
npm test -- --run src/features/archive/ArchiveDetailPage.test.tsx
npm test -- --run src/components/ui/ui.test.tsx src/App.test.tsx src/features/songs/SongListPage.test.tsx src/features/toolbox/ToolboxPage.test.tsx src/features/albums/AlbumListPage.test.tsx src/features/practice/PracticeHistoryPage.test.tsx src/features/backstage/BackstagePage.test.tsx src/features/albums/AlbumDetailPage.test.tsx src/features/library/LibraryPage.test.tsx src/features/songs/SongDetailPage.test.tsx src/features/auth/AuthPage.test.tsx src/features/artists/ArtistDetailPage.test.tsx src/features/artists/ArtistListPage.test.tsx src/features/archive/ArchivePage.test.tsx src/features/archive/ArchiveDetailPage.test.tsx
npm run build
git diff --check -- src/features/archive/ArchiveDetailPage.tsx src/features/archive/ArchiveDetailPage.css src/features/archive/ArchiveDetailPage.test.tsx
```

结果：Archive Detail 6 个用例通过；累计 15 个定向测试文件、122 个用例通过；production build 通过，仅保留既有 chunk size 警告；目标差异检查无错误。

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计十六张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard、Library 分区标题 SectionHeading、Song Detail 元数据 StatCard、Auth 页面标题 SectionHeading、Artist Detail 编辑标题 SectionHeading、Artist List 新增表单标题 SectionHeading、Inbox Disabled hero Panel、Practice Statistics 标题 SectionHeading、Archive hero Panel、Song List 新增表单标题 SectionHeading、Archive Detail 条目索引标题 SectionHeading。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个实际挂载页面的小切片，不继续扩大 Archive Detail 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前路由映射的最小相关片段
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有十六张未提交 UI 切片；先核对分支和现有改动。
Archive Detail 条目索引标题已完成 SectionHeading 迁移；累计 15 个定向测试文件、122 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
请选择另一个实际挂载页面，不要为视觉验收临时新增路由或假数据。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-31，Album List 集合容器 Panel 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前十六张未提交 UI 切片。
- 路由映射确认 `AlbumListPage` 实际挂载到 `#albums`；本轮没有新增或修改路由，也没有继续扩大 Archive Detail 范围。
- Album List 的集合 `<section>` 已迁移到既有 `Panel as="section" variant="card"`；集合标题、来源、描述展开、数量、专辑列表、分页、筛选与数据加载行为保持不变。
- 结构测试准确完成预期 RED / GREEN；Album List 17 个用例通过，累计 15 个定向测试文件、122 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；目标差异检查通过，仅提示 Windows 下 LF / CRLF 转换。
- 浏览器连接到真实 `/#albums` 后，桌面 1280 宽与窄屏 `390x844` 均无横向溢出，控制台无 warning / error；Guest 环境持续停在加载态且没有集合数据，因此目标集合 Panel 未完成真实内容视觉验收，也未注入假数据。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Album 数据加载、筛选、分页、service、Supabase、Auth、Archive、导入、权限或 RLS。
- 当前累计十七张切片均尚未提交或推送。

本轮新增修改：

- `src/features/albums/AlbumListPage.tsx`
- `src/features/albums/AlbumListPage.css`
- `src/features/albums/AlbumListPage.test.tsx`
- 三份状态 / 交接文档

验证命令与结果：

```powershell
$env:Path = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:Path
npm test -- --run src/features/albums/AlbumListPage.test.tsx
npm test -- --run src/components/ui/ui.test.tsx src/App.test.tsx src/features/songs/SongListPage.test.tsx src/features/toolbox/ToolboxPage.test.tsx src/features/albums/AlbumListPage.test.tsx src/features/practice/PracticeHistoryPage.test.tsx src/features/backstage/BackstagePage.test.tsx src/features/albums/AlbumDetailPage.test.tsx src/features/library/LibraryPage.test.tsx src/features/songs/SongDetailPage.test.tsx src/features/auth/AuthPage.test.tsx src/features/artists/ArtistDetailPage.test.tsx src/features/artists/ArtistListPage.test.tsx src/features/archive/ArchivePage.test.tsx src/features/archive/ArchiveDetailPage.test.tsx
npm run build
git diff --check -- src/features/albums/AlbumListPage.tsx src/features/albums/AlbumListPage.css src/features/albums/AlbumListPage.test.tsx
```

结果：Album List 17 个用例通过；累计 15 个定向测试文件、122 个用例通过；production build 通过，仅保留既有 chunk size 警告；目标差异检查无错误。

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计十七张未提交 UI 切片：Song List 列表外壳 Panel、Toolbox 输出标题 SectionHeading、Album List hero 标题 SectionHeading、Practice History 筛选标题 SectionHeading、Backstage 内容列 Panel、Album Detail 元数据 StatCard、Library 分区标题 SectionHeading、Song Detail 元数据 StatCard、Auth 页面标题 SectionHeading、Artist Detail 编辑标题 SectionHeading、Artist List 新增表单标题 SectionHeading、Inbox Disabled hero Panel、Practice Statistics 标题 SectionHeading、Archive hero Panel、Song List 新增表单标题 SectionHeading、Archive Detail 条目索引标题 SectionHeading、Album List 集合容器 Panel。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个实际挂载页面的小切片，不继续扩大 Album List 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前路由映射的最小相关片段
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有十七张未提交 UI 切片；先核对分支和现有改动。
Album List 集合容器已完成 Panel 迁移；累计 15 个定向测试文件、122 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
请选择另一个实际挂载页面，不要为视觉验收临时新增路由或假数据。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-07-31，Inbox Disabled hero 标题 SectionHeading 迁移后）

本轮完成：

- 当前分支仍为 `codex/ui-phase-2-panels`，HEAD 为 `b67e861`，保留此前十七张未提交 UI 切片。
- 路由映射确认 `InboxDisabledPage` 实际挂载到 `#inbox`；本轮没有新增或修改路由，也没有继续扩大 Album List 范围。
- Inbox Disabled hero 的手写 eyebrow + `h1` 已迁移到既有 `SectionHeading as="h1"`；标题文案、层级、禁用说明、Archive 链接和 hero 专属视觉保持不变。
- 结构测试准确完成预期 RED / GREEN；App 与共享 UI 共 2 个测试文件、13 个用例通过，累计 15 个定向测试文件、122 个用例通过。
- production build 通过，仅保留既有 chunk size 警告；目标差异检查通过，仅提示 Windows 下 LF / CRLF 转换。
- 真实 `/#inbox` 在 `1280x800` 与 `390x844` 完成 Guest 只读视觉冒烟：标题和描述无截断、无横向溢出，控制台无 warning / error。
- 未运行 `npm install`，未新增 `EntityCard`，未修改 Inbox 导入、导航、权限、service、Supabase 或 RLS。
- 当前累计十八张切片均尚未提交或推送。

本轮新增修改：

- `src/App.test.tsx`
- `src/features/inbox/InboxDisabledPage.tsx`
- `src/features/inbox/InboxPage.css`
- 三份状态 / 交接文档

验证命令与结果：

```powershell
$env:Path = 'C:\Users\Ashin\AppData\Local\nvm\v20.20.2;' + $env:Path
npm test -- --run src/App.test.tsx
npm test -- --run src/App.test.tsx src/components/ui/ui.test.tsx
npm test -- --run src/components/ui/ui.test.tsx src/App.test.tsx src/features/songs/SongListPage.test.tsx src/features/toolbox/ToolboxPage.test.tsx src/features/albums/AlbumListPage.test.tsx src/features/practice/PracticeHistoryPage.test.tsx src/features/backstage/BackstagePage.test.tsx src/features/albums/AlbumDetailPage.test.tsx src/features/library/LibraryPage.test.tsx src/features/songs/SongDetailPage.test.tsx src/features/auth/AuthPage.test.tsx src/features/artists/ArtistDetailPage.test.tsx src/features/artists/ArtistListPage.test.tsx src/features/archive/ArchivePage.test.tsx src/features/archive/ArchiveDetailPage.test.tsx
npm run build
git diff --check -- src/App.test.tsx src/features/inbox/InboxDisabledPage.tsx src/features/inbox/InboxPage.css
```

结果：首个 App 定向测试按预期因新增共享标题结构断言失败；GREEN 后 App 与共享 UI 共 13 个用例通过；累计 15 个定向测试文件、122 个用例通过；production build 通过，仅保留既有 chunk size 警告；目标差异检查无错误。

未完成事项：

1. `codex/ui-phase-2-panels` 当前累计十八张未提交 UI 切片；本轮新增 Inbox Disabled hero 标题 SectionHeading，既有十七张切片保持不变。
2. 未经用户明确要求，不提交、推送或合并。
3. 当前主线 Archive / Import 保持稳定；如继续 UI 第 2 期，下一轮应选择另一个实际挂载页面的小切片，不继续扩大 Inbox Disabled 范围。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/UI_REFACTOR_PLAN.md
- 当前路由映射的最小相关片段
- 当前任务相关目录

当前分支是 codex/ui-phase-2-panels，已有十八张未提交 UI 切片；先核对分支和现有改动。
Inbox Disabled hero 标题已完成 SectionHeading 迁移；累计 15 个定向测试文件、122 个用例和 production build 通过。
继续 docs/NEXT_TASKS.md 中的下一项 UI Phase 2 单页面小切片，先 RED 后 GREEN。
请选择另一个实际挂载页面，不要为视觉验收临时新增路由或假数据。
不要扫描整个仓库。
不要运行 npm install。
不要新增 EntityCard。
不要修改权限敏感业务行为。
不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前最终交接（2026-07-31，UI Phase 2 现有原语安全迁移收口后）

本轮结论：

- 用户要求的一次迭代已完成：7 个实际挂载页面、十三类剩余安全结构迁移全部 GREEN。
- 当前分支 `codex/ui-phase-2-panels`，HEAD `b67e861`，累计三十一张 UI 切片均未提交、未推送。
- 累计验证为 15 个测试文件、123 个用例通过；最终 production build 通过，仅有既有 chunk size 警告。
- `#songs`、`#archive`、`#practice`、`#library` 桌面与窄屏无横向溢出，控制台无 warning / error。
- Song / Album / Artist Detail 因 Guest 无真实数据，仅由定向测试覆盖，未伪造视觉结论。
- 现有 `Panel / SectionHeading / StatCard` 的安全机械迁移已收口；新原语、Auth、管理员 CRUD 与业务实体卡片不在本轮范围。
- 详细修改文件、RED / GREEN 命令与结果见上方“集中收口执行记录”。

### 统一审查补充（2026-07-31）

- 复核当前 47 个修改文件，无 staged 或未跟踪污染；两份 UI 工作树起初保存相同差异。
- 31 张记录切片中保留 29 张；撤回 Album Detail、Song Detail 两张元数据 `StatCard` 切片，恢复 `dl / dt / dd` 定义列表语义。
- 未改变数据、路由、事件处理、角色判断、管理员入口、导入、Supabase 或 RLS。
- 修复后在已有依赖的 `E:\Code\RcokRoll` 运行 15 个定向测试文件，123 个用例通过；Codex worktree 因没有 `node_modules` 未直接运行测试，且未运行 `npm install`。
- 远端实时 `HEAD` 指向 `main`；`origin/main` 为 `8194da5`。本地 `main` 为 `b67e861`，跟踪 `origin/main` 且领先 28 个提交。
- `feature/mvp-foundation`、`ui/tokens-rebuild`、`codex/toolbox-geometry-compat` 均已被本地 `main` 包含。
- `codex/toolbox-explicit-rhythm` 为干净 worktree，含 23 个 `main` 未包含的提交；它采用旧 `rhythm-symbols` 实现，而 `main` 已采用 `notation-primitives / rhythm-topology` 实现。两者修改大量相同 Toolbox 文件，不能无产品判断整体合并。
- 未推送、未删除远端分支、未修改远端默认分支。

### 本地 Git 最终收口（2026-07-31）

- UI 审查提交：`c3b8b34`。
- 旧显式节奏恢复标签：`archive/toolbox-explicit-rhythm-20260731 -> abd8218`。
- 旧分支祖先记录合并：`fe77937`，`ours` 合并前后 tree 一致。
- 当前仅保留本地分支 `main`；它继续跟踪 `origin/main`，没有推送。
- 已删除的本地分支：`codex/ui-phase-2-panels`、`ui/tokens-rebuild`、`codex/toolbox-explicit-rhythm`、`codex/toolbox-geometry-compat`、`feature/mvp-foundation`。
- 所有辅助 worktree 都先确认干净再切为 detached；未删除 worktree 目录。
- 验证：UI 15 个文件 / 123 个用例通过；当前 Toolbox 11 个文件 / 101 个用例通过；旧恢复分支 Toolbox 10 个文件 / 134 个用例通过；production build 通过，仅保留既有 chunk size 警告。
- 未运行 `npm install`，未修改业务、权限、导入、Supabase 或 RLS。

未完成事项：

1. 未推送本地 `main`；如需同步远端，必须另行明确确认。
2. 下一开发任务应返回 Archive / Import 真实大列表导入稳定性主线。

下一轮提示词：

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- 当前 Archive / Import 任务相关目录

当前唯一的本地分支是 main，尚未推送本轮本地提交。
UI Phase 2 切片已经统一审查、提交并完成本地分支收口。
旧显式节奏实现只保留在本地标签 archive/toolbox-explicit-rhythm-20260731，不要恢复或整体合并。
继续 docs/NEXT_TASKS.md 中的 Archive / Import 下一任务。
不要扫描整个仓库。
不要运行 npm install。
不要做架构重构。
不要扩大权限。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前最终交接（2026-08-14，首页与全局导航编辑部视觉重构后）

本轮完成：

- 全局 AppShell 已改为顶部横向导航；Backstage 与 Album 页面使用统一纸张主题。
- `#backstage` 已完整重构为私人音乐档案馆首页：蓝色大标题、红色今日练习单、音箱旋钮、数据横条、近期录音带、导入草稿清单。
- 首页保留 `backstage.mock.ts` 既有数据；练习条目与导入条目真实链接分别保持为 `#practice`、`#inbox`。
- 修复首页同时激活“后台”和“资料库”的导航问题，并补充 AppShell 回归测试。
- 视觉概念稿：`C:\Users\Ashin\.codex\generated_images\019ffdfc-4921-73c2-bb77-63fc84c2a2b7\exec-042856d9-00d1-431c-8cdb-9c8e2eedb60f.png`。
- 浏览器截图：`C:\Users\Ashin\.codex\visualizations\2026\08\14\019ffdfc-4921-73c2-bb77-63fc84c2a2b7\rockroll-backstage-desktop.png` 与 `rockroll-backstage-mobile.png`。

验证：

- `BackstagePage.test.tsx`、`AppShell.test.tsx`、`App.test.tsx`：3 个文件、12 个用例通过。
- TypeScript build 与 Vite production build 通过；只有既有 chunk size 警告。
- `1536x1024` 与 `390x844` 无横向溢出、无 Vite error overlay；首页仅“后台”激活，练习入口点击后进入 `#practice`。
- 未运行 `npm install`，未新增依赖，未修改 Supabase、Auth、导入、权限或 RLS。

Git / 工作区：

- 当前分支 `main`，HEAD `822aabf`，领先 `origin/main` 54 个提交。
- 本轮未提交、未推送。当前未提交范围包含 AppShell、Album List、Backstage 及三份交接文档。
- `.tmp/archive-import-validation/` 为既有未跟踪目录，未读取、未修改、未清理。

下一轮提示词：

```text
继续 RockRoll UI 重构，优先重构 Practice 页面。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/app/shell/
- src/features/practice/ 当前页面、样式和测试

沿用已确认的编辑部唱片档案视觉语言，但以练习记录的可读性和操作效率为先。
不要扫描整个仓库。
不要运行 npm install。
不要新增依赖。
不要修改 Supabase、Auth、权限、RLS 或数据契约。
不要提交或推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前最终交接（2026-08-17，状态复核）

### 当前成果

- 首页与全局 AppShell 已完成编辑部 / 唱片档案视觉重构，Backstage、Album 与顶部导航形成统一纸张主题。
- `#backstage` 保留既有 mock 数据和真实入口；练习与导入入口仍分别指向 `#practice`、`#inbox`。
- 首页导航激活状态问题已修复，Album 路由仍归入“资料库”。
- 本次仅复核交接，没有修改业务代码。

### Git 与工作区

- 分支：`main`。
- HEAD：`822aabf`。
- 相对 `origin/main`：领先 54 个提交，落后 0 个提交。
- 未提交的已跟踪文件共 13 个：AppShell 3 个、Album List 3 个、Backstage 3 个、`src/App.test.tsx` 1 个，以及三份状态 / 交接文档。
- 未跟踪目录 `.tmp/archive-import-validation/` 仅含既有本地 Vite 日志；未读取、修改或清理。
- 未提交、未推送。

### 最近验证

- 最近一次有效验证记录来自 2026-08-14：`BackstagePage.test.tsx`、`AppShell.test.tsx`、`App.test.tsx` 共 12 个用例通过。
- TypeScript build 与 Vite production build 当时通过，仅保留既有 chunk size 警告。
- `1536x1024` 与 `390x844` 浏览器验收当时通过：无横向溢出、无 Vite error overlay，首页仅“后台”激活，练习入口可进入 `#practice`。
- 本次是文档整理，没有重复运行测试或构建；以上结果不冒充 2026-08-17 的新验证。

### 未完成事项与风险

1. 当前未提交 UI 改动尚未形成提交，也尚未推送；继续开发前必须保留并核对这些改动。
2. 下一项直接任务是 Practice 页面视觉重构，不能改变 Practice CRUD、数据契约、Supabase、Auth、权限或 RLS。
3. Archive / Import 真实大列表验证仍未完成；恢复时先确认 Supabase 项目可达并登录管理员账号，不使用 service role key、不绕过 RLS。
4. 不要把 `preview`、保存到 `import_candidates` 的 `saved`、按实体拆分的 `planned` 与正式公共行 `committed` 混为同一数量。

### 下一轮提示词

```text
继续 RockRoll UI 重构，优先重构 Practice 页面。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/app/shell/
- src/features/practice/ 当前页面、样式和测试

当前分支是 main，HEAD 822aabf，相对 origin/main 领先 54 个提交；先保留并核对现有未提交 UI 改动。
沿用已确认的编辑部唱片档案视觉语言，但以练习记录的可读性和操作效率为先。
不要扫描整个仓库。
不要运行 npm install。
不要新增依赖。
不要修改 Supabase、Auth、权限、RLS 或 Practice 数据契约。
不要提交或推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前最终交接（2026-08-17，Practice 页面编辑部视觉重构后）

### 本轮完成

- `#practice` 已纳入 AppShell editorial（纸张）主题，与 `#backstage`、`#albums` 统一编辑部 / 唱片档案视觉语言；导航激活状态与路由归属不变。
- Practice hero 重构为蓝色大标题 + 黄色标签 + 底部蓝线；统计区改为蓝色数据横条账本（保留 `dl / dt / dd` 语义）；历史列表改为纸张账本行式（点线分隔、蓝字表头、Georgia 斜体复盘）；表单与筛选改为无边框区块 + 下划线输入；hero 紧凑，以练习记录的可读性和操作效率为先。
- 表单控件补 `ui-input / ui-select / ui-textarea`、按钮补 `ui-button-unstyled`（沿用 Album List 绕过全局 shim 的既有机制）；未改 CRUD、数据契约、i18n 文案、Supabase、Auth、权限或 RLS。

### 修改文件（本轮 6 个）

- `src/app/shell/AppShell.tsx`：`#practice` 纳入 `isEditorial`。
- `src/app/shell/AppShell.test.tsx`：新增 `#practice` editorial 断言。
- `src/features/practice/PracticeHistoryPage.tsx`：筛选控件与卡片按钮补 `ui-*` / `ui-button-unstyled` 类。
- `src/features/practice/PracticeSessionForm.tsx`：表单控件与按钮补 `ui-*` / `ui-button-unstyled` 类。
- `src/features/practice/PracticeHistoryPage.css`：整页重写为纸张编辑部主题（保留全部类名与 1080 / 720 断点）。
- `src/features/practice/PracticeHistoryPage.test.tsx`：新增 hero / 统计定义列表 / 控件类结构断言。

### 验证

- AppShell 6 个用例通过；practice / shell / App 合计 6 个测试文件、38 个用例全部通过（含本轮先 RED 后 GREEN 的结构断言）。
- TypeScript build 与 Vite production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- `git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- 未运行 `npm install`，未新增依赖；本轮未执行浏览器视觉截图。

### Git 与工作区

- 分支 `main`，HEAD `e1afa3b`，与 `origin/main` 完全同步（本轮 UI 改动已提交并推送）。
- 提交拆分：`510a0f2`（AppShell / Backstage / Albums 编辑部主题，10 个文件）、`e1afa3b`（Practice 编辑部主题，4 个文件）、本提交（三份交接文档）。
- 远端仅保留 `origin/main`；旧远程分支 `codex/ui-phase-2-slices` 已删除；恢复标签 `archive/toolbox-explicit-rhythm-20260731` 已删除；4 个辅助 worktree 已移除（移除前均确认干净）。
- 未跟踪目录 `.tmp/archive-import-validation/` 保持未动。

### 未完成事项与风险

1. UI 改动已提交并推送，工作区干净；后续重构以新切片为粒度继续提交。
2. 下一项可从 UI 重构计划选择剩余实际挂载页面（Archive Detail、Library、Song Detail 等），或返回 Archive / Import 真实大列表验证主线。
3. Archive / Import 真实大列表验证仍未完成；恢复时先确认 Supabase 项目可达并登录管理员账号，不使用 service role key、不绕过 RLS。
4. 不要把 `preview`、保存到 `import_candidates` 的 `saved`、按实体拆分的 `planned` 与正式公共行 `committed` 混为同一数量。

### 下一轮提示词

```text
继续 RockRoll UI 重构。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- 下一任务相关目录（见 docs/NEXT_TASKS.md）

当前分支是 main，HEAD e1afa3b，与 origin/main 完全同步；AppShell、Backstage、Albums、Practice 的编辑部纸张主题 UI 改动已提交并推送，工作区干净（仅 .tmp/archive-import-validation/ 为既有未跟踪日志目录）。
优先从 docs/NEXT_TASKS.md 选择下一个实际挂载页面的最小 UI 切片，沿用已确认的编辑部唱片档案视觉语言。
先补结构 / 行为回归断言，再做最小页面改动。
不要扫描整个仓库。
不要运行 npm install。
不要新增依赖。
不要修改 Supabase、Auth、权限、RLS 或数据契约。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前最终交接（2026-08-17，Archive 页面编辑部视觉重构后）

### 本轮完成

- `#archive` 已纳入 AppShell editorial（纸张）主题，与 `#backstage`、`#albums`、`#practice` 统一编辑部 / 唱片档案视觉语言；导航激活状态与路由归属不变。
- Archive hero 重构为蓝色大标题 + 黄色标签 + 集合数黄色便签；Artists / Albums / Genres 分区改为蓝字标题 + Georgia 斜体说明；集合索引改为纸张账本（默认展开 `details`、蓝色计数 pill、卡片行式点线分隔）。
- 管理员表单、Anontraveler 榜单目录下拉、URL 导入预览样例与手动匹配全部改为无边框区块 + 下划线输入 + 蓝底 / 蓝描边按钮；`Button` 与 `SearchableDropdown` 由 `ArchivePage.css` 作用域覆盖，未改组件本身。
- 表单输入补 `ui-input / ui-textarea`（沿用绕过全局 shim 的既有机制）；未改导入、CRUD、数据契约、i18n 文案、Supabase、Auth、权限或 RLS。

### 修改文件（本轮 5 个）

- `src/app/shell/AppShell.tsx`：`#archive` 纳入 `isEditorial`。
- `src/app/shell/AppShell.test.tsx`：新增 `#archive` editorial 断言。
- `src/features/archive/ArchivePage.tsx`：8 处表单输入补 `ui-input / ui-textarea` 类。
- `src/features/archive/ArchivePage.css`：整页重写为纸张编辑部主题（保留全部类名与 760px 断点）。
- `src/features/archive/ArchivePage.test.tsx`：新增 hero / metric / 输入框结构断言。

### 验证

- AppShell 7 个用例通过；archive / practice / shell / App 合计 9 个测试文件、71 个用例全部通过。
- TypeScript build 与 Vite production build 通过，仅保留既有主 chunk 超过 500 kB 警告。
- `git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- 本轮未执行浏览器视觉截图；依赖已用 `npm ci` 恢复（`node_modules` 曾被清空，`package-lock.json` 未变）。

### Git 与工作区

- 分支 `main`，本轮 Archive 改动（`src/app/shell/*`、`src/features/archive/*`）与三份交接文档提交并推送后，与 `origin/main` 同步；仅保留 `main`。
- 未跟踪目录 `.tmp/archive-import-validation/` 保持未动。

### 未完成事项与风险

1. UI 重构已覆盖 Backstage、Albums、Practice、Archive 四个实际挂载页面；剩余可重构页面：Archive Detail、Library、Song List、Song / Album / Artist Detail、Auth、Toolbox。
2. Archive / Import 真实大列表验证仍未完成；恢复时先确认 Supabase 项目可达并登录管理员账号，不使用 service role key、不绕过 RLS。
3. 不要把 `preview`、保存到 `import_candidates` 的 `saved`、按实体拆分的 `planned` 与正式公共行 `committed` 混为同一数量。
4. Detail 页（`#archive/:id` 等）尚未进入 editorial 壳；如后续重构 Archive Detail，需要同步评估 AppShell 的 `#archive/` 前缀路由是否纳入 `isEditorial`。

### 下一轮提示词

```text
继续 RockRoll UI 重构。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- 下一任务相关目录（见 docs/NEXT_TASKS.md）

当前分支是 main，与 origin/main 完全同步；Backstage、Albums、Practice、Archive 的编辑部纸张主题 UI 改动已提交并推送，工作区干净（仅 .tmp/archive-import-validation/ 为既有未跟踪日志目录；node_modules 已用 npm ci 恢复）。
优先从 docs/NEXT_TASKS.md 选择下一个实际挂载页面的最小 UI 切片，沿用已确认的编辑部唱片档案视觉语言。
先补结构 / 行为回归断言，再做最小页面改动。
不要扫描整个仓库。
不要运行 npm install。
不要新增依赖。
不要修改 Supabase、Auth、权限、RLS 或数据契约。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前有效交接（2026-08-17，Archive Detail 编辑部视觉重构后）

本轮完成：

- `#archive/:id`（`ArchiveDetailPage`）已纳入 AppShell editorial 纸张主题：`isEditorial` 从只匹配 `#archive` 扩展为同时匹配 `#archive/` 前缀，修复从档案首页进入集合详情时的主题断层。
- ArchiveDetailPage.css 整页重写为纸张编辑部视觉：hero 蓝色大标题 + 黄色标签 + 返回链接、三格统计账本横条、条目账本行式卡片（点线分隔、Georgia 斜体评语、黄色曲风标签）、管理员下划线表单 + 蓝底 / 蓝描边按钮。
- 表单输入补 `ui-input / ui-textarea` 类；`Button`（`ui-button`）由页面 CSS 作用域覆盖为编辑风格，未改组件本身。
- 先补断言后改页面：AppShell 新增 `#archive/:id` editorial 断言、ArchiveDetailPage 新增表单输入 `ui-*` 类断言，均先 RED 后 GREEN。
- 未改变任何导入、CRUD、数据契约、Supabase、Auth、权限或 RLS，也未改 i18n 文案；未运行 `npm install`，未新增依赖。
- 本轮改动尚未提交或推送；`.tmp/archive-import-validation/` 未清理。

本轮修改文件（5 个）：

- `src/app/shell/AppShell.tsx`：`isEditorial` 增加 `currentHash.startsWith('#archive/')`。
- `src/app/shell/AppShell.test.tsx`：新增 `#archive/:id` editorial 断言。
- `src/features/archive/ArchiveDetailPage.tsx`：4 处表单输入补 `ui-input / ui-textarea` 类。
- `src/features/archive/ArchiveDetailPage.css`：整页重写为纸张编辑部主题（保留全部类名与 760px 断点）。
- `src/features/archive/ArchiveDetailPage.test.tsx`：新增管理员表单输入结构断言。

验证：

- RED：2 个新断言如预期失败（AppShell editorial 类缺失、表单输入无 `ui-*` 类）。
- GREEN：AppShell 8 个用例、ArchiveDetailPage 6 个用例通过；archive / app / App 合计 6 个测试文件、53 个用例全部通过。
- TypeScript build 与 Vite production build 通过，仅保留既有主 chunk 超过 500 kB 警告；`git diff --check` 通过，仅提示 Windows 下 LF / CRLF 转换。
- 真实浏览器冒烟：`/#archive/c408ee43-7578-4308-890e-ee3b9e653fd0` 在 `1280x720` 与 `390x844` 下 editorial 生效、hero 渲染、无横向溢出、控制台无 warning / error；截图保存到 `output/playwright/archive-detail-desktop.png` 与 `output/playwright/archive-detail-mobile.png`。
- 验证使用临时 PATH 指向既有 Node.js `v20.20.2` 直接调用本地依赖（`vitest.mjs`、`typescript/bin/tsc`、`vite/bin/vite.js`），临时 Vite 服务已停止，冒烟脚本已清理。

未完成事项与风险：

1. UI 重构已覆盖 Backstage、Albums、Practice、Archive、Archive Detail 五个实际挂载页面；剩余可重构页面：Library、Song List、Song / Album / Artist Detail、Auth、Toolbox。
2. Archive / Import 真实大列表验证仍未完成；恢复时先确认 Supabase 项目可达并登录管理员账号，不使用 service role key、不绕过 RLS。
3. 不要把 `preview`、保存到 `import_candidates` 的 `saved`、按实体拆分的 `planned` 与正式公共行 `committed` 混为同一数量。
4. 本轮 Archive Detail 改动未提交、未推送；继续前先核对 `git status` 与分支，仅按确认范围提交，避免夹带 `.tmp/archive-import-validation/`。

## 当前最终交接（2026-08-24，Archive Detail 收口后）

### 本轮完成

- Archive Detail 编辑部主题实现已提交为 `f7c2cd6`：`#archive/:id` 使用 editorial 壳，详情 hero、统计横条、条目账本与管理员表单统一为纸张编辑部视觉。
- 实现提交仅包含 `src/app/shell/AppShell.*` 与 `src/features/archive/ArchiveDetailPage.*` 5 个文件；未修改 CRUD、数据契约、Supabase、Auth、权限或 RLS。
- 两张既有 `output/playwright/archive-detail-*.png` 与 `.tmp/archive-import-validation/` 均未提交、未清理。

### 验证

- 命令级 Node.js `v20.20.2`：archive / app / App 共 6 个测试文件、53 个用例通过。
- TypeScript build 与 Vite production build 通过，仅保留既有主 chunk 超过 500 kB 警告；`git diff --check` 通过，仅提示 LF / CRLF 转换。
- Browser 插件复验：`1280x720` 与 `390x844` 下 editorial 壳生效、无横向溢出、控制台无 warning / error；点击 Archive 导航后正确进入 `#archive` 并显示激活状态。
- 当前 Guest 会话中的真实详情数据持续停在 `Loading archive collection...`；本次未重新验证 hero / 条目内容，2026-08-17 的真实内容截图仅作为历史证据。

### 当前风险

1. Archive / Import 真实大列表验证仍未完成；当前加载态进一步说明下一轮应先恢复 Supabase 连通性与管理员会话。
2. 不使用 service role key，不绕过 RLS，不把前端隐藏按钮当作权限保证。
3. 必须分别记录 `preview`、`saved`、`planned`、`committed`，不能用单一“导入数量”混称。
4. 工作区仍保留 `.tmp/archive-import-validation/` 与两张既有 Archive Detail 截图，后续提交必须继续排除这些未跟踪文件。

### 下一轮推荐任务

恢复 Archive / Import 真实大列表验证：先确认 Supabase 项目可达和管理员会话，再使用一个真实 Anontraveler 大榜单核对四类数量、重复导入及幂等性；只有确认代码缺陷后才实施最小修复。

### 下一轮推荐提示词

```text
Continue RockRoll project development.
Read only:
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- current task related directory

Current main line: Archive/Import. Stabilize the real large-list import pipeline first.
Continue the next task in docs/NEXT_TASKS.md.
Do not scan the whole repository.
Do not run npm install.
Do not do architecture refactoring.
Summarize in Chinese when done.
```

建议开启新对话，并粘贴以上提示词继续。

## 当前最终交接（2026-08-24，Library 与首批 RockRoll UI 控件后）

### 本轮完成

- `#library` 已纳入 editorial 纸张主题；hero、三格统计、资料分区、媒体资产表单、空状态与资产表格统一为当前编辑部 / 唱片档案视觉。
- 新增 RockRoll `Input`、`Textarea`、Radix `Select` 薄封装；完善 `Button` 与 `Field` 的视觉、Focus、Disabled、Error 和 ARIA 状态。Library 已全部迁移到这些公共控件及既有 `FormSection / ActionBar`。
- 新增 `@radix-ui/react-select@2.3.7`；Select 的 Primitive 组合、Portal 和键盘行为封装在 `src/components/ui/Select.tsx`，业务页面只传 `value / options / onValueChange`。
- 数据 service、媒体 CRUD、Supabase、Auth、权限、RLS、Albums 查询、封面 Storage、Archive / Import 与 Node Worker 均未修改。

### 验证

- Node.js `v20.20.2`：`npm test -- --run src/components/ui/ui.test.tsx src/app/shell/AppShell.test.tsx src/features/library/LibraryPage.test.tsx`，3 个文件、27 个用例通过。
- `npm run build` 通过；保留主 chunk 超过 500 kB 警告（约 `666.05 kB`，gzip `185.39 kB`）。
- Browser + Playwright：`1280x800` 与 `390x844` 无页面横向溢出、无控制台错误；Radix Select 的弹层主题、鼠标选项和键盘 `ArrowDown / Enter` 选择通过。
- `npm audit --omit=dev --json`：生产依赖 0 个漏洞；`git diff --check` 无空白错误，仅提示 Windows LF / CRLF 转换。

### 当前风险

1. 本轮只建立首批控件和单页增量样板，不代表全站已完成组件迁移；继续按页面推进，避免演变成自有 UI Framework。
2. build 主 chunk 警告仍存在，但性能优化排在稳定 UI 基线之后，本轮不做代码分割或查询重构。
3. `.tmp/archive-import-validation/` 与两张 `output/playwright/archive-detail-*.png` 是既有未跟踪文件，后续提交继续排除。

### 下一轮推荐任务

继续 `#songs` 页面视觉与控件收口；只在页面出现真实重复需求时完善 `SearchInput` 或下一项 Radix Primitive。

### 下一轮推荐提示词

```text
继续 RockRoll 项目 UI 重构。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/features/songs/
- src/components/ui/ 的必要文件

当前主线：完成剩余页面视觉统一，再做响应式 / 滚动 / 表格 / 页面高度收口和完整 UI 回归。
继续 docs/NEXT_TASKS.md 中的 #songs 页面任务，增量复用 RockRoll UI；不要做全站组件迁移。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、Auth、权限、RLS、Albums 查询、封面 Storage、Archive / Import 或 Node Worker。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前最终交接（2026-08-24，Songs 页面视觉与控件收口后）

### 本轮完成

- `#songs` 已统一为纸张编辑部视觉：蓝色斜体 hero、黄色档案标签、rotation 计数、账本式新增表单与带编号的曲目目录行；空状态与响应式布局同步收口。
- 新增歌曲表单复用现有 `Field / Input / Select / Button / ActionBar`；状态与难度迁移到既有 Radix `Select`。创建参数、刷新逻辑、列表链接、i18n 与 Song service 均未改变。
- 仅修改 `src/features/songs/SongListPage.tsx`、`SongListPage.css`、`SongListPage.test.tsx` 及三份状态文档；未新增依赖或共享组件。

### 验证

- Node.js `v20.20.2`：`ui.test.tsx` 与 `SongListPage.test.tsx` 共 19 个用例通过。
- `npm run build` 通过；主 chunk 约 `665.86 kB`（gzip `185.41 kB`），保留既有超过 500 kB 警告。
- Browser：`1280x800` 与 `390x844` 均无页面横向溢出、无 Vite 错误层、控制台无 warning / error；状态下拉鼠标选择与难度下拉键盘 `ArrowDown / Enter` 选择通过。
- `git diff --check` 无空白错误，仅提示 Windows LF / CRLF 转换；未运行 `npm install`。

### 风险与 Git 状态

1. Guest 数据为空，真实曲目目录行没有完成实数浏览器视觉验收；结构与已有数据渲染由定向测试覆盖。
2. production build 的主 chunk 警告仍存在，本轮未扩展为性能优化。
3. 本轮代码与文档未提交、未推送；既有 `.tmp/archive-import-validation/` 与两张 Archive Detail 截图保持未跟踪、未清理。

### 下一轮推荐任务

继续实际挂载的 `#song/:id` 详情页视觉与控件收口，只读取 `SongDetailPage.*` 和必要 RockRoll UI 文件，保持 Song CRUD、数据契约、Supabase 与权限不变。

### 下一轮推荐提示词

```text
继续 RockRoll 项目 UI 重构。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/features/songs/SongDetailPage.*
- src/components/ui/ 的必要文件

当前主线：完成剩余页面视觉统一，再做响应式 / 滚动 / 页面高度收口和完整 UI 回归。
继续 #song/:id 详情页视觉与控件收口；增量复用 RockRoll UI，不做全站迁移。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、Auth、权限、RLS、Albums 查询、封面 Storage、Archive / Import 或 Node Worker。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前最终交接（2026-08-24，Song Detail 页面视觉与控件收口后）

### 本轮完成

- `#songs` 与 `#song/:id` 统一进入 AppShell editorial 壳；详情路由继续激活 Songs 导航。
- Song Detail 的 hero、三格元数据定义列表、Notes / Related 批注区和编辑表单统一为纸张编辑部视觉；编辑表单复用现有 RockRoll UI，状态与难度使用既有 Radix `Select`。
- 未改变 Song CRUD、更新参数、删除确认、数据契约、service、Supabase、Auth、权限或 RLS；未新增依赖。

### 修改文件

- 本轮：`src/app/shell/AppShell.tsx`、`AppShell.test.tsx`、`src/features/songs/SongDetailPage.tsx`、`SongDetailPage.css`、`SongDetailPage.test.tsx`。
- 工作区另保留上一轮未提交的 `SongListPage.*` 与三份状态文档；既有 `.tmp/archive-import-validation/` 和两张 Archive Detail 截图未清理、未提交。

### 验证

- Node.js `v20.20.2`：共享 UI、AppShell、Song List、Song Detail 共 4 个测试文件、36 个用例通过。
- `npm run build` 通过；主 chunk 约 `665.50 kB`（gzip `185.40 kB`），仅保留既有超过 500 kB 警告；`git diff --check` 无空白错误，仅提示 LF / CRLF 转换。
- 应用内 Browser 控制运行时不可调用，使用项目已有 Playwright 回退验收：`1280x800`、`390x844` 下 editorial 壳、Songs 激活、返回导航、无横向溢出、无 Vite 错误层与控制台健康均通过。
- Guest 无可访问真实 Song，浏览器只到 `Song not found.`；真实 hero / 表单视觉和 Select 交互未声称通过，相关结构与更新行为由定向测试覆盖。临时 Vite 服务已停止，临时脚本已删除，截图保存在系统临时目录而非仓库。

### Git 与风险

1. 分支 `main`，当前 HEAD `7f2ea3b`，与 `origin/main` 同步；Songs 列表、Song Detail、AppShell 与文档改动均未提交、未推送。
2. 继续提交时必须排除 `.tmp/archive-import-validation/` 与 `output/playwright/archive-detail-*.png`。
3. 下一轮若没有真实 Album 数据，同样只报告可验证的壳、空态和导航，不注入假数据冒充内容验收。

### 下一轮推荐任务

继续实际挂载的 `#album/:id` 详情页视觉与控件收口，只读取 AlbumDetailPage、必要 AppShell 测试和公共 UI 文件。

### 下一轮推荐提示词

```text
继续 RockRoll 项目 UI 重构。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/features/albums/AlbumDetailPage.*
- src/app/shell/ 的必要测试
- src/components/ui/ 的必要文件

当前主线：完成剩余页面视觉统一，再做响应式 / 滚动 / 页面高度收口和完整 UI 回归。
继续 #album/:id 详情页视觉与控件收口；增量复用 RockRoll UI，不做全站迁移。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、Auth、权限、RLS、Albums 查询契约、封面 Storage、Archive / Import 或 Node Worker。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前最终交接（2026-08-24，Album Detail 页面视觉与控件收口后）

### 本轮完成

- `#album/:id` 继续使用既有 AppShell editorial 壳并保持 Library 导航激活；补充了详情路由显式回归测试，路由逻辑本身未改。
- Album Detail 的 hero、三格发行资料、Notes / Related、加载 / 空 / 错误状态统一为纸张编辑部视觉；以蓝色斜体专辑标题与黄色类型标签形成“专辑封套内页”识别点。
- 管理员编辑表单迁移到现有 `FormSection / Field / Input / Select / Textarea / Button / ActionBar`，类型使用既有 Radix `Select`；更新参数、删除确认、管理员边界与数据契约保持不变。

### 修改文件

- 本轮：`src/features/albums/AlbumDetailPage.tsx`、`AlbumDetailPage.css`、`AlbumDetailPage.test.tsx`、`src/app/shell/AppShell.test.tsx`，以及三份状态文档。
- 工作区另保留此前未提交的 Songs 列表 / 详情与 AppShell 实现改动；既有 `.tmp/archive-import-validation/` 和两张 Archive Detail 截图未清理、未提交。

### 验证

- RED：新增封套标签与公共表单控件断言按预期失败；GREEN：共享 UI、AppShell、Album Detail 共 3 个测试文件、25 个用例通过。
- TypeScript build 与 Vite production build 通过；主 chunk 约 `665.26 kB`（gzip `185.39 kB`），仅保留既有超过 500 kB 警告。
- 应用内 Browser：`1280x800` 与 `390x844` 下 editorial 壳、Library 激活、返回 `#albums`、无横向溢出、无 Vite 错误层和控制台健康均通过。
- Guest 无可访问真实 Album，使用有效但不存在的 UUID 验证到 `Album not found.`；完整详情 hero、管理员表单与 Select 浏览器交互未声称通过，结构和更新行为由定向测试覆盖。
- 未运行 `npm install`，未新增依赖，未修改 Albums 查询契约、封面 Storage、Supabase、Auth、权限、RLS、Archive / Import 或 Node Worker。

### Git 与风险

1. 分支 `main`，本轮 Album Detail 与此前 Songs / AppShell / 文档改动均未提交、未推送。
2. 后续提交必须继续排除 `.tmp/archive-import-validation/` 与 `output/playwright/archive-detail-*.png`。
3. 下一轮需要真实 Album 管理员会话时再补浏览器内容 / 表单验收，不使用假数据冒充真实结果。

### 下一轮推荐任务

从剩余实际挂载详情页中选择 Artist Detail 作为下一最小 UI 切片；先以三份状态文档确认文件范围，再继续视觉与公共控件收口。

### 下一轮推荐提示词

```text
继续 RockRoll 项目 UI 重构。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- 下一任务相关页面文件
- src/components/ui/ 的必要文件

当前主线：完成剩余页面视觉统一，再做响应式 / 滚动 / 页面高度收口和完整 UI 回归。
从 docs/NEXT_TASKS.md 选择下一个实际挂载详情页的最小 UI 切片；增量复用 RockRoll UI，不做全站迁移。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、Auth、权限、RLS、Albums 查询契约、封面 Storage、Archive / Import 或 Node Worker。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 当前最终交接（2026-08-24，Artist Detail 页面视觉与控件收口后）

### 本轮完成

- `#artist/:id` 已纳入 AppShell editorial 壳；Artist Detail 的 hero、国家标签、生涯资料账本、Timeline / Notes / Related 与编辑表单统一为纸张编辑部视觉。
- 编辑表单迁移到既有 `FormSection / Field / Input / Textarea / Button / ActionBar`；Artist CRUD 参数、重载、删除确认、返回路由、service、Supabase 与 RLS 均未改变。
- 本轮修改 `src/app/shell/AppShell.*`、`src/features/artists/ArtistDetailPage.*` 与三份状态文档；工作区另保留此前未提交的 Songs List、Song Detail、Album Detail 改动。

### 验证

- RED：Artist editorial 壳、国家 folio 与公共表单控件断言按预期失败；GREEN：共享 UI、AppShell、Artist Detail 共 3 个测试文件、28 个用例通过。
- `npm run build` 通过；主 chunk 约 `665.14 kB`（gzip `185.34 kB`），仅保留既有超过 500 kB 警告；`git diff --check` 无空白错误。
- 应用内 Browser 通过真实 public Artist `13th Floor Elevators` 验证 `1280x800` / `390x844`：editorial 壳、长标题、国家标签、资料账本、详情区、移动端编辑表单、无页面横向溢出、无控制台 warning / error；返回 `#artists` 后按现有路由进入 Backstage。
- 已用 `view_image` 对照既有 `output/playwright/archive-detail-desktop.png` 与本轮桌面 / 移动截图，纸张背景、蓝色主标题、黄色标签、黑色分隔线、开放式分区和响应式节奏一致；未新增可见文案。

### Git 与风险

1. 分支 `main`，HEAD `7f2ea3b`，本轮与此前 Songs / Album Detail / AppShell / 文档改动均未提交、未推送。
2. `.tmp/archive-import-validation/` 与 `output/playwright/archive-detail-*.png` 仍为既有未跟踪文件，未清理、未提交。
3. Browser 暴露既有权限缺口：Guest 可见 Artist Edit / Delete，Artist service 写操作缺少管理员 guard；RLS 是最后防线，但 UI / service 与 `docs/PERMISSIONS.md` 不一致。本轮没有越过限定范围修改权限，下一轮应独立修复并补三层测试。

### 下一轮推荐任务

单独收口 Artist 管理员写权限：先明确 anon / authenticated user / admin 的可见、可读、更新、删除和失败提示矩阵，再补 UI 与 service RED 测试，核对现有 RLS 后实施最小修复。

### 下一轮推荐提示词

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- docs/PERMISSIONS_AUDIT.md
- src/features/artists/
- 既有管理员角色判断与最小相关 migration

当前优先任务：修复 Artist 写权限三层不一致。
先写清 anon / authenticated user / admin 权限矩阵，再补 UI 与 service RED 测试；核对现有 RLS 后做最小修复。
不要扫描整个仓库。
不要运行 npm install。
不要使用 service role key，不要绕过 RLS，不要做架构重构。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## Artist 权限三层收口交接（2026-08-24）

### 本轮完成

- Artist List 的新增表单、Artist Detail 的 Edit / Delete 和编辑表单均改为仅管理员可见；角色查询失败时保持 anonymous 只读。
- Artist service 的 Create / Update / Delete 在写库前校验 session 与 `profiles.role = 'admin'`，Guest / 普通用户统一返回“无权执行此操作”；本地 demo Artist 不再保留写入旁路。
- 核对既有 `20260708064649_restrict_public_library_writes_to_admin.sql`：artists INSERT / UPDATE / DELETE 均为 admin-only，UPDATE 具备 `USING` 与 `WITH CHECK`；未新增 migration，public SELECT 未改。

### 修改文件

- `src/features/artists/ArtistListPage.tsx`
- `src/features/artists/ArtistListPage.test.tsx`
- `src/features/artists/ArtistDetailPage.tsx`
- `src/features/artists/ArtistDetailPage.test.tsx`
- `src/features/artists/artists.service.ts`
- `src/features/artists/artists.service.test.ts`
- `docs/PERMISSIONS.md`
- `docs/PERMISSIONS_AUDIT.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：新增 3 个权限用例分别因 UI 入口仍暴露、service 仍只校验登录而失败。
- GREEN：`npm test -- --run src/features/artists/ArtistListPage.test.tsx src/features/artists/ArtistDetailPage.test.tsx src/features/artists/artists.service.test.ts`，3 个文件、24 个用例通过。
- `npm run build` 通过；主 chunk 约 `665.40 kB`（gzip `185.29 kB`），仅保留既有超过 500 kB 警告；`git diff --check` 通过，仅有 Windows LF / CRLF 提示。尚未使用真实远端三类账号验证 RLS。
- 分支 `main`；工作区包含此前未提交的 Songs / Album / AppShell / Artist 视觉改动，本轮未提交、未推送，未触碰既有未跟踪输出。

### 下一轮推荐提示词

```text
继续 RockRoll 项目 UI 重构。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/features/auth/ 当前任务必要文件
- src/components/ui/ 的必要文件

Artist 权限三层收口已完成；继续 docs/NEXT_TASKS.md 的 Auth 实际挂载页面最小 UI 切片。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、RLS、Archive / Import 或数据契约，不要做架构重构。
未经用户要求不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## Auth 页面最小 UI 切片交接（2026-08-24）

### 本轮完成

- `#auth` 纳入现有 AppShell editorial 纸张主题，页面形成桌面双栏、移动单栏的私人音乐档案登记页。
- Auth 的标题、输入、字段和操作区复用既有 `SectionHeading / Field / Input / Button / ActionBar`；登录、注册、找回密码、Magic Link、密码恢复、登录后状态、登出和 smoke test 行为未改。
- 页面补齐消息 / 错误提示、键盘 Focus、长邮箱换行、移动端按钮堆叠和 reduced-motion 样式。

### 修改文件

- `src/features/auth/AuthPage.tsx`
- `src/features/auth/AuthPage.css`
- `src/features/auth/AuthPage.test.tsx`
- `src/app/shell/AppShell.tsx`
- `src/app/shell/AppShell.test.tsx`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：`#auth` editorial 壳和 Auth 公共控件结构断言按预期失败；GREEN：AuthPage、AppShell 共 2 个测试文件、32 个用例通过。
- `npm run build` 通过；主 chunk 约 `666.42 kB`（gzip `185.46 kB`），仅保留既有超过 500 kB 警告；目标 `git diff --check` 通过，仅有 Windows LF / CRLF 提示。
- 应用内 Browser 在 `1280x800` / `390x844` 通过页面身份、非空内容、无 Vite 错误层、控制台健康、无横向溢出与注册模式切换检查；未提交登录、注册或找回密码请求。
- 分支 `main`；工作区包含此前未提交的 Songs / Album / Artist / AppShell / 权限与文档改动，本轮未提交、未推送，既有未跟踪输出未处理。

### 下一轮推荐提示词

```text
继续 RockRoll 项目 UI 重构。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/features/toolbox/ 当前任务必要文件
- src/components/ui/ 的必要文件

Auth 页面最小 UI 切片已完成；继续 docs/NEXT_TASKS.md 的 Toolbox 实际挂载页面最小 UI 切片。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、Auth、权限、RLS、Archive / Import、Toolbox 业务计算或数据契约，不要做架构重构。
未经用户要求不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## Toolbox 页面最小 UI 切片交接（2026-08-24）

### 本轮完成

- `#toolbox` 纳入现有 AppShell editorial 纸张主题；Toolbox 导航保持激活，hero、三步流程、PDF 输入区、MusicXML 检查区、分析结果和错误状态完成蓝 / 黄 / 黑编辑部视觉收口。
- 文件输入与操作区迁移到既有 `Input / Button / ActionBar / Field`；PDF 解析、六线谱与节奏分析、MusicXML 生成 / 下载、错误重试和全部数据结构未改。
- 首次移动端验收发现 `390px` 下工作区横向溢出；通过收紧单列网格、文件输入宽度和移动标题字号修复，桌面布局未受影响。

### 修改文件

- `src/app/shell/AppShell.tsx`
- `src/app/shell/AppShell.test.tsx`
- `src/features/toolbox/ToolboxPage.tsx`
- `src/features/toolbox/ToolboxPage.css`
- `src/features/toolbox/ToolboxPage.test.tsx`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：`#toolbox` editorial 壳、公共文件输入和操作按钮断言按预期失败；GREEN：`npm test -- --run src/app/shell/AppShell.test.tsx src/features/toolbox/ToolboxPage.test.tsx`，2 个文件、20 个用例通过。
- `npm run build` 通过；主 chunk 约 `666.42 kB`（gzip `185.46 kB`），仅保留既有超过 500 kB 警告；目标 `git diff --check` 通过，仅有 Windows LF / CRLF 提示。
- 应用内 Browser 在 `1280x800` / `390x844` 通过页面身份、非空内容、editorial 壳、Toolbox 激活、无错误层、控制台健康和无横向溢出检查；本地 PDF 选择后分析按钮启用，分析失败提示可见且下载保持禁用。
- `view_image` 已对照 `output/playwright/archive-detail-desktop.png` 与最终 Toolbox 桌面 / 移动截图；纸张、蓝 / 黄 / 黑色彩、标题层级、账本分隔和开放式容器一致，首屏文案无增删。
- 分支 `main`，HEAD `7f2ea3b` 与 `origin/main` 同步；当前工作区包含此前未提交的 Songs / Album / Artist / Auth / Artist 权限 / AppShell / 文档改动，本轮未提交、未推送，既有未跟踪输出未处理。

### 下一轮推荐提示词

```text
继续 RockRoll 项目 UI 收口。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/app/shell/AppShell.tsx
- src/app/shell/AppShell.css
- src/app/shell/AppShell.test.tsx

剩余页面视觉统一已完成；开始响应式 / 滚动 / 页面高度收口的第一个小切片。
优先修复 AppShell 移动端横向导航：进入实际路由时当前激活项应在窄屏可见，同时保持导航顺序、路由归属和桌面布局不变。
先写窄屏行为断言，再做最小修复。
不要扫描整个仓库。
不要运行 npm install。
不要修改业务页面、Supabase、Auth、权限、RLS、Archive / Import 或数据契约，不要做架构重构。
未经用户要求不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## AppShell 移动端激活导航收口交接（2026-08-24）

### 本轮完成

- AppShell 为当前激活导航项增加引用；在 `900px` 及以下视口进入或切换路由时，使用 `scrollIntoView({ block: 'nearest', inline: 'nearest' })` 保证激活项进入横向可视区。
- 逻辑只随 `currentHash` 变化运行，桌面端直接退出；导航顺序、路由判断、现有横向滚动 CSS 与业务页面均未改变。

### 修改文件

- `src/app/shell/AppShell.tsx`
- `src/app/shell/AppShell.test.tsx`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：新增窄屏用例因没有调用 `scrollIntoView` 准确失败，14 个旧用例通过；GREEN：AppShell 15 个用例全部通过。
- `npm run build` 通过；主 chunk 约 `666.63 kB`（gzip `185.55 kB`），仅保留既有超过 500 kB 警告。
- 应用内 Browser 在 `390x844` 直接进入 `#toolbox` 后测得 Toolbox 完整可见、导航 `scrollLeft=65`；点击 Backstage 后激活项完整可见且 `scrollLeft=0`。`1280x800` 下 Toolbox 完整可见且 `scrollLeft=0`；两种视口均无页面横向溢出、Vite 错误层或 console warning / error。
- 未运行 `npm install`，未修改 CSS、业务页面、Supabase、Auth、权限、RLS、Archive / Import 或数据契约。本轮未提交、未推送；工作区原有累计改动与既有未跟踪输出保持不动。

### 下一轮推荐提示词

```text
继续 RockRoll 项目 UI 收口。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/app/shell/AppShell.tsx
- src/app/shell/AppShell.css
- src/app/shell/AppShell.test.tsx

AppShell 移动端激活导航自动可见已完成；继续响应式 / 滚动 / 页面高度收口的第二个小切片。
先只读核对 AppShell 的移动端页面高度与主内容滚动行为，只有复现真实问题后才选择一个问题修复。
先写行为断言，再做最小改动；不要一次性审计全部页面。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约，不要做架构重构。
未经用户要求不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## Practice 桌面统计横条收口交接（2026-08-25）

### 本轮完成

- 按用户最新决定暂缓移动端任务，转为桌面端 UI 收口。
- `1280x800` 主路由轻量冒烟定位到 `#practice` 的统计横条页面级横向溢出：最后一个长值被 nowrap 撑出五列网格。
- 为统计值增加 `practice-statistics__value` 样式钩子并允许长值收缩换行；统计模型、语义结构、五列布局与 CRUD 保持不变。

### 修改文件

- `src/features/practice/PracticeHistoryPage.tsx`
- `src/features/practice/PracticeHistoryPage.css`
- `src/features/practice/PracticeHistoryPage.test.tsx`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：新增结构断言因统计值缺少样式钩子准确失败；GREEN：PracticeHistoryPage 12 个用例通过。
- `npm run build` 通过；主 chunk 约 `666.67 kB`（gzip `185.56 kB`），仅保留既有超过 500 kB 警告。
- 应用内 Browser 在 `1280x800` 验证修复前文档宽度 `1283px > 1265px`，修复后 `1265px === 1265px`；最后一个统计值完整位于网格内，Songs → Practice 交互后 Practice 激活且无横向溢出，console 无 warning / error。
- 本轮按用户要求未做移动端验证。未运行 `npm install`，未修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未提交、未推送，既有累计改动与未跟踪输出保持不动。

### 下一轮推荐提示词

```text
继续 RockRoll 项目桌面端 UI 收口。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- 复现后对应的单个页面目录

用户暂时不需要移动端；不要继续移动端适配、页面高度或滚动任务。
继续桌面端稳定基线，一次只定位并修复一个可复现问题。
优先在 1280x800 只读核对实际页面的内部表格滚动、Focus 与首屏高度；无问题不修改。
复现后先补 RED 断言，再做最小修复。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约，不要做架构重构。
未经用户要求不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## Library 桌面表格键盘区域收口交接（2026-08-25）

### 本轮完成

- 按用户最新决定继续只做桌面端 UI 收口，未恢复移动端任务。
- `#library` 的宽表格内部滚动容器新增本地化可访问名称、`region` 语义和 `tabIndex=0`，键盘可直接进入滚动区域。
- 新增 `focus-visible` 轮廓；表格列、数据加载、创建表单、服务调用和权限逻辑保持不变。

### 修改文件

- `src/features/library/LibraryPage.tsx`
- `src/features/library/LibraryPage.css`
- `src/features/library/LibraryPage.test.tsx`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：新增的命名 region / tabindex 断言按预期失败，7 个旧用例通过；GREEN：LibraryPage 8 个用例全部通过。
- `npm run build` 通过；主 chunk 约 `666.74 kB`（gzip `185.58 kB`），仅保留既有超过 500 kB 警告；目标 `git diff --check` 无空白错误。
- 应用内 Browser 在 `1280x800` 验证 Archive → Library 导航、输入框焦点环和页面无横向溢出（`1265px === 1265px`）。当前 Guest 数据为空，浏览器未渲染真实表格；没有伪造数据，因此表格滚动容器的可聚焦结构仅由含数据测试夹具完成验证。
- 本轮未做移动端验证，未运行 `npm install`，未修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未提交、未推送，既有累计改动与未跟踪输出保持不动。

### 下一轮推荐提示词

```text
继续 RockRoll 项目桌面端 UI 收口。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- 复现后对应的单个页面目录

用户暂时不需要移动端；不要继续移动端适配、页面高度或滚动任务。
Library 宽表格键盘滚动区域已收口；继续桌面端稳定基线，一次只定位并修复一个可复现问题。
优先选择可用真实页面状态验证的 Focus、首屏高度或内部滚动问题；无问题不修改。
复现后先补 RED 断言，再做最小修复。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约，不要做架构重构。
未经用户要求不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## Albums 桌面筛选器交互重做交接（2026-08-25）

### 本轮完成

- 响应浏览器批注，重做 `#albums` 的合集分类与曲风筛选器；当前值改由明确按钮持续显示，搜索移入展开弹层。
- 新增打开态、悬停态、可见焦点、已选勾选、选项数量、无结果提示和随视口高度收缩的内部滚动列表。
- 弹层自动聚焦搜索，两个筛选器互斥打开；支持外部关闭和 Esc 关闭并返回触发按钮。合集加载、曲风 service 过滤、分页与页面数据未改变。

### 修改文件

- `src/features/albums/AlbumListPage.tsx`
- `src/features/albums/AlbumListPage.css`
- `src/features/albums/AlbumListPage.test.tsx`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：7 个新交互预期按计划失败，11 个旧用例通过；GREEN：AlbumListPage 18 个用例全部通过。
- `npm run build` 通过；主 chunk 约 `669.24 kB`（gzip `185.91 kB`），仅保留既有超过 500 kB 警告；目标 `git diff --check` 无空白错误。
- 应用内 Browser 在 `http://localhost:5173/#albums`、`1280x720` 使用真实 14 个合集与曲风验证：搜索空结果、Esc 焦点回退、选择“厄运金属”、恢复“全部曲风”通过；弹层底部 `713.8px <= 720px`，无页面横向溢出、无 console warning / error。
- 用户暂时不需要移动端，本轮未做移动端验证。未运行 `npm install`，未修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未提交、未推送，既有累计改动与未跟踪输出保持不动。

### 下一轮推荐提示词

```text
继续 RockRoll 项目桌面端 UI 收口。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/features/albums/AlbumListPage.tsx
- src/features/albums/AlbumListPage.css
- src/features/albums/AlbumListPage.test.tsx

用户暂时不需要移动端；不要继续移动端适配。
Albums 合集分类与曲风筛选已改为按钮 + 弹层搜索；先根据用户的新批注继续做最小调整。
若没有新批注，再选择一个可在真实桌面页面状态中复现的问题，不做全站审计。
先补 RED 断言，再做最小修复。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约，不要做架构重构。
未经用户要求不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## Albums 筛选器中文界面统一交接（2026-08-25）

### 本轮完成

- 按计划先只读检查 Songs 与 Archive；Songs 没有真实列表数据，Archive 搜索属于新增功能，两处均未改动。
- `#albums` 中文界面中合集筛选残留的硬编码英文已全部接入 i18n；曲风筛选新增的操作、搜索、数量与空结果文案也同步统一。
- 可见文案和 ARIA 名称使用同一消息键；搜索、选择、Esc、分页和 service 调用逻辑保持不变。

### 修改文件

- `src/i18n/messages.ts`
- `src/features/albums/AlbumListPage.tsx`
- `src/features/albums/AlbumListPage.test.tsx`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：中文界面新增断言按预期失败，18 个旧用例通过；GREEN：AlbumListPage 19 个用例全部通过。
- `npm run build` 通过；主 chunk 约 `670.44 kB`（gzip `186.05 kB`），仅保留既有超过 500 kB 警告；目标 `git diff --check` 无空白错误。
- 新开 Browser 页面在 `http://localhost:5173/#albums`、`1280x720` 使用真实 14 个合集验证：“合集分类 / 浏览 / 搜索合集 / 选择一项”、“按曲风筛选 / 筛选”显示正确，搜索“2000”命中真实合集，Esc 焦点回退；无错误层、无 console warning / error、无页面横向溢出。
- 用户暂时不需要移动端，本轮未做移动端验证。未运行 `npm install`，未修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未提交、未推送，既有累计改动与未跟踪输出保持不动。

### 下一轮推荐提示词

```text
继续 RockRoll 项目桌面端 UI 收口。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- 用户批注对应的单个 feature 目录

用户暂时不需要移动端；不要继续移动端适配。
Albums 筛选交互与中文文案已收口；优先根据用户新的浏览器批注做最小调整。
如没有新批注，再选择一个可在真实桌面页面状态中复现的 Focus、首屏或内部滚动问题；无问题不改，不新增产品功能。
先补 RED 断言，再做最小修复。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约，不要做架构重构。
未经用户要求不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## Albums 筛选器 Element 风格收敛交接（2026-08-25）

### 本轮完成

- 根据用户批注，参考 Element Plus Select 的基础交互与视觉层级，在现有 React / CSS 内收敛 Albums 两个筛选器，没有引入 UI 框架或新依赖。
- 移除触发器中的“浏览 / 筛选”和弹层中的选项数量、“选择一项”；改为白底细边框、轻量聚焦环、明确箭头、中性弹层阴影、紧凑搜索与浅色 hover / selected 反馈。
- 独立搜索、自动聚焦、面板互斥、Esc 焦点回退、外部关闭、选择结果与筛选业务逻辑均保持不变。

### 修改文件

- `src/features/albums/AlbumListPage.tsx`
- `src/features/albums/AlbumListPage.css`
- `src/features/albums/AlbumListPage.test.tsx`
- `src/i18n/messages.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：精简结构断言按预期因旧动作词失败；GREEN：AlbumListPage 19 个用例全部通过。
- `npm run build` 通过；主 chunk 约 `669.34 kB`（gzip `185.90 kB`），仅保留既有超过 500 kB 警告；目标 `git diff --check` 无空白错误。
- 应用内 Browser 在桌面端使用真实合集验证：搜索“200”命中两个合集，选择“2000年度专辑”后触发器更新、面板关闭、页面切换为 33 张专辑；未观察到 Vite 错误层。
- 用户暂时不需要移动端，本轮未做移动端验证。未运行 `npm install`，未修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；当前 `main` 分支的累计改动未提交、未推送。

### 下一轮推荐提示词

```text
继续 RockRoll 项目桌面端 UI 收口。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- 用户批注对应的单个 feature 目录

用户暂时不需要移动端；不要继续移动端适配。
Albums 两个筛选器已参考 Element Plus Select 收敛为轻量 Select 风格，未引入新依赖；优先根据用户的新批注做最小调整。
如没有新批注，再选择一个可在真实桌面页面状态中复现的问题；无问题不改，不新增产品功能。
先补 RED 断言，再做最小修复。
不要扫描整个仓库。
不要运行 npm install。
不要修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约，不要做架构重构。
未经用户要求不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 自研服务端 Phase 0 交接（2026-08-25）

### 本轮完成

- 用户确认采用“自研 RockRoll API，第一阶段继续使用 Supabase PostgreSQL / Auth / Storage”的方案。
- 新增 Node.js 20 + TypeScript + Fastify 服务端骨架，包含独立配置、进程入口、健康检查、统一错误响应、404 契约和 500 错误脱敏。
- 新增服务端计划与架构决策，固定 Archive / Import admin-only 权限矩阵和分阶段迁移顺序；尚未接入 JWT、数据库或任何写入口。
- 为 Node 环境测试给既有 jsdom 全局初始化增加环境判断，浏览器测试行为保持不变。

### 修改文件

- `server/src/app.ts`
- `server/src/config.ts`
- `server/src/index.ts`
- `server/test/app.test.ts`
- `server/test/config.test.ts`
- `server/tsconfig.json`
- `package.json`
- `package-lock.json`
- `.env.example`
- `src/test/setup.ts`
- `README.md`
- `docs/BACKEND_PLAN.md`
- `docs/DECISIONS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- `npm test -- --run server/test src/features/albums/AlbumListPage.test.tsx`：3 个文件、24 个用例通过，其中服务端 5 个、Albums 19 个。
- `npm run server:build` 与 `npm run build` 通过；前端仍只有既有主 chunk 超过 500 kB 警告。
- 临时启动 `node server/dist/index.js` 后，真实 `GET http://127.0.0.1:8787/health` 返回 `{ data: { service: "rockroll-api", status: "ok" } }`，进程随后已结束。
- `npm audit --omit=dev` 为 0；完整审计的 2 个 high 来自 Vite 既有传递依赖，HEAD 锁文件版本相同，本轮未升级前端工具链。
- JWT/admin guard、Supabase 数据访问、CORS 与前端 API 接入均未实现；不得把当前健康服务当作鉴权或 Import 已迁移。当前 `main` 累计改动未提交、未推送。

### 下一轮推荐提示词

```text
继续 RockRoll 自研服务端 Phase 1。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/BACKEND_PLAN.md
- docs/PERMISSIONS.md
- server/
- 现有 Auth 中确认 session/JWT 契约所需的最小文件

实现 Supabase JWT 请求认证和 anon / user / admin 请求上下文。
先补测试：缺 Token 401、无效 Token 401、普通用户访问 admin 路由 403、管理员允许。
不要开始 Archive Import 业务迁移。
不要扫描整个仓库。
不要使用 service role key，不要绕过 RLS，不要修改历史 migration。
不要引入 ORM、队列、Redis或新框架。
除非依赖清单变化，不要运行 npm install。
未经用户要求不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 数据迁移计划交接（2026-08-25）

### 本轮完成

- 用户确认最终目标为完全移除 Supabase 运行时依赖；此前“继续 Supabase JWT”的下一步已取消。
- 新增完整数据迁移计划：身份、PostgreSQL 业务数据、Import 临时数据、Storage、权限矩阵、只读审计、两次演练、停写切换、观察期和回滚。
- 服务端路线同步改为：先只读迁移审计，再建立自建 PostgreSQL 与用户 / Session，然后执行数据和 Storage 演练，最后迁移 Archive Import。
- 本轮只有文档变更；未接触真实数据库、Auth 或 Storage，未执行导出、复制、删除或权限修改。

### 修改文件

- `docs/DATA_MIGRATION_PLAN.md`
- `docs/BACKEND_PLAN.md`
- `docs/DECISIONS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- 已对照现有 migration 中的 profiles、artists、albums、genres、songs、practice、media、archive、external source 与 import_* 表范围，以及现有权限矩阵。
- 迁移计划明确保留 UUID / owner / admin / rank，密码采用重置，文件使用 manifest + SHA-256；禁止自动合并匿名账号、双端同时写入或未经授权删除源数据。
- 文档-only 任务未运行测试和构建；`git diff --check` 作为本轮唯一必要验证。
- 真实数据规模、匿名账号数量、Storage bucket、线上 schema 漂移和可接受停写窗口仍未知，必须通过下一阶段只读审计确认。

### 下一轮推荐提示词

```text
继续 RockRoll 数据迁移 Phase A 只读审计。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/DATA_MIGRATION_PLAN.md
- docs/PERMISSIONS.md
- supabase/migrations/
- server/

先设计只读审计报告格式和离线可测试的审计脚本。
审计范围包括数据库结构、逐表统计、用户/匿名/admin 数量、owner/visibility/status 分布和 Storage 对象清单。
不要复制或修改真实数据，不要创建目标用户，不要移动文件。
不要使用 service role key，不要打印数据库连接串、Token、Cookie 或私有文件 URL。
真实源库审计必须等用户通过本地环境变量提供只读凭据。
不要扫描整个仓库，不要修改历史 migration，不要引入 ORM、队列、Redis 或新框架。
除非依赖清单变化，不要运行 npm install。
未经用户要求不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## Data Migration Phase A 离线审计设计交接（2026-08-25）

### 本轮完成

- 新增只读 `psql` 审计脚本，使用 `SET TRANSACTION READ ONLY`、statement / lock timeout 和结尾 `ROLLBACK`；动态语句仅执行 `SELECT count/min/max/group by`。
- 新增纯 TypeScript 审计报告生成器，报告只接收结构和聚合统计，并拦截常见凭据字段、私有路径字段、连接 URL 与 JWT 形态字符串。
- 新增报告格式文档，明确真实报告包含与禁止包含的字段、异常级别、角色检查及离线 / 真实审计分界。
- 新增脱敏 fixture 定向测试；没有连接真实数据库、Auth 或 Storage。

### 修改文件

- `server/src/migration-audit/report.ts`
- `server/src/migration-audit/readonly-audit.sql`
- `server/test/migration-audit.test.ts`
- `docs/DATA_MIGRATION_AUDIT_FORMAT.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- `npm test -- --run server/test/migration-audit.test.ts`：1 个测试文件、5 个用例通过。
- `npm run server:build`：通过。
- 目标 `git diff --check`：通过。
- SQL 尚未在真实 Supabase PostgreSQL 上执行；`auth.users.is_anonymous` 和 Storage metadata 结构可能发生线上漂移，必须在只读角色下先验证。
- 真实容量、匿名账号、管理员 UUID、Schema 漂移、异常数量和停写窗口均未采集；离线 fixture 不能替代真实审计。
- 未运行 `npm install`，未修改历史 migration、权限、RLS、Auth、Archive / Import 数据契约或依赖；未提交、未推送。

### 下一轮推荐提示词

```text
继续 RockRoll 数据迁移 Phase A 真实只读审计准备。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/DATA_MIGRATION_PLAN.md
- docs/DATA_MIGRATION_AUDIT_FORMAT.md
- docs/PERMISSIONS.md
- supabase/migrations/
- server/

我会通过本地环境变量提供只读数据库凭据，并另行确认 Storage 元数据只读访问方式。
先验证数据库角色不是 superuser、没有 BYPASSRLS、没有写权限；禁止回显凭据。
只执行结构与聚合审计，不输出邮箱、对象路径、私有 URL 或 payload，不下载对象。
若真实 schema 与脚本假设不一致，先报告差异并只做最小适配，不修改历史 migration。
真实报告保存到 Git 之外的私有位置；不要复制数据、创建目标用户或移动文件。
不要运行 npm install，不要提交、不要推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## Data Migration Phase A 真实审计预检准备交接（2026-08-25）

### 本轮完成

- 新增只读数据库角色预检 SQL，检查可继承 superuser / `BYPASSRLS`、目标 relation owner、目标表 SELECT、table / sequence 写权限，以及 schema / database CREATE。
- 预检只输出布尔值和授权数量；不会输出角色名、连接信息或对象明细，且只有 `preflight_passed = t` 才允许继续正式聚合审计。
- 审计格式文档已补充标准 libpq 环境变量、Git 外私有报告目录和预检失败即停止的边界。
- 本轮使用 `rockroll-permission-rls-guard` 固定只读权限边界；没有改变 anon / user / admin 权限矩阵、RLS 或历史 migration。

### 修改文件

- `server/src/migration-audit/readonly-role-preflight.sql`
- `server/test/migration-audit.test.ts`
- `docs/DATA_MIGRATION_AUDIT_FORMAT.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：新增测试先因预检 SQL 不存在而准确失败；GREEN：`npm test -- --run server/test/migration-audit.test.ts` 为 1 个文件、6 个用例通过。
- `npm run server:build` 通过；目标 `git diff --check` 通过。
- 当前机器未检测到标准审计数据库环境变量，也没有 `psql`；Storage 元数据只读访问方式尚未确认。因此 SQL 只完成静态与离线测试，未在真实 PostgreSQL 上解析或执行。
- 未连接真实数据库 / Auth / Storage，未读取、复制、下载或修改真实数据；未运行 `npm install`，未改依赖、历史 migration、权限矩阵或 RLS，未提交、未推送。

### 下一轮推荐提示词

```text
继续 RockRoll 数据迁移 Phase A 真实只读审计。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/DATA_MIGRATION_PLAN.md
- docs/DATA_MIGRATION_AUDIT_FORMAT.md
- docs/PERMISSIONS.md
- server/src/migration-audit/
- server/test/migration-audit.test.ts

我会在本地进程环境中提供标准 PG* 只读数据库变量，并确认 Storage 元数据只读访问方式；不要回显任何值。
先确认 psql 可用，再执行 readonly-role-preflight.sql；只有 preflight_passed = t 才执行 readonly-audit.sql。
预检失败立即停止，不使用 service role、不切换高权限角色、不绕过 RLS。
真实输出保存到 Git 工作区之外的私有目录，不输出邮箱、对象路径、私有 URL、payload 或凭据，不下载对象。
先报告 schema 漂移、auth.users.is_anonymous 与 Storage metadata 差异；需要适配时只改审计脚本，不改历史 migration。
不要运行 npm install，不要提交、不要推送，不进入数据复制、用户创建、Storage 迁移或 Phase B。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 自建 PostgreSQL 正式库接入交接（2026-08-25）

### 本轮完成

- Supabase 完整备份已恢复到本机 `rockroll_migration` 并逐表核对；本机另建干净的 `rockroll_app`，后续应用不再使用 Supabase 运行时。
- 新建受限 `rockroll_runtime`：非 superuser、非 `BYPASSRLS`、不能建库或建角色，只能连接 `rockroll_app`，不能连接迁移快照。
- RockRoll API 新增 PostgreSQL 连接和脱敏的 `GET /health/database`；真实本机连接验证通过，临时 API 进程已关闭。
- 本轮使用 `rockroll-permission-rls-guard` 保持现有 anon / user / admin 权限矩阵，没有扩大普通用户或运行角色权限；使用 `rockroll-session-handoff` 固定下一步为自建身份与 Session，不再回到 Supabase JWT。

### 修改文件

- `.env.example`
- `package.json`
- `package-lock.json`
- `server/src/database.ts`
- `server/src/config.ts`
- `server/src/app.ts`
- `server/src/index.ts`
- `server/test/app.test.ts`
- `server/test/config.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：数据库配置与健康接口新增测试准确失败；GREEN：`npm test -- --run server/test/app.test.ts server/test/config.test.ts` 为 2 个文件、8 个用例通过。
- `npm run server:build` 通过；真实 `/health` 与 `/health/database` 均返回 `ok`，Docker PostgreSQL 容器保持 healthy。
- `rockroll_app` 当前仍是干净空库，尚未创建自有用户、Session 或业务表；前端仍直接调用 Supabase，尚不能切换到新 API。
- 迁移快照继续保留；没有删除或改写云端数据，没有把真实数据库密码写入仓库、文档或日志。
- 本轮因新增 Node PostgreSQL 驱动运行了 `npm install`；未引入 ORM、迁移框架、队列或 Docker 编排，未提交、未推送。

### 下一轮推荐提示词

```text
继续 RockRoll 脱离 Supabase 的后端迁移。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/DATA_MIGRATION_PLAN.md
- docs/PERMISSIONS.md
- server/

当前本机 Docker PostgreSQL 已有只读迁移快照 rockroll_migration 和干净正式库 rockroll_app；RockRoll API 的 /health/database 已真实连接通过。
下一步只设计并实现第一组自有数据库 migration：migration ledger、users、credentials、sessions、password reset tokens。
保留源用户 UUID、邮箱验证状态、创建时间和 profiles.role；不要复制 Supabase password hash，密码走自有重置流程，不自动提升管理员。
migration 使用管理连接；运行时 rockroll_runtime 继续保持非 superuser、非 BYPASSRLS、不可访问迁移快照。
先补测试再实现，不改前端，不迁移 Archive / Import，不删除云端或迁移快照，不扫描整个仓库，不提交、不推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 自建身份数据库基础 migration 交接（2026-08-25）

### 本轮完成

- 新增专用管理连接 migration runner，使用事务、advisory lock、`rockroll_meta.schema_migrations` 与 SHA-256 校验和；缺少管理连接或误与运行连接相同会直接失败。
- 首个 migration 创建 `rockroll_auth.users`、`credentials`、`sessions`、`password_reset_tokens`。默认角色为 `user`；迁移用户允许暂时无凭据；Session / 重置只存 32 字节 Token 哈希并保留过期、撤销和单次使用字段。
- migration 已真实应用到本机 `rockroll_app`，重复执行正确跳过；`public` 与 `rockroll_runtime` 没有身份 schema / table 权限。
- 未从迁移快照复制两个用户，未复制 Supabase password hash，未创建真实凭据、Session 或重置 Token，未修改前端、业务表、云端数据或迁移快照。

### 修改文件

- `.env.example`
- `package.json`
- `server/src/migrate.ts`
- `server/src/migrations/runner.ts`
- `server/src/migrations/identity-foundation.ts`
- `server/test/migrations.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：`npm test -- --run server/test/migrations.test.ts` 因 migration 模块不存在而准确失败；GREEN：5 个新用例通过。
- `npm test -- --run server/test`：4 个测试文件、19 个用例通过；`npm run server:build` 通过；目标 `git diff --check` 无空白错误。
- 真实 migration：首次 `1 applied / 0 skipped`，第二次 `0 applied / 1 skipped`；账本校验和长度 64，5 张 meta / auth 表存在。
- 权限实查：`public` 无 `rockroll_auth` usage；`rockroll_runtime` 无 schema usage、users SELECT 或 sessions INSERT。当前 API 仍只能做健康检查，不能把身份表存在视为登录、Session 或密码重置已可用。
- 当前 `main@7f2ea3b` 与 `origin/main` 同步起点上的累计工作区改动未提交、未推送；本地 `rockroll_app` 已新增本轮 schema，`rockroll_migration` 快照和云端数据保持不变。

### 下一轮推荐提示词

```text
继续 RockRoll 脱离 Supabase 的后端迁移。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/DATA_MIGRATION_PLAN.md
- docs/PERMISSIONS.md
- server/

本机 rockroll_app 已真实应用首个自建身份 migration，具备 migration ledger、users、credentials、sessions、password reset tokens；rockroll_runtime 当前没有身份 schema / table 权限。
下一步只实现自建 Session 最小只读验证：Bearer Token 只做 SHA-256 后查询，拒绝缺失、无效、过期和已撤销 Session，建立 anon / user / admin 请求上下文。
先补 401 / 403 / user / admin 测试，再新增第二个 migration，仅向 rockroll_runtime 授予 schema usage 与 users / sessions SELECT；不要授予 credentials、password reset、角色修改或 migration 权限。
不要实现登录、注册、密码重置写流程，不从 rockroll_migration 复制用户，不创建真实 Session，不改前端，不迁移 Archive / Import，不删除云端或迁移快照。
不要扫描整个仓库，不引入认证框架、ORM、队列或 Redis，不运行 npm install，不提交、不推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 自建 Session 最小只读验证交接（2026-08-25）

### 本轮完成

- 新增 Bearer Session 解析与请求上下文：无 Token 为 `anon`，有效 Session 为 `user / admin`；Token 只计算 SHA-256 后进入数据库查询。
- 缺失、格式错误、无效、过期和已撤销 Session 统一返回脱敏 401；普通用户访问 admin guard 返回 403；新增 `GET /auth/session` 作为最小只读验证接口。
- `/health` 与 `/health/database` 明确跳过 Session 查询，携带无效 Authorization 也保持既有公开健康检查契约。
- 数据库只联结 `rockroll_auth.sessions / users` 并读取 UUID、角色和 Session 状态，不读取 credentials、password reset 或邮箱。
- 新增第二个 migration，只向 `rockroll_runtime` 授予身份 schema usage 与 `users / sessions` SELECT，并显式保持其他身份与 migration 权限关闭。

### 修改文件

- `server/src/auth.ts`
- `server/src/app.ts`
- `server/src/database.ts`
- `server/src/migrate.ts`
- `server/src/migrations/identity-session-read.ts`
- `server/test/app.test.ts`
- `server/test/migrations.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- RED：Session / migration 尚不存在时，新契约准确失败；health 兼容性回归也先准确复现 503。GREEN：`npm test -- --run server/test` 为 4 个文件、29 个用例通过。
- `npm run server:build` 通过；目标服务端文件尾随空白扫描通过。
- 当前进程没有 `ROCKROLL_DATABASE_URL / ROCKROLL_MIGRATION_DATABASE_URL`；容器不存在可直接使用的默认 `postgres` 角色。本轮没有猜测或读取容器凭据，也没有用高权限旁路，因此第二个 migration 尚未真实应用或做 catalog 权限实查。
- 未创建或复制用户、credentials、Session、reset token 或业务数据；未修改前端、Supabase、Archive / Import、云端数据或 `rockroll_migration` 快照；未运行 `npm install`，未提交、未推送。
- 当前 `main@7f2ea3b` 上仍有此前累计未提交改动；本轮只追加服务端 Session 切片与三份交接文档。

### 下一轮推荐提示词

```text
继续 RockRoll 脱离 Supabase 的后端迁移。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/DATA_MIGRATION_PLAN.md
- docs/PERMISSIONS.md
- server/

自建 Session 最小只读验证代码与第二个最小授权 migration 已完成，但第二个 migration 因本轮没有管理连接变量而尚未真实应用。
我会在本地进程环境中提供 ROCKROLL_MIGRATION_DATABASE_URL 与 ROCKROLL_DATABASE_URL；不要回显任何值。
先运行现有 migration runner，确认第二个 migration 首次应用、重复执行按校验和跳过；再只读核对 rockroll_runtime 只有 rockroll_auth usage 与 users / sessions SELECT，没有 credentials、password reset、写入、序列、函数、migration ledger 或迁移快照权限。
使用运行连接验证 /health/database、缺 Token 401 与无效 Token 401；不要创建真实用户、credentials、Session 或 reset token，不伪造 user / admin 真实验收。
不要猜测数据库角色，不使用 service role、superuser 或 BYPASSRLS 旁路。
不要扫描前端，不运行 npm install，不进入登录、注册、密码重置写流程或业务数据迁移，不提交、不推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 第二个身份 migration 真实应用与权限验收交接（2026-08-25）

### 本轮完成

- 用户确认原本机连接地址未保存后，先只读识别正式库、迁移快照、角色和 owner；没有读取或回显容器密码。
- 因原 owner `rockroll_admin` 是 superuser 且带 `BYPASSRLS`，新建非特权专用 owner `rockroll_migrator` 接管 `rockroll_app` 与 `rockroll_meta / rockroll_auth`；migration runner 未使用 superuser 连接。完成后 `rockroll_migrator` 已禁用登录并清空密码，且不能连接 `rockroll_migration`。
- 轮换 `rockroll_runtime` 本机密码，并将运行 URL 仅保存在当前 Windows 用户环境的 `ROCKROLL_DATABASE_URL`；未持久化 migration URL，仓库和输出均无连接串。
- 第二个 migration 首次执行为 `1 applied / 1 skipped`，重复执行为 `0 applied / 2 skipped`；账本已有两个 64 位 SHA-256 校验和。
- 实查 `rockroll_runtime` 仅有 `rockroll_auth` usage 与 `users / sessions` SELECT；credentials、password reset、migration ledger、身份写入、序列、函数和迁移快照连接均被拒绝。
- 真实运行连接下 `/health/database` 为 200；缺 Token 与无效 Token 都是 `401 / AUTHENTICATION_REQUIRED`。身份表仍为 0 用户、0 Session，没有创建 credentials 或 reset token。

### 修改文件

- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

数据库侧状态变更：

- `rockroll_app` 新增第二条 migration ledger。
- `rockroll_migrator` 成为正式库及两个自建 schema 的非特权 owner，当前为 `NOLOGIN`。
- `rockroll_runtime` 密码已轮换，权限收口为 Session 验证最小只读。

### 验证与风险

- 真实 migration：首次 `1 applied / 1 skipped`；重复执行 `0 applied / 2 skipped`。
- `npm run server:build`：通过。
- catalog 与运行连接检查：schema usage、两张表 SELECT、所有禁止项、角色属性和迁移快照拒绝均符合预期。
- API 注入检查：`/health/database` 200；缺 Token 401；无效 Token 401。
- 初次组合验收因运行角色无 `rockroll_meta` usage 而在解析账本对象名时得到预期 `42501`；改用直接访问拒绝检查后通过，没有修改 migration。
- 当前 Windows 用户环境保存 `ROCKROLL_DATABASE_URL`，新启动的进程可读取；它未进入 Git，但仍属于本机敏感配置。`ROCKROLL_MIGRATION_DATABASE_URL` 不存在，后续 migration 需临时启用管理登录。
- 尚未做真实 user / admin 成功 Session 验收，也未进入登录、注册或密码重置写流程；不得把本轮 401 验收视为完整认证闭环。
- 当前分支 `main`，此前累计工作区改动仍未提交、未推送；本轮未运行 `npm install`，未触碰前端、Supabase、Archive / Import、云端数据或迁移快照。

### 下一轮推荐提示词

```text
继续 RockRoll 脱离 Supabase 的后端迁移。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/DATA_MIGRATION_PLAN.md
- docs/PERMISSIONS.md
- server/

本机 rockroll_app 已真实应用两个自建身份 migration；rockroll_runtime 已实查只有 rockroll_auth usage 与 users / sessions SELECT，运行连接保存在当前 Windows 用户环境。rockroll_migrator 是非特权 owner，但当前已禁用登录。
下一步先设计自建登录、登出、Session 撤销与密码重置的安全契约和依赖方案；未经我明确确认，不创建或迁移真实用户、credentials、Session 或 reset token，不进入真实登录写流程。
不得复制 Supabase password hash，不自动提升管理员；先写明密码哈希库、Token 生命周期、速率限制、事务边界和 anon / user / admin 权限矩阵。
不要扫描前端，不修改 Archive / Import，不运行 npm install，不提交、不推送。若方案需要新增依赖，先说明原因、替代方案、影响范围和维护成本。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 自建认证写流程安全契约设计交接（2026-08-25）

### 本轮完成

- 新增 `docs/AUTH_SECURITY_DESIGN.md`，完整定义 Login、Logout、Logout-all、password reset request / confirm 的 API 契约、统一失败语义、事务边界与定向测试门槛。
- 密码方案首选 `@node-rs/argon2@2.1.0` 的 Argon2id，参数不低于 `m=19456 KiB, t=2, p=1`；当前 `argon2` 最新版只测试 Node 22+，与项目 Node 20.20.2 不匹配。限流建议使用已修复 IPv6 绕过问题的 `@fastify/rate-limit@11.2.0`，账号连续失败状态保存在 PostgreSQL，不引入 Redis。
- Session 继续使用现有不透明 Bearer Token：32 字节随机值、数据库只存 SHA-256、30 天绝对过期、7 天空闲过期；reset Token 30 分钟、单次使用，改密成功撤销全部 Session 且不自动登录。
- 权限矩阵明确 anon 只能发起公开认证流程，user / admin 只能管理自己的 Session 与密码；认证接口不能修改角色，管理员没有替他人改密或撤销 Session 的特权。
- SMTP 尚未选定；只定义邮件适配器边界，真实 reset request 在邮件侧信道验收前不能视为完成。

### 修改文件

- `docs/AUTH_SECURITY_DESIGN.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- 本轮是设计与文档任务，没有运行测试、构建、 migration 或 `npm install`；没有创建用户、credential、Session、reset token，也没有连接或修改数据库。
- `@node-rs/argon2` 是原生 Node-API 依赖，实施时必须在 Windows 与目标部署平台分别验证二进制加载和构建；`@fastify/rate-limit` 当前单进程内存 store 不提供多实例共享限流。
- Bearer Token 的浏览器持有方式尚未决定；禁止放入 `localStorage / sessionStorage`。若需要持久登录，前端迁移前必须另行评审 HttpOnly Cookie 与 CSRF，不能静默混用。
- 当前分支 `main` 上仍有此前累计未提交改动；本轮未提交、未推送，未触碰前端、Archive / Import、Supabase、迁移快照或现有数据库状态。

### 下一轮推荐提示词

```text
继续 RockRoll 脱离 Supabase 的后端迁移。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/AUTH_SECURITY_DESIGN.md
- docs/PERMISSIONS.md
- server/

自建登录、登出、Session 撤销与密码重置的安全契约已经完成，但尚未进入实现、安装依赖或创建真实身份数据。
先由我确认是否接受 @node-rs/argon2@2.1.0、@fastify/rate-limit@11.2.0、现有 Bearer 契约及 SMTP 方案；未经确认不要实现。
确认后第一切片只实现密码哈希适配器、Login / Logout / Logout-all、账号失败计数和第三个增量 migration；先补 RED 测试，不创建或迁移真实用户、credential、Session 或 reset token。
密码重置作为第二切片；SMTP 未确认和真实投递未验收前，不得把 reset request 标记为可用闭环，也不得在响应中返回 reset Token。
继续保持 rockroll_runtime 最小列级权限，不得更新 users.role / email / email_verified_at；migration 只临时启用非特权 rockroll_migrator，完成后恢复 NOLOGIN。
不要扫描前端，不修改 Archive / Import，不运行 npm install，不提交、不推送。
完成后中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## 全项目审计与 Roadmap 重置交接（2026-08-25）

> 这是当前唯一有效交接；本节以前的“下一轮推荐提示词 / 当前有效交接”均为历史记录。

### 本轮完成

- 完成全仓前端、路由、UI、service、Auth、Fastify、Migration、RLS、权限、测试、依赖、配置和文档一致性审计；代码结论以真实实现为准，没有把旧状态文档当完成证明。
- 新增 `docs/PROJECT_AUDIT_2026-08-25.md`，形成完整 P0–P4 Gap Analysis、依赖关系和单会话粒度 Roadmap。
- `docs/PROJECT_STATUS.md` 末尾已重置为当前唯一状态；`docs/NEXT_TASKS.md` 末尾已重置为当前唯一有效 Roadmap。
- 项目整体按正式可用闭环权重估算约 45%；主要 React/Supabase MVP 和 UI 已有较多成果，但目标自建运行时、权限/事务安全、认证、业务 schema、Storage 和 cutover 尚未闭环。

### 本轮修改文件

- `docs/PROJECT_AUDIT_2026-08-25.md`（新增）
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

本轮没有修改源码、业务逻辑、Migration、真实数据库、Supabase 数据或环境变量；没有提交、推送或运行 `npm install`。

### 最高优先级结论

1. `AlbumDetailPage` 编辑标题/年份/类型/备注时会把现有 `artist_id` 写成 `null`，且组件/service 测试把错误行为固化；这是唯一下一任务。
2. Library 编辑会丢弃多关联，资产与 links 写入非原子，Media 权限矩阵未定义。
3. 在线 Supabase 仍有 Genres/歌曲关联 RLS、public `external_sources.raw_payload` 与 Archive 可见性层级缺口。
4. 浏览器端 Import commit 不按 job 隔离、无事务/可靠幂等；目标端又缺唯一写入源、业务权限模型和 migration 安全 preflight。
5. 当前 44 个 tracked 修改和 27 个 untracked 文件尚未形成可复现 Git 基线，整个新 `server/` 仍未跟踪。

### 验证结果

- `npm test -- --run`：失败，48/49 文件、445/447 用例通过；Library 两个交互用例在默认并行环境不稳定。
- Library 单文件 8/8 通过；`npm test -- --run --maxWorkers=1` 为 49/49 文件、447/447 用例通过，约 116 秒。
- `npm run build`、`npm run server:build` 通过；`npm run server:test` 为 4 文件、29 用例通过。
- `npm audit --omit=dev` 为 0；完整 `npm audit` 有 2 个 high，均为 Vite 开发依赖链。
- Browser 在 `1280x800` 和 `390x844` 复验 9 个顶层路由：均可渲染、无整页横向溢出、无控制台 warning/error；移动导航首项截断、Guest 写表单和未标注 mock 已进入 Roadmap。
- `git diff --check` 通过，仅有 LF/CRLF 提示。

### 当前风险与工作区

- 当前分支 `main`，HEAD `7f2ea3b`，与 `origin/main` 同步；同步仅指提交历史，工作区并不干净。
- 现有未提交 UI、权限、server、migration、文档、截图和临时日志均属于既有成果，本轮没有覆盖或清理。
- 下一轮必须 path-scoped 修改，只触碰 Album detail 类型、页面、service 及对应测试；不顺手进入其他 P0。

### 下一轮可直接复制执行的提示词

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_AUDIT_2026-08-25.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- src/features/albums/album.types.ts
- src/features/albums/AlbumDetailPage.tsx
- src/features/albums/AlbumDetailPage.test.tsx
- src/features/albums/albums.service.ts
- src/features/albums/albums.service.test.ts

只执行新 Roadmap 的 R0-01：修复 Album Detail 编辑保存时把现有 artist_id 写成 null 的 P0 数据完整性缺陷。

要求：
1. 先补 RED 测试，证明编辑标题、年份、类型或备注时，已有 artist relation 保持不变；组件与 service 两层都要覆盖。
2. 让 Album detail DTO/查询保留 artistId，页面保存时沿用当前 artistId；不要新增艺人选择器，不改变现有 UI 主题。
3. 只修改上述 Album 文件；不要修改路由、权限、Auth、Library、Import、Supabase migration、server 或真实数据，不做重构。
4. 当前工作区有大量既有未提交成果，开始和结束均检查 path-scoped diff，绝不能覆盖其他改动。
5. 使用命令级 Node.js v20.20.2；运行 Album 定向测试、npm run build 与 git diff --check。不要运行 npm install。
6. 未经我明确要求，不提交、不推送。
7. 完成后中文总结，并停止；不要自动开始 R0-02。
```

## R0-01 Album 关系数据完整性修复交接（2026-08-25）

### 本轮完成

- 修复 Album Detail 编辑保存会静默清空现有 `artist_id` 的 P0 数据完整性缺陷。
- `AlbumDetail` DTO 新增 `artistId`；详情专用 Supabase 查询读取 `artist_id`，详情 mapper 返回该值，Album 列表查询未改变。
- 编辑表单在进入编辑时初始化当前 `artistId`，submit 使用该 state，不再硬编码 `null`。
- 当前页面没有 Artist 选择器，且本轮按既定范围未新增控件；service 仍把显式新 ID 写入关系，并只在调用方明确提交 `null` 时清空。
- Album 公开读取、管理员 UI 门禁、service 管理员 guard 与既有 RLS 语义均未改变。

### 修改文件

- `src/features/albums/album.types.ts`
- `src/features/albums/AlbumDetailPage.tsx`
- `src/features/albums/AlbumDetailPage.test.tsx`
- `src/features/albums/albums.service.ts`
- `src/features/albums/albums.service.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与边界

- RED：`AlbumDetailPage.test.tsx` 两个用例收到错误的 `artistId: null`；`albums.service.test.ts` 一个用例缺少详情 `artistId`，合计 3 失败 / 21 通过。
- GREEN：`npm test -- --run src/features/albums/AlbumDetailPage.test.tsx src/features/albums/albums.service.test.ts`，2 个文件、24 个用例全部通过。
- `npm run build` 通过，包含 `tsc -b`；仅保留既有主 chunk >500 kB 警告。目标文件 `git diff --check` 通过，仅有 Windows LF/CRLF 提示。
- 未运行全量测试，没有触发已知 445/447 并行波动；未运行 `npm install`，未修改 schema、Migration、RLS、真实数据、Library、Import、Media 或其他 Roadmap 项。
- 当前累计工作区仍有此前未提交成果；本轮未提交、未推送，也未清理既有文件。

### 历史提示词：R0-02

```text
继续 RockRoll 项目。
本轮只执行新 Roadmap 的 R0-02，不要同时处理其他任务。

请先阅读：
- AGENTS.md
- docs/PROJECT_AUDIT_2026-08-25.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- docs/PERMISSIONS_AUDIT.md
- src/features/library/ 中与 media_assets / media_links 直接相关的类型、页面、service 与测试

R0-01 已完成。R0-02 的唯一目标是定义 Media 权限与关联语义：
1. 明确 media_assets / media_links 对 anon、authenticated user、admin 的可见、读取、新增、更新、删除权限与失败提示。
2. 基于真实代码和现有数据模型，明确一个资产允许单关联还是多关联，以及更新时采用关系 diff 还是替换语义。
3. 明确 asset + links 的事务边界、失败回滚、幂等和后续测试计划。
4. 将结论同步到 docs/PERMISSIONS.md、docs/PROJECT_STATUS.md、docs/NEXT_TASKS.md、docs/SESSION_HANDOFF.md；如需要架构决策，再最小更新 docs/DECISIONS.md。

本轮只做契约、Gap 核对和文档，不实现上传，不修改 schema、Migration、RLS 或真实数据，不开始 R0-03，不重构 Library，不运行 npm install，不提交、不推送。
完成后中文总结并停止。
```

## R0-02 Media 权限与关联语义决策交接（2026-08-25）

### 本轮完成

- 只读核对 `src/features/library/` 的页面、类型、service、测试，以及直接涉及 Media 的 schema/RLS migration。
- 将当前 Media 定义为 owner 私有附件：anon 不可见；authenticated owner 可维护自己的 Asset / Link；admin 对私有文件不自动跨 owner。未来 Public Media 必须显式建模且发布写入仅 admin。
- 确定一个 Asset 为零到多 Links；元数据更新不隐式修改 Links，新增/更新/删除显式执行，完整集合按 diff 处理。
- 确定 Link 目标边界：Own Song / Practice；public 或 owner 自己拥有的 legacy/private Artist / Album。关联 public 目标不会公开私有附件。
- 确定 Asset + 初始 Links、完整 link diff 必须数据库事务、失败全量回滚；唯一自然键/幂等键保证重试不重复。

### 当前实现差距

- `MediaAssetSummary.links[]` 与列表渲染支持多关联，但创建/编辑表单只有一个 `link`，编辑只读取 `links[0]`。
- `updateMediaAsset` 当前执行“更新 Asset → 删除全部 Links → 最多插入一条”，会静默丢失多关联并产生半提交。
- Guest 仍可见 Library 写表单；service 对 session/owner 与稳定错误的检查不完整。
- 现有 RLS 是 owner CRUD，但 private Media 不能关联另一管理员维护的 public Artist / Album；Link 无唯一约束，多态目标无 FK。

### 修改与验证

- 修改：`docs/PERMISSIONS.md`、`docs/PERMISSIONS_AUDIT.md`、`docs/DECISIONS.md`、`docs/PROJECT_STATUS.md`、`docs/NEXT_TASKS.md`、`docs/SESSION_HANDOFF.md`。
- 本轮是契约/文档任务，没有修改 Library 源码、测试、schema、Migration、RLS、真实数据或依赖；没有运行测试、build 或 `npm install`。
- 当前累计工作区仍包含此前未提交成果；本轮未提交、未推送，也未清理既有文件。

### 历史提示词：R0-03

```text
继续 RockRoll 项目。
本轮只执行新 Roadmap 的 R0-03，不要同时处理其他任务。

请先阅读：
- AGENTS.md
- docs/PROJECT_AUDIT_2026-08-25.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- docs/PERMISSIONS_AUDIT.md
- docs/DECISIONS.md
- src/features/library/media.types.ts
- src/features/library/media.service.ts
- src/features/library/media.service.test.ts
- src/features/library/LibraryPage.tsx
- src/features/library/LibraryPage.test.tsx
- 仅与 media_assets / media_links 直接相关的 migration

R0-02 已完成。R0-03 的唯一目标是按既定契约收口 Library 私有 Media 的多关联、三层权限与原子写入：
1. 先补 RED 测试：编辑 Asset 元数据保持任意数量 Links；显式新增/更新/删除 Link；Guest、owner、admin、跨 owner、public Artist/Album target；Asset 创建幂等键与重复提交、重复 Link；Asset/Link 分步失败不留半提交；稳定 401/403/404/409/事务失败提示。
2. 当前 Media 是 owner 私有能力：anon 不可见，authenticated owner CRUD 自己的数据，admin 不自动跨 owner；不要把 public target 推导为公开附件。
3. Asset 元数据更新与 Link 命令分离，禁止 delete-all + insert-one；完整关联集合必须按稳定 ID/自然键做显式 diff。
4. Asset + 初始 Links 或完整 diff 必须由 API/RPC 数据库事务完成。若当前架构无法提供真实事务，先冻结不安全 create/update 入口并让 service 明确拒绝，不得用客户端补偿冒充原子。
5. 只新增 migration，不修改历史 migration；唯一约束前先设计历史重复审计，不执行真实 migration 或真实数据写入，不使用 service role key，不绕过 RLS。
6. 本轮不实现上传/下载、Public Media scope、Storage 生命周期，不开始 R0-04，不运行 npm install，不提交、不推送，不做无关重构。

完成后运行 Library 定向测试、typecheck/build 与 git diff --check，中文总结并停止。
```

## CUT-01 自建业务库与本地全量导入交接（2026-08-25）

### 本轮完成

- 在 `rockroll_app` 创建 17 张不依赖 Supabase Auth helper/角色的最终态业务表；全部启用 RLS，runtime 暂无业务表权限和 policy，处于 write-fenced 状态。
- 新增统一 migration registry、数据库/角色 preflight、checksum drift 防护及业务基线；真实数据库当前 3 条 migration，重复执行全部 skipped。
- 新增 18 关系的白名单快照导入：源只读一致性事务、目标单事务、advisory lock、完整计数锚点、身份/owner/FK/多态/自然键校验、时间与 JSON 保真、逐表 SHA-256 和幂等 ledger。
- 真实导入 2 个用户 + 15,019 条业务记录，共 15,021 行；checksum 为 `aaac90339d9cd64543032850e2dcd831c0fb9ab1601a14bcfee3e10a4b532ea7`。第二次执行确认 skipped。
- 临时源只读账号和 `rockroll_export` schema 已删除；`rockroll_migrator` 已恢复 NOLOGIN。源快照业务数据、Supabase 云端、Storage 和真实密码/Token 均未修改。

### 关键文件

- `.env.example`
- `package.json`
- `server/src/migrate.ts`
- `server/src/migrations/runner.ts`
- `server/src/migrations/index.ts`
- `server/src/migrations/business-foundation.ts`
- `server/src/data-import/source-export.sql`
- `server/src/data-import/tables.ts`
- `server/src/data-import/runner.ts`
- `server/src/import-data.ts`
- `server/test/migrations.test.ts`
- `server/test/data-import.test.ts`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`

### 验证与风险

- 目标逐表数量与源审计清单一致；ledger 为 1 条、18 个关系、15,021 行；credentials/sessions/reset tokens 均为 0。
- 17/17 业务表启用 RLS，policy 为 0；runtime 对所有业务表 SELECT/INSERT/UPDATE/DELETE 均为 false，不能 CREATE public 对象或连接源快照。
- 当前应用尚未切源：前端 Auth 与所有业务 service 仍直接使用 Supabase。不得删除 SDK/环境变量，也不得让同一 feature 在两端写入。
- 当前分支 `main`、HEAD `7f2ea3b`，累计工作区未提交、未推送；本轮未运行 `npm install`。

### CUT-02 下一轮唯一任务提示词

```text
继续 RockRoll 项目。
本轮只执行最快退出 Supabase Roadmap 的 CUT-02，不要同时处理其他任务。

请先阅读：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- server/src/app.ts
- server/src/database.ts
- server/src/migrations/business-foundation.ts
- server/src/migrations/index.ts
- server/test/app.test.ts
- server/test/migrations.test.ts
- src/features/artists/ 中与列表、详情、service 和权限入口直接相关的文件

CUT-01 已完成：`rockroll_app` 已有 2 个用户和 15,019 条业务记录；17 张业务表全部 RLS enabled，runtime 当前没有业务表权限，前端尚未切源。

CUT-02 的唯一目标是完成 Public Artists Read API + Artist 前端读取切源：
1. 先补 RED 测试，再新增 Artists list/detail API；只能返回 visibility=public，private/不存在统一按既定 404 边界处理。
2. 追加新的 target migration，不修改已应用的前三条 migration；只给 rockroll_runtime Artists SELECT，并新增 public-only RLS policy，不授予任何业务写权限。
3. Artist 列表/详情读取改用 RockRoll API；禁止 API 失败后回退 Supabase，禁止双读、双写。
4. 因自建 admin 写 API 尚未实现，明确冻结 Artist 新增/编辑/删除入口并提供诚实提示，避免 Supabase 写、自建库读。不要删除其他 feature 仍需的 Supabase SDK/环境变量。
5. 不迁移 Albums、Archive、Auth、Songs、Practice、Media、Import 或 Storage，不开始 CUT-03，不做无关 UI 重构。
6. 使用 Node.js 20.20.2；运行 Artists/API 定向测试、server build、前端 build 和 git diff --check。不要运行 npm install，不提交、不推送。
7. 更新 PROJECT_STATUS、NEXT_TASKS、SESSION_HANDOFF；完成后中文总结并停止。
```

## CUT-02 Public Artists Read API 与前端切源交接（2026-08-25）

### 成果

- 新增 public Artist list/detail API 和 database 映射；API 与 SQL 双重限定 `visibility='public'`，详情 private/不存在统一 404。
- 新增并真实应用第 4 条 migration，只授予 `rockroll_runtime` Artists SELECT 与 public-only policy；无业务写 grant。
- Artist list/detail 已只调用 `/api/artists`，没有 Supabase/demo fallback；所有 Artist 写 UI 与 service 均明确冻结并显示迁移提示。
- Vite `/api` 开发代理、`.env.example`、README 与权限/状态文档已同步；未迁移任何其他 feature。

### 修改文件

- `server/src/app.ts`、`server/src/database.ts`
- `server/src/migrations/public-artists-read.ts`、`server/src/migrations/index.ts`
- `server/test/app.test.ts`、`server/test/database.test.ts`、`server/test/migrations.test.ts`
- `src/features/artists/ArtistListPage.tsx`、`ArtistListPage.test.tsx`
- `src/features/artists/ArtistDetailPage.tsx`、`ArtistDetailPage.css`、`ArtistDetailPage.test.tsx`
- `src/features/artists/artists.service.ts`、`artists.service.test.ts`
- `src/i18n/messages.ts`、`vite.config.ts`、`.env.example`、`README.md`
- `docs/PERMISSIONS.md`、`docs/PERMISSIONS_AUDIT.md`、`docs/PROJECT_STATUS.md`、`docs/NEXT_TASKS.md`、`docs/SESSION_HANDOFF.md`

### Git 状态

- 分支 `main`，HEAD `7f2ea3b`；累计工作区仍不干净，`server/` 整体未跟踪。本轮未提交、未推送，未清理或覆盖既有成果。

### 验证

- RED：6 文件 16 失败 / 38 通过；GREEN：6 文件 54/54 通过。
- `npm run server:build`、`npm run build` 通过；仅有既有 Vite 主 chunk >500 kB 警告。
- 真实数据库 catalog 验证 runtime 只有 Artists SELECT；事务探针 public 可见、private 不可见，回滚后无探针数据。
- Browser 启动准备被本机执行策略在执行前拦截；临时角色未创建，API 未启动，未用 mock 代替真实冒烟。未运行全量测试。

### 风险

- Artist 管理员写入当前不可用是刻意的 cutover fence；在 `CUT-07` 之前不得恢复 Supabase 写入口。
- Albums 仍从 Supabase 读取并保留旧写入口；`CUT-03` 必须按 feature 原子切源，不能引入 API 失败回退或双写。

### 下一步唯一提示词

```text
继续 RockRoll 项目。
本轮只执行 CUT-03：Public Albums Read API + Album 前端读取切源，不要同时处理其他任务。

请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/PERMISSIONS.md
- server/src/app.ts
- server/src/database.ts
- server/src/migrations/public-artists-read.ts
- server/src/migrations/index.ts
- server/test/app.test.ts
- server/test/database.test.ts
- server/test/migrations.test.ts
- src/features/albums/ 中与列表、详情、service 和写入口直接相关的文件

CUT-02 已完成。先补 RED 测试，再新增 public Albums list/detail API 与第 5 条最小 migration；只能返回 public Album，并保留现有 artist relation、筛选和详情字段。
Album 前端读取切到 RockRoll API，禁止 Supabase/demo fallback；自建 admin 写 API 尚未完成，因此冻结 Album 新增/编辑/删除入口并显示诚实提示。
不要修改已应用的前四条 migration，不迁移 Archive/Auth/Songs/Practice/Media/Import/Storage，不删除 Supabase SDK，不运行 npm install，不提交、不推送。
完成后运行 Albums/API 定向测试、server build、前端 build 与 git diff --check，更新三份状态文档并中文总结。
```

建议开启新对话，并粘贴以上提示词继续。

## CUT-03 专辑读取切源交接（2026-12-01）

- 后端改动在 server/src/app.ts、database.ts、public-albums.ts、migrations/index.ts 和 public-albums-read.ts。已有迁移均保留。
- 客户端改动在 src/features/albums 的服务、列表与详情，src/features/inbox 和 archive 的导入确认入口，以及 src/i18n/messages.ts。直接调用旧提交服务同样冻结。测试覆盖上述入口。
- 同步 README、权限矩阵、状态、队列与交接。server/test 新增公开专辑 API 和 PostgreSQL 回滚用例。前后端构建、定向 Vitest 与 git diff --check 通过。
- PostgreSQL 用例读取 ROCKROLL_ALBUM_TEST_DATABASE_URL，要求本机专用空库 rockroll_album_test，测试连接需具备创建测试角色和 schema 的权限。所有探针在同一事务内回滚。Docker 引擎未就绪，目标 migration、真实榜单与浏览器验收待完成。未部署、提交或推送。
- 下轮只完成 docs/NEXT_TASKS.md 末尾的 CUT-03 验收，再决定进入 CUT-04。
- 本轮 117 项定向测试通过、1 项数据库集成测试跳过。生产构建搭配样例 API 的桌面与手机浏览器走查通过。下一轮仍需真实数据。
