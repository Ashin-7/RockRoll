
import { expect, it, vi } from 'vitest';
import { dataResponse, errorResponse } from '../../test/apiResponses';
import {
  clearAlbumCatalogCache,
  getAlbumById,
  getAlbumCollectionById,
  listAlbumCollectionOptions,
  loadAlbumCatalogBootstrap,
} from './albums.service';

it('reads directory and sends the server-side page and style parameters', async () => {
  const requests = vi.fn().mockResolvedValueOnce(dataResponse([])).mockResolvedValueOnce(dataResponse({ totalAlbumCount: 0 }));
  vi.stubGlobal('fetch', requests);
  await expect(listAlbumCollectionOptions()).resolves.toEqual([]);
  await expect(getAlbumCollectionById('collection', 1, 30, 'Art Rock')).resolves.toEqual({ totalAlbumCount: 0 });
  expect(requests).toHaveBeenNthCalledWith(1, '/api/albums/collections', expect.objectContaining({ credentials: 'same-origin' }));
  expect(requests).toHaveBeenNthCalledWith(2, '/api/albums/collections/collection?pageIndex=1&pageSize=30&style=Art+Rock', expect.any(Object));
});

it('shares concurrent directory requests and caches successful directory and page reads', async () => {
  const requests = vi.fn().mockImplementation(async () => dataResponse([]));
  vi.stubGlobal('fetch', requests);

  const directory = listAlbumCollectionOptions();
  expect(listAlbumCollectionOptions()).toBe(directory);
  await directory;
  await listAlbumCollectionOptions();
  await getAlbumCollectionById('collection', 0, 30, 'Jazz');
  await getAlbumCollectionById('collection', 0, 30, 'Jazz');
  await getAlbumCollectionById('collection', 1, 30, 'Jazz');
  await getAlbumCollectionById('collection', 0, 30, 'Rock');
  expect(requests).toHaveBeenCalledTimes(4);
});

it('normalizes missing directory sort orders and preserves explicit values', async () => {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => dataResponse([
    { id: 'pinned', sortOrder: 1 }, { id: 'unpinned', sortOrder: null }, { id: 'legacy' },
  ])));
  await expect(listAlbumCollectionOptions()).resolves.toEqual([
    { id: 'pinned', sortOrder: 1 }, { id: 'unpinned', sortOrder: null }, { id: 'legacy', sortOrder: null },
  ]);
});

it('reloads the directory and pages with fresh URLs after sync', async () => {
  let count = 1;
  const requests = vi.fn(async (path: string) => path.startsWith('/api/albums/collections?') || path.endsWith('/collections')
    ? dataResponse([{ albumCount: count }])
    : dataResponse({ totalAlbumCount: count }));
  vi.stubGlobal('fetch', requests);
  const loadPage = () => getAlbumCollectionById('collection', 0, 30, '');

  await expect(listAlbumCollectionOptions()).resolves.toEqual([{ albumCount: 1, sortOrder: null }]);
  await expect(loadPage()).resolves.toEqual({ totalAlbumCount: 1 });
  count = 2;
  clearAlbumCatalogCache({ refreshHttpCache: true });
  await expect(listAlbumCollectionOptions()).resolves.toEqual([{ albumCount: 2, sortOrder: null }]);
  await expect(loadPage()).resolves.toEqual({ totalAlbumCount: 2 });
  expect(requests).toHaveBeenCalledTimes(4);
  expect(requests.mock.calls[2][0]).toMatch(/^\/api\/albums\/collections\?catalogRevision=.+/);
  expect(requests.mock.calls[3][0]).toContain('&catalogRevision=');
});

it('refetches expired entries and does not retain failed or missing responses', async () => {
  const requests = vi.fn()
    .mockImplementationOnce(async () => errorResponse(503, 'DATABASE_UNAVAILABLE'))
    .mockImplementationOnce(async () => errorResponse(404, 'NOT_FOUND'))
    .mockImplementation(async () => dataResponse({ totalAlbumCount: 0 }));
  vi.stubGlobal('fetch', requests);
  const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
  const loadPage = () => getAlbumCollectionById('collection', 0, 30, '');
  try {
    await expect(loadPage()).rejects.toMatchObject({ status: 503 });
    await expect(loadPage()).resolves.toBeNull();
    await expect(loadPage()).resolves.toEqual({ totalAlbumCount: 0 });
    now.mockReturnValue(61_000);
    await expect(loadPage()).resolves.toEqual({ totalAlbumCount: 0 });
    expect(requests).toHaveBeenCalledTimes(4);
  } finally {
    now.mockRestore();
  }
});

it('treats a missing album as empty and other failures as errors', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(errorResponse(404, 'NOT_FOUND'))
    .mockResolvedValueOnce(errorResponse(503, 'DATABASE_UNAVAILABLE')));
  await expect(getAlbumById('missing')).resolves.toBeNull();
  await expect(getAlbumById('unavailable')).rejects.toMatchObject({ status: 503, code: 'DATABASE_UNAVAILABLE' });
});

it('bootstraps directory and default collection in one request and seeds subsequent reads', async () => {
  const defaultCollection = { id: 'one', title: '年度精选', albums: [], availableStyles: [], totalAlbumCount: 1 };
  const requests = vi.fn(async () => dataResponse({
    collections: [{ id: 'one', title: '年度精选', source: 'anontraveler', sourceUrl: '', description: '', albumCount: 1 }],
    defaultCollection,
  }));
  vi.stubGlobal('fetch', requests);

  const collections = await loadAlbumCatalogBootstrap(30);
  expect(collections).toEqual([
    { id: 'one', title: '年度精选', source: 'anontraveler', sourceUrl: '', description: '', albumCount: 1, sortOrder: null },
  ]);
  expect(await listAlbumCollectionOptions()).toEqual(collections);
  expect(await getAlbumCollectionById('one', 0, 30, '')).toEqual(defaultCollection);
  expect(requests).toHaveBeenCalledTimes(1);
  expect(requests).toHaveBeenCalledWith('/api/albums/bootstrap?pageSize=30', expect.any(Object));
});
