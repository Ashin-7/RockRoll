
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { dataResponse } from '../../test/apiResponses';
import { AlbumListPage } from './AlbumListPage';

const collection = { id: 'one', title: '年度精选', source: 'anontraveler', sourceUrl: '', description: '', albumCount: 52 };
const album = { id: 'record', title: '唱片标题', artistName: '艺人', coverUrl: 'https://pic.anontraveler.com/example.webp', releaseYear: 1984,
  albumType: 'album', styles: ['Jazz'], rank: 3, reviewNote: '完整中文乐评。' };

it('filters the directory, renders ranked reviews and queries styles and pages', async () => {
  const list = [collection, { ...collection, id: 'two', title: '另一份榜单' }];
  const page = { ...collection, albums: [album], availableStyles: ['Jazz'], totalAlbumCount: 52 };
  const requests = vi.fn(async (path: string) => {
    if (path.startsWith('/api/albums/bootstrap')) return dataResponse({ collections: list, defaultCollection: page });
    if (path === '/api/albums/collections') return dataResponse(list);
    return dataResponse(page);
  });
  vi.stubGlobal('fetch', requests);
  const { container } = render(<AlbumListPage collectionId={null} session={null} />);
  expect(await screen.findByText('#03')).toBeInTheDocument();
  expect(container.querySelector('.record-card img')).toHaveAttribute('src', '/api/albums/record/cover?v=671583dd');
  expect(screen.getByRole('link', { name: '年度精选 52' })).toHaveAttribute('aria-current', 'page');
  await userEvent.type(screen.getByLabelText('筛选榜单标题'), '年度');
  expect(screen.queryByText('另一份榜单')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: '乐评清单' }));
  expect(screen.getByText('完整中文乐评。')).toBeInTheDocument();
  expect(screen.queryByText('+ 练琴')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: '曲风筛选' }));
  await userEvent.click(screen.getByRole('option', { name: 'Jazz' }));
  await userEvent.click(await screen.findByRole('button', { name: '下一页' }));
  expect(await screen.findByText('第 2 / 2 页')).toBeInTheDocument();
  expect(requests).toHaveBeenCalledWith('/api/albums/collections/one?pageIndex=1&pageSize=30&style=Jazz', expect.any(Object));
});

it('supports searching inside the style dropdown and clearing the active style', async () => {
  const styles = Array.from({ length: 12 }, (_, index) => `曲风${index + 1}`);
  const page = { ...collection, albums: [album], availableStyles: styles, totalAlbumCount: 1 };
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    if (path.startsWith('/api/albums/bootstrap')) return dataResponse({ collections: [collection], defaultCollection: page });
    if (path === '/api/albums/collections') return dataResponse([collection]);
    return dataResponse(page);
  }));
  render(<AlbumListPage collectionId={null} session={null} />);
  await userEvent.click(await screen.findByRole('button', { name: '曲风筛选' }));
  await userEvent.type(screen.getByLabelText('搜索曲风'), '12');
  expect(screen.queryByRole('option', { name: '曲风1' })).toBeNull();
  await userEvent.click(screen.getByRole('option', { name: '曲风12' }));
  expect(screen.getByRole('button', { name: '曲风筛选' })).toHaveTextContent('曲风12');
  await userEvent.click(screen.getByRole('button', { name: '清除曲风筛选' }));
  expect(screen.getByRole('button', { name: '曲风筛选' })).toHaveTextContent('全部');
});

it.each(['user', 'admin'] as const)('only exposes sync and source links to the admin role (%s)', async role => {
  const withSource = { ...collection, sourceUrl: 'https://example.invalid/rank' };
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    const page = { ...withSource, albums: [album], availableStyles: ['Jazz'], totalAlbumCount: 1 };
    if (path.endsWith('/status')) return dataResponse({ state: 'idle' });
    if (path.startsWith('/api/albums/bootstrap')) return dataResponse({ collections: [withSource], defaultCollection: page });
    if (path.startsWith('/api/albums/collections?')) return dataResponse([withSource]);
    if (path === '/api/albums/collections') return dataResponse([withSource]);
    return dataResponse(page);
  }));
  render(<AlbumListPage collectionId={null} session={{ id: 'account', email: '', displayName: null, role }} />);
  await screen.findByText('#03');
  expect(Boolean(screen.queryByRole('button', { name: '同步 Anontraveler 榜单' }))).toBe(role === 'admin');
  expect(Boolean(screen.queryByRole('link', { name: '查看来源 ↗' }))).toBe(role === 'admin');
});
