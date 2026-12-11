import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { dataResponse, errorResponse } from '../../test/apiResponses';
import type { AlbumCollectionAlbumSummary, AlbumCollectionSummary } from './album.types';
import { AdminMissingCoversModal } from './AdminMissingCoversModal';
import { getAlbumCollectionById } from './albums.service';

const collection = { id: 'ranking', title: '测试榜单' };
const firstCover = 'https://example.com/first.jpg';
const secondCover = 'https://example.com/second.jpg';
const manualCover = 'http://example.com/manual.jpg';
const lookupPath = '/api/admin/curation/lookup-covers';

function album(id: string, coverUrl = ''): AlbumCollectionAlbumSummary {
  return {
    id, title: `专辑 ${id}`, artistName: '艺人', releaseYear: 2000,
    coverUrl, albumType: 'album', styles: [], rank: null, reviewNote: '',
  };
}

function collectionResponse(albums: AlbumCollectionAlbumSummary[], totalAlbumCount = albums.length) {
  const data: AlbumCollectionSummary = {
    ...collection, albums, totalAlbumCount, description: '', source: '', sourceUrl: '', availableStyles: [],
  };
  return dataResponse(data);
}

function openModal() {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<AdminMissingCoversModal collection={collection} onClose={onClose} onSaved={onSaved} />);
  return { onClose, onSaved };
}

function row(id: string) {
  return within(screen.getByRole('region', { name: `专辑 ${id}` }));
}

function changeCover(id: string, value: string) {
  fireEvent.change(row(id).getByLabelText('封面链接'), { target: { value } });
}

it('scans all pages and deduplicates by album ID before identifying missing covers', async () => {
  const duplicate = album('a', '  ');
  const firstPage = [duplicate, ...Array.from({ length: 99 }, (_, index) => album(String(index), firstCover))];
  const requests = vi.fn(async (path: string) => path.includes('pageIndex=0')
    ? collectionResponse(firstPage, 102) : collectionResponse([duplicate, album('b')], 102));
  vi.stubGlobal('fetch', requests);
  openModal();

  expect(await screen.findByText('共扫描 101 张专辑，发现 2 张缺封面')).toBeInTheDocument();
  expect(screen.getAllByRole('region')).toHaveLength(2);
  expect(row('a').getByRole('checkbox')).toBeDisabled();
  expect(row('b').getByRole('checkbox')).toBeDisabled();
  expect(requests.mock.calls.map(([path]) => path)).toEqual([
    '/api/albums/collections/ranking?pageIndex=0&pageSize=100&style=',
    '/api/albums/collections/ranking?pageIndex=1&pageSize=100&style=',
  ]);
});

it('allows retrying a failed scan and closing when every album has a cover', async () => {
  const requests = vi.fn()
    .mockResolvedValueOnce(errorResponse(503, 'DATABASE_UNAVAILABLE'))
    .mockResolvedValueOnce(collectionResponse([album('a', firstCover)]));
  vi.stubGlobal('fetch', requests);
  const { onClose } = openModal();
  expect(await screen.findByRole('alert')).toHaveTextContent('扫描榜单失败');
  await userEvent.click(screen.getByRole('button', { name: '重试扫描' }));
  expect(await screen.findByText('共扫描 1 张专辑，发现 0 张缺封面')).toBeInTheDocument();
  expect(screen.getByText('当前榜单所有专辑均已有封面。')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '批量搜索封面' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '关闭' }));
  expect(onClose).toHaveBeenCalledOnce();
});

it('looks up at most 40 albums at a time and supports selecting or manually entering covers', async () => {
  const albums = Array.from({ length: 41 }, (_, index) => album(String(index)));
  const requests = vi.fn(async (path: string, options?: RequestInit) => {
    if (path !== lookupPath) return collectionResponse(albums);
    const { items } = JSON.parse(String(options?.body)) as { items: { title: string }[] };
    return dataResponse({ items: items.map(item => item.title === '专辑 0' || item.title === '专辑 40'
      ? { coverUrl: firstCover, candidates: [firstCover, secondCover], source: 'itunes' }
      : { coverUrl: '', candidates: [], source: 'none' }) });
  });
  vi.stubGlobal('fetch', requests);
  openModal();

  await userEvent.click(await screen.findByRole('button', { name: '批量搜索封面' }));
  await waitFor(() => expect(row('40').getByRole('checkbox')).toBeChecked());
  const lookups = requests.mock.calls.filter(([path]) => path === lookupPath);
  expect(lookups.map(([, options]) => JSON.parse(String(options?.body)).items.length)).toEqual([40, 1]);
  expect(lookups[0][1]).toMatchObject({ method: 'POST' });
  expect(JSON.parse(String(lookups[0][1]?.body)).items[0]).toEqual({
    title: '专辑 0', artistName: '艺人', releaseYear: 2000,
  });
  const first = row('0');
  expect(first.getByLabelText('封面链接')).toHaveValue(firstCover);
  expect(first.getByRole('checkbox')).toBeChecked();
  await userEvent.click(first.getByRole('button', { name: '选择候选封面 2 iTunes' }));
  expect(first.getByLabelText('封面链接')).toHaveValue(secondCover);
  changeCover('1', manualCover);
  expect(row('1').getByRole('checkbox')).toBeChecked();
  changeCover('1', '');
  expect(row('1').getByRole('checkbox')).not.toBeChecked();
  expect(row('1').getByRole('checkbox')).toBeDisabled();
});

it('patches only selected covers and clears the collection cache before refreshing', async () => {
  const requests = vi.fn(async (path: string, options?: RequestInit) => options?.method === 'PATCH'
    ? dataResponse({ id: 'a' }) : collectionResponse([album('a'), album('b')].map(record =>
      path.includes('catalogRevision=') && record.id === 'a' ? { ...record, coverUrl: manualCover } : record)));
  vi.stubGlobal('fetch', requests);
  const { onClose, onSaved } = openModal();
  await screen.findByText('共扫描 2 张专辑，发现 2 张缺封面');
  changeCover('a', ` ${manualCover} `);
  changeCover('b', secondCover);
  await userEvent.click(row('b').getByRole('checkbox'));
  await userEvent.click(screen.getByRole('button', { name: '保存所选封面 (1)' }));

  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onSaved).toHaveBeenCalledOnce();
  const patches = requests.mock.calls.filter(([, options]) => options?.method === 'PATCH');
  expect(patches).toEqual([['/api/admin/albums/a', expect.objectContaining({ body: JSON.stringify({ coverUrl: manualCover }) })]]);
  expect((await getAlbumCollectionById(collection.id, 0, 100, ''))?.albums[0].coverUrl).toBe(manualCover);
  expect(requests.mock.lastCall?.[0]).toContain('catalogRevision=');
});

it('continues past a failed write and keeps only the failed selection for retry', async () => {
  const requests = vi.fn(async (path: string, options?: RequestInit) => {
    if (options?.method !== 'PATCH') return collectionResponse([album('bad'), album('good')]);
    const failedAttempts = requests.mock.calls.filter(([url]) => url === '/api/admin/albums/bad').length;
    return path.endsWith('/bad') && failedAttempts === 1
      ? errorResponse(403, 'FORBIDDEN') : dataResponse({ id: path.split('/').pop() });
  });
  vi.stubGlobal('fetch', requests);
  const { onClose, onSaved } = openModal();
  await screen.findByText('共扫描 2 张专辑，发现 2 张缺封面');
  changeCover('bad', firstCover);
  changeCover('good', secondCover);
  await userEvent.click(screen.getByRole('button', { name: '保存所选封面 (2)' }));

  expect(await row('bad').findByRole('alert')).toHaveTextContent('当前账号无权执行此操作。');
  expect(screen.getByText('本次保存成功 1 张，失败 1 张。')).toBeInTheDocument();
  expect(onSaved).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.queryByRole('region', { name: '专辑 good' })).not.toBeInTheDocument();
  expect(row('bad').getByLabelText('封面链接')).toHaveValue(firstCover);

  await userEvent.click(screen.getByRole('button', { name: '保存所选封面 (1)' }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onSaved).toHaveBeenCalledTimes(2);
  expect(requests.mock.calls.filter(([, options]) => options?.method === 'PATCH').map(([path]) => path)).toEqual([
    '/api/admin/albums/bad', '/api/admin/albums/good', '/api/admin/albums/bad',
  ]);
});
