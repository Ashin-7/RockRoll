# RockRoll 会话交接

更新于 2026-12-11

## Batch 7 完成项

- `GET /api/albums/collections` 返回 `sortOrder: number | null`，按 `sort_order asc nulls last, updated_at desc, id` 排列。
- `PUT /api/admin/collections/order` 仅站长可用。请求为 `{ orderedIds: string[] }`，最多 2000 个唯一 UUID。返回 `{ data: { orderedIds } }`，UUID 统一为小写。空数组清除公开榜单的自定义排序。
- 迁移将旧置顶移入 `sort_order`。排序操作保留 `updated_at`，Anontraveler 同步继续维护榜单内容。
- 7.2 站长从榜单页打开双栏工作台。在左栏用原生拖拽、序号或快捷按钮调整顺序，在榜单池按多个关键词搜索并加入、定位。保存使用现有的目录缓存刷新链路。
- Batch 7.1 和 7.2 改动位于 `main` 工作区，基线为 `457a9d9`。

## 7.2 修改文件

- `src/features/albums/` 中的 `AdminCollectionOrderModal.tsx`、`AdminCurationPanel.tsx`、`AdminCuration.css`、`AlbumListPage.{tsx,css}`。
- `src/features/albums/` 中的 `album.types.ts`、`albums.service.ts`、`admin-curation.service.ts`，以及共用 JSON 请求方法 `src/lib/api.ts`。
- 测试 `AdminCollectionOrderModal.test.tsx`、`albums.service.test.ts`、`admin-curation.service.test.ts`。
- 文档 `docs/{PROJECT_STATUS,NEXT_TASKS,SESSION_HANDOFF}.md`。

## 验证与未完成项

- Node `v20.20.2` 下 `npx tsc -b` 通过。标准 Vitest 被 `spawn EPERM` 阻断。进程内 `startVitest` 使用 `config: false`、`pool: 'threads'`、`maxWorkers: 2`，以 jsdom 和 `src/test/setup.ts` 运行 `src/features/albums`、`src/App.test.tsx`，7 个文件、54 项通过。
- 标准 Vite 构建同样遇到 `spawn EPERM`。进程内 `vite.build` 使用 `configFile: false`、React 插件和 `resolve.preserveSymlinks: true` 完成生产打包，`build.write: false` 保留现有产物。
- 本机 Chromium 启动遇到 `spawn EPERM`，升级执行审批请求未能发起。桌面与窄屏实机验收待完成。
- 7.1 的 `npm run server:build` 与 177 项进程内定向测试已通过。4 项集成用例待配置 `ROCKROLL_ALBUM_TEST_DATABASE_URL` 后验证。

## 下一轮提示词

```text
继续 RockRoll 项目开发。
请只读取：
- AGENTS.md
- docs/PROJECT_STATUS.md
- docs/NEXT_TASKS.md
- docs/SESSION_HANDOFF.md
- Batch 7 排序工作台及当前验收相关测试

继续 docs/NEXT_TASKS.md 中的 Batch 7 联合验收。
不要扫描整个仓库。
不要运行 npm install。
不要做架构重构。
完成后中文总结。
```
