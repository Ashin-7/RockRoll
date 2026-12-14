import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { dataResponse, errorResponse } from '../../test/apiResponses';
import type { AuthSession } from '../auth/auth.service';
import { AlbumListPage } from './AlbumListPage';
import type { AlbumCollectionOption } from './album.types';

const admin: AuthSession = { id: 'admin', email: '', displayName: null, role: 'admin' };
const directoryPath = '/api/albums/collections';
const orderPath = '/api/admin/collections/order';

function collection(id: string, title: string, sortOrder: number | null, source = 'manual'): AlbumCollectionOption {
  return { id, title, sortOrder, source, sourceUrl: '', description: '', albumCount: 12 };
}

const first = collection('first', '融合爵士', 1);
const second = collection('second', '英国摇滚', 2, 'anontraveler');
const third = collection('third', '蓝调唱片', 3);
const jazz = collection('jazz', 'Jazz 1970 夜场', null, 'anontraveler');
const live = collection('live', 'Jazz 1980 现场', null);
const catalog = [second, jazz, third, first, live];

function mockCatalog(initial = catalog, save = async (_ids: string[]) => dataResponse(null)) {
  let directory = initial;
  const requests = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === orderPath) {
      const { orderedIds } = JSON.parse(init?.body as string) as { orderedIds: string[] };
      const response = await save(orderedIds);
      if (response.ok) {
        const positions = new Map(orderedIds.map((id, index) => [id, index + 1]));
        directory = directory.map(item => ({ ...item, sortOrder: positions.get(item.id) ?? null }))
          .sort((a, b) => (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity));
        return dataResponse({ orderedIds });
      }
      return response;
    }
    const resource = path.split('?')[0];
    if (resource === '/api/albums/bootstrap') {
      const first = directory[0];
      return dataResponse({
        collections: directory,
        defaultCollection: first ? { ...first, albums: [], availableStyles: [], totalAlbumCount: first.albumCount } : null,
      });
    }
    if (resource === directoryPath) return dataResponse(directory);
    if (resource.startsWith(directoryPath + '/')) {
      const item = directory.find(({ id }) => resource === directoryPath + '/' + id);
      return dataResponse({ ...item, albums: [], availableStyles: [], totalAlbumCount: item?.albumCount });
    }
    return dataResponse({ state: 'idle' });
  });
  vi.stubGlobal('fetch', requests);
  return requests;
}

async function openOrder() {
  const user = userEvent.setup();
  render(<AlbumListPage collectionId={null} session={admin} />);
  const opener = screen.getByRole('button', { name: '排序榜单' });
  await waitFor(() => expect(opener).toHaveAttribute('aria-disabled', 'false'));
  await user.click(opener);
  const dialog = within(await screen.findByRole('dialog', { name: '排序榜单' }));
  const queue = within(dialog.getByRole('region', { name: '自定义置顶队列' }));
  const pool = within(dialog.getByRole('region', { name: '全部榜单池' }));
  return { user, opener, dialog, queue, pool };
}

function queuedTitles(queue: ReturnType<typeof within>) {
  return queue.queryAllByRole('listitem').map((row: HTMLElement) => row.querySelector('strong')?.textContent);
}

it.each([{ ...admin, role: 'user' } as const, null])('hides the ordering entry from non-admins (%j)', async session => {
  mockCatalog();
  render(<AlbumListPage collectionId={null} session={session} />);
  expect(await screen.findByRole('link', { name: /融合爵士/ })).toHaveAccessibleDescription('置顶第 1 位');
  expect(screen.queryByRole('button', { name: '排序榜单' })).toBeNull();
});

it('opens for the admin, orders the initial queue and marks the default home collection', async () => {
  mockCatalog();
  const { user, opener, dialog, queue } = await openOrder();
  expect(queuedTitles(queue)).toEqual([first.title, second.title, third.title]);
  expect(within(queue.getAllByRole('listitem')[0]).getByText('首页默认')).toBeInTheDocument();
  expect(queue.getByRole('textbox', { name: `位次 ${second.title}` })).toHaveValue('2');
  expect(queue.getByRole('button', { name: `上移 ${first.title}` })).toBeDisabled();
  expect(queue.getByRole('button', { name: `下移 ${third.title}` })).toBeDisabled();
  expect(dialog.getByRole('button', { name: '恢复原顺序' })).toBeDisabled();
  expect(dialog.getByRole('button', { name: '保存排序' })).toBeDisabled();
  await user.click(dialog.getByRole('button', { name: '取消' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(opener).toHaveFocus();
});

it('filters a 505-title pool, pins at the top or tail and locates pinned rows', async () => {
  mockCatalog([...catalog, ...Array.from({ length: 500 }, (_, i) => collection(`extra-${i}`, `其他榜单 ${i}`, null))]);
  const { user, queue, pool } = await openOrder();
  const search = pool.getByRole('searchbox', { name: '搜索榜单标题' });
  expect(pool.getByText('505 / 505')).toBeInTheDocument();
  fireEvent.change(search, { target: { value: '  夜场   JAZZ ' } });
  expect(pool.getAllByRole('listitem')).toHaveLength(1);
  await user.click(pool.getByRole('button', { name: `置顶到 #1 ${jazz.title}` }));
  expect(queuedTitles(queue)).toEqual([jazz.title, first.title, second.title, third.title]);
  expect(pool.getByText('#1 已置顶')).toBeInTheDocument();
  await user.click(pool.getByRole('button', { name: `定位 ${jazz.title}` }));
  expect(queue.getByRole('textbox', { name: `位次 ${jazz.title}` })).toHaveFocus();
  await user.click(pool.getByRole('button', { name: '未置顶' }));
  expect(pool.queryByText(jazz.title)).toBeNull();
  expect(pool.getByText('没有符合条件的榜单。')).toBeInTheDocument();

  fireEvent.change(search, { target: { value: 'Jazz' } });
  await user.click(pool.getByRole('button', { name: '仅自建' }));
  expect(pool.queryByText(jazz.title)).toBeNull();
  await user.click(pool.getByRole('button', { name: `加入末尾 ${live.title}` }));
  expect(queuedTitles(queue)).toEqual([jazz.title, first.title, second.title, third.title, live.title]);
  expect(pool.getByText('#5 已置顶')).toBeInTheDocument();
});

it('moves, removes and jumps to a clamped rank from the keyboard', async () => {
  mockCatalog();
  const { user, queue } = await openOrder();
  await user.click(queue.getByRole('button', { name: `上移 ${third.title}` }));
  expect(queuedTitles(queue)).toEqual([first.title, third.title, second.title]);
  await user.click(queue.getByRole('button', { name: `下移 ${first.title}` }));
  expect(queuedTitles(queue)).toEqual([third.title, first.title, second.title]);
  await user.click(queue.getByRole('button', { name: `置顶 ${second.title}` }));
  expect(queuedTitles(queue)).toEqual([second.title, third.title, first.title]);
  const position = queue.getByRole('textbox', { name: `位次 ${first.title}` });
  await user.clear(position);
  await user.type(position, '2{Enter}');
  expect(queuedTitles(queue)).toEqual([second.title, first.title, third.title]);
  await user.clear(position);
  await user.type(position, '999');
  await user.tab();
  expect(queuedTitles(queue)).toEqual([second.title, third.title, first.title]);
  expect(position).toHaveValue('3');
  await user.clear(position);
  await user.type(position, '0{Enter}');
  expect(queuedTitles(queue)).toEqual([first.title, second.title, third.title]);
  await user.click(queue.getByRole('button', { name: `移出 ${second.title}` }));
  expect(queuedTitles(queue)).toEqual([first.title, third.title]);
});

it('shows the drop edge and moves queue rows before or after the target', async () => {
  mockCatalog();
  const { queue } = await openOrder();
  const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };

  function drag(from: number, to: number, clientY: number, edge: 'before' | 'after') {
    const rows = queue.getAllByRole('listitem');
    const rect = vi.spyOn(rows[to], 'getBoundingClientRect').mockReturnValue({ top: 0, height: 20 } as DOMRect);
    fireEvent.dragStart(rows[from].querySelector('[draggable="true"]')!, { dataTransfer });
    expect(rows[from]).toHaveAttribute('data-dragging', 'true');
    const over = createEvent.dragOver(rows[to], { dataTransfer });
    Object.defineProperty(over, 'clientY', { value: clientY });
    fireEvent(rows[to], over);
    expect(rows[to]).toHaveAttribute('data-drop-edge', edge);
    const drop = createEvent.drop(rows[to], { dataTransfer });
    Object.defineProperty(drop, 'clientY', { value: clientY });
    fireEvent(rows[to], drop);
    expect(rows[from]).not.toHaveAttribute('data-dragging');
    expect(rows[to]).not.toHaveAttribute('data-drop-edge');
    rect.mockRestore();
  }

  drag(2, 0, 3, 'before');
  expect(queuedTitles(queue)).toEqual([third.title, first.title, second.title]);
  drag(0, 2, 18, 'after');
  expect(queuedTitles(queue)).toEqual([first.title, second.title, third.title]);
});

it('clears and restores the original order, then saves an empty queue', async () => {
  const fetch = mockCatalog();
  const { user, dialog, queue } = await openOrder();
  const clear = dialog.getByRole('button', { name: '清空全部置顶' });
  const restore = dialog.getByRole('button', { name: '恢复原顺序' });
  await user.click(clear);
  expect(queue.getByText(/当前无自定义置顶/)).toBeInTheDocument();
  expect(dialog.getByRole('status')).toHaveTextContent('共 0 个置顶 · 有未保存改动');
  expect(clear).toBeDisabled();
  await user.click(restore);
  expect(queuedTitles(queue)).toEqual([first.title, second.title, third.title]);
  expect(restore).toBeDisabled();
  await user.click(clear);
  await user.click(dialog.getByRole('button', { name: '保存排序' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(fetch).toHaveBeenCalledWith(orderPath, expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ orderedIds: [] }),
  }));
});

it('keeps edits after a failed save and refreshes both directory and default page after retry', async () => {
  let finishSave!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { finishSave = resolve; });
  const fetch = mockCatalog(catalog, vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(dataResponse(null)));
  const { user, dialog, queue } = await openOrder();
  await user.click(queue.getByRole('button', { name: `置顶 ${third.title}` }));
  await user.click(dialog.getByRole('button', { name: '保存排序' }));
  expect(dialog.getByRole('button', { name: '正在保存…' })).toBeDisabled();
  expect(dialog.getByRole('button', { name: '取消' })).toBeDisabled();
  expect(dialog.getByRole('searchbox')).toBeDisabled();
  expect(fetch.mock.calls.filter(([path]) => path.startsWith('/api/albums/bootstrap'))).toHaveLength(1);
  await act(async () => finishSave(errorResponse(403, 'FORBIDDEN')));
  expect(dialog.getByRole('alert')).toHaveTextContent('当前账号无权执行此操作。');
  expect(queuedTitles(queue)).toEqual([third.title, first.title, second.title]);

  await user.click(dialog.getByRole('button', { name: '保存排序' }));
  const directory = within(screen.getByRole('navigation', { name: '榜单' }));
  await waitFor(() => expect(directory.getAllByRole('link')[0]).toHaveAccessibleDescription('置顶第 1 位'));
  expect(directory.getAllByRole('link')[0]).toHaveTextContent(third.title);
  expect(await screen.findByRole('heading', { name: third.title })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  const writes = fetch.mock.calls.filter(([path]) => path === orderPath);
  expect(writes).toHaveLength(2);
  for (const [, request] of writes) expect(request).toMatchObject({
    method: 'PUT', body: JSON.stringify({ orderedIds: [third.id, first.id, second.id] }),
  });
  expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/albums/bootstrap?pageSize=30&catalogRevision='))).toBe(true);
});
