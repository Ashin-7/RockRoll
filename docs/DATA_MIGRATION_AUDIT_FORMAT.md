# RockRoll Data Migration Phase A 只读审计格式

## 目的

本格式用于迁移前只读盘点，不导出业务正文，不复制文件，不创建目标用户，也不改变源端数据库、Auth、Storage、权限或配置。

当前交付只包含：

- 离线报告生成器：`server/src/migration-audit/report.ts`
- PostgreSQL 角色预检：`server/src/migration-audit/readonly-role-preflight.sql`
- PostgreSQL / Auth / Storage 只读聚合查询：`server/src/migration-audit/readonly-audit.sql`
- 脱敏 fixture 测试：`server/test/migration-audit.test.ts`

真实源库执行器尚未接入。必须等待用户通过本地环境变量提供只读数据库凭据，并确认 Storage 元数据只读访问方式后再实现或执行；不得把凭据写入参数、报告、日志或仓库文件。

## 报告章节

1. 审计元数据：审计编号、生成时间、非敏感数据源标签、离线或真实只读模式。
2. 结论：critical / warning 数量，以及报告是否仅为离线格式验证。
3. 数据库结构：版本、扩展、schema、表、列、约束、索引、序列、函数、触发器、RLS 与 policy。
4. 逐表统计：精确行数、`created_at` / `updated_at` 的最小和最大时间。
5. 分布：`user_id` / `owner_id`、`visibility`、`status` 的聚合数量。
6. Auth：用户总数、匿名用户数、管理员数和待人工复核的管理员 UUID。
7. Storage：bucket 级对象数、总大小、最大对象和 content type 分布。
8. 异常：只报告异常代码、级别、数量和不含业务正文的摘要。
9. 依赖顺序：为后续演练提供表级恢复顺序。
10. 体量与停写窗口：数据库 / Storage 大小及导出、传输、恢复时间；离线阶段统一标为“未采集”。
11. 人工复核：管理员清单、匿名账号、schema 漂移、Storage 脱敏和停写窗口。

## 输出数据边界

允许输出：

- schema、表、列、类型、默认值、约束、索引、函数、触发器和 policy 定义。
- 逐表数量、时间范围和枚举 / owner UUID 聚合。
- 管理员 UUID；真实报告按私有敏感文档保存，不提交 Git。
- bucket 名称、对象数量、字节数和 content type 聚合。
- 只含数量的孤儿、重复项和权限结构异常。

禁止输出：

- 数据库连接串、主机、端口、用户名、密码、Token、Cookie、密钥或密码哈希。
- Auth 邮箱、身份 metadata、Session、refresh token 或原始用户记录。
- Storage 对象名、对象路径、签名 URL、私有 URL 或文件内容。
- `external_sources.raw_payload`、Import payload、歌曲 / 练习正文、备注正文。
- 任何真实数据 dump、文件下载或目标端写入结果。

报告生成器会递归拒绝常见凭据 / 私有路径字段以及连接 URL / JWT 形态的字符串；这只是最后一道防线，不能代替查询级最小化。

## 只读 SQL 约束

`readonly-audit.sql` 面向 `psql`，开头使用 `ON_ERROR_STOP`、只读事务、statement timeout 和 lock timeout，结尾显式 `ROLLBACK`。动态语句只生成 `SELECT count/min/max/group by`。

脚本当前查询：

- `information_schema` 与 `pg_catalog` 中的结构和权限元数据。
- `public` / `auth` / `storage` 的表级聚合。
- 已知关键异常：external source 重复、Archive position 重复、Profile / Song / Practice / Archive 的关键孤儿关系。

真实执行前还必须验证：

1. 凭据对应数据库角色不能写入，且不是 superuser、不是 `BYPASSRLS`。
2. 该角色只具备完成元数据和聚合审计所需的 SELECT 权限。
3. `auth.users.is_anonymous` 和 Storage metadata 字段与真实源库版本一致；若漂移，只修改新的审计查询，不修改历史 migration。
4. 命令行不回显连接串，进程日志不开启参数或环境变量转储。
5. 输出目录位于 Git 之外，并由用户确认加密、保留和删除策略。

## 真实执行前的角色预检

`readonly-role-preflight.sql` 必须先于正式聚合脚本执行。它只输出布尔值和授权数量，不输出数据库角色名、连接信息或对象明细，并检查：

- 当前事务确实为只读。
- 当前角色及其可继承角色均不是 superuser，且没有 `BYPASSRLS`。
- 当前角色不是 `public` / `auth` / `storage` 目标 relation 的 owner。
- 当前角色对正式审计涉及的目标 relation 都具备 `SELECT`。
- 目标 schema 中没有 table 写权限、sequence `USAGE / UPDATE`、schema `CREATE` 或 database `CREATE` 权限。

只有唯一结果行的 `preflight_passed = t` 时才能继续执行 `readonly-audit.sql`；否则立即停止，不尝试 service role、角色切换或其他旁路。

连接仅允许使用本地进程环境中的标准 libpq 变量（`PGHOST`、`PGPORT`、`PGDATABASE`、`PGUSER`、`PGPASSWORD`、`PGSSLMODE`）。禁止把连接串或密码写入命令参数、脚本、报告、`.env` 或仓库文件。执行时使用 `psql -X --file <脚本>`，并将输出重定向到 Git 工作区之外的私有目录。

当前开发机尚未检测到 `psql`，也没有检测到上述审计环境变量；Storage 元数据的只读访问方式仍待用户确认。因此目前只能离线验证预检脚本，不能宣称已完成真实角色或源库审计。

## 异常级别

| 级别 | 含义 | Phase A 处理 |
| --- | --- | --- |
| `info` | 统计或需要人工确认的差异 | 记录，不阻塞继续盘点 |
| `warning` | 可能影响迁移映射或用时估算 | Phase C 前必须确认处理策略 |
| `critical` | owner、管理员、关键外键、唯一性或权限边界异常 | 阻止进入真实迁移演练 |

## 离线验证与真实审计分界

离线 fixture 只证明：类型、报告章节、Markdown 转义、异常呈现和敏感值拦截按预期工作。它不能证明真实源库的结构、数量、匿名账号、管理员清单、Storage 体量、导出速度或停写窗口。

真实审计完成前，报告中的容量、耗时和停写窗口必须保持“未采集”，不得根据开发库或主观经验填值。
