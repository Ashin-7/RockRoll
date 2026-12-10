
import { expect, it, vi } from 'vitest';
import { dataResponse, errorResponse } from '../../test/apiResponses';
import { getArtistById, listArtists } from './artists.service';

it('always queries artists with bounded pagination and maps missing details', async () => {
  const requests = vi.fn().mockResolvedValueOnce(dataResponse([])).mockResolvedValueOnce(errorResponse(404, 'NOT_FOUND'));
  vi.stubGlobal('fetch', requests);
  await expect(listArtists('A&B', 30)).resolves.toEqual([]);
  expect(requests).toHaveBeenLastCalledWith('/api/artists?q=A%26B&limit=30&offset=30', expect.any(Object));
  await expect(getArtistById('missing')).resolves.toBeNull();
});
