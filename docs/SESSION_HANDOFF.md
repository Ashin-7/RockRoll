# RockRoll 会话交接

更新时间：2026-12-10
历史交接归档：`docs/archive/2026-12-pre-reset/SESSION_HANDOFF.md`

> 本文仅保留最新一轮交接快照；每次更新直接覆盖，不再无限追加。

## 本轮完成（Step 0）

- 完成全仓第一性原理审计并锁定新架构与产品方向：
  - 产品主轴：**私人唱片志 / 音乐榜单库**（公开只读 + 站长策展）+ 联动式**个人练琴工作台**（含真实文件上传/预览/播放）。
  - 认证与部署：**香港 ECS（2C2G + 40G + 2G Swap + Docker 26 / Compose v2.27）+ 前后端同源单服务 Fastify + PostgreSQL 17 + Caddy**；采用 `HttpOnly` Cookie Session + `crypto.scrypt` + CLI 建号改密，不做公开注册和 SMTP。
  - 后端权限：Fastify 独占 PostgreSQL，使用应用层鉴权中间件 + 显式参数化 SQL，不再复制 Supabase 式全表 RLS 与列级 grant 仪式。
  - `toolbox`：冻结现状，后续移出主导航并改为 `React.lazy` 懒加载。
- 已完成 707 KB 历史状态/任务/交接文档归档（`docs/archive/2026-12-pre-reset/`），重写精简版三文档，并同步 `DECISIONS.md`、`PERMISSIONS.md` 与 `AGENTS.md`。
- 已盘点当前工作区全部 92 个未提交路径并输出分组提交清单（未执行任何 Git 写操作）。
- 外部环境准备已完成：香港 ECS 初始化就绪，Supabase `PG 17.6.1.155` 数据库备份已由用户下载到本机 `Downloads`。

## 下一步推荐任务

1. 如用户同意，先按分组清单完成当前工作区基线提交（排除 `.tmp/` 与 `output/playwright/`）。
2. 执行 `docs/NEXT_TASKS.md` 的 **Step 1**：
   - 搭建生产单服务容器编排（`Dockerfile` + `docker-compose.yml` + `Caddyfile`），并在香港 ECS 导入备份数据库；
   - 执行正式列数据回填（`cover_url / styles / artist_id / note`）；
   - 实现极简 `HttpOnly` Cookie + `crypto.scrypt` 认证与账号管理 CLI。

## 下一轮推荐提示词

```text
继续 RockRoll 项目重构。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/DECISIONS.md
- docs/PERMISSIONS.md
- server/

按 docs/NEXT_TASKS.md 执行 Step 1（先从 1.1 容器部署编排或 1.2/1.3 开始，逐项推进）。
不要扫描整个仓库，不引入 ORM / 队列 / 公开注册 / SMTP，不修改未授权的 Git 状态。
完成后中文总结。
```
