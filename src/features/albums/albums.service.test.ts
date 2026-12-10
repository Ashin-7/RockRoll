
import { expect, it, vi } from 'vitest';
import { dataResponse, errorResponse } from '../../test/apiResponses';
import { getAlbumById, getAlbumCollectionById, listAlbumCollectionOptions } from './albums.service';

it('reads directory and sends the server-side page and style parameters', async () => {
  const requests = vi.fn().mockResolvedValueOnce(dataResponse([])).mockResolvedValueOnce(dataResponse({ totalAlbumCount: 0 }));
  vi.stubGlobal('fetch', requests);
  await expect(listAlbumCollectionOptions()).resolves.toEqual([]);
  await expect(getAlbumCollectionById('collection', 1, 30, 'Art Rock')).resolves.toEqual({ totalAlbumCount: 0 });
  expect(requests).toHaveBeenNthCalledWith(1, '/api/albums/collections', expect.objectContaining({ credentials: 'same-origin' }));
  expect(requests).toHaveBeenNthCalledWith(2, '/api/albums/collections/collection?pageIndex=1&pageSize=30&style=Art+Rock', expect.any(Object));
});

it('treats a missing album as empty and other failures as errors', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(errorResponse(404, 'NOT_FOUND'))
    .mockResolvedValueOnce(errorResponse(503, 'DATABASE_UNAVAILABLE')));
  await expect(getAlbumById('missing')).resolves.toBeNull();
  await expect(getAlbumById('unavailable')).rejects.toMatchObject({ status: 503, code: 'DATABASE_UNAVAILABLE' });
});
