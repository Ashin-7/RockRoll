# RockRoll 权限落地审计

更新时间：2026-08-25

## 审计目标

对照 `docs/PERMISSIONS.md`，原始范围盘点 Archive / Albums / Import 相关 UI、service 和 Supabase RLS；文末追加 R0-02 的 Library / Media 增量审计与已确认契约。本文只记录缺口和下一步小任务。

核心判断：

- Practice、Songs / 曲目和 R0-02 明确限定的私有 Media 是普通登录用户可维护的 owner CRUD。
- 除上述私有能力外，公共资料库 CRUD、导入、确认、提交、匹配、回填、批量处理默认管理员可见、可操作。
- Archive / Albums 等正式资料可以 public 读取，但写入必须由 admin 约束，不能只靠前端隐藏入口。

## 当前总体结论

| 层级 | 当前状态 | 结论 |
| --- | --- | --- |
| UI | Archive 集合和条目、Album 详情仍存在普通用户可见的编辑 / 删除 / 新增入口 | 需要优先收口为 admin 可见 |
| Service | Archive / Albums 写函数多数只检查登录或 demo session，不检查 admin | 需要补 admin role check 和测试 |
| RLS | public read 已覆盖；import_* 已 admin-only；但 artists / albums / archive / external_sources 仍允许普通用户写 private 行 | 需要新增 migration 收紧资料库写入模型 |
| Import | 写入、生成 Review plan、commit、更新 review action 已有 service admin check，RLS 也限制 admin | 主要补读接口显式检查或测试 |
| Demo mode | Archive / Albums service 在 demo session 下仍允许本地 CRUD | 需要决定 demo 是模拟 admin，还是也遵守 admin-only |

## UI 缺口

| 范围 | 当前行为 | 矩阵要求 | 下一步 |
| --- | --- | --- | --- |
| `src/features/archive/ArchivePage.tsx` 集合卡片 | 编辑 / 删除集合按钮直接渲染 | Archive collection CRUD 仅 admin 可见可操作 | 用 `importRole === 'admin'` 包裹编辑 / 删除按钮，并补非 admin 不显示测试 |
| `src/features/archive/ArchivePage.tsx` 手动集合表单 | 手动新增 / 编辑集合表单直接渲染 | 手动维护 public archive collection 仅 admin | 非 admin 隐藏手动 CRUD 表单；URL 预览可以保留，导入按钮继续 admin-only |
| `src/features/archive/ArchiveDetailPage.tsx` 条目操作 | 新增 / 编辑 / 删除 archive item 表单与按钮直接渲染 | Archive item CRUD 仅 admin | 页面加载 admin role，非 admin 只读展示条目 |
| `src/features/albums/AlbumDetailPage.tsx` 专辑操作 | 编辑 / 删除专辑按钮和编辑表单直接渲染 | Albums CRUD 仅 admin | 加 admin role gate，非 admin 只读专辑详情 |
| `src/features/albums/AlbumListPage.tsx` 专辑列表 | 当前主要是 public browse，下拉筛选已是只读 | 符合 public 查询方向 | 保持只读；若后续新增写入口必须先 admin gate |
| `src/features/inbox/InboxPage.tsx` | 主导航已隐藏，旧入口停用；底层导入入口主要由 Archive 复用 | 导入写入仅 admin | 保持停用状态，不优先增强 Inbox UI |

## Service 缺口

| 范围 | 当前行为 | 风险 | 下一步 |
| --- | --- | --- | --- |
| `archive.service.ts` `createArchiveCollection` / `updateArchiveCollection` / `deleteArchiveCollection` | 只要求 Supabase session 或 demo session | 普通登录用户仍可触发 archive collection 写入 | 在 service 写函数入口调用 `getCurrentUserImportRole()` 或共享 admin guard；补普通用户拒绝测试 |
| `archive.service.ts` `addArchiveItem` / `updateArchiveItem` / `deleteArchiveItem` | 只要求登录 / demo，未显式检查 admin | 普通登录用户仍可触发 archive item 写入 | 同上，补 archive item 写入拒绝测试 |
| `albums.service.ts` `createAlbum` / `updateAlbum` / `deleteAlbum` | 只要求 Supabase session 或 demo session | 普通登录用户仍可触发 album 写入 | 加 admin guard；补普通用户不能写 album 的 service 测试 |
| `inbox.service.ts` 写入链路 | `saveImportCandidatesDraft`、`deleteImportDraftJob`、`createImportReviewPlan`、`commitPublicImportReviewPlan`、`updateImportReviewItemAction` 已检查 admin | 方向正确 | 保持；补回归测试确保非 admin 被拒绝 |
| `inbox.service.ts` 读取链路 | `listImportDraftJobs`、`listImportCandidates`、`listImportReviewItems` 未显式检查 admin | 依赖 RLS；UI 停用后风险较低，但 service 语义不够明确 | 可以补显式 admin check 或至少补 RLS/service mock 测试，避免普通用户读取 import_* |
| Demo mode | Archive / Albums demo session 可写 | demo 行为和新权限矩阵未明确 | 建议：demo 仅用于本地演示时模拟 admin；若不是 admin demo，则资料库写入也应拒绝 |

## Supabase / RLS 缺口

已检查 migration：

- `supabase/migrations/20260702153000_create_archive_collections.sql`
- `supabase/migrations/20260706034529_public_library_admin_import.sql`

| 表 / 能力 | 当前 RLS | 矩阵要求 | 结论 |
| --- | --- | --- | --- |
| `profiles.role` | 默认 `user`，`is_public_library_admin(user_id)` 通过 `profiles.role = 'admin'` 判断 | admin 权限来源明确 | 基础可用；仍需真实环境设置管理员 |
| `artists` | public 可读；owner 可写 private；admin 可写 public | Artists CRUD 默认 admin-only | 需新 migration 收紧普通用户写 private artist 的能力，或明确私有 artist 是否属于 Songs 例外 |
| `albums` | public 可读；owner 可写 private；admin 可写 public | Albums CRUD 默认 admin-only | 需新 migration 收紧 ordinary user album 写入 |
| `archive_collections` | public 可读；owner 可写 private；admin 可写 public | Archive CRUD admin-only | 需新 migration 收紧 ordinary user archive collection 写入 |
| `archive_items` | public 可读；owner 可写 private；admin 可写 public | Archive item CRUD admin-only | 需新 migration 收紧 ordinary user archive item 写入 |
| `external_sources` | public 可读；owner 可写 private；admin 可写 public | External source CRUD admin-only | 需新 migration 收紧 ordinary user external source 写入 |
| `import_jobs` / `import_candidates` / `import_drafts` | `for all` admin + owner | admin-only | 基本符合 |
| `import_review_items` | select / insert / update / delete 均 admin + owner，UPDATE 有 `USING` 和 `WITH CHECK` | admin-only | 基本符合 |

RLS 下一步建议：

1. 新增 migration，不修改历史 migration。
2. 将 `artists`、`albums`、`archive_collections`、`archive_items`、`external_sources` 的写策略收紧为 admin-only，或先明确是否仍保留普通用户 private artist/album 的兼容需求。
3. UPDATE policy 必须同时保留 `USING` 和 `WITH CHECK`。
4. public SELECT policy 保持 `visibility = 'public'`。
5. 如需要保留 Songs 私有 CRUD，不要误改 `songs` / `practice` 相关 RLS。

## 建议落地顺序

1. UI 第一刀：隐藏 ArchivePage 集合手动 CRUD、集合编辑 / 删除、ArchiveDetailPage 条目 CRUD、AlbumDetailPage 编辑 / 删除。
2. Service 第二刀：给 Archive / Albums 写函数补 admin guard，并补普通用户拒绝测试。
3. Import 回归：补 `inbox.service.ts` 非 admin 无法写入和无法读取 import_* 的测试。
4. RLS 第三刀：新增 migration 收紧 public library 表写策略，只保留 admin 写入。
5. Demo mode 决策：决定 demo session 是否模拟 admin，并在 service 测试里固定行为。

## 暂不处理

- 不开发 AI 候选笔记补全，仅保留为后续评估。
- 不新增后台队列、RPC 或批量导入。
- 不恢复 Inbox 页面作为主入口。
- 不改 Practice / Songs 的私有 CRUD 权限。

## Artist 权限缺口收口（2026-08-24）

Artist 已按 `docs/PERMISSIONS.md` 完成三层收口：

- UI 已覆盖列表 Create 与详情 Update / Delete 的管理员可见性，Guest / 普通用户保持 public 只读。
- Service 已覆盖 `createArtist`、`updateArtist`、`deleteArtist` 的管理员 guard；无 Supabase 配置的 demo Artist 也保持只读。
- RLS 已由既有 `20260708064649_restrict_public_library_writes_to_admin.sql` 覆盖 artists 的 admin-only INSERT / UPDATE / DELETE，无需重复新增 migration。
- 定向 UI / service 自动化测试已覆盖 Guest、普通用户与管理员；真实 Supabase 三账号 RLS 验收仍待具备会话后执行。

本节只关闭 Artist 缺口，不代表 Albums、Archive、Import 或其他审计项在本轮重新验证。

## Media 权限与关联语义审计（R0-02，2026-08-25）

### 当前真实状态

| 层级 | 当前实现 | 与 R0-02 契约的差距 |
| --- | --- | --- |
| UI | Guest、普通用户和 admin 都看到 Library 写表单与 Asset / Link 编辑删除按钮 | Guest 应不可见；当前没有明确 session/owner 状态和写错误反馈 |
| 类型 / 查询 | `MediaAssetSummary.links` 为数组，列表读取并渲染全部 Links | 方向符合零到多关联 |
| Asset 表单 | 创建/编辑只接受一个可选 `link`；编辑初始化只读取 `links[0]` | 不能安全表达多关联；字段缺失会被解释为清空 |
| Service create | 先插 Asset，再可选插一条 Link | 非事务；create-with-link 失败时会留下与请求目标不一致的部分成功 Asset；零 Link 本身合法 |
| Service update | 更新 Asset → 删除全部 Links → 最多插入一条 | 非事务且会静默丢失多关联，插入失败会留下无关联 Asset |
| Service link 写入 | Update / Delete 单独按 Link ID 操作，未统一显式 session/owner 错误 | 依赖 RLS，service 契约和错误提示不足；没有 Add Link 能力 |
| `media_assets` RLS | authenticated `user_id = auth.uid()` 的 owner `FOR ALL`；anon 无权限 | 当前是 owner 私有 CRUD，不是 admin-only，也没有 public scope |
| `media_links` RLS | owner CRUD；写入验证 Asset 与目标都属于同一 `auth.uid()` | Own Song/Practice 可关联，但 owner 无法关联另一管理员维护的 public Artist/Album |
| 数据约束 | Asset 删除级联 Links；`entity_id` 为无 FK 多态 UUID；无 Link 唯一约束 | 可重复 Link，目标删除会留下 orphan；没有幂等自然键 |

### R0-02 已确定的目标

- 当前 Media 定义为 owner 私有附件：anon 不可见，authenticated owner 可 CRUD 自己的数据，admin 对私有 Media 也不默认跨 owner。
- 这是对“资料库写入默认 admin-only”的窄范围私有数据例外；未来 Public Media 必须显式建模，发布写入仍为 admin-only。
- 一个 Asset 为零到多 Links；元数据更新与 Link 管理分离，只有显式操作或显式 diff 才能删除关联。
- 私有 Link 可指向 owner 的 Song / Practice，以及 public 或 owner 自己拥有的 legacy/private Artist / Album；附件本身始终保持私有。
- Asset + 初始 Links、或一次完整 link diff 必须单事务；失败全量回滚，创建与 Link 去重必须可安全重试。

### R0-03 必须收口的实现项

1. 先补多关联保持、创建/更新分步失败、Asset 创建幂等键与重复提交、重复 Link、跨 owner、public Artist/Album target、Guest/owner/admin 与错误反馈 RED 测试。
2. 将 Asset 元数据更新与 Link 命令分离；新增显式 Add Link，禁止 `delete all + insert one`。
3. 使用 API / RPC 数据库事务提交 Asset + Links 或完整 diff；若本阶段不能提供真实事务，先禁用不安全 create/update，而不是客户端回滚。
4. UI 按 session/owner 隐藏 Guest 私有内容与写入口；service 显式验证 session，并把数据库错误映射为稳定 401/403/404/事务失败。
5. 新 migration 只能追加：完善 Link 目标 public/owner 校验、唯一性与 orphan 策略；执行任何唯一约束前先审计历史重复数据。
6. 单独核对 Storage 对象 policy；数据库行 owner 规则不能替代真实文件授权。Public Media scope 与上传/下载仍留在后续 Storage 任务。

本轮未修改 Library 源码、测试、Migration、RLS 或真实数据，也未把上述目标误记为已落地。

## CUT-02 Artist 自建读取切源审计（2026-08-25）

- 此节覆盖上文基于 Supabase 的 Artist 三层落地状态：Artist 已成为首个切到自建 API 的业务读取 feature，旧 Supabase Artist 写 guard 不再是运行路径。
- UI 不再按 Supabase/import role 恢复管理员写控件；新增、编辑、删除入口对所有角色冻结，并显示“写 API 迁移中”的诚实提示。
- `artists.service.ts` 的 list/detail 只请求 `/api/artists`；API 失败不回退 Supabase 或 demo。Create / Update / Delete 兼容导出直接拒绝，未调用 Supabase。
- API 与 database query 都显式限定 `visibility = 'public'`，只选择 `id/name/country/begin_year/end_year/notes`；详情 private/不存在统一返回 404。
- 新 migration 只包含 Artists SELECT grant 与 `artists_public_read` SELECT policy。真实 catalog 验证 runtime 的 SELECT 为 true，INSERT / UPDATE / DELETE 均为 false；事务 public/private 探针为 1/0，回滚后探针记录为 0。
- 尚未实现自建 admin Artist 写 API，因此管理员维护能力是有意冻结，不应通过恢复 Supabase 按钮或 service 回退规避。
