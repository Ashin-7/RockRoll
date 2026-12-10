# RockRoll 下一步任务

更新时间：2026-07-30

## 当前状态

本轮已经完成多项导入与资料库相关改动，并补上了重复导入时榜单评语不会回填到专辑列表的问题。

追加更新：Inbox / 收件箱不再作为当前用户主导入入口，主导航已隐藏 Inbox；`#inbox` 深链保留为停用提示页。当前导入主入口统一为 `Archive / 档案 -> 新增集合 -> URL 预览导入`。Inbox 底层 service 仍保留，继续供 Archive 导入流程复用。后续不要优先增强 Inbox 页面 UI。

已完成或已推进的范围：

- Inbox 新增删除导入草稿能力，删除草稿时通过外键级联删除候选索引和 Review plan。
- Archive 集合列表修正来源展示：来源名称正常显示，存在 `sourceUrl` 时提供短链接。
- Archive 集合描述增加行数限制，避免长文本撑开列表。
- Albums 服务对大量 id 的 `.in()` 查询增加分块，缓解 `/albums` 的 `Bad Request`。
- Albums 已开始改为先加载榜单分类 / 集合标题，再按选中标题加载集合专辑。
- Albums 集合详情分页已从前端展示分页改为服务端请求分页：首屏只拉当前页 25 条 `archive_items`、对应 album rows 和 external metadata，同时用 Supabase count 保留总数显示。
- Albums 集合详情的大量 album / external metadata 分块查询已改为受限并发，并且两类查询并行启动，减少 496 条集合加载时的串行等待。
- Albums 曲风筛选已覆盖完整集合：曲风选项来自集合级 `availableStyles`，筛选后按完整集合 metadata 计算命中项，再只加载当前页详情。
- Inbox 正式提交导入时，如果 `archive_item` 已经导入过，会用新 Review plan 中的非空评语回填 `archive_items.note`，避免预览集合有评语、专辑列表仍显示“暂无笔记”。
- Anontraveler 预览修正档案条目 external id 生成：同一张专辑出现在不同榜单时，专辑实体可复用，但榜单条目会按 `versionId + position + albumExternalId` 保持独立，避免跨榜单被误去重。
- 针对 `https://www.anontraveler.com/rank/version/5e9fb16311ee091e615c2a7f` 复核真实 API：预览 496 个条目无缺失；修正为即使来源 item 有 `_id`，`archive_item` external id 也必须带榜单命名空间，避免来源复用 item id 时入库阶段继续去重。
- 修复重复导入同一集合时触发 `archive_items_collection_id_entity_type_entity_id_key` 的问题：当新版 source id 没命中 external source，但同集合里已存在同一 album 的 archive item，会复用旧条目、回填 note，并补写新的 external source 映射。
- 修复大榜单提交只写入前 1000 条 Review plan 的问题：`commitPublicImportReviewPlan` 现在分页读取全部 `import_review_items`，避免 496 专辑榜单因 artist/album/review item 总数超过 1000 而只提交约 80 条 archive item。
- 已用只读查询复核 `5e9fb16311ee091e615c2a7f` 当前真实库状态：Anontraveler preview 为 496 个 album archive item；当前数据库目标集合已有 496 条 album `archive_items`、496 条 archive item external source 映射和 496 条集合内 album external source 映射。此前 80 条只是历史部分写入状态。
- Inbox 导入流程仍有待优化：步骤偏繁琐，生成计划后正式推送和导入数量需要继续排查。
- Inbox 页面已进一步简化为预览后一键完整导入：页面不再暴露草稿、候选索引和 Review plan，内部仍复用保存候选、生成计划、正式提交三步链路。
- Inbox 大批量导入已做服务层分块优化：候选保存、Review plan upsert、external source `.in()` 预取、import job 删除都按 200 条分块，降低 PostgREST `Bad Request` 和大响应等待风险。
- 针对分块后响应变慢的问题，候选保存、Review plan upsert 和 external source 分块预取已改为最多 3 路受限并发；保留 200 条分块上限，避免再次触发大请求。
- Review plan 生成阶段不再回传全部明细；一键导入页面只需要 plannedCount，正式提交阶段仍分页读取全部 Review plan。
- Archive 新增集合入口已改为支持 Anontraveler URL 预览导入：预览后展示数量与 3 条样例，允许导入前自定义标题和说明，再复用 Inbox 保存候选、生成 Review plan、正式提交的链路完整导入。
- Archive URL 导入预览样例已补充封面、年代、专辑类型和曲风，减少导入前需要跳转到专辑页核对的成本。
- Archive 仍保留手动新增 / 编辑集合能力作为备用入口；URL 导入按钮仍仅管理员可见。
- Archive 档案集合索引已调整为默认折叠的可展开卡片；展开后再显示说明、来源链接、打开集合、编辑和删除操作，避免集合较多或说明较长时首屏被表格撑开。
- Inbox 与 Archive 导入成功后都会展示导入摘要：preview 档案条目数、保存候选数、Review plan 确认项数和提交结果数，方便定位数量不一致发生在哪个阶段。
- Inbox 主导航入口已隐藏；访问 `#inbox` 会显示停用提示，并指向 Archive 新增集合进行 URL 导入。
- Archive 新增集合是当前用户主导入入口，Inbox service 仅作为旧入口底层能力 / 内部导入能力保留。
- 本次没有抓取 `https://www.anontraveler.com/rank`，没有批量导入所有榜单，没有新增依赖或复杂后台队列。
- 已新增 Anontraveler 榜单目录扫描的最小纯能力：解析 mock 目录 HTML、生成目录索引项、按 `versionId` 合并去重、只允许扫描 `/rank` 目录入口。
- 目录扫描当前只发现榜单索引，不导入榜单条目，不调用 candidates / Review plan / commit，不落库。
- Archive 新增集合 URL 导入区域已接入 Anontraveler 榜单目录选择入口；选择目录项只会填充现有 URL 输入框，不会自动预览、自动导入或落库。
- 已执行一次真实目录页验证：`https://www.anontraveler.com/rank` 请求成功且仅请求目录页 1 次，但当前 parser 解析数量为 0；下一步需要捕获真实 HTML 结构并最小修正 parser。
- 已确认真实目录数据源为 `https://www.anontraveler.com/api/rank/ranks/all/0`；Archive 目录扫描现改为只请求该 API 一次，并把 `data.ranks` 映射为可选择榜单 URL。
- Archive 目录扫描已支持分页加载：初始加载 `/all/0`，点击“加载更多榜单”后逐页请求 `/all/1`、`/all/2`，按 `versionId` 去重并根据 `data.pages.total` 判断是否还有更多。

## 验证状态

本轮新增验证：

```powershell
npm test -- --run src/features/inbox/inbox.service.test.ts
npm test -- --run src/features/inbox/anontraveler.service.test.ts
npm test -- --run src/features/inbox
npm run build
```

结果：Inbox service 21 个用例通过；Anontraveler service 7 个用例通过；Inbox 6 个测试文件、49 个用例通过；生产构建通过。Vite 仍有既有 chunk size 警告。

补充验证：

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

结果：Inbox service 24 个用例通过；Inbox 5 个测试文件、39 个用例通过；Albums 3 个测试文件、26 个用例通过；Archive 3 个测试文件、20 个用例通过；生产构建通过。Vite 仍有既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。

验证中发现 Albums 懒加载后集合标题同时出现在下拉选项和页面标题中，导致测试文本查询歧义；已将断言改为查询集合标题 heading，未修改产品逻辑。

本轮 Archive URL 导入补充验证：

```powershell
npm test -- --run src/features/archive/ArchivePage.test.tsx
npm test -- --run src/features/archive
npm test -- --run src/features/inbox
npm test -- --run src/features/albums
npm run build
git diff --check -- src/features/archive src/features/inbox src/features/albums src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：ArchivePage 6 个用例通过；Archive 3 个测试文件、21 个用例通过；Inbox 5 个测试文件、39 个用例通过；Albums 3 个测试文件、31 个用例通过；生产构建通过。Vite 仍提示既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。

本轮共享导入结果摘要补充验证：

```powershell
npm test -- --run src/features/inbox/InboxPage.test.tsx
npm test -- --run src/features/archive/ArchivePage.test.tsx
npm test -- --run src/features/inbox
npm test -- --run src/features/archive
```

结果：InboxPage 5 个用例通过；ArchivePage 6 个用例通过；Inbox 5 个测试文件、39 个用例通过；Archive 3 个测试文件、21 个用例通过。

本轮 Archive 集合索引卡片化补充验证：

```powershell
npm test -- --run src/features/archive/ArchivePage.test.tsx
npm test -- --run src/features/archive
npm test -- --run src/features/archive src/features/inbox src/features/albums
npm run build
git diff --check -- src/features/archive src/features/inbox src/features/albums src/i18n/messages.ts docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：ArchivePage 6 个用例通过；Archive 3 个测试文件、21 个用例通过；Archive / Inbox / Albums 合计 11 个测试文件、91 个用例通过；生产构建通过。`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。浏览器截图检查因本机 Playwright 浏览器二进制缺失未完成，未执行 `npx playwright install`。

本轮 Albums 集合与曲风筛选控件补充验证：

```powershell
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/albums/AlbumListPage.test.tsx
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\vitest\vitest.mjs --run src/features/albums
$env:HOME=(Resolve-Path .\.tmp).Path; $env:USERPROFILE=(Resolve-Path .\.tmp).Path; $env:TEMP=(Resolve-Path .\.tmp).Path; $env:TMP=(Resolve-Path .\.tmp).Path; node .\node_modules\typescript\bin\tsc -b; if ($LASTEXITCODE -eq 0) { node .\node_modules\vite\bin\vite.js build }
git diff --check -- src/features/albums/AlbumListPage.tsx src/features/albums/AlbumListPage.css src/features/albums/AlbumListPage.test.tsx docs/PROJECT_STATUS.md docs/NEXT_TASKS.md docs/SESSION_HANDOFF.md
```

结果：AlbumListPage 14 个用例通过；Albums 3 个测试文件、33 个用例通过；生产构建通过。Vite 仍提示既有 chunk size 警告；`git diff --check` 通过，仅提示 Windows 下 LF/CRLF 换行转换。当前受限沙箱下直接运行 `npm test` 会因 Node 访问 `C:\Users\Ashin` 被拒绝，本轮改用工作区 `.tmp` 作为 HOME / TEMP 并直接调用本地 `node_modules` 命令。

仍需补充验证：

- Archive 目录选择的桌面 / 窄屏浏览器截图仍需补做；本轮已启动 Vite 并确认本地页面 200，但 Playwright 浏览器二进制缺失，未执行 `npx playwright install`。
- 真实 Supabase 环境中，`5e9fb16311ee091e615c2a7f` 已只读验证为 496 条正式 `archive_items`，无需继续按 80 条历史状态补齐。
- 真实 Supabase 环境中，建议选择另一个未导入或可安全重复导入的榜单，继续验证 Archive URL 导入入口的自定义标题 / 说明、重复导入 note 回填、`Bad Request` 是否消失，以及数量摘要是否清晰。
- 对已经生成过旧 archive item 的集合，重新提交导入计划时应不再报 `archive_items_collection_id_entity_type_entity_id_key`，并会补齐新的 external source 映射。
- Albums 集合标题懒加载、服务端分页、分块并发、全集合曲风筛选、集合搜索 / 本地排序、曲风搜索已通过 `src/features/albums` 自动化测试；仍建议在浏览器里做一次桌面 / 窄屏视觉检查，重点看按钮列表高度、滚动和窄屏布局。

## 当前最高优先级

最新状态：权限矩阵和落地盘点已完成。`docs/PERMISSIONS.md` 是权限矩阵，`docs/PERMISSIONS_AUDIT.md` 是当前 UI、service、RLS 缺口清单。下一步不要重新盘点，直接按小步落地权限收口：先 UI 可见性，再 Archive / Albums service admin guard，最后 RLS migration。

追加完成：权限落地 P0 已完成代码侧收口。Archive / Albums 的非 admin 写入口已隐藏，Archive / Albums service 写函数已补 admin guard，Inbox import_* 读取函数已补 admin guard，并新增 admin-only public library 写入 migration。下一步优先做真实 Supabase migration apply 后的权限验证，或进入 Anontraveler 目录扫描的真实浏览器检查。

追加验证：Archive 页面已通过 Vite 临时服务确认 `/#archive` HTTP 200；由于当前会话没有 Browser 插件且项目未安装 `playwright` 包，目录扫描真实点击 / 截图验证仍待有浏览器工具时补做。

追加完成：Archive 目录扫描已完成 Playwright 真实浏览器验证。桌面和窄屏截图已保存到 `output/playwright/`；扫描第一页、加载更多、选择榜单只填 URL 均通过，未自动预览、未自动导入、未请求榜单详情页。

权限矩阵、权限落地盘点和权限落地 P0 已完成。不要重新盘点或重复做 UI/service/RLS 收口；下一步只保留真实 Supabase apply migration 后的权限验证。

真实权限验证顺序建议：先 apply admin-only public library 写入 migration，再用普通用户验证 Archive / Albums / import_* 写入被拒绝，最后用 admin 验证资料库维护和导入仍可用。

Archive 目录扫描已支持逐页加载目录 API，并且代码层面已收束为“选择榜单后只填 URL，不自动预览”。ArchivePage 自动化测试和 Playwright 真实浏览器验证已覆盖扫描第一页、加载更多、去重、选择后只填 URL，以及不触发 preview / candidates / Review plan / commit。Inbox 页面 UI 暂不作为优先增强对象。

推荐命令：

```powershell
npm test -- --run src/features/albums
npm test -- --run src/features/inbox
npm test -- --run src/features/archive
npm run build
```

预期处理：

- 如果 Albums 测试失败，优先修复懒加载引入的回归。
- 如果 Inbox 或 Archive 测试失败，只修复与本轮改动直接相关的问题。
- 如果构建失败，先处理 TypeScript 或 Vite 编译错误，不做无关重构。

## 下一个功能任务：验证共享导入与结果状态

当前本地可自动化部分已完成：导入成功摘要已覆盖 preview / saved / planned / committed 四段数量，`createImportReviewPlan` 现在额外返回按实体类型拆分的 `plannedCounts`，Inbox 与 Archive 成功摘要会展示计划明细。Albums 首屏服务端分页、翻页和完整集合曲风筛选已有测试覆盖。

目标：在真实 Supabase 环境验证 Inbox 与 Archive 两个入口的一键导入是否都能补齐大榜单，并确认分块优化后不再出现导入后 `Bad Request`。

建议排查顺序：

1. 对比匿名旅行者 preview 数量、保存到 `import_candidates` 的数量、Review plan 数量、正式写入 public rows 的数量。
2. 特别区分“专辑实体数量”和“榜单条目数量”：同一专辑可复用，但不同榜单里的条目必须分别进入 `archive_items`。
3. 判断 Review plan 数量增加是否来自 `artist`、`album`、`archive_collection`、`archive_item` 等不同实体类型的合计。
4. 确认重复点击生成计划是否会重复创建、更新或遗漏条目。
5. 检查生成计划后正式 push 到档案袋是否真的写入 `archive_collections` / `archive_items`，以及是否因权限、RLS 或外部来源映射冲突失败。
6. 使用 Archive URL 导入入口验证自定义标题 / 说明是否进入 `archive_collections`，同时不影响 external source 去重身份。
7. 记录导入摘要里的 preview / saved / planned / committed 数量，判断真实环境数量不一致发生在哪个阶段。
8. 如果真实环境仍出现部分失败，再补数据库级导入任务状态和失败恢复，减少重复点击和阶段不清的问题。
9. 如果真实环境仍慢，下一步考虑把正式提交迁移为数据库 RPC 或后台任务；当前 3 路并发只优化分块保存/预取阶段，不能消除前端逐条多表提交的网络往返。

本地覆盖状态：

- 已覆盖：一键导入内部保存候选、生成 Review plan、正式提交的摘要口径。
- 已覆盖：Review plan 数量按实体类型可解释。
- 已覆盖：重复生成计划使用 `user_id,source_name,source_id,entity_type` upsert，不产生重复不可控数据。
- 已覆盖：commit 成功后档案集合和条目可被 archive service 读取。
- 已覆盖：`/albums` 首屏集合详情只请求当前页 25 条数据，翻页时再请求下一页。
- 已覆盖：`/albums` 曲风筛选对完整集合生效，翻页时保留当前曲风。

## 后续功能队列

最新完成：P0 / P1 的本地代码与自动化测试项已完成。权限落地代码侧已完成；共享导入数量摘要和 planned 明细已完成；Albums 分页与完整集合曲风筛选已覆盖。

真实 Supabase 权限验证已完成：admin-only public library 写入 migration 已应用到 remote，RLS 探针确认普通 user 写入被拒绝、admin 写入可用且无测试数据残留。真实大榜单 `5e9fb16311ee091e615c2a7f` 已只读验证为 496 条正式 `archive_items`；下一步用另一个榜单验证跨榜单幂等、重复导入 note 回填和 `Bad Request` 是否消失。

0. Anontraveler 全榜单导入三阶段设计：先做榜单目录扫描，只保存榜单索引；再稳定单榜单导入数量口径；最后做围绕 Archive 新增集合入口的批量队列导入，支持失败记录、失败重试和重复导入幂等。
   - 已完成第一阶段的最小代码基础：目录 HTML 解析、目录项字段、状态枚举、`versionId` 去重合并和单页扫描函数。下一步不要直接批量导入，应先决定目录索引是暂存前端状态还是新增正式表。
   - Archive 新增集合 URL 导入区域已接入最小选择 UI；当前仅扫描目录、展示 title / itemCount / status，并把用户选择的 `sourceUrl` 填入现有输入框。
   - 真实目录页验证结果：请求成功、请求次数 1、未访问详情页，但解析数量为 0；需要先观察真实 HTML / hydration 数据结构，再修 parser。
   - 已修正目录扫描数据源：改用 `/api/rank/ranks/all/0` 的 `data.ranks`，当前只加载第一页 10 条，不自动翻页、不访问详情页。
   - 已支持用户点击“加载更多榜单”后逐页加载更多目录页；仍不自动访问详情页、不预览、不导入。
1. `match_existing` 最小手动匹配 UI 已完成。
   - 位于 `/archive`，仅管理员可见；只允许 artist / album Review item 匹配已有 public 实体。
   - 保持 Archive 一键导入主流程，Inbox 主入口仍停用。
   - 当前最小交互使用已有 public 实体 ID；如后续需要按名称搜索目标，应单独设计查询范围、分页和权限，不在当前 MVP 中扩展。
2. 数据库级正式导入任务状态追踪和失败恢复，避免重复点击或部分失败后不清楚状态。
3. Review plan 明细展示专辑封面 / 点评 / 年代 / 风格，便于导入前检查。
4. 专辑封面与曲风正规化，例如 `albums.cover_url` 和 `album_styles` / `album_genres`。
5. 历史错绑作者数据修正方案：重新导入或单独 migration / SQL 修正。
6. AI 候选笔记补全评估，不进入当前 MVP 主线。
   - 触发场景：`/albums` 中 album / archive item 没有来源评语、条目备注或用户笔记时，可提供“生成候选笔记”入口。
   - 推荐形态：只生成草稿候选，用户必须查看、编辑并确认后才写入正式笔记字段。
   - 数据边界：优先使用已公开的专辑标题、艺人名、年份、曲风、榜单上下文和来源 URL；禁止发送用户私密笔记、账号信息、token、cookie 或 service role key。
   - 写入边界：AI 不自动覆盖 `archive_items.note`、`albums.notes` 或用户已有笔记；必须保留来源评语回填作为优先数据路径。
   - 权限边界：匿名用户不能触发写入；如后续允许生成，应先确认管理员 / 登录用户权限、额度控制、失败状态和审计记录。
   - 实现前置：先完成真实导入数量验证、重复导入 note 回填、导入状态追踪；再单独设计 AI provider、环境变量、RLS 和测试策略。
   - 风险：AI 可能生成事实错误或风格化过度内容，必须作为“待确认候选”而不是可信音乐资料。

## 推荐下一轮只读取

- `docs/PERMISSIONS_AUDIT.md`

- `AGENTS.md`
- `docs/PERMISSIONS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `src/features/albums`
- `src/features/inbox`
- `src/features/archive`
- 如被权限或 schema 阻塞，再读取最小必要的 `supabase/migrations`

## 不要做

- 不要扫描整个仓库。
- 不要运行 `npm install`。
- 不要做架构重构。
- 不要引入新的 UI 框架。
- 不要自建完整后端。
- 不要做批量抓取、转码、队列、后台 worker。
- 不要优先增强 Inbox 页面 UI。
- 不要把所有 Anontraveler 榜单一次性导入。
- 不要使用 service role key。
- 不要绕过 RLS。
- 不要让普通用户或匿名用户执行导入写入。
- 不要在 Practice 和 Songs / 曲目之外新增普通用户可操作的 CRUD，除非先明确权限矩阵并得到确认。

## 当前优先任务：完成 PDF 六线谱工具箱 MVP

已完成：
1. `#toolbox` 路由、导航、响应式页面壳和双语文案。
2. 纯 PDF 文件校验与电子六线谱结构分析核心。

下一步只执行：
1. 按 `docs/superpowers/plans/2026-07-14-toolbox-pdf-tab-musicxml.md` 的 Task 3 接入 `pdfjs-dist@4.10.38` 动态适配器。
2. 完成 Task 4 的 MusicXML 4.0 安全骨架生成。
3. 完成 Task 5 的分析摘要、警告和本地下载流程。
4. 用 `C:\Users\Ashin\Downloads\endless rain.pdf` 做只读验证，不复制进仓库、不上传。

本轮不要进入品位/节奏几何识别；先保证真实 PDF 快照和合法 MusicXML 骨架纵向链路可用。

## PDF 六线谱工具箱：阶段 1 已完成

- 已完成 Task 3：`pdfjs-dist@4.10.38` 动态本地 PDF 适配器、20 页限制、文本/矢量/图片快照归一化和资源释放。
- 已完成 Task 4：安全 MusicXML 4.0 骨架和 XML 解析验证；只输出 `.musicxml`，不生成 `.gp`。
- 已完成 Task 5：本地分析、摘要、警告、下载、失败恢复和 object URL 释放流程。
- 已完成 Task 6：`endless rain.pdf` 只读验证通过，得到 4 页、92 BPM、连续小节 1-18；原文件未进入仓库。

下一个建议任务（需单独设计后再开始）：仅针对清晰电子六线谱的字符串/品位几何定位。继续禁止节奏时值、连音、技巧符号、扫描件、专有 `.gp` 生成和任何上传/数据库改动。

## PDF 六线谱工具箱：字符串 / 品位几何定位已完成

- 已新增纯几何定位：六条近似等距字符串基线、`0` 至 `24` 品位、连续小节区间、`high` / `medium` 置信度和拒绝诊断。
- 已在分析摘要与页面中显示定位数量；MusicXML 不消费这些候选，仍保持安全休止骨架。
- 已覆盖可靠六弦系统、双位数品位、超范围数字、弦间歧义和小节边界候选。

下一步必须重新单独设计，不直接实现：如何把已定位的同一小节内候选按时间顺序建模。该任务仍禁止自动推断节奏时值、技巧符号、扫描件支持、上传、Supabase 改动和 `.gp` 生成。

## PDF 六线谱工具箱：小节内候选事件列已完成

- 已完成同页同小节候选的横向事件列分组、从左到右排序与同弦冲突诊断。
- `TabScoreAnalysis` 与页面会显示事件列数量；事件列仍只是几何顺序，不代表节奏、时值、音高、和弦或 MusicXML 音符。
- MusicXML 继续只输出安全休止骨架；未改动上传、PDF 适配器、Supabase 或依赖。

该旧建议已由后文“真实电子谱符号拓扑兼容设计”替代：首版不增加人工时值编辑器，而是只读取五线谱明确符号；仍禁止从横向距离猜测时值，并继续禁止扫描件、技巧识别、自动 `.gp` 生成、上传与数据库改动。

## Toolbox：矢量六线谱基线定位已完成

- PDF.js 操作列表中的水平矢量线段已用于识别六线谱系统；能合并同一基线的断续片段。
- `endless rain.pdf` 本地浏览器验证已定位 3 个系统、5 个字符串 / 品位候选、5 个事件列；不完整基线会降为中等置信度并提示复核。
- 不要把几何事件列自动转换成节奏、时值、音符或技巧，也不要生成 `.gp`。

该建议已被后文“真实电子谱符号拓扑兼容设计”替代：首版不提供人工时值编辑器，改为只读取五线谱中明确存在的路径拓扑或可靠音乐字体字形；无法确认时整小节回退。

推荐只读取：

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `docs/superpowers/plans/2026-07-14-toolbox-pdf-tab-musicxml.md`
- `src/features/toolbox`
- `src/i18n/messages.ts`
- `package.json`

## Toolbox：真实电子谱符号拓扑兼容设计已完成

已完成设计：
- 采用矢量路径与可靠音乐字体字形双通道。
- 先规范化为系统内图元，再按拓扑关系识别符头、符干、共享连梁、符尾、附点和休止符。
- 明确支持复合子路径、跨绘制操作组合、倾斜 / 局部连梁、多符头共享符干和字形 / 路径冲突回退。
- 明确禁止根据 TAB 横向间距推断节奏；横坐标只用于归组、排序、小节归属和唯一配对。
- 任一事件不可靠或整小节容量不合法时，整个小节继续输出安全休止占位。

下一轮按 `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md` 从 Task 1 开始实施，先完成复合绘制形状提取，不要直接进入 MusicXML 或页面。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md`
- `src/features/toolbox`

下一轮约束：
- 不读取、复制或上传真实 PDF。
- 不修改 Supabase、依赖或项目架构。
- 不运行 `npm install`。
- 不根据 TAB 横向间距推断节奏。
- 不生成 `.gp`。
- 先写失败测试，再实现 Task 1；只运行 Toolbox 定向测试。

## Toolbox：明确节奏拓扑 Task 1-2 已完成

已完成：
1. Task 1：复合绘制形状提取，保留图形状态、复合子路径、绘制方式、填充规则、线宽、变换后坐标和边界；现有 `lineSegments` 行为保持不变。
2. Task 2：保守音乐字体证据，只允许精确 SMuFL PUA 映射与精确字体族白名单产生可靠语义；未知 PUA 保留为 unknown，普通文本不进入音乐证据。

定向验证：`pdf.service.test.ts` 与 `tab-analyzer.test.ts` 共 12 个用例通过。

下一步只执行：
1. 按 `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md` 的 Task 3，先写失败测试，再实现五线谱与 TAB 系统唯一配对。
2. 只使用人工线段夹具，不读取真实 PDF。
3. 继续禁止根据 TAB 横向间距、相邻事件间距或小节宽度推断节奏。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md`
- `src/features/toolbox`

下一轮仍不修改 Supabase、依赖或项目架构，不运行 `npm install`，不生成 `.gp`，只运行 Toolbox 定向测试。

## Toolbox：明确节奏拓扑 Task 8 已完成

已完成：
1. `TabScoreAnalysis` 已附加逐小节 `rhythmMeasures`，并保持缺少新可选快照字段时的向后兼容。
2. `tab-analyzer` 已按“配对系统 -> 规范化图元 -> 拓扑事件 -> 整小节结果”的依赖顺序完成编排。
3. 路径单通道、可靠字形单通道、双通道一致、双通道冲突、无配对系统和旧快照均有分析器测试。
4. 无可靠配对或无强节奏证据时保留安全休止骨架；有强证据但个别小节失败时保留逐小节简短原因。
5. 横坐标没有参与时值推断；全部测试只使用人工证据，没有读取真实 PDF。

定向验证：计划指定的 8 个纯分析文件共 78 个用例通过；完整 `src/features/toolbox` 共 11 个测试文件、88 个用例通过。

下一步只执行：
1. 按 `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md` 的 Task 9，先写失败测试，再让 MusicXML 只消费完整合法的 `recognized` 小节。
2. 任一 TAB 事件查找失败时必须让整个小节回退为既有休止占位；不得部分写入真实音符后补休止。
3. 保持 MusicXML 转义、标准调弦、文件名与下载行为不变；本轮先不修改页面 UI。
4. 不读取真实 PDF，不修改 Supabase、依赖或项目架构，不运行 `npm install`，不生成 `.gp`。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md`
- `src/features/toolbox`

下一轮只运行 Toolbox 定向测试，不运行完整仓库测试或构建。

## Toolbox：明确节奏拓扑 Task 7 已完成

已完成：
1. 新增稳定的小节节奏输出契约和纯 `buildMeasureRhythmResults` 模块。
2. 非休止事件只有在同页容差内候选全部属于同一小节时，才与唯一最近的 TAB 事件列配对；跨小节候选、重复用列、漏列、并列最近或超出容差都会整小节回退。
3. 一个 TAB 列可保留多个弦 / 品位；明确休止事件的 `tabEventOrder` 固定为 `null`。
4. 使用三十二分音符整数单位严格校验全至十六分时值及一个附点，并覆盖精确、容量不足、容量超出、6/8 与不支持容量。
5. 中等置信度、缺失事件、配对歧义或容量不等时不保留部分候选，返回空事件的整小节回退。
6. 时值完全沿用 Task 6 的明确拓扑 / 可靠字形结果；横向容差只选择 TAB 列和辅助小节归属。
7. 全部测试使用人工节奏与 TAB 事件夹具，没有读取真实 PDF。

定向验证：Task 7 与事件列共 2 个测试文件、16 个用例通过；完整 `src/features/toolbox` 共 11 个测试文件、82 个用例通过。

下一步只执行：
1. 按 `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md` 的 Task 8，先写分析器失败测试，再按既定依赖顺序接入五线谱 / TAB 配对、图元规范化、拓扑识别和小节结果。
2. 无可靠配对系统、无强节奏证据或任一小节回退时，保留既有安全休止骨架和简短诊断；不要提前修改 MusicXML 序列化或页面 UI。
3. 继续保证横坐标只用于归组、排序、小节归属和 TAB 列唯一配对，绝不决定时值。
4. 不读取真实 PDF，不修改 Supabase、依赖或项目架构，不运行 `npm install`，不生成 `.gp`。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md`
- `src/features/toolbox`

下一轮只运行 Toolbox 定向测试，不运行完整仓库测试或构建。

## Toolbox：明确节奏拓扑 Task 6 已完成

已完成：
1. 路径强拓扑与可靠字形语义一致时融合为唯一事件并保留来源；冲突时不选边。
2. 可靠字形支持全至十六分休止；仅有包围框相似的路径休止保持诊断，不伪装成强证据。
3. 一个附点只有在右侧、垂直兼容并满足事件侧 / 候选点侧双向唯一时才附着。
4. 两枚候选点、断音点歧义、完整字形缺少可靠附点锚点、未知字形、不支持结构和重叠声部会降级或拒绝。
5. 横坐标只服务局部符号关系和排序，没有根据 TAB 或相邻事件间距推断节奏。
6. 全部测试使用人工图元与字形夹具，没有读取真实 PDF。

定向验证：`src/features/toolbox` 共 10 个测试文件、68 个用例通过。

下一步只执行：
1. 按 `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md` 的 Task 7，先写失败测试，再新增整小节节奏结果模块。
2. 非休止节奏事件只允许与同页同小节的唯一 TAB 事件列配对；横向容差只选择列，绝不决定时值。
3. 使用三十二分音符整数单位严格校验小节容量；任一事件为 `medium`、配对歧义或容量不等时整小节回退。
4. 不在 Task 7 提前接入分析器、MusicXML 或页面状态。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md`
- `src/features/toolbox`

下一轮仍不修改 Supabase、依赖或项目架构，不运行 `npm install`，不生成 `.gp`，只运行 Toolbox 定向测试。

## Toolbox：明确节奏拓扑 Task 5 已完成

已完成：
1. 新增 `RhythmDuration` 与纯 `recognizeRhythmTopology` 结果契约。
2. 在同页同系统内建立连接、相交、包含、对齐和从属关系，先解析符头 / 符干，再解析梁组和符尾。
3. 支持路径与可靠字形全 / 二分 / 四分音符、共享符干、共享倾斜梁、两层梁、局部次梁，以及路径 / 字形单双符尾。
4. 每根符干只计算自身明确相接的梁层或符尾；无关近邻不会改变时值。
5. 横坐标只用于事件排序，没有使用 TAB 横向间距、事件间距或小节宽度推断时值。
6. 全部测试只使用人工规范化图元和配对系统夹具，没有读取真实 PDF。

定向验证：`rhythm-topology.test.ts` 与 `notation-primitives.test.ts` 共 2 个测试文件、21 个用例通过。

下一步只执行：
1. 按 `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md` 的 Task 6，先写失败测试，再实现路径 / 字形强证据冲突融合、可靠休止符和一个附点的局部唯一附着。
2. 未知字形、两枚候选点、断音点歧义和不支持结构只能产生中等置信度或诊断，不得直接确定可导出时值。
3. 继续禁止使用 TAB 横向间距、相邻事件间距或小节宽度推断节奏。
4. 不在 Task 6 提前实现整小节容量、MusicXML 或页面集成。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md`
- `src/features/toolbox`

下一轮仍不修改 Supabase、依赖或项目架构，不运行 `npm install`，不生成 `.gp`，只运行 Toolbox 定向测试。

## Toolbox：明确节奏拓扑 Task 3 已完成

已完成：
1. 新增五线谱与 TAB 系统配对契约和纯几何模块。
2. 只接受恰好五条、近水平、近等长且等距的五线谱；拒绝四线、六线和不均匀间距。
3. 只配对同页下方、横向重叠至少 80%、垂直距离受五线谱间距约束且最近候选唯一的 TAB 系统。
4. 全部测试只使用人工线段夹具，没有读取真实 PDF，也没有从 TAB 横向间距推断节奏。

定向验证：`staff-tab-alignment.test.ts` 与 `tab-staff-geometry.test.ts` 共 11 个用例通过。

下一步只执行：
1. 按 `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md` 的 Task 4，先写失败测试，再实现系统内证据规范化图元。
2. 只使用人工路径、字形和配对系统夹具，不读取真实 PDF。
3. 保留源坐标供 TAB 配对使用；不得通过 TAB 横向间距、相邻事件间距或小节宽度推断节奏。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md`
- `src/features/toolbox`

下一轮仍不修改 Supabase、依赖或项目架构，不运行 `npm install`，不生成 `.gp`，只运行 Toolbox 定向测试。

## 当前 Toolbox 任务索引（2026-07-17）

- 明确节奏拓扑 Task 1-8 已完成；以本文“Toolbox：明确节奏拓扑 Task 8 已完成”章节为当前状态。
- 下一个任务是 Task 9：先写失败测试，再让 MusicXML 只消费完整合法的 `recognized` 小节；任一 TAB 事件查找失败时整小节回退。
- Task 9 不修改页面 UI，不读取真实 PDF，不修改 Supabase，不运行 `npm install`，不生成 `.gp`，只运行 Toolbox 定向测试。

## Toolbox：明确节奏拓扑 Task 9 已完成

已完成：
1. MusicXML 使用 `divisions = 8`，支持全、二分、四分、八分、十六分时值与一个附点。
2. 完整合法的 `recognized` 小节会输出显式音符 / 休止、标准调弦 pitch、string / fret technical notation；同一 TAB 列的额外位置使用 `<chord/>`。
3. 任一非休止事件无法唯一解析 TAB 列、TAB 列没有有效品位、事件不再高置信、小节容量不匹配或附点数量非法时，整小节回退为既有 measure rest，不做部分写入。
4. 分析阶段与运行时回退的小节编号会出现在 MusicXML credit；既有 XML 转义、调弦、文件名和下载调用保持不变。
5. 全部测试使用人工分析结果，没有读取真实 PDF；本轮未修改页面 UI、Supabase、依赖或锁文件，未运行 `npm install`，未生成 `.gp`。

定向验证：MusicXML 1 个测试文件、6 个用例通过；最终 Toolbox 定向套件共 9 个测试文件、86 个用例通过。

下一步只执行：
1. 按 `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md` 的 Task 10，先写页面失败测试，再显示已检查、recognized 和 fallback 小节数量及逐小节简短状态。
2. 页面必须明确提示 fallback 小节会导出为休止占位；保持既有下载按钮条件，不增加编辑、播放、动画或新 UI 框架。
3. 不重新修改 Task 9 的 MusicXML 语义，不读取真实 PDF，不修改 Supabase、依赖或项目架构，不运行 `npm install`，不生成 `.gp`。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `docs/superpowers/plans/2026-07-14-toolbox-explicit-rhythm-symbols.md`
- `src/features/toolbox`
- `src/i18n/messages.ts`

下一轮只运行 Toolbox 定向测试，不运行完整仓库测试或构建。

## 当前 Toolbox 任务索引（2026-07-17，Task 9 后）

- 明确节奏拓扑 Task 1-9 已完成；以本文“Toolbox：明确节奏拓扑 Task 9 已完成”章节为当前状态。
- 下一个任务是 Task 10：页面显示逐小节识别 / 回退统计、状态和混合导出提示。
- Task 10 不读取真实 PDF，不修改 Supabase，不运行 `npm install`，不生成 `.gp`，只运行 Toolbox 定向测试。

## Toolbox：明确节奏拓扑 Task 10-11 已完成

已完成：
1. 页面显示已检查、`recognized`、`fallback` 小节数量、逐小节文字状态和简短回退原因。
2. 存在 fallback 小节时明确提示 MusicXML 会使用整小节休止占位；下载按钮启用条件保持不变。
3. 中英文文案同步，未新增编辑、播放、动画或 UI 框架，未改变 Task 9 MusicXML 语义。
4. 最终构建修复了 `notation-primitives.ts` 的既有 TypeScript 曲线命令类型收窄问题，没有改变曲线采样运行时行为。
5. 明确节奏拓扑计划 Task 1-11 全部完成；Toolbox 定向测试 11 个文件、95 个用例通过，生产构建通过。
6. 全部自动化验证只使用人工夹具，没有读取、复制或上传真实 PDF；未修改 Supabase、依赖或锁文件，未运行 `npm install`，未生成 `.gp`。

当前结论：
- 计划定义的 Toolbox MVP / 明确节奏拓扑阶段已经开发完成。
- 它不是通用完整转谱器：连音组、延音线、跨小节连梁、装饰音、多声部、技巧、扫描件、播放、人工编辑和直接 `.gp` 仍明确不支持。
- 真实电子谱兼容性和 Guitar Pro 8 打开结果尚未做端到端验收，不能仅凭人工夹具宣称所有真实 PDF 均可转换。

下一步建议：
1. 如继续 Toolbox，先由用户明确授权一次浏览器本地只读真实 PDF 验收，并手工确认导出的 MusicXML 可由 Guitar Pro 8 打开；不得复制、上传或提交 PDF。
2. 验收若发现具体兼容问题，先补人工最小失败夹具，再修复，不扩大到当前不支持符号。
3. 如不进行真实文件验收，停止扩展 Toolbox，返回 Archive / Import 主线。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/superpowers/specs/2026-07-14-toolbox-pdf-tab-musicxml-design.md`
- `src/features/toolbox`
- `src/i18n/messages.ts`

不要扫描整个仓库，不运行 `npm install`，不做架构重构。未经用户明确授权，不读取真实 PDF 或进行 Guitar Pro 8 手工验收。

## 当前 Toolbox 任务索引（2026-07-17，Task 11 后）

- 明确节奏拓扑 Task 1-11 已完成；以本文“Toolbox：明确节奏拓扑 Task 10-11 已完成”章节为当前状态。
- 下一步是可选的真实文件端到端验收，不是继续自动扩功能；如不验收则回到 Archive / Import 主线。

## 当前任务索引（2026-07-17，导入验证反馈后）

- 用户确认现有 Archive / Import 实际测试暂无明显问题。停止重复执行真实导入验证，也不要仅为预防性需求新增数据库级任务状态、RPC、worker 或批量队列。
- 若后续重新出现 `Bad Request`、阶段数量不一致、备注未回填、重复数据或部分提交，再恢复导入诊断，并记录 `preview`、`saved`、`planned`、计划类型明细与 `committed`。
- 下一项推荐功能：Review plan 明细展示专辑封面、来源点评、年代与风格，方便管理员在正式提交前检查。
- 实施时保持 `Archive / 档案 -> 新增集合` 为主入口，不恢复 Inbox 主导航，不改变既有一键导入提交时机、`match_existing` 语义或 admin-only 权限模型。
- 先写页面失败测试，再做最小 UI；优先复用现有 Review plan 数据与组件。除非现有数据契约确实缺字段，否则不修改 Supabase、migration 或 RLS。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/PERMISSIONS.md`
- `src/features/archive`
- `src/features/inbox`
- `src/i18n/messages.ts`

下一轮不要扫描整个仓库，不运行 `npm install`，不引入新 UI 框架，只运行 Archive / Inbox 定向测试。

## 当前任务索引（2026-07-17，Review plan 明细完成后）

- 已完成 Review plan 专辑来源明细：管理员在 `/archive` 手动加载现有计划后，可查看专辑封面、来源点评、发行年份与风格。
- 明细复用 `import_review_items.review_payload.metadata`，没有新增数据库字段、查询链路、任务状态、RPC、worker 或批量队列。
- Archive 主入口、Inbox 停用导航、一键导入提交时机、artist / album `match_existing` 语义和 admin-only 权限均保持不变。
- Archive / Inbox 定向测试共 8 个文件、83 个用例通过；未运行完整仓库测试、构建或真实导入。

下一步建议：
1. 不要重新执行真实导入，也不要自动恢复数据库级任务状态 / RPC / worker 设计；只有真实失败再次出现时才恢复诊断。
2. 如继续 Archive / Import，可单独确认是否进入既有队列的“专辑封面与曲风正规化”。该任务涉及 schema / migration，开始前必须重新明确最小数据模型、兼容性和权限影响；默认不修改数据库。
3. 如暂不做数据正规化，可停在当前稳定点，不追加 Review plan 分页、搜索或新提交步骤。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/PERMISSIONS.md`
- `src/features/archive`
- `src/features/inbox`
- `src/i18n/messages.ts`

不要扫描整个仓库，不运行 `npm install`，不恢复 Inbox 主导航，不改变一键导入或 `match_existing` 语义。若未明确确认封面 / 曲风正规化的数据模型，不修改 Supabase。

## 当前任务索引（2026-07-17，专辑封面与曲风正式字段化完成后）

- 已新增本地 additive migration：`albums.cover_url text` 与 `albums.styles text[] not null default '{}'::text[]`；没有回填旧数据，也没有应用远端。
- 新建专辑写正式字段；Albums 与 Archive 正式字段优先、raw payload 回退；旧专辑无需重复导入。
- 手动 `match_existing`、external source 自动复用、一键导入提交时机、Review plan、数量口径、Inbox 导航与 admin-only 权限保持不变。
- Archive / Inbox / Albums 回归 12 个测试文件、125 个用例通过；Node 20 下生产构建通过。

下一步建议：
1. 若用户明确授权远端变更，先只审查并应用 `20260717073327_add_album_cover_and_styles.sql`，再执行 anon / 普通用户 / admin 最小角色探针；不得打印密钥或使用 service role 绕过 RLS。
2. 远端 migration 未应用前，不部署依赖新列的代码。
3. 不自动回填旧专辑，不重复真实导入；如未来需要回填，单独设计 admin-only、幂等任务。
4. 不建立曲风字典、别名、翻译或 `album_styles` 关系表，除非出现明确查询需求。

推荐下一轮只读取：
- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/PERMISSIONS.md`
- `supabase/migrations/20260717073327_add_album_cover_and_styles.sql`
- `src/features/archive/archive.service.ts`
- `src/features/albums/albums.service.ts`
- `src/features/inbox/album-metadata.ts`
- `src/features/inbox/inbox.service.ts`

不要扫描整个仓库，不运行 `npm install`，不执行真实导入、自动回填或远端 migration；远端 apply 与角色探针必须先取得用户明确授权。

## 当前任务索引（2026-07-17，Web MVP 上线计划确认后）

已确认产品与权限边界：

- 注册保持开放；新账号默认普通用户，管理员只允许人工授予。
- 资料库写入、导入、提交、匹配、回填和批量处理仅管理员可见、可触发，并必须由 service 与 RLS / RPC 拒绝非管理员请求。
- 当前只屏蔽艺人列表并暂停其开发；不顺带修改其他导航。
- Practice、Archive、Toolbox 是后续产品主线；Archive 继续作为导入主入口，Inbox 不恢复主导航。

### P0：上线前必须完成

1. Auth 冒烟：注册、邮箱确认、登录、退出、找回密码；确认新账号角色为 `user`，且客户端不能把自己提升为 `admin`。
2. 三角色权限验收：分别验证 `anon`、普通用户、管理员的页面可见性、public 读取、私有 Practice / Songs 隔离和资料库写入结果。
3. 管理员入口验收：非管理员看不到资料库新增、编辑、删除、导入、Review plan、Commit、Match existing、回填及批处理入口；直接调用对应 service / Data API 仍被拒绝并显示不泄露内部信息的权限提示。
4. 数据与环境预检：确认生产 schema / migration 与待部署代码一致，核对 Supabase Auth 站点地址和重定向 URL，确认前端只使用公开客户端密钥且没有暴露 service role。
5. 最小回归与构建：优先运行 Auth、Practice、Archive 和 Toolbox 定向测试，再执行一次生产构建；不重复真实导入。
6. 预览环境冒烟：验证注册、登录、Practice 私有 CRUD、Archive public 读取、管理员入口可见性和非管理员越权拒绝。

### 上线阶段

1. **预检**：冻结本次部署范围，记录当前 commit、数据库 migration 状态、环境变量清单和回滚版本。
2. **预览部署**：使用与生产相同的 Supabase 项目配置完成 P0 冒烟；不导入真实榜单，不修改一键导入或 `match_existing` 语义。
3. **生产部署**：先部署前端，再检查首页、注册登录、Practice、Archive 和 Toolbox；数据库只允许执行已确认且与代码匹配的 additive migration。
4. **观察期**：个人使用 24-72 小时，关注认证邮件、权限拒绝、浏览器错误和 Supabase 用量；没有实际滥用时保持开放注册。
5. **回滚**：前端异常时回退到上一稳定部署；additive schema 保留，不做破坏性回滚或删除字段。

### P1：上线后迭代

1. 优先完善 Practice 核心闭环及其历史/统计，但保持用户数据严格隔离。
2. Archive 仅做阅读体验和现有管理员维护流程的小步改进，不恢复 Inbox 主导航，不扩张导入语义。
3. Toolbox 真实 PDF / Guitar Pro 8 验收仍需用户另行授权；未授权时不读取真实 PDF。
4. 艺人列表继续屏蔽且不开发；其他模块是否屏蔽或收束需单独确认。
5. 仅在出现垃圾注册、邮件投递或额度问题后，再评估 CAPTCHA、自定义 SMTP、速率限制或关闭注册。

推荐下一轮只读取：

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/PERMISSIONS.md`
- 当前 P0 验收涉及的最小 feature / 配置文件

不要扫描整个仓库，不运行 `npm install`，不重复真实导入，不恢复 Inbox 主导航，不改变一键导入或 `match_existing` 语义。开始部署、远端写入或角色探针前，先明确本轮授权范围。

## 当前任务索引（2026-07-17，Toolbox 几何兼容移植完成后）

- 已在当前 Toolbox 架构中补齐短横线伪影过滤、稀疏 TAB 行覆盖拒绝、6.6 TAB 弦距配对边界和英文单数摘要。
- 没有整体合并旧 `codex/toolbox-explicit-rhythm`，也没有移植其 `rhythm-symbols` 实现。
- 新增行为完成 RED / GREEN 验证；完整 Toolbox 为 11 个测试文件、100 个用例通过，生产构建通过。
- 旧 Toolbox 工作树和分支仍保留，删除属于后续独立清理操作，必须再次得到用户明确确认。

下一步建议：

1. 合并并推送 `codex/toolbox-geometry-compat`。
2. 推送后只读确认 `main`、新分支和旧工作树状态，再由用户决定是否删除旧工作树 / 旧分支。
3. 清理完成后返回 Web MVP 上线 P0：Auth 冒烟与 anon / 普通用户 / admin 三角色权限验收。

推荐下一轮只读取：

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/PERMISSIONS.md`
- 仅在复核 Toolbox 时读取 `src/features/toolbox` 与 `src/i18n/messages.ts`

不要读取真实 PDF，不运行 `npm install`，不重复真实导入，不恢复 Inbox 主导航，不改变一键导入或 `match_existing` 语义。

## 当前任务索引（2026-07-20，上线收尾预检后）

已完成：

- Toolbox 几何兼容已合并并推送，远程只保留默认分支 `main`。
- 旧 Toolbox 增量已保存为本地提交 `abd8218`，工作树继续保留。
- `.playwright-cli/` 已加入忽略规则，`dist/` 未被跟踪；工作区只剩本轮待提交文档与 `.gitignore` 修改。
- 上线相关 29 个测试文件、284 个用例通过，生产构建通过。
- 已只读确认专辑正式字段、Albums RLS / policy、运行环境目标和公开 Auth 设置。

### P0：下一步只执行

1. **Migration history 对齐决策**：已把本地文件纯重命名为 `20260717073327_add_album_cover_and_styles.sql` 以匹配远端；SQL 与哈希未变，没有重复执行 DDL。
2. **Auth 策略决策**：当前开放注册且 `email_autoconfirm = true`。确认 Web MVP 是接受注册后自动确认，还是关闭自动确认并验收邮件确认链路。
3. **真实 Auth 冒烟**：按确认策略验证注册、登录、退出、找回密码和重定向 URL；不得记录真实密码、token 或 cookie。
4. **三角色权限探针**：验证 anon public read、普通用户私有 Practice / Songs 隔离和资料库写入拒绝、admin 现有维护入口；探针数据必须可识别、最小化并清理，不执行真实榜单导入。
5. **预览部署冒烟**：完成以上 P0 后再部署预览环境；不改变 Inbox、导入提交时机或 `match_existing` 语义。

推荐下一轮只读取：

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/PERMISSIONS.md`
- `supabase/migrations/20260717073327_add_album_cover_and_styles.sql`
- `src/features/auth`
- 三角色探针涉及的最小 Practice / Songs / Archive service 与测试文件

不要运行 `npm install`，不要重复真实导入，不恢复 Inbox 主导航，不开发艺人列表，不读取真实 PDF。远端 Auth 配置、测试账号、角色探针、migration 文件或部署发生变化前，先明确具体影响范围。

## 当前任务索引（2026-07-20，migration / RLS / 匿名页面验收后）

已完成：

- 本地专辑 migration 已纯重命名为远端版本号 `20260717073327`；SQL 与哈希未变，没有执行远端 DDL、repair 或 push。
- Supabase anon / 普通用户 / admin 的 8 项事务内 RLS 探针全部通过，rollback 后没有测试数据残留。
- Guest 浏览器确认 Archive 可公开读取 14 个既有榜单；没有触发预览、目录扫描或真实导入。
- 已修复 Archive 管理区的 UI 可见性：anonymous / user 均看不到新增、URL 预览导入、目录扫描、编辑、删除、Review plan 与 Match existing；admin 行为和既有导入语义不变。
- `docs/PERMISSIONS.md` 已把 URL 预览导入与目录扫描明确收紧为 admin-only；Archive 3 个测试文件、31 个用例和 production build 通过。
- Auth 保持开放注册与邮箱自动确认，远端配置未变。

### P0：下一步只执行

1. **实现找回密码最小闭环**：推荐包含未登录页发送重置邮件，以及恢复链接建立 session 后设置新密码；不引入新依赖，不修改 Supabase schema / RLS。
2. **清理无效测试入口**：评估移除或仅在明确 demo 配置下显示“Anonymous test login”，因为远端已禁用匿名登录；不得改变正常注册和密码登录。
3. **真实 Auth 冒烟**：使用用户确认的测试邮箱验证注册、自动确认、密码登录、退出、找回密码与重定向；不得记录密码、token 或 cookie，测试账号残留需先约定。
4. **普通用户 / admin 页面冒烟**：补齐已登录角色的页面可见性验证；不执行真实榜单导入。
5. **最小回归与构建**：Auth / Practice / Archive / Toolbox 定向测试与 production build 通过后，再进入预览部署。

推荐下一轮只读取：

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/PERMISSIONS.md`
- `src/features/auth`
- `src/features/archive/ArchivePage.tsx`
- `src/features/archive/ArchivePage.test.tsx`

不要运行 `npm install`，不要重复真实导入，不恢复 Inbox 主导航，不改变一键导入或 `match_existing`，不开发艺人列表，不读取真实 PDF。找回密码行为和真实测试邮箱需确认后再继续。

## 当前任务索引（2026-07-20，Auth 找回密码闭环完成后）

已完成：

- Auth 已实现发送密码恢复邮件、PKCE 回链 session 和设置新密码的最小闭环。
- 未知邮箱使用统一成功提示，避免暴露账号是否存在。
- 无效的“Anonymous test login”页面入口已移除；现有注册、登录、Magic Link 与确认邮件重发保持兼容。
- 权限文档已明确密码更新只作用于恢复 session 对应账号，不扩大管理员或普通用户的资料库权限。
- Auth / Supabase 客户端 43 个用例、production build 和本地页面冒烟通过。

### P0：下一步只执行

1. **确认 Redirect URLs**：只读核对预览与生产站点的 `/#auth` 是否已加入 Supabase Auth Redirect URLs；如需修改远端配置，先说明具体地址与影响并取得确认。
2. **真实 Auth 冒烟**：用户提供测试邮箱与账号清理约定后，验证注册、自动确认、密码登录、退出、找回密码和恢复链接；不得记录密码、token 或 cookie。
3. **普通用户 / admin 页面冒烟**：验证资料库写入、导入、匹配和批处理入口仍仅管理员可见；不执行真实榜单导入。
4. **预览部署**：以上验收完成后再部署预览环境，并验证 public Archive 与用户私有 Practice / Songs 隔离。

推荐下一轮只读取：

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/PERMISSIONS.md`
- `src/features/auth`
- 角色页面冒烟涉及的最小 Archive / Practice / Songs 文件

不要运行 `npm install`，不要重复真实导入，不恢复 Inbox 主导航，不改变一键导入或 `match_existing`，不开发艺人列表，不读取真实 PDF。远端 Auth 配置、真实邮件、测试账号或部署发生外部状态变化前，必须先确认范围与清理方式。

## 当前任务索引（2026-07-20，P0 真实 Auth 与角色页面验收后）

已完成：

- Supabase Redirect URLs 已只读核对；当前只有 localhost，远端未修改。
- 普通测试账号 `1757182755@qq.com` 的真实注册、登录、退出、找回密码与 PKCE 恢复闭环通过，账号保留并已退出。
- 普通账号 profile 自动初始化为 `user`，不能覆盖管理员；普通账号与 `15779799065@163.com` 管理员身份均已远端只读确认。
- Guest、普通用户、管理员的 Archive 页面入口验收完成；未执行真实导入或任何管理员写操作。
- 已修复管理员退出后旧权限控件暂留的问题；Auth 身份变化会重新挂载当前页面。
- App / Auth / Practice / Archive / Toolbox / Supabase 定向回归 22 个文件、205 个用例通过，production build 通过。

### P0：下一步只执行

1. **确认部署地址**：取得预览与生产站点的准确 origin，拟定对应 `/#auth` Redirect URLs；修改 Supabase 远端配置前再次确认。
2. **预览部署冒烟**：验证注册/登录/恢复回链、Practice 与 Songs 私有隔离、Archive public read、管理员入口和非管理员越权拒绝；不执行真实榜单导入。
3. **Guest 表单决策**：确认未登录时 Songs / Practice 新增表单是否应隐藏。当前数据库权限安全，但 UI 仍展示表单；如处理，先补页面失败测试再做最小可见性调整。

推荐下一轮只读取：

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `docs/PERMISSIONS.md`
- `src/features/auth`
- 预览部署或 Guest 表单验收涉及的最小文件

不要运行 `npm install`，不要重复真实 Auth 或真实导入，不恢复 Inbox 主导航，不改变一键导入或 `match_existing`，不开发艺人列表，不读取真实 PDF。远端 Redirect URLs 或部署发生变化前必须先确认准确地址和影响范围。

## 当前任务索引（2026-07-20，UI 重构分支整理后）

已完成：

- `ui/tokens-rebuild` 已 rebase 到本地最新 `main`，包含完整 Auth P0 基线且无冲突。
- 第 1 期设计令牌重建已完成。
- 第 2 期已新增 `Panel`、`SectionHeading`、`StatCard`，并迁移 Songs hero、AlbumDetail 与 ArchiveDetail 的部分重复 UI。
- UI 方案文档只保留在 UI 分支的正式提交中；两边未提交成果均已独立保存。

下一步只执行：

1. 为 `Panel`、`SectionHeading`、`StatCard` 补最小行为/渲染测试，确认 `as`、heading level 与结构约束。
2. 继续第 2 期时每次只迁移一个页面；优先完成当前 AlbumDetail / ArchiveDetail 的 Button 样式核对，再选择下一个 hero/panel 重复最明显的页面。
3. 在 UI 分支合并前单独审查 `@testing-library/dom` 直接声明与 lockfile 漂移，避免把无关 Vite/Vitest 间接版本升级带入 `main`。
4. 继续使用 Node 20 做 UI 定向测试和 production build；不运行 `npm install`。

推荐下一轮只读取：

- `AGENTS.md`
- `docs/UI_REFACTOR_PLAN.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/SESSION_HANDOFF.md`
- `src/styles`
- `src/components/ui`
- 当前准备迁移的单个 feature 页面及测试

不要扫描整个仓库，不引入 UI 框架，不恢复 Inbox 主导航，不改变导入或权限语义。

## 当前任务索引（2026-07-20，UI 第 2 期首个页面切片后）

已完成：

- `Panel`、`SectionHeading`、`StatCard` 的最小 DOM / 可访问性合约测试。
- `@testing-library/dom` 直接依赖与 lockfile 无关漂移清理。
- Songs hero 的共享样式归属收口。
- Album Detail hero 的 `Panel` / `SectionHeading` 迁移与结构回归。

下一步只执行：

1. 按 `docs/UI_REFACTOR_PLAN.md` 继续第 2 期，每次迁移一个页面。
2. 下一页优先处理 `ArchiveDetailPage` 的 hero / panel 重复样式；先补结构失败测试，再迁移共享原语，不改变 Archive 权限或导入行为。
3. 为该页面运行定向测试、production build，并在可用数据条件下补桌面与窄屏视觉冒烟。

推荐下一轮只读取：

- `AGENTS.md`
- `docs/UI_REFACTOR_PLAN.md`
- 三份状态 / 交接文档
- `src/components/ui`
- `src/features/archive/ArchiveDetailPage.tsx`
- `src/features/archive/ArchiveDetailPage.css`
- `src/features/archive/ArchiveDetailPage.test.tsx`

不要运行 `npm install`，不要修改 Supabase、Auth、导入、Inbox 导航、一键导入或 `match_existing`，不要开发艺人列表。

## 当前任务索引（2026-07-20，Archive Detail hero 迁移后）

已完成：

- Albums 集合与曲风下拉选项不再被全局裸按钮兼容样式覆盖。
- Archive Detail hero 已迁移到 `Panel` / `SectionHeading`，结构测试完成先红后绿。
- 真实公开 Archive Detail 只读浏览器冒烟通过，没有水平溢出。

下一步只执行：

1. 按 UI 第 2 期继续一次迁移一个页面。
2. 优先迁移 `AlbumListPage` hero 与 summary 到 `Panel` / `StatCard`，保留刚修复的两个筛选下拉和现有集合加载行为。
3. 先补结构失败测试，再做最小 JSX / CSS 替换，运行 Albums 与 UI 原语回归及 production build。

推荐下一轮只读取 `src/components/ui` 与 `src/features/albums/AlbumListPage.{tsx,css,test.tsx}`；不要修改 Supabase、Auth、导入或权限语义，不运行 `npm install`。

## 当前任务索引（2026-07-20，Album List hero / summary 迁移后）

已完成：

- `AlbumListPage` hero / summary 已迁移到 `Panel` / `StatCard`，结构测试完成先红后绿。
- Albums 集合与曲风筛选修复、集合加载、分页及说明展开行为保持不变。
- Albums + UI 原语 4 个测试文件、46 个用例与 production build 通过；桌面和移动端只读视觉冒烟通过。

下一步只执行：

1. 先审查当前 `main` 未提交 UI 切片，避免夹带范围外改动；未经用户要求不要提交或推送。
2. 继续 UI 第 2 期时仍每次只迁移一个页面，并从 `docs/UI_REFACTOR_PLAN.md` 选择下一个重复 hero / panel 最明显的页面。
3. 下一页继续先补结构失败测试，再做最小 JSX / CSS 替换；不要改变业务数据流、权限或导入语义。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、`src/components/ui` 与选定的单个页面及测试；不要运行 `npm install`。

## 当前任务索引（2026-07-20，Backstage hero 迁移后）

已完成：

- Backstage 左侧 hero 已迁移到 `Panel` / `SectionHeading`，右侧 amp panel 和下方内容保持不变。
- Backstage + UI 原语 2 个测试文件、8 个用例及 production build 通过。
- `/#backstage` 桌面和移动端只读视觉冒烟通过，无横向溢出。

下一步只执行：

1. 按 TDD 只把 `BackstagePage` 的 3 个 `signal-card` 迁移到既有 `StatCard`。
2. 保留 `archiveSignals` 数据结构、三列/单列响应式布局、文字内容和顺序，不迁移 tape / draft cards，不修改任何业务数据流。
3. 先补结构失败测试，再做最小 JSX / CSS 替换，运行 Backstage + UI 原语定向测试、production build 和只读视觉冒烟。

推荐下一轮只读取三份状态 / 交接文档、`src/components/ui/StatCard.*` 与 `src/features/backstage/BackstagePage.{tsx,css,test.tsx}`；不要运行 `npm install`。

## 当前任务索引（2026-07-22，Backstage signal cards 迁移后）

已完成：

- 3 个 `signal-card` 已迁移到共享 `StatCard`，结构测试完成先红后绿。
- `archiveSignals` 数据、文字和顺序保持不变；桌面三列、移动端单列布局均已验证。
- Backstage + UI 原语 2 个测试文件、8 个用例、production build 与只读视觉冒烟通过。

下一步只执行：

1. 先审查当前 `main` 未提交 UI 切片，避免夹带范围外改动；未经用户要求不要提交或推送。
2. 按 TDD 只把 Backstage 的两组 `.section-heading` 标题组合迁移到既有 `SectionHeading`，保留 tape / draft cards 的结构、数据和布局。
3. 不新增 `EntityCard`，不修改 amp panel、业务数据流、权限或导入语义；运行 Backstage + UI 原语定向测试、production build 和只读视觉冒烟。

推荐下一轮只读取三份状态 / 交接文档、`src/components/ui/SectionHeading.*` 与 `src/features/backstage/BackstagePage.{tsx,css,test.tsx}`；不要运行 `npm install`。

## 当前任务索引（2026-07-22，Backstage section headings 迁移与提交后）

已完成：

- Backstage hero、3 个 signal cards、recent tapes / import inbox 两组标题均已迁移到既有共享显示原语。
- tape / draft cards、数据、顺序和响应式布局保持不变；未新增 `EntityCard`。
- 当前提交分支为 `codex/ui-phase-2-slices`；本地 `main` 与既有 `ui/tokens-rebuild` worktree 未被强行切换或清理。

下一步只执行：

1. 先核对 `codex/ui-phase-2-slices` 与本地 `main` 的提交关系；未经用户要求不要推送、合并或删除 worktree。
2. 如继续 UI 第 2 期，从计划中选择一个尚未迁移的单页面，只处理一个重复 hero / panel / heading 样式。
3. 继续先 RED 后 GREEN，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、选定页面及对应共享原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Song Detail hero 迁移后）

已完成：

- `SongDetailPage` hero 已迁移到既有 `Panel` / `SectionHeading`，结构测试完成先红后绿。
- 状态标签、编辑 / 删除动作、数据加载、编辑表单和窄屏布局保持不变；未新增 `EntityCard`。
- Songs + UI 原语 4 个测试文件、31 个用例及 production build 通过；本地无歌曲详情数据，视觉验收未伪造。

下一步只执行：

1. 保持在 `codex/ui-phase-2-slices`，先核对本次未提交 Song Detail 切片，未经用户要求不要提交、推送或合并。
2. 如继续 UI 第 2 期，再从计划中选择一个尚未迁移的单页面，只处理一个重复 hero / panel / heading 样式。
3. 继续先 RED 后 GREEN，不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、`src/features/songs/SongDetailPage.{tsx,css,test.tsx}`（核对未提交切片）以及下一页对应共享原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Practice History hero 迁移后）

已完成：

- 已核对并保留未提交的 Song Detail hero 切片，没有夹带范围外源码。
- `PracticeHistoryPage` hero 已迁移到既有 `Panel` / `SectionHeading`，结构测试完成先红后绿。
- 练习数据流、登录态、表单、统计、筛选、排序与 CRUD 行为保持不变；未新增 `EntityCard`。
- Songs、Practice History 与 UI 原语共 5 个测试文件、42 个用例、production build 及桌面 / 窄屏只读视觉冒烟通过。

下一步只执行：

1. 保持在 `codex/ui-phase-2-slices`，先核对 Song Detail 与 Practice History 两个未提交切片；未经用户要求不要提交、推送或合并。
2. UI 第 2 期仍一次只迁移一个页面，从计划中选择下一个未迁移的重复 hero / panel / heading 样式。
3. 继续先 RED 后 GREEN，不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、两个未提交页面切片及下一页对应共享原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Toolbox hero 迁移后）

已完成：

- 已核对并保留未提交的 Song Detail 与 Practice History hero 切片，没有夹带范围外源码。
- `ToolboxPage` hero 已迁移到既有 `Panel` / `SectionHeading`，结构测试完成先红后绿。
- PDF 本地分析、导出、错误处理、节奏状态与响应式 workbench 行为保持不变；未新增 `EntityCard`。
- 累计未提交切片定向测试共 4 个文件、31 个用例、production build 及 Toolbox 桌面 / 窄屏只读视觉冒烟通过。

下一步只执行：

1. 保持在 `codex/ui-phase-2-slices`，先核对 Song Detail、Practice History 与 Toolbox 三个未提交切片；未经用户要求不要提交、推送或合并。
2. UI 第 2 期仍一次只迁移一个页面，从计划中选择下一个未迁移的重复 hero / panel / heading 样式。
3. 继续先 RED 后 GREEN，不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、三个未提交页面切片及下一页对应共享原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Library hero 迁移后）

已完成：

- 已核对并保留 Song Detail、Practice History 与 Toolbox 三个未提交 hero 切片。
- `LibraryPage` hero 已迁移到既有 `Panel` / `SectionHeading`，结构测试完成先红后绿。
- 媒体统计、CRUD、加载状态、表单、表格与响应式工作区行为保持不变；未新增 `EntityCard`。
- 累计未提交切片与 UI 原语共 5 个测试文件、39 个用例、production build、差异检查及 Library 桌面 / 窄屏只读视觉冒烟通过。

下一步只执行：

1. 保持在 `codex/ui-phase-2-slices`，先核对四个未提交切片；未经用户要求不要提交、推送或合并。
2. 按 TDD 只把 `LibraryPage` 的 3 个 `.library-signals article` 迁移到既有 `StatCard`，保留统计数据、文字、顺序与响应式布局。
3. 不迁移 Library 表单 / 表格，不新增 `EntityCard`，不改变媒体 CRUD、Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`src/components/ui/StatCard.*` 与 `src/features/library/LibraryPage.{tsx,css,test.tsx}`；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Library 统计卡与 Artist List hero 迁移后）

已完成：

- `LibraryPage` 的 3 个统计卡已迁移到既有 `StatCard`，统计数据、文字、顺序与桌面/窄屏布局保持不变。
- `ArtistListPage` hero / summary 已迁移到 `Panel`、`SectionHeading`、`StatCard`；新增艺人表单、加载和表格行为保持不变。
- 当前未提交页面与 UI 原语共 6 个测试文件、45 个用例、production build、差异检查及 Library 桌面/窄屏视觉冒烟通过。
- 当前分支仍为 `codex/ui-phase-2-slices`，没有提交、推送或合并。

下一步只执行：

1. 先核对当前未提交 UI 切片，避免夹带范围外改动；未经用户要求不要提交、推送或合并。
2. 按 TDD 只迁移 `ArtistDetailPage` hero 到既有 `Panel` / `SectionHeading`，保留编辑/删除按钮、表单、数据加载和路由行为。
3. 不迁移按钮体系，不新增 `EntityCard`，不修改 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`src/components/ui/Panel.*`、`src/components/ui/SectionHeading.*` 与 `src/features/artists/ArtistDetailPage.{tsx,css,test.tsx}`；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Artist Detail hero 迁移后）

已完成：

- `ArtistDetailPage` hero 已迁移到既有 `Panel` / `SectionHeading`，结构测试完成先红后绿。
- 编辑 / 删除、编辑表单、加载、保存和返回艺人列表行为保持不变；未新增 `EntityCard`。
- Artist Detail 目标测试 6 个用例、production build 与目标文件差异检查通过。
- 当前分支仍为 `codex/ui-phase-2-slices`；所有 UI 切片仍未提交、推送或合并。

下一步只执行：

1. 先核对当前未提交 UI 切片，未经用户要求不要提交、推送或合并。
2. 按 TDD 只把 `ArtistDetailPage` 的三个 `.artist-detail-panel` 只读信息面板迁移到既有 `Panel variant="card"`，保留标题、正文、顺序与三列 / 单列响应式布局。
3. 不迁移 `.artist-detail-grid`、编辑表单或按钮体系，不新增 `EntityCard`，不改变数据加载、CRUD、Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`src/components/ui/Panel.tsx`、`src/components/ui/Panel.css` 与 `src/features/artists/ArtistDetailPage.{tsx,css,test.tsx}`；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Artist Detail 只读信息面板迁移后）

已完成：

- Timeline、Notes、Related 三个只读信息面板已迁移到既有 `Panel variant="card"`，结构测试完成先红后绿。
- 标题、正文、顺序及桌面三列 / 窄屏单列布局保持不变；统计网格、编辑表单和按钮体系未修改。
- Artist Detail 目标测试 6 个用例及 production build 通过；当前分支仍为 `codex/ui-phase-2-slices`，切片尚未提交或推送。

下一步只执行：

1. 先核对当前累积未提交 UI 切片，未经用户要求不要提交、推送或合并。
2. 如继续 UI 第 2 期，从计划中明确选择一个新的单页面小切片，一次只迁移一种重复 hero / panel / heading 样式。
3. 继续先 RED 后 GREEN，不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一单页面切片及对应共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Album Detail 只读信息面板迁移后）

已完成：

- Album Detail 的 Archive notes / Related 两个只读面板已迁移到既有 `Panel variant="card"`，结构测试完成先红后绿。
- 标题、正文、顺序及桌面两列 / 窄屏单列布局保持不变；统计网格、编辑表单、按钮和权限判断未修改。
- Album Detail 与共享 UI 共 2 个测试文件、11 个用例及 production build 通过；当前分支仍为 `codex/ui-phase-2-slices`，切片尚未提交或推送。

下一步只执行：

1. 先核对当前累积未提交 UI 切片，未经用户要求不要提交、推送或合并。
2. 如继续 UI 第 2 期，从计划中选择另一个新的单页面小切片，一次只迁移一种重复 hero / panel / heading 样式。
3. 继续先 RED 后 GREEN，不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一单页面切片及对应共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Practice History 统计区域 Panel 迁移后）

已完成：

- Practice Statistics 外层区域已迁移到既有 `Panel variant="card"`，结构测试完成先红后绿。
- 五项统计数据、`dl/dt/dd` 语义、顺序及五列 / 单列布局保持不变；统计项卡片和 Practice 业务行为未修改。
- `Panel` 补充 `aria-labelledby` 类型以保留原有标题关联；Practice History 与共享 UI 共 2 个测试文件、18 个用例及 production build 通过。
- 当前分支仍为 `codex/ui-phase-2-slices`，全部 UI 切片尚未提交或推送。

下一步只执行：

1. 先核对当前累积未提交 UI 切片，未经用户要求不要提交、推送或合并。
2. 如继续 UI 第 2 期，从计划中选择另一个新的单页面小切片，一次只迁移一种重复 hero / panel / heading 样式。
3. 继续先 RED 后 GREEN，不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一单页面切片及对应共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Toolbox workbench 双面板迁移后）

已完成：

- Toolbox workbench 输入 / 输出面板已迁移到既有 `Panel variant="card"`，结构测试完成先红后绿。
- `section` / `aside` 语义、各自背景、响应式内边距及两列 / 单列布局保持不变；本地 PDF 分析和导出流程未修改。
- Toolbox 与共享 UI 共 2 个测试文件、13 个用例、production build 及桌面 / 窄屏只读视觉冒烟通过。
- 当前分支仍为 `codex/ui-phase-2-slices`，全部 UI 切片尚未提交或推送。

下一步只执行：

1. 先核对当前累积未提交 UI 切片，未经用户要求不要提交、推送或合并。
2. 如继续 UI 第 2 期，从计划中选择另一个新的单页面小切片，一次只迁移一种重复 hero / panel / heading 样式。
3. 继续先 RED 后 GREEN，不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一单页面切片及对应共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Song Detail Notes / Related 双面板迁移后）

已完成：

- Song Detail 的 Notes / Related 两个只读内容块已迁移到既有 `Panel variant="card"`，结构测试完成先红后绿。
- 标题、正文、顺序、Related `aside` 语义及两列 / 单列布局保持不变；元数据、编辑表单和歌曲 CRUD 未修改。
- Song Detail 与共享 UI 共 2 个测试文件、14 个用例及 production build 通过；因缺少可访问详情数据，未伪造视觉验收。
- 当前分支仍为 `codex/ui-phase-2-slices`，全部 UI 切片尚未提交或推送。

下一步只执行：

1. 先核对当前累积未提交 UI 切片，未经用户要求不要提交、推送或合并。
2. 如继续 UI 第 2 期，从计划中选择另一个新的单页面小切片，一次只迁移一种重复 hero / panel / heading 样式。
3. 继续先 RED 后 GREEN，不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一单页面切片及对应共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Backstage amp Panel 迁移后）

已完成：

- 上一批 UI 切片已提交并推送为 `6dc1720`；当前分支跟踪 `origin/codex/ui-phase-2-slices`。
- Backstage amp article 已迁移到既有 `Panel variant="card"`，结构测试完成先红后绿。
- amp 数据、`dl/dt/dd` 语义、强边框颜色、设备纹理、meter 及桌面 / 窄屏布局保持不变。
- Backstage 与共享 UI 共 2 个测试文件、8 个用例、production build 及桌面 / 窄屏只读视觉冒烟通过。

下一步只执行：

1. 先核对本轮尚未提交的 Backstage amp 小切片；未经用户要求不要提交、推送或合并。
2. 如继续 UI 第 2 期，从计划中选择另一个新的单页面小切片，一次只迁移一种重复 hero / panel / heading 样式。
3. 继续先 RED 后 GREEN，不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一单页面切片及对应共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，UI 第 2 期分支本地合并后）

已完成：

- `codex/ui-phase-2-slices` 最新提交 `82abfd0` 已推送远端，并 fast-forward 合并到本地 `main`。
- 合并后的全量测试 45 个文件、391 个用例通过；production build 通过。
- 本地 `main` 尚未推送 `origin/main`，远端功能分支保留。

下一步只执行：

1. 如需同步 GitHub 主分支，先复核本地 `main` 领先 `origin/main` 的全部提交范围，再由用户明确确认是否推送。
2. 如继续 UI 第 2 期开发，从最新 `main` 创建新的 `codex/` 功能分支，不直接在 `main` 累积新切片。
3. 继续保持一次一个单页面小切片、先 RED 后 GREEN，不新增 `EntityCard`，不修改受限业务范围。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一任务相关目录；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Song List 列表外壳 Panel 迁移后）

已完成：

- 已从最新本地 `main` 创建 `codex/ui-phase-2-panels`。
- Song List 的 `song-board` 外层已迁移到既有 `Panel variant="card"`，结构测试完成先红后绿。
- 列表语义、可访问名称、表头、歌曲卡片与创建 / 加载行为保持不变。
- Song List 与共享 UI 共 2 个测试文件、13 个用例及 production build 通过；空数据页面的桌面 / 窄屏只读冒烟无横向溢出。

下一步只执行：

1. 先核对 `codex/ui-phase-2-panels` 当前未提交切片；未经用户要求不要提交、推送或合并。
2. 如继续 UI 第 2 期，从计划中选择另一个单页面小切片，一次只迁移一种重复 hero / panel / heading 样式。
3. 继续先 RED 后 GREEN，不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Practice History 筛选标题 SectionHeading 迁移后）

已完成：

- Practice History 筛选区标题已迁移到既有 `SectionHeading as="h2"`，结构测试完成先红后绿。
- 标题文字、层级、筛选布局与 `aria-labelledby` 关联保持不变；练习数据、筛选行为和 CRUD 未修改。
- Practice History 与共享 UI 共 2 个测试文件、18 个用例通过；累计五个定向测试文件、47 个用例、production build 与目标差异检查通过。Guest 空数据下筛选区不渲染，因此未伪造目标视觉验收。
- 当前分支 `codex/ui-phase-2-panels` 累计 Song List、Toolbox、Album List 与 Practice History 四张未提交切片。

下一步只执行：

1. 先核对当前累计四张未提交 UI 切片；未经用户要求不要提交、推送或合并。
2. 如继续 UI 第 2 期，从计划中选择另一个页面的小切片，不继续扩大 Practice History 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变受限业务范围。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Toolbox 输出标题 SectionHeading 迁移后）

已完成：

- Toolbox 输出面板的 eyebrow + `h2` 已迁移到既有 `SectionHeading as="h2"`，结构测试完成先红后绿。
- 标题文字、层级、输出面板布局和业务行为保持不变；输入面板及动态 Rhythm 区域未修改。
- Toolbox 与共享 UI 共 2 个测试文件、13 个用例、production build 及桌面 / 窄屏视觉冒烟通过。
- 当前分支 `codex/ui-phase-2-panels` 累计 Song List 列表外壳与 Toolbox 输出标题两张未提交切片。

下一步只执行：

1. 先核对当前累计两张未提交 UI 切片；未经用户要求不要提交、推送或合并。
2. 如继续 UI 第 2 期，从计划中选择另一个页面的小切片，不继续扩大 Toolbox 范围，一次只迁移一种重复样式。
3. 继续先 RED 后 GREEN，不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-22，Album List hero 标题 SectionHeading 迁移后）

已完成：

- Album List hero 的 eyebrow + `h1` 已迁移到既有 `SectionHeading as="h1"`，结构测试完成先红后绿。
- 标题文字、层级、字号、间距和响应式 hero 布局保持不变；集合加载、筛选、分页与权限行为未修改。
- 累计页面与共享 UI 共 4 个测试文件、36 个用例、production build、目标差异检查及 Album List 桌面 / 窄屏视觉冒烟通过。
- 当前分支 `codex/ui-phase-2-panels` 累计 Song List、Toolbox 与 Album List 三张未提交切片。

下一步只执行：

1. 先核对当前累计三张未提交 UI 切片；未经用户要求不要提交、推送或合并。
2. 当前累计切片已达到三张，建议开启新对话后再从 UI 计划选择新的单页面小切片，不继续扩大 Album List 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变 Supabase、Auth、导入、权限、Inbox 导航、一键导入或 `match_existing`。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-30，Backstage 内容列 Panel 迁移后）

已完成：

- Backstage 的 Recent tapes / Import inbox 两个内容列外壳已迁移到既有 `Panel variant="card"`，结构测试完成先红后绿。
- 标题、mock 数据、文章语义、内部卡片与响应式布局保持不变；未触碰 CRUD、service、Supabase 或权限范围。
- 累计 6 个定向测试文件、48 个用例、production build 与目标差异检查通过。
- `/#backstage` 桌面 / 窄屏只读视觉冒烟通过：目标 Panel 保持两列 / 单列，无横向溢出，控制台无 warning / error。
- 当前分支 `codex/ui-phase-2-panels` 累计 Song List、Toolbox、Album List、Practice History 与 Backstage 五张未提交切片。

下一步只执行：

1. 先核对当前累计五张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数已达到会话交接阈值，下一轮再从 UI 计划选择新的单页面小切片，不继续扩大 Backstage 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变受限业务范围。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-30，Album Detail 元数据 StatCard 迁移后）

已完成：

- Album Detail 的发行年份、专辑类型与艺人三项只读元数据已迁移到既有 `StatCard`，结构测试完成先红后绿。
- 数据、文案、顺序、三列 / 单列布局与页面视觉规格保持不变；未触碰数据加载、编辑 / 删除权限、CRUD、service、Supabase 或 RLS。
- 累计 7 个定向测试文件、52 个用例和 production build 通过。
- Guest 环境下目标数据未渲染，控制台无 warning / error，但未伪造目标视觉验收。
- 当前分支 `codex/ui-phase-2-panels` 累计六张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计六张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个页面的小切片，不继续扩大 Album Detail 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变受限业务范围。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-30，Library 分区标题 SectionHeading 迁移后）

已完成：

- Library 的 `Library sections` 二级标题已迁移到既有 `SectionHeading as="h2"`，结构测试完成先红后绿。
- 标题文字、层级、分类卡顺序与响应式布局保持不变；未触碰表单、CRUD、service、Supabase 或权限范围。
- 累计 8 个定向测试文件、60 个用例和 production build 通过。
- `/#library` 桌面 / 窄屏只读视觉冒烟通过：标题与分类卡对齐正常，无横向溢出，控制台无 warning / error。
- 当前分支 `codex/ui-phase-2-panels` 累计七张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计七张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个页面的小切片，不继续扩大 Library 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变受限业务范围。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-30，Song Detail 元数据 StatCard 迁移后）

已完成：

- Song Detail 的难度、发行年份与 BPM 三项只读元数据已迁移到既有 `StatCard`，结构测试完成先红后绿。
- 数据、文案、顺序、三列 / 单列布局与页面视觉规格保持不变；未触碰加载、编辑 / 删除、CRUD、service、Supabase 或权限范围。
- 累计 9 个定向测试文件、67 个用例和 production build 通过。
- Guest 环境没有可渲染的歌曲详情数据，未伪造目标统计卡的浏览器视觉验收。
- 当前分支 `codex/ui-phase-2-panels` 累计八张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计八张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个页面的小切片，不继续扩大 Song Detail 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变受限业务范围。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-30，Auth 页面标题 SectionHeading 迁移后）

已完成：

- Auth 页面的 eyebrow + `h1` 已迁移到既有 `SectionHeading as="h1"`，结构测试完成准确的先红后绿。
- 标题文案、层级及认证状态、表单、按钮、回调与 Supabase 调用保持不变。
- 累计 10 个定向测试文件、85 个用例和 production build 通过。
- `/#auth` 桌面 / 窄屏只读视觉冒烟通过：共享标题清晰、页面无横向溢出，控制台无 warning / error。
- 当前分支 `codex/ui-phase-2-panels` 累计九张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计九张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个页面的小切片，不继续扩大 Auth 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变受限业务范围。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-30，Artist Detail 编辑标题 SectionHeading 迁移后）

已完成：

- Artist Detail 编辑表单的 eyebrow + `h2` 已迁移到既有 `SectionHeading as="h2"`，结构测试完成准确的先红后绿。
- 标题文案、层级、未保存提示、表单字段与 Artist 加载 / 保存 / 删除行为保持不变。
- 原计划评估的统计卡仍保留 `dl/dt/dd` 原生语义，没有为本切片扩展 `StatCard`。
- 累计 11 个定向测试文件、91 个用例和 production build 通过；本轮未执行浏览器视觉验收。
- 当前分支 `codex/ui-phase-2-panels` 累计十张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计十张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个页面的小切片，不继续扩大 Artist Detail 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变权限敏感业务行为。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md` 与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-30，Artist List 新增表单标题 SectionHeading 迁移后）

已完成：

- Artist List 新增表单的 eyebrow + `h2` 已迁移到既有 `SectionHeading as="h2"`，结构测试完成准确的先红后绿。
- 标题文案、层级、字号、窄屏布局、表单字段及 Artist 加载 / 创建行为保持不变。
- 累计 12 个定向测试文件、97 个用例和 production build 通过。
- `ArtistListPage` 当前未挂载到 App，`#artists` 会回退 Backstage，因此未伪造目标视觉验收，也未扩大到路由改动。
- 当前分支 `codex/ui-phase-2-panels` 累计十一张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计十一张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个实际挂载页面的小切片，不继续扩大 Artist List 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变权限敏感业务行为，也不为视觉验收临时新增路由。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、当前路由映射的最小相关片段与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 集中收口执行记录（2026-07-31，UI Phase 2 现有原语安全迁移）

已完成：

- 按一次迭代完成全部剩余安全切片的要求，集中完成 7 个实际挂载页面、十三类 `Panel / SectionHeading / StatCard` 迁移。
- 目标范围包括 Song List、Archive、Practice、Song Detail、Album Detail、Artist Detail 与 Library；数据、路由、权限、导入和业务行为保持不变。
- RED 阶段 9 个目标结构断言准确失败；GREEN 后 7 个页面测试文件、56 个用例通过。
- 累计 15 个定向测试文件、123 个用例和 production build 通过。
- `#songs / #archive / #practice / #library` 桌面与窄屏视觉冒烟通过；Detail 页因 Guest 无真实数据，仅由定向测试覆盖。
- 当前分支 `codex/ui-phase-2-panels` 累计三十一张未提交 UI 切片；现有三种共享原语的安全机械迁移已收口。

下一步只执行：

1. 先统一审查当前三十一张未提交 UI 切片及工作区范围；未经用户明确要求，不提交、推送或合并。
2. 与用户确认是否将累计 UI Phase 2 变更提交并推送当前分支；只提交确认范围，避免夹带无关改动。
3. 如不进行 Git 同步，返回 Archive / Import 主线；不要继续把 Auth、管理员 CRUD 或业务实体卡片机械迁移到现有原语。
4. 若未来继续 UI Phase 2 的新原语工作，需单独设计并取得用户确认；继续禁止默认新增 `EntityCard` 或进行架构重构。

推荐下一轮只读取三份状态 / 交接文档、当前分支状态和本轮修改的 7 个页面目录；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-08-14，首页与全局导航重构后）

已完成：

- `#backstage` 已按确认的编辑部唱片档案方向完成整页重构，并与 Album 页面及全局顶部导航形成统一视觉骨架。
- 首页保留现有数据和入口，只重组信息层级与视觉表达；没有扩大业务范围、权限范围或数据层。
- 定向 3 个测试文件、12 个用例、TypeScript build、production build，以及桌面 / 手机真实浏览器验收均通过。
- 当前未提交改动同时包含 AppShell、Album List 与 Backstage；`.tmp/archive-import-validation/` 是既有未跟踪内容，保持不动。

下一步建议：

1. 开启新对话后优先重构 `#practice`，沿用纸张、蓝 / 红 / 黄强调色和音乐档案编辑部语言，但保留练习 CRUD 的高可读性与表单效率。
2. 先只读取 Practice 页面组件、相邻样式与测试，以及 AppShell 当前实现；不要扫描整个仓库。
3. 继续先写结构 / 行为回归断言，再做页面视觉；不新增依赖，不修改 Supabase、Auth、权限、RLS 或 Practice 数据契约。
4. 未经用户明确要求，不提交、推送或清理 `.tmp/archive-import-validation/`。

## 当前任务索引（2026-07-31，31 张 UI 切片统一审查后）

已完成：

- 31 张记录切片已逐文件统一审查；29 张可保留。
- Album Detail 与 Song Detail 的元数据 `StatCard` 迁移因破坏 `dl / dt / dd` 定义列表语义而撤回，其余标题和 Panel 迁移保持。
- 数据、路由、权限、导入、CRUD、Supabase 与 RLS 行为未改变。
- 修复后累计 15 个定向测试文件、123 个用例通过；未运行 `npm install`。
- 远端默认分支与本地 tracking 事实均指向 `main`。

下一步只执行：

1. 将已审 UI 成果提交并纳入本地 `main`，不推送。
2. 由用户确认旧 `codex/toolbox-explicit-rhythm` 的互斥实现是保留分支还是选择性移植；确认前不整体合并。
3. 只有在相关提交已纳入且 worktree 无占用后，才删除其余本地分支。
4. 整合完成后运行定向 Toolbox / UI 验证、production build 与 `git diff --check`。

## 当前任务索引（2026-07-31，本地分支统一收口后）

已完成：

- UI Phase 2 审查成果已提交并纳入本地 `main`。
- 旧显式节奏分支已由本地安全标签保存，并以不改变文件树的 `ours` 合并记录到 `main` 历史。
- 其余已合并本地分支已通过普通删除清理；当前唯一的本地分支为 `main`。
- 所有 worktree 在操作前确认干净；辅助 worktree 仅切为 detached，未删除目录。
- UI 定向 123 个用例、当前 Toolbox 101 个用例、旧恢复分支 Toolbox 134 个用例与 production build 均通过。
- 未推送或修改任何远端状态。

下一步只执行：

1. 返回 Archive / Import 主线，继续真实大列表导入稳定性任务。
2. 下一轮只读取 `AGENTS.md`、三份状态 / 交接文档和当前 Archive / Import 任务目录。
3. 不恢复旧 `rhythm-symbols` 分支实现；如未来确需对照，使用标签 `archive/toolbox-explicit-rhythm-20260731` 只读检查。
4. 不运行 `npm install`，不做架构重构，不扩大权限。

## 当前任务索引（2026-07-31，Archive Detail 条目索引标题 SectionHeading 迁移后）

已完成：

- 实际挂载到 `#archive/:id` 的条目索引标题已迁移到既有 `SectionHeading as="h2"`，结构测试完成准确的先红后绿。
- 标题文案、层级、可访问关联、分页、数据加载、角色判断与管理员 Archive item CRUD 行为保持不变。
- 累计 15 个定向测试文件、122 个用例和 production build 通过。
- Guest 环境没有可进入的 Archive collection 详情，目标标题未完成浏览器视觉验收；控制台无 warning / error，未伪造结论。
- 当前分支 `codex/ui-phase-2-panels` 累计十六张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计十六张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个实际挂载页面的小切片，不继续扩大 Archive Detail 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变权限敏感业务行为，也不为视觉验收临时新增路由或假数据。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、当前路由映射的最小相关片段与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-30，Inbox Disabled hero Panel 迁移后）

已完成：

- 实际挂载到 `#inbox` 的禁用说明页 hero 已迁移到既有 `Panel variant="hero"`，结构测试完成准确的先红后绿。
- 标题、说明、Archive 链接、导入入口禁用状态与 Inbox 专属背景保持不变；未触碰权限或导入行为。
- 累计 13 个定向测试文件、103 个用例和 production build 通过。
- `/#inbox` 桌面 / 窄屏只读视觉冒烟通过：目标 hero 无截断或横向溢出，控制台无 warning / error。
- 当前分支 `codex/ui-phase-2-panels` 累计十二张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计十二张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个实际挂载页面的小切片，不继续扩大 Inbox 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变权限敏感业务行为，也不为视觉验收临时新增路由。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、当前路由映射的最小相关片段与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-30，Practice Statistics 标题 SectionHeading 迁移后）

已完成：

- 实际挂载到 `#practice` 的 Practice Statistics 标题已迁移到既有 `SectionHeading as="h2"`，结构测试完成准确的先红后绿。
- 标题文案、层级、可访问关联、统计定义列表、数据加载与 Practice CRUD 行为保持不变。
- 累计 13 个定向测试文件、103 个用例和 production build 通过。
- 本地预览服务无法在当前桌面环境启动，本轮未完成浏览器视觉冒烟，也未伪造视觉结论。
- 当前分支 `codex/ui-phase-2-panels` 累计十三张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计十三张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个实际挂载页面的小切片，不继续扩大 Practice History 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变权限敏感业务行为，也不为视觉验收临时新增路由。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、当前路由映射的最小相关片段与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-31，Archive hero Panel 迁移后）

已完成：

- 实际挂载到 `#archive` 的 Archive hero 已迁移到既有 `Panel as="header" variant="hero"`，结构测试完成准确的先红后绿。
- 标题、集合计数、header 语义、响应式布局及 Archive 角色判断、管理员入口、CRUD 与导入行为保持不变。
- 累计 14 个定向测试文件、115 个用例和 production build 通过。
- `/#archive` 桌面 / 窄屏 Guest 只读视觉冒烟通过：目标 hero 无截断或横向溢出，控制台无 warning / error。
- 当前分支 `codex/ui-phase-2-panels` 累计十四张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计十四张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个实际挂载页面的小切片，不继续扩大 Archive 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变权限敏感业务行为，也不为视觉验收临时新增路由。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、当前路由映射的最小相关片段与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-31，Song List 新增表单标题 SectionHeading 迁移后）

已完成：

- 实际挂载到 `#songs` 的新增表单标题已迁移到既有 `SectionHeading as="h2"`，结构测试在校正文案查询后完成准确的先红后绿。
- 标题文案、层级、字号、表单字段、提交逻辑与五列 / 单列响应式布局保持不变；未触碰 Archive 或权限敏感业务范围。
- 累计 14 个定向测试文件、116 个用例和 production build 通过。
- `/#songs` 桌面 / 窄屏 Guest 只读视觉冒烟通过：目标标题无截断、页面无横向溢出，控制台无 warning / error。
- 当前分支 `codex/ui-phase-2-panels` 累计十五张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计十五张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个实际挂载页面的小切片，不继续扩大 Song List 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变权限敏感业务行为，也不为视觉验收临时新增路由。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、当前路由映射的最小相关片段与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-31，Album List 集合容器 Panel 迁移后）

已完成：

- 实际挂载到 `#albums` 的集合容器已迁移到既有 `Panel as="section" variant="card"`，结构测试完成准确的先红后绿。
- `<section>` 语义、集合标题、来源、描述展开、数量、专辑列表、分页、筛选与数据加载行为保持不变。
- 累计 15 个定向测试文件、122 个用例和 production build 通过。
- `/#albums` 桌面与窄屏页面均无横向溢出，控制台无 warning / error；Guest 环境没有渲染集合数据，目标 Panel 未完成真实内容视觉验收。
- 当前分支 `codex/ui-phase-2-panels` 累计十七张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计十七张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个实际挂载页面的小切片，不继续扩大 Album List 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变权限敏感业务行为，也不为视觉验收临时新增路由或假数据。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、当前路由映射的最小相关片段与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-31，Inbox Disabled hero 标题 SectionHeading 迁移后）

已完成：

- 实际挂载到 `#inbox` 的禁用说明页 hero 标题已迁移到既有 `SectionHeading as="h1"`，结构测试完成准确的先红后绿。
- 标题文案、层级、Inbox 禁用说明、Archive 链接、hero Panel 与响应式布局保持不变；未触碰导入或权限行为。
- 累计 15 个定向测试文件、122 个用例和 production build 通过。
- `/#inbox` 桌面与窄屏只读视觉冒烟通过：标题和描述无截断、页面无横向溢出，控制台无 warning / error。
- 当前分支 `codex/ui-phase-2-panels` 累计十八张未提交 UI 切片。

下一步只执行：

1. 先核对当前累计十八张未提交 UI 切片；未经用户明确要求，不提交、推送或合并。
2. 当前累计切片和修改文件数继续超过会话交接阈值；下一轮再从 UI 计划选择另一个实际挂载页面的小切片，不继续扩大 Inbox Disabled 范围。
3. 继续先 RED 后 GREEN，一次只迁移一种重复样式；不新增 `EntityCard`，不改变权限敏感业务行为，也不为视觉验收临时新增路由或假数据。

推荐下一轮只读取三份状态 / 交接文档、`docs/UI_REFACTOR_PLAN.md`、当前路由映射的最小相关片段与下一任务相关组件、样式、测试和共享 UI 原语；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-07-31，UI Phase 2 现有原语安全迁移最终收口）

已完成：

- 一次迭代完成 7 个实际挂载页面、十三类剩余 `Panel / SectionHeading / StatCard` 安全迁移。
- RED 阶段 9 个目标断言准确失败；GREEN 后 7 个页面测试文件、56 个用例通过。
- 累计 15 个定向测试文件、123 个用例和 production build 通过。
- 可直达页面桌面 / 窄屏视觉冒烟通过；Detail 页因 Guest 无真实数据，仅由定向测试覆盖。
- 当前分支累计三十一张未提交 UI 切片；现有三种共享原语的安全机械迁移已收口。

下一步只执行：

1. 统一审查当前分支与三十一张未提交 UI 切片。
2. 与用户确认是否提交、推送；未经明确要求不执行 Git 同步。
3. 如暂不进行 Git 同步，返回 Archive / Import 主线。
4. 新原语或 Auth / 管理员 CRUD / 业务实体卡片迁移必须单独设计确认。

推荐下一轮只读取三份状态 / 交接文档、当前分支状态和本轮修改的 7 个页面目录；不要扫描整个仓库，不运行 `npm install`。

## 当前任务索引（2026-08-17，交接状态复核）

当前状态：

- `main` 当前为 `822aabf`，相对 `origin/main` 领先 54 个提交；AppShell、Album List、Backstage 与三份交接文档仍有未提交改动。
- 2026-08-14 的首页 / 全局导航视觉重构已完成并通过当时记录的定向测试、构建与浏览器验收；本次仅复核 Git 与文档状态，没有重复执行验证。
- `.tmp/archive-import-validation/` 是既有未跟踪日志目录，继续保持不动。

下一步只执行：

1. 优先重构 `#practice`，沿用已确认的编辑部唱片档案视觉语言，但以练习 CRUD 的可读性与操作效率为先。
2. 只读取 `src/features/practice/` 当前页面、相邻样式和测试，以及 `src/app/shell/` 的必要实现；不要扫描整个仓库。
3. 先补结构 / 行为回归断言，再做最小页面改动；不新增依赖，不修改 Supabase、Auth、权限、RLS 或 Practice 数据契约。
4. 未经用户明确要求，不提交、不推送，也不清理 `.tmp/archive-import-validation/`。
5. 如切回 Archive / Import 主线，先恢复 Supabase 连通性与管理员会话，再区分核对 `preview`、`saved`、`planned`、`committed` 四类数量。

## 当前任务索引（2026-08-17，Practice 页面编辑部视觉重构后）

已完成：

- `#practice` 已纳入 AppShell editorial（纸张）主题，hero、统计数据横条、历史账本列表与记录表单全部重构为编辑部 / 唱片档案视觉语言。
- 表单控件补 `ui-input / ui-select / ui-textarea`、按钮补 `ui-button-unstyled`（沿用 Album List 绕过全局 shim 的机制）；CRUD、数据契约、i18n 文案、Supabase、Auth、权限与 RLS 均未改动。
- 结构断言先 RED 后 GREEN：AppShell 6 个用例、practice / shell / App 合计 6 个测试文件、38 个用例全部通过；TypeScript build 与 production build 通过，仅保留既有 chunk 警告。

下一步只执行：

1. UI 编辑部主题改动已提交（`510a0f2` / `e1afa3b`）并推送 `origin/main`，工作区干净；下一任务直接从下方选择。
2. 下一任务可从 UI 重构计划选择剩余实际挂载页面（如 Archive Detail、Library、Song Detail），或返回 Archive / Import 真实大列表验证主线。
3. 如返回 Archive / Import 主线，先恢复 Supabase 连通性与管理员会话，不绕过 RLS，再区分核对 `preview`、`saved`、`planned`、`committed` 四类数量。
4. 不新增依赖，不修改 Supabase、Auth、权限、RLS 或数据契约；`.tmp/archive-import-validation/` 继续保留不动。

## 当前任务索引（2026-08-17，Archive 页面编辑部视觉重构后）

已完成：

- `#archive` 已纳入 AppShell editorial 主题；hero、集合索引账本、管理员表单、榜单目录下拉、URL 导入预览与手动匹配全部重构为纸张编辑部视觉。
- `Button` 与 `SearchableDropdown` 由 `ArchivePage.css` 作用域覆盖为编辑风格，未改组件；表单输入补 `ui-input / ui-textarea`；导入、CRUD、数据契约、Supabase、Auth、权限与 RLS 均未改动。
- 结构断言先 RED 后 GREEN：AppShell 7 个用例、archive / practice / shell / App 合计 9 个测试文件、71 个用例全部通过；TypeScript build 与 production build 通过，仅保留既有 chunk 警告。
- 依赖恢复：`node_modules` 曾被清空，已用 `npm ci` 按既有 `package-lock.json` 恢复（152 个包），未新增依赖。

下一步只执行：

1. 本轮 Archive 改动提交并推送后，工作区干净；下一任务直接从下方选择。
2. 下一任务可从 UI 重构计划选择剩余实际挂载页面（Archive Detail、Library、Song Detail），或返回 Archive / Import 真实大列表验证主线。
3. 如返回 Archive / Import 主线，先恢复 Supabase 连通性与管理员会话，不绕过 RLS，再区分核对 `preview`、`saved`、`planned`、`committed` 四类数量。
4. 不新增依赖，不修改 Supabase、Auth、权限、RLS 或数据契约；`.tmp/archive-import-validation/` 继续保留不动。

## 当前任务索引（2026-08-17，Archive Detail 页面编辑部视觉重构后）

已完成：

- `#archive/:id`（`ArchiveDetailPage`）已纳入 AppShell editorial 纸张主题；`isEditorial` 扩展为同时匹配 `#archive/` 前缀，解决从档案首页点进集合详情的主题断层。
- hero 蓝色大标题 + 黄色标签、三格统计账本横条、条目账本行式卡片、管理员下划线表单与编辑风格按钮均已重写为纸张编辑部视觉；表单输入补 `ui-input / ui-textarea`。
- 结构断言先 RED 后 GREEN：AppShell 8 个用例、ArchiveDetailPage 6 个用例通过；archive / app / App 合计 6 个测试文件、53 个用例全部通过；TypeScript build 与 production build 通过，仅保留既有 chunk 警告。
- 真实浏览器冒烟：`/#archive/c408ee43-7578-4308-890e-ee3b9e653fd0` 在 `1280x720` 与 `390x844` 下 editorial 生效、无横向溢出、控制台无 warning / error；截图在 `output/playwright/archive-detail-{desktop,mobile}.png`。
- 本轮改动尚未提交或推送；`.tmp/archive-import-validation/` 未清理。

下一步只执行：

1. 如继续 UI 重构，从 UI 计划选择下一个实际挂载页面小切片（Library、Song List、Song / Album Detail、Auth、Toolbox 等），继续先补结构 / 行为回归断言再做最小页面改动；不修改 Supabase、Auth、权限、RLS 或数据契约。
2. 如切回 Archive / Import 主线，先恢复 Supabase 连通性与管理员会话，不绕过 RLS，再区分核对 `preview`、`saved`、`planned`、`committed` 四类数量。
3. 不新增依赖，不运行 `npm install`；`.tmp/archive-import-validation/` 继续保留不动。

推荐下一轮只读取三份状态 / 交接文档、`src/app/shell/AppShell.*` 与下一任务相关页面目录；不要扫描整个仓库。

## 当前任务索引（2026-08-24，Archive Detail 收口后）

已完成：

- Archive Detail 编辑部主题实现已提交为 `f7c2cd6`；6 个定向测试文件、53 个用例通过，TypeScript build 与 production build 通过。
- 桌面 `1280x720` 与移动端 `390x844` 已复验 editorial 壳、无横向溢出、控制台健康及返回 Archive 的导航交互。
- 当前 Guest 会话中的详情数据持续停在加载态，本次未重新验证真实 hero / 条目内容；2026-08-17 的内容截图只作为历史证据保留。

下一步只执行：

1. 返回 Archive / Import 真实大列表验证主线，不继续新的 UI 页面切片。
2. 先确认 Supabase 项目可达并取得管理员会话；不使用 service role key，不绕过 RLS。
3. 选择一个真实 Anontraveler 大榜单，依次记录并区分 `preview`、`saved`、`planned`、`committed`，同时检查重复导入与幂等性。
4. 只有确认是代码缺陷后才做最小修复，并运行 archive / inbox / albums 相关定向测试；若涉及权限变化，先更新 `docs/PERMISSIONS.md`。
5. 下一轮只读取三份状态 / 交接文档及 Archive / Inbox / Albums 的最小相关文件；不要运行 `npm install`，不要扫描整个仓库。

## 当前任务索引（2026-08-24，Library 与首批 RockRoll UI 控件后）

已完成：

- `#library` 已纳入 editorial 纸张主题，桌面与移动端的 hero、统计、分区、表单、空状态和表格滚动完成视觉收口。
- RockRoll UI 已提供 `Button`、`Field`、`Input`、`Textarea`、`Select`；其中 `Select` 是 `@radix-ui/react-select@2.3.7` 的薄封装，业务页面只使用简化 API。
- 组件 / AppShell / Library 共 27 个定向用例与 production build 通过；两种视口无页面横向溢出、无控制台错误，Select 鼠标与键盘交互通过。

下一步只执行：

1. 继续 UI 主线，优先处理实际挂载的 `#songs`：统一列表 / 新增表单视觉，并使用现有 RockRoll `Button / Field / Input / Select`；只有出现真实搜索输入时再增量建立 `SearchInput`。
2. 只读取 `src/features/songs/`、`src/components/ui/` 的必要文件和 AppShell 必要实现；先补结构 / 行为断言，再做最小页面改动。
3. 继续核对 `1280x800` 与 `390x844` 的页面高度、导航滚动、表格横向滚动、文本溢出和 Focus 状态。
4. 本阶段不修改 Supabase、Auth、权限、RLS、Albums 查询、封面 Storage、Archive / Import 或 Node Worker；不进行全站组件一次性迁移。
5. `@radix-ui/react-select` 已安装，除非下一页确实需要新的 Radix Primitive，否则不要继续新增依赖；不要运行 `npm install`。

## 当前任务索引（2026-08-24，Songs 页面视觉与控件收口后）

已完成：

- `#songs` 的 hero、新增表单、空状态与曲目目录已统一为当前纸张编辑部视觉；新增表单复用现有 `Field / Input / Select / Button / ActionBar`。
- 共享 UI + Song List 共 19 个定向用例和 production build 通过；桌面 / 移动端无横向溢出、无控制台错误，Radix Select 鼠标与键盘交互通过。
- 未新增组件或依赖，未修改歌曲 service、Supabase、权限、Albums 查询、Storage、Archive / Import 或 Node Worker。

下一步只执行：

1. 继续 UI 主线时，优先处理实际挂载的 `#song/:id`，统一详情展示与编辑控件；保留 Song CRUD、数据契约、路由和权限边界。
2. 只读取三份状态文档、`src/features/songs/SongDetailPage.*` 与必要的 `src/components/ui/`；不要扫描整个仓库。
3. 先补结构 / 行为断言，再做最小页面改动；只在页面出现真实重复需求时扩展现有 UI 控件。
4. 继续核对 `1280x800` 与 `390x844` 的长标题、详情面板、表单 Focus、页面高度及滚动；Guest 无详情数据时不得伪造真实内容验收。
5. 不运行 `npm install`，不修改 Supabase、Auth、权限、RLS、Albums 查询、封面 Storage、Archive / Import 或 Node Worker；未经用户要求不提交、不推送。

## 当前任务索引（2026-08-24，Song Detail 页面视觉与控件收口后）

已完成：

- `#songs` 与 `#song/:id` 已进入 editorial 壳，详情路由保持 Songs 导航激活；详情 hero、元数据账本、Notes / Related 与编辑表单已统一为纸张编辑部视觉。
- 编辑表单已复用 `FormSection / Field / Input / Select / Textarea / Button / ActionBar`；Song CRUD、数据契约、service、Supabase 与权限边界保持不变。
- 共享 UI、AppShell、Song List、Song Detail 共 36 个定向用例和 production build 通过；桌面 / 移动端无横向溢出、无错误层、控制台健康，返回 Songs 导航通过。
- Guest 无真实 Song，完整详情内容和编辑 Select 未完成真实数据浏览器验收；结构与行为由定向测试覆盖。

下一步只执行：

1. 当前 Songs 列表、Song Detail、AppShell 与三份状态文档累计改动已超过交接阈值；先开启新对话，不继续扩大本轮上下文。
2. 下一 UI 切片优先处理实际挂载的 `#album/:id`：统一详情展示与编辑控件，继续复用现有 RockRoll UI，不做全站组件迁移。
3. 下一轮只读取三份状态文档、`src/features/albums/AlbumDetailPage.*`、`src/app/shell/` 的必要测试与必要公共 UI；不要扫描整个仓库。
4. 先补结构 / 行为断言，再做最小页面改动；Guest 无真实 Album 时不得伪造完整内容验收。
5. 不运行 `npm install`，不修改 Supabase、Auth、权限、RLS、Albums 查询契约、封面 Storage、Archive / Import 或 Node Worker；未经用户要求不提交、不推送。

## 当前任务索引（2026-08-24，Album Detail 页面视觉与控件收口后）

已完成：

- `#album/:id` 已保持 editorial 壳与 Library 导航激活；详情 hero、发行资料账本、Notes / Related 与空态完成纸张编辑部视觉收口。
- 管理员编辑表单已复用 `FormSection / Field / Input / Select / Textarea / Button / ActionBar`；类型选择使用既有 Radix `Select`，Album CRUD 与数据契约保持不变。
- 共享 UI、AppShell、Album Detail 共 25 个定向用例和 production build 通过；桌面 / 移动端无横向溢出、无错误层、控制台健康，返回 Albums 交互通过。
- Guest 无真实 Album，完整详情和管理员编辑控件未完成真实数据浏览器验收；结构与更新行为由定向测试覆盖。

下一步只执行：

1. 当前 Songs 列表、Song Detail、Album Detail、AppShell 与三份状态文档累计改动已超过交接阈值；先开启新对话，不继续扩大本轮上下文。
2. 下一 UI 切片可从剩余实际挂载详情页中选择 Artist Detail，继续复用现有 RockRoll UI，不做全站组件迁移；开始前以状态文档确认具体文件范围。
3. 继续优先核对 `1280x800` 与 `390x844` 的长标题、空态、Focus、页面高度与滚动；无真实数据时不得伪造实数内容验收。
4. 不运行 `npm install`，不修改 Supabase、Auth、权限、RLS、Albums 查询契约、封面 Storage、Archive / Import 或 Node Worker；未经用户要求不提交、不推送。

## 当前任务索引（2026-08-24，Artist Detail 页面视觉与控件收口后）

已完成：

- `#artist/:id` 已进入 editorial 壳；真实 public Artist 的 hero、国家标签、生涯资料账本、详情批注区、编辑表单和移动端布局完成视觉与控件收口。
- 共享 UI、AppShell、Artist Detail 共 28 个定向用例与 production build 通过；`1280x800` / `390x844` 无页面横向溢出、无控制台 warning / error，真实长标题与返回导航通过。
- Artist CRUD、service、Supabase、Auth、权限与 RLS 未修改；本轮未提交、未推送。

下一步只执行：

1. 当前工作区已累计 Songs List、Song Detail、Album Detail、Artist Detail、AppShell 与三份文档改动，超过交接阈值；先开启新对话，不继续扩大本轮上下文。
2. 优先单独处理 Artist 权限缺口：Guest / 普通用户不应看到 Edit / Delete，service 写操作需管理员 guard，并核对现有 RLS；按 `docs/PERMISSIONS.md` 同步覆盖 UI、service、RLS 三层，不使用 service role key、不绕过 RLS。
3. 权限任务只读取三份状态文档、`docs/PERMISSIONS.md`、`docs/PERMISSIONS_AUDIT.md`、`src/features/artists/`、既有管理员角色判断实现与最小相关 migration；先写权限矩阵和 RED 测试，再做最小修复。
4. 权限缺口收口后，如继续 UI 主线，再从 Auth 或 Toolbox 选择一个实际挂载页面小切片；不要一次性迁移全站。
5. 不运行 `npm install`；未经用户要求不提交、不推送，继续排除 `.tmp/archive-import-validation/` 与 `output/playwright/archive-detail-*.png`。

## 当前任务索引（2026-08-24，Artist 权限三层收口后）

已完成：

- Artist public 读取保持不变；Guest / 普通用户不再看到新增、编辑、删除入口，管理员仍可执行 CRUD。
- Artist service 的 Create / Update / Delete 已补管理员 guard，本地 demo Artist 同步收紧为只读。
- 既有 artists RLS migration 已核对为 admin-only 写入，无需新增数据库变更；UI / service 定向权限用例通过。

下一步只执行：

1. 当前工作区仍累计 Songs List、Song Detail、Album Detail、Artist Detail、AppShell、Artist 权限与状态文档改动；先开启新对话，不继续扩大本轮上下文。
2. UI 主线下一切片优先从实际挂载的 Auth 页面选择一个最小范围；开始前只读取状态文档、Auth 当前目录和必要共享 UI，不扫描全仓库。
3. Artist 尚缺真实 Supabase anon / 普通用户 / admin 三账号 RLS 浏览器或 SQL 验收；具备会话时再补，不使用 service role key、不绕过 RLS。
4. 不运行 `npm install`，不做架构重构；未经用户要求不提交、不推送，继续排除 `.tmp/archive-import-validation/` 与 `output/playwright/archive-detail-*.png`。

## 当前任务索引（2026-08-24，Auth 页面最小 UI 切片后）

已完成：

- `#auth` 已进入 editorial 壳；Guest 登录 / 注册 / 找回密码入口与登录后账户状态完成纸张编辑部视觉和公共控件收口。
- AuthPage、AppShell 共 32 个定向用例与 production build 通过；`1280x800` / `390x844` 无页面横向溢出、无控制台 warning / error，注册模式切换通过。
- Auth service、Supabase、RLS、数据契约与所有认证回调未改；本轮未提交、未推送。

下一步只执行：

1. 当前工作区仍累计 Songs、Album、Artist、AppShell、Artist 权限、Auth 与状态文档改动，已超过交接阈值；先开启新对话，不继续扩大本轮上下文。
2. UI 主线下一切片优先检查实际挂载的 `#toolbox`，只选择一个最小页面范围；开始前仅读取三份状态文档、Toolbox 当前任务文件与必要共享 UI。
3. 继续先写结构断言，再做最小视觉改动；不得修改 Toolbox 业务计算、数据结构或交互契约。
4. 不运行 `npm install`，不修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未经用户要求不提交、不推送。

## 当前任务索引（2026-08-24，Toolbox 页面视觉与控件收口后）

已完成：

- `#toolbox` 已进入 editorial 壳，hero、三步流程、PDF 输入区、MusicXML 检查区与错误状态完成纸张编辑部视觉收口。
- 文件输入与操作区已复用 `Input / Button / ActionBar / Field`；Toolbox 分析、节奏识别、导出、数据结构与交互契约保持不变。
- AppShell、ToolboxPage 共 20 个定向用例和 production build 通过；`1280x800` / `390x844` 无页面横向溢出、无控制台 warning / error，本地文件选择与失败重试状态通过。

下一步只执行：

1. 当前工作区累计 Songs、Album、Artist、Auth、Toolbox、Artist 权限、AppShell 与三份状态文档改动，已超过交接阈值；先开启新对话，不继续扩大本轮上下文。
2. 剩余页面视觉统一完成后，进入响应式 / 滚动 / 页面高度收口的第一个小切片：优先检查 AppShell 移动端横向导航，确保当前激活项在 `390x844` 等窄屏进入页面时可见，同时保留现有导航顺序、路由归属和桌面布局。
3. 下一轮只读取三份状态文档与 `src/app/shell/AppShell.*`；先补窄屏行为断言，再做最小修复，不扫描全仓库、不一次性审计全部页面。
4. 不运行 `npm install`，不修改业务页面、Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未经用户要求不提交、不推送。

## 当前任务索引（2026-08-24，AppShell 移动端激活导航收口后）

已完成：

- 窄屏进入或切换路由时，AppShell 当前激活导航项会自动滚入横向可视区；桌面布局、导航顺序和路由归属保持不变。
- AppShell 15 个定向用例与 production build 通过；`390x844` 的 Toolbox / Backstage 切换和 `1280x800` 桌面导航已完成真实浏览器复验。
- 未修改 AppShell CSS、业务页面、数据契约或权限边界；未提交、未推送。

下一步只执行：

1. 当前响应式收口的第一个小切片已完成；开启新对话后，再选择一个可复现的页面高度或滚动问题做第二个小切片，不进行全站一次性审计。
2. 优先从 AppShell 的移动端页面高度与主内容滚动行为开始只读核对；只有真实复现问题后才修改，并保持一次只处理一个问题。
3. 下一轮只读取三份状态文档、`src/app/shell/AppShell.*`，以及复现后确有必要的单个页面样式；先补行为断言，再做最小修复。
4. 不运行 `npm install`，不修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未经用户要求不提交、不推送。

## 当前任务索引（2026-08-25，Practice 桌面统计横条收口后）

已完成：

- `#practice` 在 `1280x800` 的五列统计横条不再被长值撑出页面；文档宽度与 clientWidth 均为 `1265px`。
- PracticeHistoryPage 12 个定向用例、production build 与 Songs → Practice 桌面 Browser 交互通过。
- 用户已明确暂时不需要移动端；移动端页面高度、滚动与适配任务全部暂缓。

下一步只执行：

1. 继续桌面端 UI 稳定基线，一次只检查并修复一个可复现问题；不要恢复移动端任务，除非用户重新明确要求。
2. 下一切片优先只读核对 `1280x800` 下实际页面的内部表格滚动、Focus 与首屏高度；无问题不修改，不做全站一次性重构。
3. 复现后只读取对应单个 feature 的页面、样式和测试；先补 RED 断言，再做最小修复。
4. 不运行 `npm install`，不修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未经用户要求不提交、不推送。

## 当前任务索引（2026-08-25，Library 桌面表格键盘区域收口后）

已完成：

- `#library` 媒体资源表格的内部横向滚动容器已成为有名称、可通过 `tab` 进入的 region，并提供清晰的 `focus-visible` 轮廓。
- LibraryPage 8 个定向用例与 production build 通过；`1280x800` 的 Archive → Library 导航、表单焦点和页面宽度完成浏览器复验。
- 当前 Guest 数据为空，浏览器未出现真实表格；没有注入假数据，含数据场景由定向测试覆盖。
- 用户仍暂时不需要移动端；本轮未进行移动端验证。

下一步只执行：

1. 继续桌面端 UI 稳定基线，一次只处理一个可复现问题；除非用户重新要求，否则不要恢复移动端任务。
2. 下一切片优先选择能在真实页面状态中复现的桌面 Focus、首屏高度或内部滚动问题；避免依赖当前 Guest 空数据无法浏览器验证的场景。
3. 复现后只读取对应单个 feature 的页面、样式和测试；先补 RED 断言，再做最小修复，不进行全站审计。
4. 不运行 `npm install`，不修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未经用户要求不提交、不推送。

## 当前任务索引（2026-08-25，Albums 桌面筛选器交互重做后）

已完成：

- `#albums` 的合集分类和曲风筛选已由混合搜索框改为明确的选择按钮与弹层搜索，当前值、打开状态和已选项都可直接识别。
- 自动聚焦搜索、输入过滤、无结果提示、外部关闭、Esc 关闭与焦点回退均已覆盖；原有筛选 service 参数和数据结果保持不变。
- AlbumListPage 18 个定向用例、production build 和 `1280x720` 真实数据 Browser 交互通过；弹层完整位于首屏且页面无横向溢出。
- 用户仍暂时不需要移动端；本轮未进行移动端验证。

下一步只执行：

1. 先让用户体验当前 Albums 筛选器；如有具体批注，继续在 `AlbumListPage.*` 内小步调整，不扩展成全站筛选器重构。
2. 若没有新的 Albums 批注，再继续桌面端 UI 稳定基线，一次只处理一个能在真实页面状态中复现的问题。
3. 下一轮只读取三份状态文档和被批注的单个 feature；先补 RED 断言，再做最小修复。
4. 不运行 `npm install`，不修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未经用户要求不提交、不推送。

## 当前任务索引（2026-08-25，Albums 筛选器中文界面统一后）

已完成：

- Albums 两个筛选器的标签、操作词、搜索、数量、选择提示、空结果与 ARIA 名称均已接入中英文消息表，中文界面不再夹杂硬编码英文。
- AlbumListPage 19 个定向用例、production build 与 `1280x720` 真实合集 Browser 交互通过。
- Songs 空数据首屏和 Archive 真实列表仅完成只读核对，没有把无证据修改或新增搜索功能带入本轮。
- 用户仍暂时不需要移动端；本轮未进行移动端验证。

下一步只执行：

1. 继续桌面端稳定基线，一次只处理一个可在真实页面中复现的问题；无问题不改，不把缺少搜索等产品需求当作稳定性缺陷。
2. 优先等待用户对 Albums 新筛选器的实际体验批注；如有批注，只读取 `AlbumListPage.*` 与必要 i18n 文件小步调整。
3. 若没有新批注，再选择一个具有真实数据或可可靠测试夹具覆盖的桌面 Focus、首屏或内部滚动问题。
4. 不运行 `npm install`，不修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未经用户要求不提交、不推送。

## 当前任务索引（2026-08-25，Albums 筛选器 Element 风格收敛后）

已完成：

- Albums 合集分类与曲风筛选已移除动作词、选项数量和选择提示，收敛为白底细边框、明确箭头、紧凑搜索与轻量选中态。
- 仅参考 Element Plus Select 的交互原则，未引入 Element UI / Element Plus 或新依赖；现有筛选逻辑、service 参数和数据结果保持不变。
- AlbumListPage 19 个定向用例、production build 与真实合集桌面 Browser 搜索 / 选择交互通过；用户仍暂时不需要移动端。

下一步只执行：

1. 先由用户体验当前 Albums 筛选器；如仍有批注，只在 `AlbumListPage.*` 和必要 i18n 内继续小步调整，不扩展成全站控件重构。
2. 若没有新的 Albums 批注，再继续桌面端稳定基线，一次只处理一个能在真实页面状态中复现的问题。
3. 下一轮只读取三份状态文档和被批注的单个 feature；先补 RED 断言，再做最小修复。
4. 不运行 `npm install`，不修改 Supabase、Auth、权限、RLS、Archive / Import 或数据契约；未经用户要求不提交、不推送。

## 当前任务索引（2026-08-25，自研服务端 Phase 0 后）

已完成：

- RockRoll API 已具备独立开发、测试、编译与启动脚本，以及健康检查、统一错误响应、配置校验和内部错误脱敏。
- `docs/BACKEND_PLAN.md` 与 `docs/DECISIONS.md` 已固定“自研 API + 暂时沿用 Supabase 基础设施”的分阶段路径和 Archive / Import admin-only 权限矩阵。
- 服务端 5 个用例、Albums 19 个回归用例、服务端编译、前端生产构建与真实健康请求通过；生产依赖审计为 0。

下一步只执行：

1. Backend Phase 1：验证 Supabase JWT，建立 `anon / user / admin` 请求上下文和统一 401 / 403 响应；不要开始 Import 业务迁移。
2. 只读取 `server/`、`docs/BACKEND_PLAN.md`、`docs/PERMISSIONS.md`、现有 Auth 中最小必要的 session/JWT 契约；不要扫描整个前端。
3. 先补测试：缺 Token 为 401、普通用户访问 admin 路由为 403、管理员为允许、无效 Token 不泄露验证细节；再实现最小 guard。
4. 不使用 service role key，不绕过 RLS，不修改历史 migration，不引入 ORM / 队列 / Redis；除非依赖清单再次变化，不运行 `npm install`。

## 当前任务索引（2026-08-25，数据迁移计划完成后）

已完成：

- 最终架构已调整为不依赖 Supabase 运行时；Supabase 只作为迁移期只读源和回滚源。
- 数据迁移计划已覆盖用户 UUID、密码重置、业务表依赖、Import 临时数据、Storage manifest / SHA-256、权限验收、正式切换和回滚。
- 本轮没有读取或移动真实数据，也没有修改代码、migration、权限或依赖。

下一步只执行：

1. Data Migration Phase A：设计并实现只读审计输出，不执行数据复制或目标库写入。
2. 只读取 `docs/DATA_MIGRATION_PLAN.md`、`docs/PERMISSIONS.md`、`supabase/migrations/` 和 `server/`；确认源库结构所需的连接必须由用户通过本地环境变量提供，禁止打印连接串。
3. 审计输出至少包含表 / 列 / 约束 / 索引、逐表行数与时间范围、owner / visibility / status 分布、用户 / 匿名 / admin 数量，以及 Storage bucket / 对象数量 / 大小清单。
4. 所有审计查询必须只读；不使用 service role key，不修改 Supabase 权限，不下载私有文件内容，不创建目标用户，不移动文件。
5. 文档与审计脚本先使用离线结构测试；真实源库审计需要用户明确提供可用的只读数据库和 Storage 凭据后才能执行。

## 当前任务索引（2026-08-25，Data Migration Phase A 离线审计设计后）

已完成：

- 只读 SQL、脱敏快照类型、Markdown 报告生成器、报告格式说明和 5 个离线安全用例已完成。
- 审计输出已覆盖结构、RLS / policy、逐表数量和时间范围、owner / visibility / status、Auth / admin、Storage 聚合、关键异常、依赖顺序和停写窗口占位。
- 定向测试与服务端编译通过；未建立真实连接，未处理真实数据或文件。

下一步只执行：

1. 等待用户通过本地环境变量提供数据库只读凭据，并确认 Storage 元数据只读访问方式；不要在聊天、命令参数或日志中回显凭据。
2. 执行前先只读验证数据库角色不是 superuser、没有 `BYPASSRLS`、没有写权限；如果权限不满足，停止，不尝试 service role 或其他旁路。
3. 先在真实源库只运行结构与聚合审计，核对 `auth.users.is_anonymous`、Storage metadata 字段和仓库 migration 的 schema 漂移；不下载对象、不输出对象路径或私有 URL。
4. 将真实结果保存到 Git 之外的私有位置；生成报告后人工复核管理员 UUID、匿名账号清单、关键异常和容量数据。
5. Phase A 真实报告通过人工确认前，不进入数据复制、目标用户创建、Storage 迁移或 Phase B。

## 当前任务索引（2026-08-25，Phase A 真实审计预检准备后）

已完成：

- 新增离线可验证的只读角色预检，覆盖 superuser、`BYPASSRLS`、目标 relation owner、目标表 SELECT、table / sequence 写授权与 schema / database CREATE。
- 预检不输出角色身份或连接信息；正式审计的角色安全门固定为 `preflight_passed = t`。
- 定向测试与服务端编译通过；没有连接真实源库或 Storage。

下一步只执行：

1. 用户在本地进程环境中提供 `PGHOST / PGPORT / PGDATABASE / PGUSER / PGPASSWORD / PGSSLMODE`，并确认 Storage 元数据只读访问方式；不要把值写入聊天、命令参数、日志、`.env` 或仓库。
2. 安装或提供可调用的 PostgreSQL `psql` 客户端；当前机器未检测到 `psql`。不因此运行 `npm install` 或在项目中新增数据库依赖。
3. 先执行 `readonly-role-preflight.sql`；只有 `preflight_passed = t` 才运行 `readonly-audit.sql`。失败时只报告失败项，不尝试 service role、角色切换或旁路。
4. 真实输出保存到 Git 工作区之外的私有目录；先核对 schema 漂移、`auth.users.is_anonymous` 和 Storage metadata，再决定是否需要最小适配。
5. 未经人工确认真实 Phase A 报告，不进入数据复制、用户创建、对象下载、Storage 迁移或 Phase B。

## 当前任务索引（2026-08-25，自建 PostgreSQL 正式库接入后）

已完成：

- Supabase 数据已完整只读导出到本机迁移快照；52 张数据表逐表数量一致，源端无 Storage object 和 Vault secret 数据。
- 本机 Docker PostgreSQL 已同时保留 `rockroll_migration` 快照库与干净的 `rockroll_app` 正式库。
- `rockroll_runtime` 已限制为非 superuser、非 `BYPASSRLS` 的正式库连接角色，并禁止连接迁移快照。
- RockRoll API 已通过 `pg` 接入本机正式库，新增脱敏的 `/health/database`；定向测试、服务端编译与真实连接均通过。

下一步只执行：

1. 在 `server/` 内设计并新增第一组自有数据库 migration：migration ledger、users、credentials、sessions、password reset tokens；不修改历史 Supabase migration。
2. 保留迁移快照中的两个用户 UUID、邮箱验证状态、创建时间和 `profiles.role`；不得复制 Supabase password hash，不得自动提升管理员，密码通过自有重置流程重新建立。
3. migration 使用管理连接执行；RockRoll API 运行时继续使用 `rockroll_runtime`，只授予实际 API 所需权限，不授予建库、建角色、migration 或快照访问权。
4. 先补数据库 migration 与 Session 契约测试，再实现最小结构；本轮仍不修改前端、不迁移 Archive / Import 业务调用、不删除云端或迁移快照。
5. 只读取三份状态文档、`docs/DATA_MIGRATION_PLAN.md`、`docs/PERMISSIONS.md` 和 `server/`；不要扫描整个前端，不提交、不推送。

## 当前任务索引（2026-08-25，自建身份 migration 后）

已完成：

- 新增专用管理连接 migration runner、事务 / advisory lock、账本与 SHA-256 漂移保护；没有回退或复用 `rockroll_runtime` 连接。
- `rockroll_auth` 已具备 users、credentials、sessions、password reset tokens，默认普通角色、可空迁移凭据、Token 哈希、过期 / 撤销 / 单次使用约束已落地。
- 首个 migration 已真实应用到本机 `rockroll_app` 并验证重复执行跳过；`public` 与 `rockroll_runtime` 均无身份结构权限。
- 服务端 4 个测试文件、19 个用例与 server build 通过；没有复制源用户、密码哈希或任何业务数据。

下一步只执行：

1. 实现自建 Session 的最小只读验证切片：解析 Bearer Token、只计算 SHA-256 后查询 session / user、拒绝缺失、无效、过期和已撤销 Session，并建立 `anon / user / admin` 请求上下文；暂不实现登录、注册或密码重置写流程。
2. 先补 401 / 403 / user / admin 契约测试，再新增第二个 migration，只向 `rockroll_runtime` 授予该只读验证实际需要的 schema usage 与 users / sessions SELECT；不得授予 migration、credentials、password reset 或角色修改权限。
3. 不从 `rockroll_migration` 复制用户，不创建真实 Session，不修改前端，不迁移 Archive / Import，不删除云端或迁移快照。
4. 只读取三份状态文档、`docs/DATA_MIGRATION_PLAN.md`、`docs/PERMISSIONS.md` 和 `server/`；不扫描整个前端，不引入认证框架、ORM、队列或 Redis，不运行 `npm install`，不提交、不推送。

## 当前任务索引（2026-08-25，自建 Session 最小只读验证后）

已完成：

- Bearer Token 解析、SHA-256 后只读查询、过期 / 撤销拒绝及 `anon / user / admin` 请求上下文已实现。
- `GET /auth/session`、authenticated / admin guard 与统一 401 / 403 契约已由定向测试覆盖；公开 health 路由不受无效 Authorization 影响；原始 Token、邮箱和账号秘密不会进入查询结果或响应。
- 第二个 migration 已定义为只向 `rockroll_runtime` 授予 `rockroll_auth` usage 与 `users / sessions` SELECT；没有 credentials、password reset、写入、migration 或角色修改授权。
- 服务端 4 个测试文件、29 个用例与 server build 通过；没有创建真实用户或 Session，没有修改前端、Supabase 或业务数据。

下一步只执行：

1. 由用户在本地进程环境中重新提供 `ROCKROLL_MIGRATION_DATABASE_URL` 与 `ROCKROLL_DATABASE_URL`，不要回显任何值；使用现有 migration runner 将第二个 migration 应用到 `rockroll_app`，随后重复执行确认校验和跳过逻辑。
2. 只读核对 `rockroll_runtime`：必须有 `rockroll_auth` usage、`users / sessions` SELECT；必须没有 credentials / password reset SELECT、任何身份表写权限、序列 / 函数权限、migration ledger 权限或 `rockroll_migration` 连接权。
3. 使用运行连接验证 `/health/database`、缺 Token 401 与无效 Token 401；在用户未明确授权前仍不创建真实用户、credentials、Session 或 reset token，因此不伪造真实 user / admin 成功验收。
4. 不读取或打印连接串、Token、Cookie、密码哈希；不猜测数据库角色，不使用 service role、superuser 或 `BYPASSRLS` 旁路。
5. 只读取三份状态文档、`docs/DATA_MIGRATION_PLAN.md`、`docs/PERMISSIONS.md` 和 `server/`；不扫描前端，不运行 `npm install`，不提交、不推送，不进入登录、注册、密码重置写流程或业务数据迁移。

## 当前任务索引（2026-08-25，第二个身份 migration 真实验收后）

已完成：

- `202608250002_identity_session_read` 已真实应用到 `rockroll_app`，重复运行按校验和正确跳过；当前 migration ledger 共 2 条。
- `rockroll_runtime` 已实查为最小只读：仅有 `rockroll_auth` usage 与 `users / sessions` SELECT，没有 credentials、password reset、写入、序列、函数、migration ledger 或迁移快照权限。
- 专用 owner `rockroll_migrator` 为非 superuser、非 `BYPASSRLS`，任务完成后已禁用登录；API 运行连接已保存在当前 Windows 用户环境，未写入仓库或输出。
- `/health/database`、缺 Token 401、无效 Token 401 已通过真实运行连接验证；身份库仍为 0 用户、0 Session，没有做真实 user / admin 成功验收。

下一步只执行：

1. 在用户明确授权进入身份写流程前，不创建或迁移真实用户、credentials、Session、reset token，不实现登录、注册或密码重置。
2. 若继续自建身份 Phase B，先只做登录、登出、Session 撤销与密码重置的安全契约和依赖方案；写明密码哈希库、Token 生命周期、速率限制、事务边界与 anon / user / admin 权限矩阵，再决定是否实现。
3. 不复制 Supabase password hash，不自动提升管理员，不把 `rockroll_migrator` 重新设为长期登录角色；需要后续 migration 时只临时启用专用管理连接，完成后再次禁用。
4. 下一轮只读取三份状态文档、`docs/DATA_MIGRATION_PLAN.md`、`docs/PERMISSIONS.md` 和 `server/`；不扫描前端，不运行 `npm install`，不修改 Archive / Import 或业务数据，不提交、不推送。

## 当前任务索引（2026-08-25，自建认证安全契约设计后）

已完成：

- `docs/AUTH_SECURITY_DESIGN.md` 已固定登录、登出、全 Session 撤销、密码重置、Token 生命周期、限流、事务边界与权限矩阵。
- 依赖建议为 `@node-rs/argon2@2.1.0` 与 `@fastify/rate-limit@11.2.0`；邮件依赖等待 SMTP 方式确认，不引入 JWT、认证框架、Redis 或队列。
- 运行角色后续只增加认证流程实际需要的列级权限，不能修改角色、邮箱或验证状态；管理员不能操作他人 credential / Session。
- 本轮仅设计和文档，没有认证写接口、数据库写入、真实账号、Session、reset token、依赖安装或提交推送。

下一步只执行：

1. 等待用户确认是否接受两个运行依赖、Bearer 浏览器持有风险和 SMTP 选型；未经确认不进入实现。
2. 若获确认，第一实现切片只做密码哈希适配器、Login / Logout / Logout-all、账号失败计数与第三个增量 migration；先补 RED 测试，不创建真实用户或 Session。
3. 密码重置 request / confirm 作为第二切片；SMTP 未确认前不得把它标记为可用闭环，不返回 reset Token 代替邮件。
4. 下一轮只读取三份状态文档、`docs/AUTH_SECURITY_DESIGN.md`、`docs/PERMISSIONS.md` 与 `server/`；不扫描前端，不修改 Archive / Import 或业务数据，不提交、不推送。

## 全项目审计后的唯一有效 Roadmap（2026-08-25）

> 本节覆盖此前所有“当前任务索引 / 下一步只执行”。旧条目保留为历史证据，不再决定开发顺序。完整 Gap Analysis、依赖和验收证据见 `docs/PROJECT_AUDIT_2026-08-25.md`。

### 路线总依赖

```text
Phase 0 数据与权限止血
  -> Phase 1 自建架构与身份/数据库基础
    -> Phase 2 核心业务 API 与切换
      -> Phase 3 UI / UX 完整性
        -> Phase 4 工程门禁与文档治理
          -> Phase 5 非必要优化
```

规则：

- 一次 Codex 会话只完成一个任务 ID；不得顺手进入下一项。
- 每个行为修复同会话补定向测试；Phase 4 只负责统一门禁、CI 和系统化治理。
- 迁移期每个 feature 必须只有一个写入源；禁止 Supabase 与 `rockroll_app` 双写。
- 当前工作区不干净，开始和结束均检查 path-scoped diff；不得覆盖其他未提交成果。
- 未经用户明确要求，不提交、不推送、不执行真实数据写入或危险 migration。

### Phase 0 — 数据与权限止血

- [x] **R0-01｜Album 关系数据完整性**（2026-08-25 完成）
  - 详情 DTO 保留现有 `artistId`。
  - 编辑标题/年份/类型/备注时不得改变 `artist_id`。
  - 先补组件与 service RED 测试，再做最小修复；不新增艺人选择器。
  - 验证：Album 定向测试、`npm run build`、`git diff --check`。

- [x] **R0-02｜Media 权限与关联语义决策**（2026-08-25 完成）
  - 在 `PERMISSIONS.md` 明确 `media_assets/media_links` 的 anon/user/admin 可见、读、写、删。
  - 明确一个资产允许单关联还是多关联，以及失败回滚语义。
  - 本任务只定契约和测试计划，不实现上传或大改页面。

- [ ] **R0-03｜Library 多关联、权限与原子写入**（唯一下一任务；R0-02 已满足）
  - 私有 Media 按 authenticated owner 隔离；Guest 不可见，admin 不自动跨 owner。未来 Public Media 不在本任务实现。
  - Asset 元数据更新必须保留任意数量 Links；新增/更新/删除 Link 显式执行，禁止“删全部再只插一条”。
  - Asset + 初始 Links 或完整 diff 使用 API/RPC 数据库事务；若当前架构无法安全提供事务，先冻结不安全写入口，不做客户端伪回滚。
  - 补 Guest/owner/admin、public/跨 owner target、多关联保持、Asset 创建幂等键与重复提交、重复 Link、分步失败回滚和稳定错误反馈测试。
  - 只追加 migration，不修改历史 migration；不执行真实数据写入或危险约束，唯一性落地前先审计历史重复。

- [ ] **R0-04｜`external_sources` 公共列收口**
  - 只读审计现有 public payload；不得在输出中回显敏感内容。
  - public 只暴露白名单 view/列；`raw_payload` 仅 admin。
  - 以新增 migration 和 anon/user/admin 验收完成，不修改历史 migration。

- [ ] **R0-05｜Genres 与 Song 关联 RLS 收口**（R0-04 后单独执行）
  - 明确 Genre 权限；收紧普通用户资料库写入。
  - `song_artists/song_genres` 必须验证 owning song 与允许关联的目标实体。
  - 增加跨 owner 污染失败测试。

- [ ] **R0-06｜冻结并重设 Import commit 边界**（依赖 R0-04/R0-05）
  - 当前浏览器端非事务 commit 不再作为正式能力。
  - 设计单 job、稳定排序、单事务、幂等键、状态机、失败恢复和 committed summary。
  - 不在本任务顺手实现完整 Import API。

- [ ] **R0-07｜Migration/runtime 最小权限入口**（下一条 migration 的硬前置）
  - `.env.example` 不再示例 superuser/BYPASSRLS owner。
  - runner 在数据库侧验证目标库、current role、`rolsuper=false`、`rolbypassrls=false`、源快照拒绝。
  - Session 验证改安全函数/view或列级 grant，runtime 不得遍历 email/token hash。

- [ ] **R0-08｜当前工作区版本基线收口**
  - 排除日志、截图和临时产物；按 UI/权限、server/migration、docs 分组复核。
  - 仅在用户授权后形成逻辑提交/推送，不把所有 Roadmap 项堆成一个提交。

### Phase 1 — 自建架构与身份/数据库基础

- [ ] **R1-01｜Cutover 与目标数据库权限 ADR**（依赖 R0-07）
  - 明确每阶段唯一写入源、停写窗口、回滚源、正式切换门槛。
  - 明确 API guard + DB constraint/RLS 的双层模型和连接池上下文安全。

- [ ] **R1-02｜可重复 target DB bootstrap**（依赖 R1-01）
  - 从空库可重复创建角色、metadata、auth 和业务 schema 基线。
  - 现有 Supabase migration 只作语义来源，不能直接照搬 `auth.uid()`。

- [ ] **R1-03｜Auth 兼容矩阵与浏览器载体**（依赖 R1-01）
  - 决定注册/邮箱验证/重发/Magic Link/anonymous 的保留或退役。
  - 决定内存 Bearer 或 HttpOnly Cookie + CSRF；禁止 Token 进入 Web Storage。

- [ ] **R1-04｜Login/Logout/Logout-all 第一实现切片**（依赖 R1-03 与用户批准依赖）
  - 密码哈希适配器、失败计数、Session 创建/撤销、absolute/idle timeout。
  - 不迁移真实用户，不创建真实 Session；先补 RED 测试。

- [ ] **R1-05｜Register/verify/resend 与 reset**（依赖 R1-04）
  - 默认 `role=user`、防枚举、一次性 Token、限流、真实邮件适配器。
  - SMTP 未确认和真实投递未验收前不得标完成。

- [ ] **R1-06｜Storage 目标契约**（依赖 R1-01）
  - 对象键、manifest、SHA-256、权限、上传/下载/删除补偿和迁移演练规则。

### Phase 2 — 核心业务 API 与切换

按单 feature、单读写源执行：

1. [ ] **R2-01** Public Artists Read API。
2. [ ] **R2-02** Public Albums Read API，保留 artist/collection/style 关系。
3. [ ] **R2-03** Public Archive Read API，保证父子/关联实体 public 一致。
4. [ ] **R2-04** Songs 私有 CRUD API，owner 隔离并补 artist relation。
5. [ ] **R2-05** Practice CRUD/History/Statistics API，按 songId 统计。
6. [ ] **R2-06** Media + Storage API，事务关联和补偿清理。
7. [ ] **R2-07** Import preview/review API，补 SSRF、redirect、timeout、响应体和数量上限。
8. [ ] **R2-08** Import commit API，单 job/单事务/幂等/失败恢复。
9. [ ] **R2-09** 至少两次完整迁移演练、校验和、权限、回滚和正式 cutover。

### Phase 3 — UI / UX 完整性

1. [ ] **R3-01** Artist 列表真实入口与 Song↔Artist / Practice 艺人上下文。
2. [ ] **R3-02** Backstage 真实聚合或诚实空态；决定 Inbox 恢复、删除或继续暂停。
3. [ ] **R3-03** Auth context、退出失败、Guest 写表单、重复提交、成功 reset 和稳定错误提示。
4. [ ] **R3-04** AppShell 移动导航首尾可发现性与 `390x844` 回归。
5. [ ] **R3-05** 分页面补 i18n、Dropdown a11y、loading/empty/error 与基础控件收敛。

### Phase 4 — 工程门禁与文档治理

1. [ ] **R4-01** 修复默认并行全量测试稳定性；固化 Node 20.20.2 和统一 `verify`。
2. [ ] **R4-02** 增加最小 CI、lint/typecheck、关键 E2E 和覆盖率策略。
3. [ ] **R4-03** 新 API typed client/runtime schema；随迁移消除 Supabase `any`、mock 生产类型和巨型模块。
4. [ ] **R4-04** 压缩/归档历史状态，更新 README、AGENTS、BACKEND_PLAN、DATA_MIGRATION_PLAN、PERMISSIONS_AUDIT。

### Phase 5 — 非必要优化

1. [ ] **R5-01** 路由 lazy load，优先 Toolbox/PDF 和 Import。
2. [ ] **R5-02** 最小升级 Vite 开发依赖并复验；整理 `.tmp/output` 与换行策略。
3. [ ] **R5-03** 仅在真实需要时引入 Worker/队列、审计留存、MFA/CAPTCHA。
4. [ ] **R5-04** Web MVP 稳定后再评估 Tauri、高级统计、AI、推荐和社区。

## 当前执行焦点（2026-08-25，R0-01 完成后）

- `R0-01` 已实际关闭：详情查询、DTO、表单初始化与提交 payload 已贯通 `artistId`，组件与 service 回归测试及 build 通过。
- 唯一下一任务为 `R0-02`。本任务只确定 `media_assets / media_links` 的三角色权限、单/多关联语义、事务与失败回滚边界，并同步权限文档和测试计划。
- `R0-02` 不实现上传，不修改 schema / Migration / RLS / 真实数据，不开始 `R0-03`，不顺手重构 Library。

## 当前执行焦点（2026-08-25，R0-02 完成后）

> 本节覆盖上一个“R0-01 完成后”的执行焦点。

- `R0-02` 已实际关闭：Media 私有 owner 权限、未来 public 边界、零到多关联、显式 diff、事务、幂等与失败回滚契约已写入权限与决策文档。
- 唯一下一任务为 `R0-03`。实现必须以本轮契约为准，先补 RED 测试，再选择真实 API/RPC 事务或冻结不安全写入口。
- `R0-03` 不实现文件上传/下载、不开放 Public Media、不处理 Storage 生命周期、不修改真实数据、不开始 `R0-04`。

## 当前有效 Roadmap：最快安全退出 Supabase（2026-08-25）

> 本节覆盖此前的“R0-03 唯一下一任务”优先级。旧 R0–R5 条目保留作 Gap 台账，但在完成 Supabase cutover 前不主动执行；禁止为了赶进度双写。

### Cutover A — 数据底座与公共读取

- [x] **CUT-01｜自建业务 schema 与本地全量快照导入**
  - 17 张业务表、3 条 schema migration、RLS write fence 与导入 ledger 已落到 `rockroll_app`。
  - 源 18 个关系 / 15,021 行经列白名单导出、审计计数、完整性和 checksum 校验导入；重复执行安全跳过。
  - runtime 没有业务表权限；身份凭据、Session、reset token 和 Storage 对象均未迁入。

- [x] **CUT-02｜Public Artists Read API + 前端读取切源**（已完成；依赖 CUT-01）
  - 新增只读 API list/detail，查询 `rockroll_app.public.artists`，只返回 `visibility = public`。
  - 新增最小 migration：仅向 `rockroll_runtime` 授予 Artists SELECT，并增加 public-only RLS policy；不得开放写权限或 owner/private 数据。
  - Artist 列表和详情读取改用 RockRoll API；不得保留“API 失败回退 Supabase”。
  - 自建 admin 写链路完成前，前端 Artist 新增/编辑/删除入口必须明确冻结，避免 Supabase 写、自建库读的双源状态。
  - 补 API、RLS catalog/跨可见性和前端 service/component 回归测试；不顺手迁移 Albums、Archive 或 Auth。

- [ ] **CUT-03｜Public Albums Read API + 前端读取切源**（依赖 CUT-02）
  - 保留 artist、collection/style 筛选和详情数据；同样冻结未迁移写入口，不做 Supabase fallback。

- [ ] **CUT-04｜Public Archive Read API + 前端读取切源**（依赖 CUT-03）
  - collection/item/关联实体同时满足 public；冻结 Import/Archive 写入口直到 admin API 完成。

### Cutover B — 身份与私有核心能力

- [ ] **CUT-05｜自建凭据初始化与 Login/Logout/Session 闭环**（CUT-04 后）
  - 按 `AUTH_SECURITY_DESIGN.md` 引入经批准的密码哈希依赖、一次性本地凭据初始化、登录失败计数与 Session 创建/撤销；不复制 Supabase 密码哈希。
- [ ] **CUT-06｜Songs + Practice 私有 API 与前端切源**（依赖 CUT-05）
  - verified request context、owner RLS/约束、CRUD/History/Statistics；切换时保持唯一写入源。
- [ ] **CUT-07｜Admin Artist/Album/Archive/Import 写 API**（依赖 CUT-05/CUT-06）
  - 逐 feature 恢复被冻结写入口；Import commit 必须单 job、单事务、幂等。

### Cutover C — Media、清理与正式退出

- [ ] **CUT-08｜Media/Storage 自建闭环**（依赖 CUT-05）
  - 执行已确定的 R0-02 多关联/事务契约；当前源 `storage.objects = 0`，但上传、下载、删除和权限仍需实现。
- [ ] **CUT-09｜移除 Supabase 运行依赖并正式切换**（依赖 CUT-02–CUT-08）
  - `rg` 确认生产源码无 Supabase import/URL/SDK 调用；删除依赖与运行环境变量，完整回归、停写、回滚演练和观察期后再退役云端。

### 当前唯一执行项

只执行 `CUT-03`。不要同时开始 Auth、Archive、Media、Import 或 SDK 删除；Artists 已切到自建只读 API，其他尚未切换 feature 继续保持各自唯一运行源。

## CUT-02 完成后的唯一执行项（2026-08-25）

- [x] Public Artists list/detail API、public-only RLS、前端无 fallback 切源与写入口冻结已完成。
- [ ] 下一步只执行 `CUT-03｜Public Albums Read API + 前端读取切源`：保留现有 Artist 关联、筛选与详情字段；先补 RED 测试，再增加最小 Albums SELECT policy/API；自建 admin 写 API 完成前冻结 Album 写入口。
- 不开始 Archive、Auth、Songs、Practice、Media、Import、Storage 或 Supabase SDK 删除，不恢复任何 Artist Supabase 写路径。

## 当前执行项（2026-12-01）——完成 CUT-03 验收

- [x] 专辑 API、前端切源、正式写入冻结、定向测试与两端构建。
- [ ] 在独立本地测试库运行 PostgreSQL 回滚用例，然后使用项目 migrator 在目标库执行第 5 条 migration，检查 runtime 的公开读取、私有隔离和写权限。
- [ ] 用真实榜单从专辑页完成筛选、翻页、打开详情，抽核排名、艺人、封面和导入评语。发布前核对旧客户端和旧端写授权。
- [ ] CUT-03 验收通过后再开始 CUT-04。优先读取 server/src/public-albums.ts、对应 migration、server/test/public-albums.postgres.test.ts 与 src/features/albums。
