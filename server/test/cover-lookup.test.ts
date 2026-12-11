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
      if (url.startsWith('http://mobilecdn.kugou.com/')) {
        return jsonResponse({ data: { info: [] } });
      }
      if (url.startsWith('https://m.douban.com/')) {
        return jsonResponse({ subjects: { items: [] } });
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

  it('prefers Kugou for CJK albums and upgrades {size} artwork to 400 HTTPS', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toContain('http://mobilecdn.kugou.com/api/v3/search/album');
      return jsonResponse({
        data: {
          info: [
            {
              albumname: '狂人农场的往事(pt.1)',
              singername: '苏紫旭&The Paramecia',
              publishtime: '2021-03-09 00:00:00',
              imgurl: 'http://imge.kugou.com/stdmusic/{size}/20220626/20220626103610952222.jpg',
            },
          ],
        },
      });
    });

    const result = await lookupSingleAlbumCover(
      { title: '狂人农场的往事', artistName: '苏紫旭 & The Paramecia', releaseYear: 2021 },
      fetchMock,
    );

    expect(result.source).toBe('kugou');
    expect(result.coverUrl).toBe('https://imge.kugou.com/stdmusic/400/20220626/20220626103610952222.jpg');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to Douban music for CJK albums when Kugou and iTunes miss', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('http://mobilecdn.kugou.com/')) {
        return jsonResponse({ data: { info: [] } });
      }
      if (url.startsWith('https://itunes.apple.com/')) {
        return jsonResponse({ results: [] });
      }
      expect(url).toContain('https://m.douban.com/rexxar/api/v2/search');
      return jsonResponse({
        subjects: {
          items: [
            {
              target_type: 'book',
              target: {
                title: '悲歌欢唱',
                card_subtitle: '其他作者 / 2020',
                cover_url: 'https://img9.doubanio.com/view/subject/s/public/s999.jpg',
              },
            },
            {
              target_type: 'music',
              target: {
                title: '悲歌欢唱',
                card_subtitle: '苏紫旭&The Paramecia / 2026',
                cover_url: 'https://img3.doubanio.com/view/subject/s/public/s35498218.jpg',
              },
            },
          ],
        },
      });
    });

    const result = await lookupSingleAlbumCover(
      { title: '悲歌欢唱', artistName: '苏紫旭 & The Paramecia', releaseYear: 2026 },
      fetchMock,
    );

    expect(result.source).toBe('douban');
    expect(result.coverUrl).toBe('https://img3.doubanio.com/view/subject/l/public/s35498218.jpg');
  });

  it('falls back to iTunes CN/TW with CJK character overlap when Kugou misses', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('http://mobilecdn.kugou.com/')) {
        return jsonResponse({ data: { info: [] } });
      }
      if (url.includes('country=CN')) {
        return jsonResponse({ results: [] });
      }
      if (url.includes('country=TW')) {
        return jsonResponse({
          results: [{
            collectionName: '我等就來唱山歌',
            artistName: '交工樂隊',
            artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/tw/100x100bb.jpg',
            releaseDate: '1999-01-01T00:00:00Z',
          }],
        });
      }
      throw new Error('Unexpected url ' + url);
    });

    const result = await lookupSingleAlbumCover(
      { title: '我等就来唱山歌', artistName: '交工乐队', releaseYear: 1999 },
      fetchMock,
    );

    expect(result.source).toBe('itunes');
    expect(result.coverUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/tw/600x600bb.jpg');
  });
});
