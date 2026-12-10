import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();

function createJsonResponse(status: number, body: unknown): Response {
  return {
    json: vi.fn(async () => body),
    ok: status >= 200 && status < 300,
    status,
  } as unknown as Response;
}

describe('artists.service', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('lists artists only from the RockRoll API', async () => {
    fetchMock.mockResolvedValue(createJsonResponse(200, {
      data: [{
        id: 'artist-1',
        name: 'Jimi Hendrix',
        country: 'US',
        beginYear: 1942,
        endYear: 1970,
        notes: 'Electric blues vocabulary.',
      }],
    }));
    const { listArtists } = await import('./artists.service');

    await expect(listArtists()).resolves.toEqual([{
      id: 'artist-1',
      name: 'Jimi Hendrix',
      country: 'US',
      beginYear: 1942,
      endYear: 1970,
      notes: 'Electric blues vocabulary.',
    }]);
    expect(fetchMock).toHaveBeenCalledWith('/api/artists', {
      headers: { Accept: 'application/json' },
    });
  });

  it('loads an artist detail only from the RockRoll API', async () => {
    fetchMock.mockResolvedValue(createJsonResponse(200, {
      data: {
        id: 'artist-1',
        name: 'Jimi Hendrix',
        country: 'US',
        beginYear: 1942,
        endYear: 1970,
        notes: 'Electric blues vocabulary.',
      },
    }));
    const { getArtistById } = await import('./artists.service');

    await expect(getArtistById('artist-1')).resolves.toEqual({
      id: 'artist-1',
      name: 'Jimi Hendrix',
      country: 'US',
      beginYear: 1942,
      endYear: 1970,
      notes: 'Electric blues vocabulary.',
    });
    expect(fetchMock).toHaveBeenCalledWith('/api/artists/artist-1', {
      headers: { Accept: 'application/json' },
    });
  });

  it('maps the API not-found boundary to a missing Artist detail', async () => {
    fetchMock.mockResolvedValue(createJsonResponse(404, {
      error: { code: 'NOT_FOUND', message: 'Artist not found', requestId: 'request-1' },
    }));
    const { getArtistById } = await import('./artists.service');

    await expect(getArtistById('missing-artist')).resolves.toBeNull();
  });

  it('does not fall back to Supabase or local demo data when the API fails', async () => {
    window.localStorage.setItem('rockroll.demoArtists', JSON.stringify([{ id: 'demo-artist' }]));
    fetchMock.mockResolvedValue(createJsonResponse(503, {
      error: { code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable', requestId: 'request-1' },
    }));
    const { listArtists } = await import('./artists.service');

    await expect(listArtists()).rejects.toThrow('Database unavailable');
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('freezes every Artist write until the self-hosted admin API is available', async () => {
    const { createArtist, deleteArtist, updateArtist } = await import('./artists.service');

    await expect(createArtist({
      name: 'New Artist',
      country: null,
      beginYear: null,
      notes: '',
    })).rejects.toThrow('艺人写入接口迁移中，当前为只读。');
    await expect(updateArtist('artist-1', {
      name: 'Artist',
      country: null,
      beginYear: null,
      endYear: null,
      notes: '',
    })).rejects.toThrow('艺人写入接口迁移中，当前为只读。');
    await expect(deleteArtist('artist-1')).rejects.toThrow('艺人写入接口迁移中，当前为只读。');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
