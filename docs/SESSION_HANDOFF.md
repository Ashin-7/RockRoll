# RockRoll 会话交接

更新于 2026-12-11

## Batch 8 完成项

- `GET /api/albums/:id/cover` 仅查询公开专辑的 `cover_url`。磁盘缓存位于 `ROCKROLL_FILES_DIR/covers/<hash前2位>/`，以 URL 的 SHA-256 为键。同进程并发请求合并，成功后以临时文件和重命名落盘。
- 回源只使用 HTTP(S)，固定连接到校验过的公网 DNS 地址，逐跳复验且最多重定向 3 次。响应限指定图片类型、5 MiB 和 12 秒，失败返回 `502` 和 `Cache-Control: no-store`。
- 榜单、专辑详情和艺人详情共用同源封面逻辑，URL 版本随原地址变化。加载显示骨架，成功淡入，失败显示黑胶。编辑表单继续使用原 URL。同一个原 URL 的图片内容若被替换，需要更新 URL 才会生成新的缓存版本。
- 预热 CLI 按公开专辑的唯一非空 URL 处理，跳过已有缓存。`--limit` 按唯一 URL 计数，并发默认 4，每个工作任务的回源间隔默认 100 ms。输出 `hit`、`cached`、`failed`，存在失败时退出码为 `1`。
- `main` 与本地 `origin/main` 跟踪引用均为 `4dbe12d`，Batch 8 改动位于工作区。

## 修改文件

- 后端 `server/src/{app,cover-cache,public-albums,public-catalog-routes,warm-covers-cli}.ts`。
- 后端测试 `server/test/{cover-cache,anontraveler-sync,app,auth}.test.ts`、`server/test/private-api-test-helpers.ts`。
- 前端 `src/components/ui/{AlbumCover.tsx,ui.test.tsx}`、`src/styles/global.css`、`src/features/albums/{AlbumCards.tsx,AlbumDetailPage.tsx,AlbumDetailPage.test.tsx,AlbumListPage.test.tsx}`、`src/features/artists/ArtistDetailPage.test.tsx`。
- 文档 `docs/{PROJECT_STATUS,NEXT_TASKS,SESSION_HANDOFF}.md`。

## 验证与未完成项

- Node `v20.20.2` 下 `npm run server:build`、`npx tsc -b` 均通过。标准 Vitest 遇 `spawn EPERM`，用进程内 `startVitest` 配置 `config: false`、`pool: 'threads'`、`maxWorkers: 2`、`resolve.preserveSymlinks: true` 运行 22 个定向文件，共 182 项通过。
- 进程内 Vite 生产打包通过，检查了产物内的骨架、淡入和减少动态效果规则。Chromium 启动遇到 `spawn EPERM`，沙箱外执行的审批请求未能发起。
- 预热 CLI 的 `--help` 和非法参数退出码已验证。ECS 实际回源、计时、卷用量和预热待验。发布后可用 `docker compose exec app node server/dist/warm-covers-cli.js --limit 50 --concurrency 4 --delay-ms 100` 小批验证。
- Batch 7 联合验收仍在 `docs/NEXT_TASKS.md`，含浏览器流程和带专用数据库的 PostgreSQL 用例。

## 下一轮提示词

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- docs/NEXT_TASKS.md 中列出的 Batch 8 封面缓存文件

继续 docs/NEXT_TASKS.md 中的 Batch 8 联合验收。先验证少量封面的 MISS、HIT、304、磁盘用量及浏览器骨架。
不要扫描整个仓库。
不要运行 npm install。
不要做架构重构。
完成后中文总结。
```
