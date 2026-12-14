// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createPublicSearchIndex, type PublicSearchSnapshot } from '../src/public-search-index.js';

const sampleSnapshot: PublicSearchSnapshot = {
  collections: [
    { id: 'c-1', title: '日本摇滚坐标', description: '精选华语与日本摇滚专辑', source: 'anontraveler', albumCount: 50 },
    { id: 'c-2', title: 'Jazz Classics', description: 'Essential jazz records', source: 'manual', albumCount: 20 },
  ],
  artists: [
    { id: 'ar-1', name: 'The Beatles', sortName: 'Beatles, The', notes: '英国摇滚乐队', country: 'UK', beginYear: 1960, endYear: 1970, albumCount: 12 },
    { id: 'ar-2', name: 'Miles Davis', sortName: 'Davis, Miles', notes: 'Jazz trumpeter', country: 'US', beginYear: 1944, endYear: 1991, albumCount: 8 },
  ],
  albums: [
    {
      id: 'al-1', title: 'Abbey Road', notes: '经典收官之作', releaseYear: 1969, albumType: 'album',
      coverUrl: 'https://img.example/abbey.webp', styles: ['Rock', 'Pop Rock'], artistId: 'ar-1', artistName: 'The Beatles',
    },
    {
      id: 'al-2', title: 'Kind of Blue', notes: '', releaseYear: 1959, albumType: 'album',
      coverUrl: '', styles: ['Modal Jazz'], artistId: 'ar-2', artistName: 'Miles Davis',
    },
  ],
  reviews: [
    { albumId: 'al-1', note: '这张摇滚专辑的 B 面组曲无可替代。' },
    { albumId: 'al-2', note: '深夜必听的爵士乐巅峰。' },
  ],
};

describe('public search index', () => {
  it('matches short CJK queries, English case-insensitively, styles, and reviews from RAM', async () => {
    const loader = vi.fn(async () => sampleSnapshot);
    const index = createPublicSearchIndex(loader);

    const cjk = await index.search('摇滚', 8);
    expect(cjk.collections).toEqual([{ id: 'c-1', title: '日本摇滚坐标', source: 'anontraveler', albumCount: 50 }]);
    expect(cjk.artists.map((a) => a.id)).toEqual(['ar-1']);
    expect(cjk.albums).toEqual([{
      id: 'al-1', title: 'Abbey Road', releaseYear: 1969, albumType: 'album',
      coverUrl: 'https://img.example/abbey.webp', styles: ['Rock', 'Pop Rock'],
      artistId: 'ar-1', artistName: 'The Beatles',
      matchedReviewNote: '这张摇滚专辑的 B 面组曲无可替代。',
    }]);

    const styleMatch = await index.search('modal jazz', 8);
    expect(styleMatch.albums.map((a) => a.id)).toEqual(['al-2']);
    expect(styleMatch.albums[0].matchedReviewNote).toBeNull();

    const reviewMatch = await index.search('爵士', 8);
    expect(reviewMatch.albums[0]).toMatchObject({ id: 'al-2', matchedReviewNote: '深夜必听的爵士乐巅峰。' });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('deduplicates concurrent loads and reloads cleanly after invalidate()', async () => {
    let calls = 0;
    const loader = vi.fn(async () => {
      calls += 1;
      return calls === 1 ? sampleSnapshot : { ...sampleSnapshot, collections: [] };
    });
    const index = createPublicSearchIndex(loader);

    await Promise.all([index.search('Beatles', 5), index.search('Jazz', 5)]);
    expect(loader).toHaveBeenCalledTimes(1);

    index.invalidate();
    const after = await index.search('摇滚', 5);
    expect(after.collections).toEqual([]);
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
