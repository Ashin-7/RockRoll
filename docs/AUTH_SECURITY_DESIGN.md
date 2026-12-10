# RockRoll 自建认证安全契约

更新时间：2026-08-25

## 1. 本轮结论

本文件只定义自建登录、登出、Session 撤销与密码重置的安全契约，不代表已进入实现。

- 沿用现有不透明 Bearer Session，不改为 JWT，不复制 Supabase password hash。
- Session 与密码重置 Token 都使用 32 字节密码学随机值；数据库只保存 SHA-256 哈希，原始值只向合法客户端或邮件收件人展示一次。
- 密码哈希首选 Argon2id；登录、重置请求与重置确认必须有独立限流。
- 所有认证入口都不能修改 `users.role`；管理员身份不获得替他人登录、改密或撤销 Session 的额外能力。
- 本轮不创建用户、credentials、Session、reset token，不运行 migration，不安装依赖，不修改前端。

## 2. 既有基线

- `rockroll_auth.users / credentials / sessions / password_reset_tokens` 已由首个 migration 创建。
- Session Bearer Token 已只计算 SHA-256 后查询；无效、过期和已撤销 Session 统一返回脱敏 401。
- `rockroll_runtime` 当前只有 `rockroll_auth` usage 与 `users / sessions` SELECT，没有身份写入、credentials、password reset、migration ledger 或迁移快照权限。
- `rockroll_migrator` 是非 superuser、非 `BYPASSRLS` 的专用 owner，当前为 `NOLOGIN`。

## 3. API 契约

| 接口 | 调用者 | 成功 | 失败语义 |
| --- | --- | --- | --- |
| `POST /auth/login` | anon / 已登录用户 | `200`；只返回一次 Session Token、绝对过期时间、用户 UUID 与角色 | 邮箱不存在、无 credential、密码错误统一 `401 / INVALID_CREDENTIALS`；限流为 429 |
| `GET /auth/session` | authenticated | 保持现有 `200` 用户上下文 | 缺失、无效、过期、撤销统一 `401 / AUTHENTICATION_REQUIRED` |
| `POST /auth/logout` | authenticated | `204`；只撤销当前 Session | 已无有效 Session 时沿用统一 401，不暴露撤销原因 |
| `POST /auth/logout-all` | authenticated | `204`；撤销当前用户全部 Session，包括当前 Session | 只能作用于当前用户，不能接收其他 `user_id` |
| `POST /auth/password-reset/request` | anon / 已登录用户 | 无论账号是否存在都返回 `202` 相同响应 | 只在服务整体不可用时返回脱敏 503；限流为 429，不能暴露账号存在性 |
| `POST /auth/password-reset/confirm` | anon / 已登录用户 | `204`；更新 credential、消费 Token、撤销该用户全部 Session，但不自动登录 | 无效、过期、已使用 Token 统一 `400 / PASSWORD_RESET_INVALID`；限流为 429 |

请求约束：

- 邮箱只做 `trim + lower-case` 查找，不做 Gmail 点号、加号或域名特例；数据库仍保留原始展示邮箱。
- 密码不 trim、不 lower-case、不做隐式 Unicode 改写。初始规则为 15 至 128 个字符，并额外限制 UTF-8 字节数，允许空格和所有常见字符，不强制大小写或符号组合。
- Fastify route schema 在进入数据库和密码哈希前拒绝非字符串、缺失字段和超长 payload；错误响应不回显密码、Token、Authorization 或数据库细节。

## 4. 密码哈希与依赖选择

推荐新增并锁定：

- `@node-rs/argon2@2.1.0`：Argon2id，默认目标参数显式固定为 `m=19456 KiB, t=2, p=1`，输出 32 字节，随机 salt 至少 16 字节；数据库保存含算法、参数和 salt 的 PHC 字符串。
- 不使用当前 `argon2` 最新版：其当前官方说明只测试 Node.js 22 及以上，与项目 Node.js 20.20.2 不匹配。
- 备选是 Node.js 内置异步 `crypto.scrypt`，参数至少 `N=2^17, r=8, p=1`，并显式提高 `maxmem`。它不增加依赖，但单次内存成本更高，还需要自定义版本化存储格式和升级判断，因此不是首选。
- 不选 bcrypt：72 字节输入边界和迁移成本都弱于当前 Argon2id 方案。

实现前必须在 Windows 开发环境和目标部署环境分别验证原生二进制加载、异步 hash / verify、构建与冷启动；不能为了通过基准把参数降到上述安全下限以下。不存在账号或尚无 credential 时，也要验证一份启动时准备的固定 dummy hash，避免用明显不同的响应时间暴露账号状态。

## 5. Token 与 Session 生命周期

- Session Token：`randomBytes(32)` 后 base64url 编码；绝对有效期 30 天，空闲有效期 7 天。
- `last_seen_at` 最多每 15 分钟更新一次，避免每个请求都写库；空闲与绝对过期都由服务端判断。
- 登录成功总是创建新 Session，不复用客户端提供的 Token；登出撤销当前 Session，`logout-all` 和密码重置成功撤销该用户全部 Session。
- Password reset Token：同样使用 32 字节随机值，30 分钟过期、单次使用；每次签发前让同一用户此前未使用 Token 失效。
- 重置链接优先把原始 Token 放在 SPA URL fragment 中；前端提取后立即用 `history.replaceState` 清除，再通过 POST body 提交。禁止把 Token 写入日志、分析事件、数据库明文或 Git。
- 重置成功后不自动登录；用户必须用新密码走正常登录流程。

现有 Bearer 契约只覆盖后端。前端迁移前必须单独确认浏览器持有方式：不得把 Session Token 放入 `localStorage` 或 `sessionStorage`。若无法接受“仅内存、刷新后重新登录”，应在前端切换前另行评审 HttpOnly Cookie 与 CSRF 方案，不能在本轮静默混用两种认证载体。

## 6. 限流方案

推荐新增并锁定 `@fastify/rate-limit@11.2.0`，与既有 Fastify 5.12.1 匹配。11.2.0 已包含 IPv6 地址规范化修复；只在认证路由启用，不开启全局限流。

初始阈值：

| 入口 | IP 限制 | 账号限制 |
| --- | --- | --- |
| Login | 15 分钟 20 次 | 已存在账号 15 分钟内连续失败 5 次后暂停 15 分钟；成功后清零 |
| Reset request | 每小时 5 次 | 已存在账号每小时最多签发 3 次 |
| Reset confirm | 15 分钟 10 次 | Token 本身单次使用，不再建立可枚举的明文 Token 计数 |

- IP 桶使用 Fastify 官方插件的规范化 IP；`trustProxy` 保持 `false`，部署到反向代理后只能配置明确可信的代理地址，不能直接设为 `true`。
- 已存在账号的失败计数保存在新增认证表，以 `user_id` 为键并原子更新；不存在账号仍执行 dummy verify，只受 IP 限制，响应完全一致。
- 当前单进程 MVP 使用插件内存 IP store，不引入 Redis。若以后变成多实例，必须先换成共享 store，再宣称限流在集群内有效。
- 限流响应使用统一错误体与 `Retry-After`，不返回邮箱、账号 ID、失败计数或锁定判断细节。

## 7. 事务边界

### Login

1. 参数校验、邮箱规范化、IP 限流。
2. 只读查询用户与 credential；不存在时执行 dummy verify。
3. Argon2 verify 在数据库事务外执行，避免长时间持锁。
4. 失败时用单条原子 upsert 增加账号失败计数；成功时生成 Session Token。
5. 成功事务内清零失败计数并插入 Session；提交后才返回原始 Token。

### Logout / revoke

- 当前 Session 撤销按 Token 哈希更新，条件包含 `revoked_at is null`。
- 全部撤销只使用认证上下文中的当前 `user_id`，事务内更新该用户所有活动 Session；请求体不接受目标用户 ID。

### Reset request

1. 始终生成 dummy 随机值并走同一响应路径；只有已验证邮箱且账号存在时才进入真实签发。
2. 事务内锁定用户、让旧的未使用 Token 失效、插入新 Token 哈希并提交。
3. 提交后通过邮件适配器发送原始 Token；邮件失败不在客户端区分账号存在性，服务端只记录脱敏运维事件。下一次请求可重新签发。

### Reset confirm

1. 先按 Token 哈希做只读预检；在事务外计算新 Argon2id hash。
2. 事务内 `SELECT ... FOR UPDATE` 再次确认 Token 未使用、未过期。
3. 同一事务内 upsert credential、写入 `used_at`、撤销该用户全部 Session；任一步失败全部回滚。

## 8. 权限矩阵

| 能力 | anon | user | admin |
| --- | --- | --- | --- |
| 发起登录 / 重置请求 / 提交重置 | 允许 | 允许 | 允许 |
| 读取当前 Session | 401 | 仅自己 | 仅自己 |
| 撤销当前 / 自己全部 Session | 401 | 允许 | 允许 |
| 读取或修改他人 credential / Session | 不允许 | 不允许 | 不允许 |
| 修改 `users.role`、管理员名单 | 不允许 | 不允许 | 不因认证接口获得权限 |
| 返回权限失败 | 统一脱敏 401 / 403 | 同左 | 同左 |

下一条 migration 只能授予认证写流程实际需要的列级权限：

- 保留 `users / sessions` 必要 SELECT；credentials 只允许登录查询与 reset upsert 所需列。
- sessions 只允许插入新 Session、更新 `last_seen_at / revoked_at`；reset tokens 只允许签发、读取和更新 `used_at`。
- 账号失败计数表只允许认证服务所需 SELECT / INSERT / UPDATE / DELETE。
- 不授予 `users.role / email / email_verified_at` UPDATE，不授予 migration ledger、schema CREATE、序列、任意函数或 `rockroll_migration` 连接权限。
- migration 仍只通过临时启用的 `rockroll_migrator` 执行，完成并验收后恢复 `NOLOGIN`。

## 9. 邮件依赖与实现拆分

密码重置不能在没有真实侧信道时宣称完成。本轮不选定或安装 SMTP 依赖：

- 优先定义最小 `PasswordResetMailer` 接口并用测试 fake 覆盖业务契约。
- 用户确认 SMTP 后，优先评估 `nodemailer`；相比供应商 SDK，它支持标准 SMTP、供应商锁定较低，但仍需要维护 SMTP 凭据、TLS、退信与投递可观测性。
- SMTP 凭据只能通过环境变量或密钥管理提供；不在日志、响应、测试 fixture 或文档中保存真实值。
- 在邮件适配器和真实投递验收完成前，reset request 只能算后端候选实现，不能算可用的密码重置闭环。

## 10. 实现门槛与定向测试

实现前需要用户明确确认：

1. 接受新增 `@node-rs/argon2` 与 `@fastify/rate-limit` 两个运行依赖。
2. 接受当前 Bearer 后端契约，并将浏览器持有方式留到前端迁移前单独决策。
3. 提供或选定 SMTP 方式后再完成 reset request 真实投递。

最小测试必须覆盖：

- 登录成功、统一无效凭据、无 credential dummy verify、限流、Token 只返回一次且数据库只收哈希。
- Session 绝对过期、空闲过期、当前撤销、全部撤销及并发撤销。
- reset request 不枚举账号；Token 过期、单次使用、并发双提交只有一个成功；成功改密并撤销全部 Session。
- user / admin 只能管理自己的认证状态；所有认证路径都不能修改角色。
- 数据库 migration 的列级 grant / revoke、重复执行校验和、真实运行角色拒绝禁止项。
- 错误响应和日志不包含邮箱、密码、Token、Authorization、密码哈希或连接信息。

## 11. 参考基线

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [Fastify rate-limit 官方仓库](https://github.com/fastify/fastify-rate-limit)
- [Fastify Request 安全说明](https://fastify.dev/docs/latest/Reference/Request/)
- [Node.js crypto.scrypt 文档](https://nodejs.org/download/release/v20.13.0/docs/api/crypto.html)

