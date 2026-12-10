# RockRoll 下一步任务

更新时间：2026-12-10
历史任务归档：`docs/archive/2026-12-pre-reset/NEXT_TASKS.md`

> 本文是当前唯一有效执行路线图。一次聚焦完成一个 Step 或子切片，完成后直接更新本表。

## 总体路线

```text
Step 0 基线与文档收口（已完成）
  -> Step 1 云端部署骨架 + 数据正规化 + 极简认证
    -> Step 2 补齐自建 API 并彻底移除 Supabase
      -> Step 3 产品闭环、界面瘦身与真实体验验收
```

## 当前阶段任务清单

### Step 0｜基线收口与文档对齐
- [x] 归档历史超长日志至 `docs/archive/2026-12-pre-reset/`
- [x] 更新 `PROJECT_STATUS.md`、`NEXT_TASKS.md`、`SESSION_HANDOFF.md`、`DECISIONS.md`、`PERMISSIONS.md`、`AGENTS.md`
- [x] 输出当前工作区未提交文件分类清单，等待用户确认是否先建立干净 Git 基线提交

### Step 1｜云端部署骨架 + 数据正规化 + 极简认证（当前唯一下一步）
- [ ] **1.1 容器与部署编排**：新增多阶段 `Dockerfile`（Fastify 同源托管前端 `dist/` 与 `/api/*`）、`docker-compose.yml`（`postgres:17-alpine` + `rockroll` + `caddy`）、`Caddyfile` 与 `pg_dump` 备份说明，并在香港 ECS 验证拉起与导入 Supabase 备份。
- [ ] **1.2 正式列数据回填与检索索引**：编写幂等迁移，将 `cover_url`、`styles`、`artist_id`、`note` 从 `external_sources.raw_payload` 回填到 `albums` / `archive_items`，取消运行时 `LATERAL JOIN` JSONB 解析，补齐搜索与曲风索引。
- [ ] **1.3 极简认证与账号 CLI**：
  - 实现 `POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`（`HttpOnly; SameSite=Lax` Cookie Session + Node 内置 `crypto.scrypt` + 基础错误退避）。
  - 实现服务端 CLI：创建受邀用户、设置/重置密码、管理角色；不实现公开注册与 SMTP。
  - 验证：401 / 403 / 登录 / 跨刷新保持 / 登出失效测试通过。

### Step 2｜补齐自建业务 API，彻底移除 Supabase
- [ ] **2.1 唱片库与单事务导入 API**：
  - 公开只读：榜单列表、榜单详情分页/曲风筛选、专辑详情、艺人列表/详情、全库关键字搜索（专辑/艺人/乐评）。
  - 管理员写：专辑/艺人/榜单维护 + `POST /api/admin/import/anontraveler`（服务端直抓 JSON + 单事务幂等 upsert，失败全回滚）。
- [ ] **2.2 个人练琴与真实文件 API**：
  - `/api/songs`、`/api/practice`（owner 隔离，支持真实 `artist_id` / `album_id` 关联）。
  - `/api/files`（直接存储到容器挂载目录 + 数据库元信息，支持上传、下载、PDF/音频流式读取，owner 隔离）。
- [ ] **2.3 前端切源与清场**：
  - 全部前端 service 切到 `/api/*`。
  - 卸载 `@supabase/supabase-js`，删除 `src/lib/supabase.ts`、所有 `localStorage` Demo Mode 旁路、废弃的 `inbox` 页面与旧浏览器编排代码。
  - 验证：全仓零 `@supabase` / `VITE_SUPABASE_` 引用，前后端测试与构建全绿。

### Step 3｜产品闭环、界面瘦身与真实体验验收
- [ ] **3.1 信息架构整合**：合并 `#albums` 与 `#archive` 的重复展示，补齐 `#artists` 入口与全库搜索。
- [ ] **3.2 打通唱片库与练琴房**：专辑/艺人页一键加入练琴曲目；Songs / Practice 显示真实艺人名；Library 改为真实文件上传 + 浏览器 PDF 预览 / 音频播放 / GP 下载。
- [ ] **3.3 首页真实化 & Toolbox 隔离**：`Backstage` 接入真实聚合数据并删除 `backstage.mock.ts`；`toolbox` 移出主导航并改为 `React.lazy` 懒加载（前端主包 < 500 kB）。
- [ ] **3.4 端到端与两周真实使用验证**：桌面浏览器走通核心路径、API 列表/搜索响应 < 100 ms、开始两周真实 Dogfooding 验证。

## 下一轮最小读取清单

- `AGENTS.md`
- `docs/PROJECT_STATUS.md`
- `docs/NEXT_TASKS.md`
- `docs/DECISIONS.md`
- `docs/PERMISSIONS.md`
- `server/` 与当前 Step 对应前端目录
