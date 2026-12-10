# RockRoll 架构决策记录

更新时间：2026-12-10

## 1. 使用 Supabase 作为 MVP 后端

决策：当前 MVP 使用 Supabase 承载 Auth、Postgres、RLS 与基础数据访问。

原因：

- 能快速建立私有云优先的数据闭环。
- Auth 与 RLS 能较早验证多用户数据隔离。
- 对当前 React + TypeScript + Vite MVP 足够简单，不需要自建后端服务。

影响：

- 数据库变更必须通过新增 migration 完成。
- 业务写入需要始终考虑 `user_id`、RLS 与当前 session。
- 本地 Demo Mode 只作为未配置 Supabase 时的演示路径。

## 2. 使用 Feature First Architecture

决策：业务代码优先放在 `src/features/<feature>` 内，公共能力确认稳定后再进入 `src/lib`。

原因：

- MVP 阶段 feature 边界比提前抽象更重要。
- Songs、Practice、Auth 等模块可以独立演进，减少跨模块耦合。
- 便于后续按优先级补齐 CRUD 与测试。

影响：

- 不跨 feature 引用内部实现。
- 不为少量重复提前抽象。
- 公共 service、hook、类型需要确认复用价值后再移动。

## 3. Practice First

决策：当前 MVP 优先补齐 Practice 与 Song 相关能力。

原因：

- RockRoll 的核心价值是围绕歌曲的练习记录与长期成长档案。
- Practice CRUD、History、Statistics 是后续成长分析和档案管理的基础。
- 先补齐核心闭环，能避免过早开发 Dashboard、AI、播放器等非必要能力。

影响：

- P0 优先处理 Practice Edit/Delete 与 Song Edit/Delete。
- 高级统计、标签、目标时长、完成度按依赖顺序推进。
- UI 美化和复杂交互延后。

## 4. 暂不引入 Zustand / Redux / TanStack 等大型依赖

决策：当前阶段继续使用 React 内建状态与 feature service。

原因：

- 现有状态规模仍可由组件 state、props 与 service 支撑。
- 新状态库会增加学习、维护和架构约束成本。
- MVP 当前瓶颈是 CRUD 完整性和 schema 稳定性，不是全局状态能力。

影响：

- 页面级状态保持局部管理。
- 跨页面共享先通过 Auth service、Supabase 与路由参数解决。
- 只有当真实重复和复杂状态流出现后，再评估是否引入新方案。

## 5. 暂不引入 Tauri

决策：当前阶段不开发桌面端，不引入 Tauri。

原因：

- Web MVP 尚未稳定。
- 桌面端会增加构建、发布、文件权限和平台兼容成本。
- 当前优先级是 Practice、Song、Artist、Album 等核心数据能力。

影响：

- 文件管理先以 Supabase schema 和 Web 能力为边界。
- 桌面端规划保留到 Web MVP 稳定之后。

## 6. Demo Mode 仅用于本地演示

决策：缺少 Supabase 环境变量时，允许使用 localStorage 作为本地 Demo Mode。

原因：

- 便于未配置 Supabase 时验证 UI 与最小业务流程。
- 降低早期开发和展示门槛。

影响：

- Demo Mode 不提供真实同步、权限或长期数据保证。
- 不应围绕 Demo Mode 设计复杂离线能力。
- Supabase 路径仍是正式能力的判断标准。

## 7. 引入自研 RockRoll API，基础设施暂时沿用 Supabase

决策：新增 Node.js + TypeScript + Fastify 服务端。前端业务调用将按切片逐步迁移到 RockRoll API；第一阶段继续使用 Supabase PostgreSQL、Auth、Storage 和 RLS。

原因：

- Archive / Import 包含外部抓取、批量处理、幂等、任务状态和管理员权限，不适合长期由浏览器直接编排。
- 服务端可以统一鉴权、权限、业务错误和审计上下文，同时保留已经验证的数据库与认证基础设施。
- 分阶段迁移可避免一次性重写 Auth、Storage、全部 CRUD 和历史数据访问。

影响：

- 新增独立 `server/` 构建与运行入口，前端现有调用暂时保持兼容。
- Archive / Import 作为首个迁移切片；写入仍需 API admin guard 与 Supabase RLS 双重约束。
- 禁止使用 service role key 绕过 RLS；不自行实现密码、Token 签发或文件存储。
- 是否最终替换 Supabase 基础设施，待 API 主线稳定并获得真实运行数据后再决策。

状态：该过渡方案已被决策 8 取代。已完成的 Fastify Phase 0 骨架继续保留；不再继续实现 Supabase JWT 作为长期认证方案。

## 8. 最终移除 Supabase 运行时依赖

决策：RockRoll 的目标架构改为自研 API、自建 PostgreSQL、自建用户 / Session，以及自建或 S3 兼容对象存储。Supabase 仅在迁移期作为只读迁移源和回滚源，最终从运行环境移除。

原因：

- Private Cloud First 需要数据、身份、文件与业务处理均可在自主管理环境运行。
- 继续围绕 Supabase JWT、Data API 和 Storage URL 开发，会增加后续二次迁移成本。
- 当前 Fastify Phase 0 尚未绑定 Supabase，适合现在调整主线。

影响：

- Backend Phase 1 改为只读数据迁移审计，不再优先实现 Supabase JWT。
- 用户 UUID 和业务 owner 关系必须原样保留；密码默认通过安全重置建立，不直接复制 Supabase Auth 内部实现。
- 数据库、身份和 Storage 必须至少完成两次可重复演练、完整校验和回滚验证后才允许切换。
- 迁移期间禁止双端同时写入；Supabase 的删除或停用必须在观察期结束后另行获得用户明确确认。

## 9. Media 采用 owner 私有、多关联与显式 public scope

决策：当前 `media_assets / media_links` 作为用户私有附件，authenticated owner 可维护自己的数据，admin 不自动跨 owner 读取私有文件。一个 Asset 可有零到多 Links；未来 Public Media 必须用明确 scope/visibility 与 Storage policy 建模，并由 admin 发布，不能从关联 public Artist / Album 推导文件公开。

原因：

- 现有表含 `user_id`、Storage path、notes，并可关联私有 Song / Practice，语义更接近个人练习附件而非公共资料库。
- 当前 DTO、查询和列表已支持 `links[]`，数据库也允许多行；把模型收缩为单关联会破坏已存在的表达能力。
- 公共目标与私有附件属于不同安全边界。目标可公开读取，不代表附件路径、备注或文件对象可公开。
- 浏览器端“更新 Asset → 删除全部 Links → 插入一条”的多步写入无法提供事务和可靠回滚，继续沿用会造成静默丢失和半提交。

影响：

- `docs/PERMISSIONS.md` 将私有 Media 记录为普通用户 owner CRUD 的窄范围例外；公共 Media 写入仍是 admin-only。
- Asset 元数据更新不得隐式改变 Links；新增、更新、删除关联必须显式，完整 diff 由数据库事务执行。
- owner 私有附件可关联自己的 Song / Practice，以及明确 public 或自己拥有的 legacy/private Artist / Album；附件可见性不随目标提升。
- R0-03 必须补三层权限、零到多关联、唯一性/幂等和失败回滚测试；不能提供真实事务时先冻结不安全写入口。
- Storage 对象授权与 public scope 属于后续独立设计，不能由当前数据库行 policy 代替。

## 10. 2026-12-10 第一性原理架构收口：单服务自建部署、应用层鉴权与产品聚焦

决策：基于真实数据规模（2 个用户、15,016 条公开音乐档案、2 首曲目、1 条练琴、0 个文件）与无本机常驻运维诉求，对产品主轴、后端复杂度与部署方式做整体收口：

1. **产品主轴**：以**私人唱片志 / 音乐榜单库**（公开只读 + 站长策展）为主轴，打通**个人练琴工作台**（曲目、练琴记录与真实文件上传/预览/播放）。本决策更新决策 3 的旧“Practice First”单线假设。
2. **用户与认证边界**：系统为“公开只读展示 + 站长及极少数受邀账号登录写入”，**不实现公开自助注册、邮箱验证与 SMTP 密码重置**。认证采用 `HttpOnly; SameSite=Lax` Cookie Session 与 Node 内置 `crypto.scrypt`（零新增原生依赖），账号创建与改密由服务端 CLI 完成。
3. **后端与数据库权限**：采用 **Fastify 独占自建 PostgreSQL 17** 的单后端模式；权限由**服务端鉴权中间件（`anon` / `user` / `admin`）+ 显式参数化 SQL 作用域**保证，停止为每张业务表复制 Supabase 式全表 RLS、列级 grant、`security_barrier` view 与 `migrator` 开关仪式。
4. **部署与存储形态**：生产构建由 Fastify 同源托管前端静态资源（`dist/`）与 `/api/*`，通过 Docker Compose（`Caddy + RockRoll + PostgreSQL 17`）部署到中国香港 ECS，练琴文件直接落宿主机挂载卷并按 owner 鉴权流式访问。
5. **导入与数据正规化**：一次性将封面、曲风、作者、评语回填到 `albums` / `archive_items` 正式列；Anontraveler 导入改为服务端管理员单接口单事务幂等 upsert，退役旧浏览器 `inbox` 流程、四张 `import_*` 中间表以及全站 `localStorage` Demo Mode（取代决策 6）。
6. **`toolbox` 隔离**：PDF 六线谱转 MusicXML 工具箱冻结现状，移出顶栏主导航，保留 `#toolbox` 深链并改为 `React.lazy` 懒加载，不再投入主线开发。

原因：

- 实测 `CUT-03` 证明将逻辑迁至自建 Fastify + SQL 后，前端代码从 735 行降至 58 行，性能与可维护性大幅提升。
- 面向 2 个用户和单一自研后端继续套用多租户公开注册、SMTP 与全表 PostgREST RLS，会产生极高架构税且长期拖慢可用产品交付。
- 前后端同源单服务部署消除 CORS 与跨站 Cookie 复杂度，且随时可整体迁移至任意 VPS 或 NAS。

影响：

- 所有后续工作统一按 `docs/NEXT_TASKS.md` 的 `Step 0 → Step 3` 推进，取代旧 9-Cutover 与 `R0–R5` 路线。
- `docs/AUTH_SECURITY_DESIGN.md` 中关于公开注册、Argon2/rate-limit 新依赖、SMTP 与 Bearer 载体的设计暂缓，仅在未来开放互联网公开注册时重新评估。
- 仍严格禁止在客户端或仓库暴露凭据、连接串或私有文件；权限边界仍由服务端强制校验，绝不依赖前端隐藏按钮。

## 11. 2026-12-10 UI 视觉与信息架构拍板：纸质唱片志默认 + 深炭黑胶切换

决策：前端视觉与布局统一收口为一套语义化 CSS Token 体系，**默认采用「纸质独立唱片志（浅色）」主题，并在顶栏提供一键切换至「深炭黑胶听音室（深色）」主题**；彻底移除割裂的旧暗黑令牌覆盖与荧光黄/电蓝粗野主义大 Hero 装饰。

核心规范：

1. **双主题色彩体系（`<html data-theme="light|dark">`）**：
   - 浅色默认（纸质独立唱片志）：暖米白纸底 `#F6F3EC`、墨黑主文 `#171614`、暖灰辅文 `#6B665E`、1px 细实线 `#DDD7CA`、砖红克制点缀 `#B8382B`（仅用于激活态、排名微标与筛选高亮）。
   - 深色切换（深炭黑胶听音室）：深炭底 `#111112`、哑光面板 `#1A1A1D`、细边框 `#2A2A2F`、暖白主文 `#F2EFE9`、琥珀铜点缀 `#D99B4E`。
   - 所有排名与年份统一使用等宽数字（`font-variant-numeric: tabular-nums`），让彩色专辑封面成为页面视觉主角。
2. **顶栏与导航收口**：
   - 紧凑 52px 顶栏：左侧 `RockRoll` + `榜单`、`艺人`、（登录后显示）`练琴房`；右侧常驻全局搜索框（`⌘K`）+ 浅/深切换按钮 + 账号入口。
   - 合并冗余的 `#archive` 与 `#albums`；将「曲目 / 练习 / 资料库」收拢为「练琴房」内部子 Tab；「工具箱」移出主导航仅保留 `#toolbox` 懒加载深链。
3. **面向 505 榜单 / 15,862 专辑的核心页面布局**：
   - **榜单页**：左侧 240px 可筛选 505 榜单目录边栏（取代扁平下拉框）+ 右侧紧凑标题栏/曲风筛选 + **「封面网格 / 乐评清单」**双视图切换。
   - **专辑详情页**：上半区紧凑封面 + 元信息 + `+ 加入练琴曲目` 主操作；下半区双栏（左 65% 聚合该专辑入选过的全部榜单排名与乐评，右 35% 展示关联的练琴曲目、进度与曲谱/音频文件）。
4. **语言聚焦**：面向私人中文唱片志主轴，优先将中文体验打磨到位，不再为半成品双语切换增加维护负担。
