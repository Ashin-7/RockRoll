# RockRoll 权限矩阵

更新时间：2026-12-10

## 2026-12-10 生效边界（取代旧 Supabase RLS / 开放注册假设）

- **访问模型**：公开只读展示（`visibility = 'public'` 的唱片、艺人、榜单档案）+ 站长与极少数受邀账号登录写入。
- **账号管理**：关闭互联网开放注册、邮箱验证、Magic Link 与 SMTP 自助找回密码；账号创建、角色赋予与密码重置仅通过受控服务端 CLI 执行。
- **鉴权方式**：Fastify 同源 `HttpOnly; SameSite=Lax` Cookie Session + Node 内置 `crypto.scrypt`；Token 仅存服务端哈希，不落前端 Web Storage。
- **执行层**：Fastify 是 PostgreSQL 17 的唯一业务入口，权限由**应用层统一鉴权中间件（`anon` / `user` / `admin`）+ 显式参数化 SQL 作用域（`visibility = 'public'` / `user_id = $1`）**强制保证；不再为每张业务表维护 Supabase 式 PostgreSQL RLS、列级 grant 或 `migrator` 开关流程。
- **数据库角色落地（迁移 `202612100001_catalog_normalization_and_runtime_access`）**：`rockroll_runtime` 拥有 13 张正式业务表的读写权限、`rockroll_auth.users` / `credentials` 的只读权限及 `rockroll_auth.sessions` 的读写权限；四张已退役的 `import_*` 中间表、`rockroll_meta`、`rockroll_auth.password_reset_tokens` 以及用户/密码/角色写入均对 `rockroll_runtime` 保持封闭，仅允许服务端账号 CLI 通过管理连接操作。
- **核心角色不变**：
  - `anon`：仅可读公开正式唱片/艺人/榜单档案与健康检查；调用任何私有读取或写接口统一返回 `401`。
  - `user`（受邀普通用户）：可读公开档案；CRUD 自己的 Songs、Practice 与私有文件（跨 owner 资源统一返回 `404`）；调用管理员写/导入接口返回 `403`。
  - `admin`（站长）：拥有 `user` 能力，并可维护公开唱片/艺人/榜单档案与执行服务端单事务导入；不因管理员身份默认读取其他用户的私有文件或改密。
- **安全红线不变**：前端隐藏入口只是体验层，绝不作为安全边界；权限失败返回简洁脱敏提示，不暴露 SQL、表结构、密码哈希或连接串；不对外暴露数据库 `5432` 端口。
- **公开榜单排序**：三类角色均可读取公开榜单的 `sortOrder`。`PUT /api/admin/collections/order` 仅允许站长批量调整公开榜单排序，空数组清空自定义排序，私有和不存在的榜单统一返回 `404`。

> 下文保留自建切源前的历史模块矩阵与记录，供核对字段与业务语义参考。

## 目标

这份文档定义 RockRoll MVP 阶段的最小权限边界。后续新增或调整 CRUD、导入、提交、匹配、回填、批量处理能力前，必须先对照这里确认权限。

核心原则：

- Practice、Songs / 曲目与明确标记为私有的 Media 是普通登录用户可维护的 owner 数据；只能访问自己的行。
- 除上述 owner 私有能力外，公共资料库和未来公开 Media 的 CRUD / 发布默认仅管理员可见、可操作。
- Archive / 档案正式资料允许 public 查询，但写入、导入和维护仍必须是管理员。
- 前端隐藏入口只是体验层；真正权限必须由 Supabase RLS / policy / RPC / service 层保证。
- 公共资料中不得保存 token、cookie、service role key、真实账号、私密笔记或内部备注。

## 角色定义

| 角色 | 定义 | 默认能力 |
| --- | --- | --- |
| `anon` | 未登录访问者 | 只读明确公开的正式资料 |
| `authenticated user` | 已登录普通用户 | 维护自己的 Practice、Songs / 曲目和私有 Media；读取公开正式资料 |
| `admin` | `profiles.role = 'admin'` 且通过 `public.is_public_library_admin()` 判断的管理员 | 维护公共资料库、导入、提交、匹配、回填和批量处理 |

## 模块权限矩阵

| 模块 / 数据 | anon | authenticated user | admin | 说明 |
| --- | --- | --- | --- | --- |
| Auth / Session | 可发起登录、注册与找回密码，不可管理他人账号 | 管理自己的登录状态与密码 | 不因管理员身份获得他人密码操作权 | 自助找回密码只更新恢复 session 对应的账号；不在客户端暴露特权密钥 |
| Profiles | 不可读写私有字段 | 读写自己的非敏感资料 | 可维护角色字段 | 角色字段不能由普通用户自改 |
| Practice | 不可读写 | CRUD 自己的数据 | 可按后续后台需求管理 | MVP 核心私有能力 |
| Practice History / Statistics | 不可读写 | 读取自己的统计和历史 | 可按后续后台需求管理 | 必须按用户隔离 |
| Songs / 曲目 | 不可读写私有曲目 | CRUD 自己的曲目 | 可按后续后台需求管理 | 普通用户例外能力 |
| Media assets（私有） | 不可见、不可读写 | CRUD 自己的私有附件 | CRUD 自己的私有附件；不默认跨 owner 读取 | bucket/path/notes 均为私有；关联 public 实体不会自动公开附件 |
| Media links（私有） | 不可见、不可读写 | CRUD 自己 Asset 的关联 | CRUD 自己 Asset 的关联；不默认跨 owner 读取 | Own Song / Practice；public 或自己拥有的 Artist / Album；禁止关联他人私有目标 |
| Public Media（未实现） | 仅可读未来明确标记 public 的内容 | 只读未来明确标记 public 的内容 | 创建、发布、更新、删除 | 必须有显式 scope/visibility 与 Storage 读取策略，不能从 public 关联反推公开 |
| Artists | 只读 public | 只读 public | CRUD public / admin 数据 | 普通用户不直接维护公共艺人库 |
| Albums | 只读 public | 只读 public | CRUD public / admin 数据 | 普通用户不直接维护公共专辑库 |
| Archive collections | 只读 public | 只读 public | CRUD public / admin 数据 | public 查询开放，写入管理员 |
| Archive items | 只读 public | 只读 public | CRUD public / admin 数据 | 包含榜单条目、备注回填等 |
| External sources | 只读 public 映射 | 只读 public 映射 | CRUD public / admin 映射 | 用于去重和来源追踪，写入管理员 |
| Import jobs | 不可见 | 不可见 | CRUD | 导入流程内部状态 |
| Import candidates | 不可见 | 不可见 | CRUD | 导入候选，不对普通用户开放 |
| Import drafts | 不可见 | 不可见 | CRUD | 导入草稿 / 预览保存状态 |
| Import review items | 不可见 | 不可见 | CRUD | Review plan 明细和确认项 |
| Match existing | 不可见 | 不可见 | 操作 | 手动匹配会影响公共资料库，管理员限定 |
| AI 候选笔记 | 不可触发 | 暂不开放 | 后续评估 | 只能生成待确认草稿，不能自动覆盖 |

## 操作权限矩阵

| 操作类型 | anon | authenticated user | admin | 默认要求 |
| --- | --- | --- | --- | --- |
| 读取 public 正式资料 | 允许 | 允许 | 允许 | 仅 `visibility = 'public'` 或等价公开条件 |
| 读取私有 Practice / Songs | 不允许 | 仅自己的数据 | 可按后台需求 | 必须带 owner / user_id 限制 |
| 创建 Practice / Songs | 不允许 | 仅自己的数据 | 可按后台需求 | `user_id = auth.uid()` |
| 更新 Practice / Songs | 不允许 | 仅自己的数据 | 可按后台需求 | `USING` 和 `WITH CHECK` 都要限制 owner |
| 删除 Practice / Songs | 不允许 | 仅自己的数据 | 可按后台需求 | 删除前确认影响范围 |
| 读取私有 Media | 不允许 | 仅自己的 Asset / Link | 仅自己的私有 Asset / Link；无默认跨 owner 特权 | 不公开 bucket、path、notes 或文件对象 |
| 创建 / 更新 / 删除私有 Media | 不允许 | 仅自己的 Asset / Link | 仅自己的私有 Asset / Link | 这是 owner 私有能力，不等于公共资料库写入 |
| 发布 / 更新 / 删除 Public Media | 不允许 | 不允许 | 未来允许 | 当前无 scope/visibility 与 Storage policy，尚未实现 |
| 创建公共资料库数据 | 不允许 | 不允许 | 允许 | 包含 artists、albums、archive、external sources |
| 更新公共资料库数据 | 不允许 | 不允许 | 允许 | 包含 note 回填、source 映射补写 |
| 删除公共资料库数据 | 不允许 | 不允许 | 允许 | MVP 阶段谨慎开放，需测试 |
| URL 预览导入 | 不可见、不可触发 | 不可见、不可触发 | 允许 | 属于导入入口，即使预览阶段不写库也只向管理员开放 |
| 保存候选 / 生成 Review plan | 不允许 | 不允许 | 允许 | 写入 import_* 表 |
| Commit public import | 不允许 | 不允许 | 允许 | 写入 public 正式资料和 external source |
| 批量扫描目录 | 不可见、不可触发 | 不可见、不可触发 | 允许；后续目录状态写入仍需另行设计 | 当前仅前端临时扫描，不落库，但入口保持 admin-only |
| 批量导入 | 不允许 | 不允许 | 后续单独设计 | 需要任务状态、失败恢复、审计 |

## UI 与服务层要求

前端：

- 非管理员不显示公共资料库写入、导入、提交、匹配、回填、删除、批量处理入口。
- 普通用户只在 Practice、Songs / 曲目与自己的私有 Media 范围内看到 owner CRUD 表单；其他模块保持只读或不可见。
- 管理员入口也必须显示清楚操作状态、失败提示和提交结果。
- 前端判断只能用于体验优化，不作为安全边界。

Service / Supabase：

- 所有 public schema 表必须启用 RLS。
- 公开读取 policy 只允许读取明确公开的正式资料。
- 写入 public 资料库必须检查管理员身份。
- UPDATE policy 必须同时包含 `USING` 和 `WITH CHECK`。
- 普通用户自有数据必须用 `auth.uid()` / owner 字段限制。
- 禁止用 service role key、RLS bypass 或客户端 secret 解决权限问题。
- RPC 如需写入公共资料，必须验证调用者是管理员，并明确 revoke / grant 范围。

## 后续实现顺序

1. 盘点当前 Archive / Albums / Library / Import UI 中仍暴露给普通用户的 CRUD 入口。
2. 盘点 service 层是否存在普通用户可触发的公共资料写入路径。
3. 对照现有 migration / RLS，确认 public 读取和 admin 写入是否覆盖所有资料库表。
4. 为 Archive URL 导入、Review plan、Commit、Match existing 补管理员可见和不可见测试。
5. 为 RLS / service 添加普通用户不能写 public 资料的测试。
6. 再继续真实导入数量验证和导入状态追踪。

## 判断规则

如果一个新功能不属于 Practice、Songs / 曲目或本文件明确限定的 owner 私有 Media CRUD，并且会改变数据库正式资料、导入状态、来源映射、公共说明、公共备注或批量任务状态，那么默认按管理员功能处理。只有用户明确确认并补齐权限矩阵后，才允许扩大普通用户权限。

## 注册与管理员授予

- Web MVP 保持开放注册；开放注册只创建普通用户身份，不扩大任何资料库读写权限。
- 新注册账号必须默认使用 `profiles.role = 'user'` 或等价普通角色，不能通过 Profile 表单、客户端请求、用户可编辑 metadata 或直接 Data API 调用修改管理员角色。
- `admin` 只能由受控的数据库侧人工操作授予；注册、邮箱确认和首次登录均不得自动授予管理员。
- 非管理员不显示资料库新增、编辑、删除、导入、Review plan、Commit、Match existing、回填和批量处理入口；隐藏范围包括菜单、按钮、表单、页面主操作和可触发的快捷入口。
- 即使非管理员通过直接 URL、浏览器控制台或构造 Data API / RPC 请求绕过前端，service guard 与 Supabase RLS / RPC 仍必须拒绝。
- 权限失败统一返回简洁的“无权执行此操作”提示，不暴露 SQL、policy 名称、内部表结构、角色判断实现或密钥信息。
- CAPTCHA、自定义 SMTP、额外注册速率限制或关闭注册属于滥用治理措施；没有实际滥用时不作为上线门槛，也不能替代 RLS。

上线前至少验证：

1. `anon` 只能读取明确 public 的正式资料，不能看到或调用管理员操作。
2. 新注册普通用户只能维护自己的 Practice、Songs / 曲目和私有 Media，并且不能读取其他用户的私有数据。
3. 普通用户看不到资料库写入和导入入口，直接调用时仍被拒绝。
4. 管理员可以看到并执行已经实现的资料库维护与导入操作。
5. 普通用户无法修改自身角色，前端环境中不存在 service role 或其他特权密钥。

## Artist 三层落地状态（2026-08-24）

- UI：Guest 与普通登录用户只读 public Artist，不显示列表新增表单和详情 Edit / Delete；管理员显示 Artist CRUD 入口。
- Service：`createArtist`、`updateArtist`、`deleteArtist` 在写库前校验当前 session 与 `profiles.role = 'admin'`；未通过时统一返回“无权执行此操作”。本地 demo Artist 保留只读，不再提供写入旁路。
- RLS：沿用 `20260708064649_restrict_public_library_writes_to_admin.sql` 的 `artists admin insert / update / delete` policies；UPDATE 同时包含 `USING` 与 `WITH CHECK`，public SELECT 规则保持不变。
- 本轮没有新增 migration；尚未使用真实远端 anon / user / admin 三账号执行 RLS 验收。

## Media 权限与关联契约（R0-02，2026-08-25）

### 数据分类与可见性

1. 当前 `media_assets / media_links` 定义为用户私有附件，不是公共 Artist / Album 资料库内容。
2. `anon` 不得读取 Asset、Link、Storage bucket/path、notes 或实际文件对象。
3. 登录用户（包括 admin）默认只读取和维护自己的私有 Media；admin 身份不自动获得跨 owner 私有文件访问权。
4. 私有附件关联到 public Artist / Album 后仍保持私有；公开目标不能把附件、路径或 Link 自动提升为 public。
5. 未来若需要封面、公开曲谱或公开媒体，必须增加明确的 public scope/visibility、可公开列和 Storage policy；发布与维护仅 admin，不能复用“目标实体 public”作为文件公开条件。

### 关联基数与目标边界

- 一个 Media Asset 可以有 **零到多条** Media Link；每条 Link 只指向一个目标。
- 同一 `(media_asset_id, entity_type, entity_id)` 只允许一条有效关联；重复请求必须幂等，不生成重复 Link。
- `song / practice_session` 只允许关联当前 owner 自己的目标。
- `artist / album` 允许关联明确 public 的目标，或为兼容历史数据关联 owner 自己拥有的 legacy/private 目标；不得关联其他用户的 private 目标。
- Link 的可见性跟随 Asset owner，不因目标 public 而公开；不可见或不存在的目标统一按不可关联/未找到处理，禁止存在性侧漏。
- 多态 `entity_id` 必须由 RLS 与 service/API 同时验证；后续还需处理目标删除后的 orphan，不把 TypeScript union 当数据库外键。

### 写入与事务语义

- 更新 Asset 元数据不得隐式修改任何 Link；`link` 字段缺失不能解释为“删除全部关联”。
- 新增、更新、删除 Link 都必须是显式操作。若 UI 提交完整关联集合，后端按稳定 ID / 自然键计算 diff，只有显式删除项才删除。
- 创建 Asset 与初始 Links 必须在同一数据库事务内完成；任一目标校验或 Link 插入失败时不得留下与本次创建命令不一致的部分成功 Asset。零 Link 本身是合法状态。
- 一次 Asset 元数据 + Link diff 命令必须全成或全败；不允许“元数据已更新、旧 Links 已删除、新 Link 插入失败”的半提交。
- 删除 Asset 时数据库 Links 随外键级联；未来 Storage 对象删除不属于同一数据库事务，必须使用 staging / outbox / 补偿清理并可重试。
- 创建命令需要幂等键或等价去重契约；Link 以唯一自然键去重，Update / Delete 对安全重试返回稳定结果。

### 三层落地与错误行为

- UI：Guest 不显示私有 Media 内容或写表单；登录 owner 只操作 RLS 返回的自己的行。未来 public Media 与私有 Library 必须分开展示。
- Service/API：所有私有 Media 读写先验证 session；按 owner 校验 Asset、Link 与目标，不依赖前端传入的 `user_id`。公共 Media 发布另行验证 admin。
- RLS：私有 Asset / Link 保持 owner 隔离；Link 写入同时验证 Asset owner 与目标边界。未来 public SELECT 只允许显式 public scope，不能开放当前整表。
- 无会话或 Session 无效使用稳定 `401` /“请先登录”；已认证但操作类别或角色不允许（例如普通用户发布 Public Media）使用 `403`；资源不存在、不可见或跨 owner 统一使用不泄露 UUID 是否存在的 `404` /“资源不存在或不可操作”；事务失败返回通用失败并允许安全重试。
- 完全相同的 Link 新增重复请求按幂等成功处理；同一 Asset 创建幂等键与相同 payload 返回既有结果，幂等键复用但 payload 不同返回稳定 `409`。

### 当前实现状态

- 当前 schema/DTO 的 `links[]` 与列表展示已能表达多关联，但 Asset 创建/编辑输入只有单个 `link`。
- 当前 Asset 编辑读取 `links[0]`，随后更新 Asset、删除全部 Links、最多插入一条，违反上述契约并会丢失多关联。
- 当前 UI 对 Guest 也显示写表单；service 权限校验不完整；RLS 仍允许 authenticated owner CRUD，但不允许 owner 私有附件关联其他管理员维护的 public Artist / Album。
- `R0-02` 只完成契约；以上差距由 `R0-03` 通过定向 RED 测试和最小安全实现收口。若当前 Supabase 路径无法提供事务，应先冻结不安全写入口，不得用客户端补偿假装原子。

## Artist 自建读取切源状态（CUT-02，2026-08-25）

| 项目 | anon | authenticated user | admin | 当前失败行为 |
| --- | --- | --- | --- | --- |
| visibility | 仅 `public` | 仅 `public` | 当前读取也仅 `public` | private 与不存在统一按 `404 / Artist not found` 处理 |
| read | 允许列表/详情 | 允许列表/详情 | 允许列表/详情 | API/数据库不可用时明确失败，不回退 Supabase 或本地 demo |
| create / update / delete | 冻结 | 冻结 | 冻结，等待自建 admin 写 API | UI 无入口；service 直接返回“艺人写入接口迁移中，当前为只读。” |
| import / confirm / commit / match / backfill / batch | 不可见、不可触发 | 不可见、不可触发 | 本切片不开放 | 保持现有导入冻结边界，不借 Artist 读取 API 扩权 |

- UI：Artist List 的新增表单与 Artist Detail 的 Edit / Delete / 编辑表单对所有角色暂时移除，并显示中英文只读迁移提示。
- Service/API：Artist 列表和详情只调用 RockRoll `/api/artists`；不再读取 Supabase 或 `localStorage` demo。保留的三个写函数只作为兼容入口并稳定拒绝，不发起任何网络或数据库写入。
- RLS：目标 migration `202608250004_public_artists_read` 只向 `rockroll_runtime` 授予 `public.artists` SELECT，policy 仅允许 `visibility = 'public'`；INSERT / UPDATE / DELETE 权限保持 false。
- 真实目标库事务探针验证 public 行可读、private 行为 0，探针随后回滚且未留下数据；未使用 service role key、未绕过 RLS。

## CUT-03 专辑公开读取（2026-12-01）

| 能力 | 匿名 / 普通用户 / 管理员 |
| --- | --- |
| 专辑列表、详情、榜单与筛选 | 三类访问者均只读公开资料。集合、条目、专辑分别检查 public，关联艺人只返回公开行。私有和不存在的详情均返回 404。 |
| 新增、编辑、删除专辑 | 当前客户端和自建 API 对所有角色冻结；自建 runtime 仅获 SELECT。 |
| 旧版正式导入 | 新版客户端在保存草稿前暂停，直接调用提交服务也拒绝。管理员可继续预览；历史客户端及旧库现存授权需在发布时单独核对。 |

第 5 条自建库迁移提供专辑行策略和两个只读视图。runtime 读取投影后的公开元数据，不获得 external_sources.raw_payload 读取权限。实际数据库权限待验收。
