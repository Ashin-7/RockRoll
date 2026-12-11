// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { lookupAlbumCovers, lookupSingleAlbumCover } from '../src/cover-lookup.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('cover lookup', () => {
  it('picks high-confidence iTunes cover and upgrades artwork resolution to 600x600', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({
      results: [
        {
          collectionName: 'Completely Different Record',
          artistName: 'Someone Else',
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/wrong/100x100bb.jpg',
          releaseDate: '1965-01-01T00:00:00Z',
        },
        {
          collectionName: 'Live at the Regal (Remastered)',
          artistName: 'B.B. King',
          artworkUrl100: 'http://is1-ssl.mzstatic.com/image/thumb/regal/100x100bb.jpg',
          releaseDate: '1965-01-01T00:00:00Z',
        },
        {
          collectionName: 'Live at the Regal',
          artistName: 'B.B. King',
          artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/regal-alt/100x100bb.jpg',
          releaseDate: '1965-01-01T00:00:00Z',
        },
      ],
    }));

    const result = await lookupSingleAlbumCover(
      { title: 'Live at the Regal', artistName: 'B.B. King', releaseYear: 1965 },
      fetchMock,
    );

    expect(result.source).toBe('itunes');
    expect(result.coverUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/regal/600x600bb.jpg');
    expect(result.candidates).toEqual([
      'https://is1-ssl.mzstatic.com/image/thumb/regal/600x600bb.jpg',
      'https://is1-ssl.mzstatic.com/image/thumb/regal-alt/600x600bb.jpg',
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to MusicBrainz and Cover Art Archive when iTunes has no strong match', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('https://itunes.apple.com/')) {
        return jsonResponse({ results: [] });
      }
      if (url.startsWith('https://musicbrainz.org/')) {
        return jsonResponse({
          'release-groups': [
            {
              id: 'mbid-folk-singer',
              title: 'Folk Singer',
              'first-release-date': '1964',
              'artist-credit': [{ name: 'Muddy Waters' }],
            },
          ],
        });
      }
      if (url === 'https://coverartarchive.org/release-group/mbid-folk-singer') {
        return jsonResponse({
          images: [
            { front: false, thumbnails: { '500': 'http://coverartarchive.org/back-500.jpg' } },
            { front: true, thumbnails: { '500': 'http://coverartarchive.org/front-500.jpg' } },
          ],
        });
      }
      throw new Error('Unexpected url ' + url);
    });

    const result = await lookupSingleAlbumCover(
      { title: 'Folk Singer', artistName: 'Muddy Waters', releaseYear: 1964 },
      fetchMock,
    );

    expect(result.source).toBe('coverartarchive');
    expect(result.coverUrl).toBe('https://coverartarchive.org/front-500.jpg');
    expect(result.candidates).toEqual([
      'https://coverartarchive.org/front-500.jpg',
      'https://coverartarchive.org/back-500.jpg',
    ]);
  });

  it('degrades cleanly on network failure and preserves batch order', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('Texas%20Flood')) {
        return jsonResponse({
          results: [{
            collectionName: 'Texas Flood',
            artistName: 'Stevie Ray Vaughan',
            artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/texas/100x100bb.jpg',
          }],
        });
      }
      throw new Error('Network unreachable');
    });

    const results = await lookupAlbumCovers([
      { title: 'Unknown Album', artistName: 'Nobody' },
      { title: 'Texas Flood', artistName: 'Stevie Ray Vaughan', releaseYear: 1983 },
    ], fetchMock, 2);

    expect(results).toEqual([
      { coverUrl: '', candidates: [], source: 'none' },
      {
        coverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/texas/600x600bb.jpg',
        candidates: ['https://is1-ssl.mzstatic.com/image/thumb/texas/600x600bb.jpg'],
        source: 'itunes',
      },
    ]);
  });
});
