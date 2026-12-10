# RockRoll 数据迁移计划

## 1. 目标

将 RockRoll 从 Supabase 承载的 PostgreSQL、Auth 与 Storage 平稳迁移到自主管理的服务端基础设施，同时保证：

- 业务 UUID、用户归属、时间字段、榜单顺序和来源映射不变。
- Songs / Practice 的用户私有边界不变。
- Artists、Albums、Archive、External Sources 与 Import 的管理员写入边界不变。
- 迁移过程可重复演练、可核验、可回滚，源端数据在确认完成前不删除。

目标结构：

```text
React Web
  -> RockRoll API
    -> 自建 PostgreSQL
    -> 自建用户、Session 与权限
    -> 自建或 S3 兼容对象存储
```

## 2. 非目标

- 不在一次切换中重写全部业务功能。
- 不自行设计密码学算法、Token 格式或文件加密算法。
- 不把 Supabase `auth` / `storage` 系统 schema 整体复制到新数据库。
- 不使用 Supabase service role key 作为迁移或运行时旁路。
- 不在没有完整备份、演练报告和回滚方案时切换生产数据。
- 不修改历史 migration；目标库结构调整只能新增 migration。

## 3. 数据范围

### 3.1 身份与权限

- Supabase Auth 用户标识、邮箱、验证状态和必要的创建时间。
- `profiles` 资料与 `user / admin` 角色。
- 所有业务表中的 `user_id` / owner 引用。

身份迁移必须保留原用户 UUID。普通用户不得因迁移获得管理员权限，管理员名单需要迁移前后人工复核。

密码默认不直接迁移：新系统创建相同 UUID 的身份记录，并要求已有邮箱用户首次登录时完成密码重置。不能完成重置的账号不得自动合并或自动提升权限。

匿名账号没有可持续登录凭据。切换前必须将其明确处理为以下一种状态：

1. 绑定到用户确认的永久账号；或
2. 保留为不可登录的历史 owner，等待管理员后续处理。

禁止仅凭显示名、邮箱相似度或最近活动自动合并用户。

### 3.2 PostgreSQL 业务数据

当前 migration 已声明的主要数据包括：

- `profiles`
- `artists`、`albums`、`genres`
- `songs`、`song_artists`、`song_genres`
- `practice_sessions`
- `media_assets`、`media_links`
- `archive_collections`、`archive_items`
- `external_sources`
- `import_jobs`、`import_candidates`、`import_drafts`、`import_review_items`

迁移审计必须以真实源库为准，检查是否存在未进入仓库 migration 的表、列、索引、约束、函数、触发器、扩展或序列。

### 3.3 文件与对象存储

- Album / Artist 封面。
- 音频、视频、曲谱、Guitar Pro、MusicXML 及其他媒体资产。
- 应用自己上传到 Supabase Storage 的对象。

外部网页或第三方 CDN URL 只迁移引用，不默认下载为自有文件。迁移清单需要区分“自有对象路径”和“外部 URL”。

### 3.4 Import 临时数据

- 未完成的 `import_jobs`、候选、草稿和 Review items：完整迁移。
- 已完成任务：默认迁移任务摘要与审计所需数据；是否保留全部候选明细由只读审计后的体量报告决定。
- 失败或废弃任务：不直接删除，先导出归档清单，再由用户确认保留策略。

## 4. 迁移后的权限矩阵

| 能力 | anon | authenticated user | admin |
| --- | --- | --- | --- |
| 读取明确 public 的资料 | 允许 | 允许 | 允许 |
| 读取私有 Songs / Practice | 401 | 仅 owner | 按后台需求 |
| 创建、更新、删除 Songs / Practice | 401 | 仅 owner | 按后台需求 |
| Artists / Albums / Archive / External Sources 写入 | 401 | 403 | 允许 |
| Import preview / review / commit / match / backfill / batch | 401 | 403 | 允许 |
| 修改自己的非敏感 Profile | 401 | 允许 | 允许 |
| 修改角色、管理员名单 | 401 | 403 | 仅受控管理流程 |

API 必须先校验 Session 和角色；数据库连接使用非 superuser、非 `BYPASSRLS` 的运行角色。若目标数据库继续使用 RLS，API 在事务内设置经过验证的用户与角色上下文，数据库 policy 再执行 owner / admin 校验。迁移专用数据库角色只能用于离线迁移，不得进入应用运行环境。

## 5. 总体策略

当前数据规模未知，默认采用“短暂停写 + 最终全量快照”，不提前引入双写、逻辑复制或 CDC：

1. 用只读快照进行至少一次完整演练。
2. 记录导出、恢复和校验所需时间。
3. 正式切换时将旧系统置为只读。
4. 重新执行最终全量导出与恢复。
5. 校验通过后切换 RockRoll API。

只有演练证明停写窗口不可接受时，才设计基于 `updated_at` 或数据库日志的增量同步。禁止在没有一致性模型时临时增加前后端双写。

## 6. 分阶段执行

### Phase A：只读迁移审计

不导出业务内容，只采集结构和统计信息：

- PostgreSQL 版本、扩展、schema、表、列、类型、默认值。
- 主键、外键、唯一约束、索引、序列、函数和触发器。
- 每张表行数、`min/max(created_at)`、`min/max(updated_at)`。
- 每张表 owner / visibility / status 分布。
- 孤立外键、重复 external source、重复榜单 rank 等异常。
- Auth 用户数量、匿名用户数量、管理员 UUID 清单。
- Storage bucket、对象数量、总大小、最大文件和 content type 分布。
- 数据库与 Storage 预计导出、传输、恢复时间。

产物：只读审计报告、表依赖顺序、匿名账号处理清单、Storage 清单和预计停写窗口。报告不得包含密码哈希、Token、数据库密码或私有文件内容。

### Phase B：建立目标环境

- 固定 PostgreSQL 大版本与必要扩展。
- 使用仓库 migration 在空库创建业务结构。
- 新增自建 `users`、credentials、sessions、password reset 等认证结构。
- 新增替代 `auth.uid()` / Supabase RLS helper 的服务端与数据库权限机制。
- 建立最小权限运行角色、只读审计角色和离线迁移角色。
- 建立目标对象存储 bucket、访问策略和备份策略。

完成标准：空库可从零创建，API 能完成 Session 验证，三种角色的权限自动化测试通过。

### Phase C：第一次全量演练

推荐依赖顺序：

1. 用户 UUID、`profiles` 和管理员名单。
2. `artists`、`genres`、`albums`。
3. `songs` 及关联表。
4. `practice_sessions`、`media_assets`、`media_links`。
5. `archive_collections`、`archive_items`。
6. `external_sources`。
7. `import_*` 任务、候选、草稿和 Review items。
8. Storage 对象与路径映射。

业务表使用可重复执行的 upsert / staging 流程。恢复完成前不启用对外写入；外键和唯一约束异常必须进入失败清单，不得静默忽略。

### Phase D：身份迁移演练

- 保留用户 UUID、邮箱、验证状态、创建时间和 Profile 关系。
- 管理员角色通过显式白名单复核，不从可编辑 metadata 推断。
- 创建新的 Session 后端，旧 Supabase Session 不继续有效。
- 已验证邮箱用户通过一次性密码重置建立新凭据。
- 密码使用成熟认证库支持的 Argon2id 或等价安全实现；不手写哈希、盐或重置 Token。
- 配置自有 SMTP 或受控邮件服务，并验证重置链接过期、单次使用和 Session 撤销。

### Phase E：Storage 迁移演练

为每个对象生成 manifest：

```text
source_bucket
source_path
target_bucket
target_key
size
content_type
checksum
owner_id
migration_status
```

- 文件复制后按 size 与 SHA-256 校验。
- 数据库只保存稳定对象 key，不继续保存 Supabase 域名的硬编码 URL。
- 丢失、损坏或无权限读取的对象进入异常清单，禁止以空文件占位。
- 外部 URL 单独验证可解析性，但不纳入对象数量相等校验。

### Phase F：完整验收演练

每次演练生成带编号的迁移报告，至少包含：

- 源库与目标库逐表行数对比。
- 关键表规范化数据校验和。
- 外键孤儿、唯一约束和非空约束检查。
- 用户 UUID、owner 分布与管理员名单对比。
- Archive collection 条目数、rank 顺序和 Album 关联抽样。
- Songs / Practice 用户隔离抽样。
- Import preview / review / commit 的幂等回归。
- Storage 对象数量、总大小和逐文件校验结果。
- anon / user / admin 权限矩阵自动化测试。
- 恢复用时、校验用时和预计停写窗口。

任何关键表数量不一致、管理员异常、owner 丢失、文件校验失败或权限越界，都视为演练失败。

### Phase G：正式切换

1. 公告维护窗口并停止旧系统所有写入、导入和后台任务。
2. 验证 Supabase 端确实只读，并记录最终时间点。
3. 创建最终数据库与 Storage 备份。
4. 执行最终全量迁移。
5. 运行完整验收清单。
6. 切换 RockRoll API 的数据库、认证和对象存储配置。
7. 执行登录、密码重置、public 查询、私有 CRUD、管理员 Import 和文件读取冒烟测试。
8. 验收通过后开放写入。

切换期间不允许源端和目标端同时接受写入。

### Phase H：观察与退役

- Supabase 保持只读作为回滚源，至少经过一个明确约定的观察窗口；建议默认 14 天，最终由用户确认。
- 观察期内记录数据不一致、登录失败、文件缺失和权限拒绝异常。
- 只有在最终验收报告签字确认后，才移除 Supabase SDK、环境变量、旧 RLS 依赖和旧存储配置。
- 删除 dump、临时凭据、旧 bucket 或 Supabase 项目属于破坏性操作，必须另行获得用户明确授权。

## 7. 回滚方案

满足任一条件立即停止切换：

- 关键表行数或校验和不一致。
- 用户 UUID、owner 或管理员角色异常。
- 登录、密码重置或 Session 撤销失败。
- 普通用户能够写入公共资料库或读取他人私有数据。
- Archive rank、Import 幂等或 Storage 文件校验失败。
- 实际停写时间超过维护窗口且无法安全完成。

开放目标端写入前回滚：恢复旧前端 / API 配置，解除 Supabase 只读，目标库保留为失败演练证据。

开放目标端写入后若必须回滚：先再次停止所有写入，导出目标端新增数据，制定反向迁移；禁止直接切回旧库造成新数据丢失。

## 8. 迁移凭据与数据安全

- 数据库 URL、密码、SMTP 密钥和对象存储密钥只能通过本地环境变量或密钥管理系统提供。
- dump、manifest 和异常清单默认按私有敏感数据处理，加密保存且不提交 Git。
- 命令输出不得打印完整连接串、Token、Cookie、密码哈希或私有文件 URL。
- 迁移脚本不得使用应用的公开 anon key，也不得把迁移权限留在运行时 API。
- 临时文件的删除时间和方式必须在验收后由用户确认。

## 9. 完成定义

- 两次连续完整演练通过，且结果一致。
- 正式迁移报告中所有关键表、用户、文件和权限校验通过。
- 新系统可以独立完成登录、Session、public 查询、私有 Songs / Practice CRUD、管理员资料库维护和 Archive Import。
- 应用运行环境不再需要 Supabase URL、anon key、SDK、Auth、Storage 或 RLS helper。
- Supabase 退役得到用户明确确认，回滚备份按约定保留。

## 10. 下一步

只执行 Phase A 只读迁移审计：先设计审计输出格式和只读 SQL / Storage 清单脚本；不移动真实数据，不创建目标用户，不复制文件，不改变 Supabase 配置或权限。
