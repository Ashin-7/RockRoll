# RockRoll 自研服务端计划

## 目标

前端逐步停止直接承担业务写入与导入编排，由 RockRoll API 统一处理鉴权、权限、业务规则、长任务与错误响应。最终目标是移除 Supabase 运行时依赖；迁移期间只把现有 Supabase 作为只读迁移源和回滚源。

```text
React Web
  -> RockRoll API（Node.js + TypeScript + Fastify）
    -> 自建 PostgreSQL
    -> 自建用户 / Session
    -> 自建或 S3 兼容对象存储
```

## 当前目录

```text
server/
  src/
    app.ts       Fastify 实例、公共路由和错误边界
    config.ts    服务端环境配置
    index.ts     独立进程入口
  test/          Node 环境定向测试
  tsconfig.json  独立服务端构建配置
```

服务端保持独立构建，暂不改造前端 `src/` 目录或创建 monorepo workspace。业务路由出现后再按现有 feature 边界拆分，不预建通用框架层。

## API 基线

- 成功响应：`{ "data": ... }`
- 失败响应：`{ "error": { "code", "message", "requestId" } }`
- 健康检查：`GET /health`
- 默认监听：`127.0.0.1:8787`
- 服务端不得读取或暴露 `VITE_*` 客户端变量。
- 不使用 Supabase service role key，不把迁移权限带入应用运行环境。

## 权限矩阵

| 能力 | anon | authenticated user | admin |
| --- | --- | --- | --- |
| 健康检查 | 允许 | 允许 | 允许 |
| public Archive / Album 查询 | 后续允许 | 后续允许 | 后续允许 |
| Import 预览 | 401 | 403 | 允许 |
| 保存候选 / Review plan | 401 | 403 | 允许 |
| Commit / Match / Backfill / Batch | 401 | 403 | 允许 |

管理员身份由自建 Session 对应用户和受控的 `profiles.role = 'admin'` 管理流程决定。API guard 与数据库 owner / admin 约束必须同时通过；浏览器隐藏入口仅用于体验，不作为安全边界。

## 分阶段迁移

1. Phase 0：健康检查、配置、统一错误响应、测试与独立构建。
2. Phase 1：完成只读数据迁移审计，确定用户、业务表、Storage 和停写窗口；详见 `docs/DATA_MIGRATION_PLAN.md`。
3. Phase 2：建立自建 PostgreSQL 与用户 / Session，解析 `anon / user / admin` 并实现 401 / 403 契约。
4. Phase 3：完成数据库、身份和 Storage 迁移演练。
5. Phase 4：将 Archive URL Import 的 preview、Review plan、commit、幂等和任务状态迁入 API。
6. Phase 5：按风险逐步迁移其他业务调用，完成最终切换后再退役 Supabase。

## 非目标

- Phase 0 不直接搬迁真实数据；后续严格按 `docs/DATA_MIGRATION_PLAN.md` 演练和切换。
- 不自研密码学算法；认证使用成熟实现，密码迁移默认采用重置流程。
- 不引入 ORM、队列、Redis、微服务、Docker 编排或 service role key。
- 不改现有前端业务调用，直到对应服务端切片具备测试、权限保护和经过演练的数据迁移路径。
