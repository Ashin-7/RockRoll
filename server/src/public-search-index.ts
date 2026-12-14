export interface SearchCollectionRow {
  id: string;
  title: string;
  description: string;
  source: string;
  albumCount: number;
}

export interface SearchArtistRow {
  id: string;
  name: string;
  sortName: string;
  notes: string;
  country: string | null;
  beginYear: number | null;
  endYear: number | null;
  albumCount: number;
}

export interface SearchAlbumRow {
  id: string;
  title: string;
  notes: string;
  releaseYear: number | null;
  albumType: string;
  coverUrl: string;
  styles: string[];
  artistId: string | null;
  artistName: string;
}

export interface SearchReviewRow {
  albumId: string;
  note: string;
}

export interface PublicSearchSnapshot {
  collections: SearchCollectionRow[];
  artists: SearchArtistRow[];
  albums: SearchAlbumRow[];
  reviews: SearchReviewRow[];
}

export interface SearchIndexMatches {
  query: string;
  collections: { id: string; title: string; source: string; albumCount: number }[];
  albums: {
    id: string;
    title: string;
    releaseYear: number | null;
    albumType: string;
    coverUrl: string;
    styles: string[];
    artistId: string | null;
    artistName: string;
    matchedReviewNote: string | null;
  }[];
  artists: {
    id: string;
    name: string;
    country: string | null;
    beginYear: number | null;
    endYear: number | null;
    albumCount: number;
  }[];
}

interface IndexedCollection {
  id: string;
  title: string;
  source: string;
  albumCount: number;
  titleLower: string;
  descriptionLower: string;
}

interface IndexedArtist {
  id: string;
  name: string;
  country: string | null;
  beginYear: number | null;
  endYear: number | null;
  albumCount: number;
  nameLower: string;
  sortNameLower: string;
  notesLower: string;
}

interface IndexedReview {
  note: string;
  noteLower: string;
}

interface IndexedAlbum {
  id: string;
  title: string;
  releaseYear: number | null;
  albumType: string;
  coverUrl: string;
  styles: string[];
  artistId: string | null;
  artistName: string;
  titleLower: string;
  notesLower: string;
  artistNameLower: string;
  stylesLower: string;
  reviews: IndexedReview[];
}

interface CompiledIndex {
  collections: IndexedCollection[];
  artists: IndexedArtist[];
  albums: IndexedAlbum[];
  expiresAt: number;
}

export interface PublicSearchIndex {
  search(query: string, limit: number): Promise<SearchIndexMatches>;
  invalidate(): void;
}

function compileSnapshot(snapshot: PublicSearchSnapshot, expiresAt: number): CompiledIndex {
  const reviewsByAlbum = new Map<string, IndexedReview[]>();
  for (const row of snapshot.reviews) {
    if (!row.note) continue;
    let list = reviewsByAlbum.get(row.albumId);
    if (!list) {
      list = [];
      reviewsByAlbum.set(row.albumId, list);
    }
    list.push({ note: row.note, noteLower: row.note.toLowerCase() });
  }

  return {
    expiresAt,
    collections: snapshot.collections.map((c) => ({
      id: c.id,
      title: c.title,
      source: c.source,
      albumCount: c.albumCount,
      titleLower: c.title.toLowerCase(),
      descriptionLower: c.description.toLowerCase(),
    })),
    artists: snapshot.artists.map((ar) => ({
      id: ar.id,
      name: ar.name,
      country: ar.country,
      beginYear: ar.beginYear,
      endYear: ar.endYear,
      albumCount: ar.albumCount,
      nameLower: ar.name.toLowerCase(),
      sortNameLower: ar.sortName.toLowerCase(),
      notesLower: ar.notes.toLowerCase(),
    })),
    albums: snapshot.albums.map((a) => ({
      id: a.id,
      title: a.title,
      releaseYear: a.releaseYear,
      albumType: a.albumType,
      coverUrl: a.coverUrl,
      styles: a.styles,
      artistId: a.artistId,
      artistName: a.artistName,
      titleLower: a.title.toLowerCase(),
      notesLower: a.notes.toLowerCase(),
      artistNameLower: a.artistName.toLowerCase(),
      stylesLower: a.styles.join('\x1f').toLowerCase(),
      reviews: reviewsByAlbum.get(a.id) ?? [],
    })),
  };
}

// 公开库全量检索文本仅 ~10-15 MB；进程内编译一次后可毫秒级响应任意中英文子串搜索。
export function createPublicSearchIndex(
  loadSnapshot: () => Promise<PublicSearchSnapshot>,
  { ttlMs = 10 * 60_000, now = Date.now }: { ttlMs?: number; now?: () => number } = {},
): PublicSearchIndex {
  let version = 0;
  let compiled: CompiledIndex | undefined;
  let inFlight: Promise<CompiledIndex> | undefined;

  async function ensureIndex(): Promise<CompiledIndex> {
    if (compiled && compiled.expiresAt > now()) return compiled;
    if (inFlight) return inFlight;

    const startVersion = version;
    const task = loadSnapshot().then((snapshot) => {
      const next = compileSnapshot(snapshot, now() + ttlMs);
      if (version === startVersion) compiled = next;
      return next;
    });
    inFlight = task;
    try {
      return await task;
    } finally {
      if (inFlight === task) inFlight = undefined;
    }
  }

  return {
    async search(query: string, limit: number): Promise<SearchIndexMatches> {
      const index = await ensureIndex();
      const needle = query.toLowerCase();

      const collections: SearchIndexMatches['collections'] = [];
      for (const c of index.collections) {
        if (c.titleLower.includes(needle) || c.descriptionLower.includes(needle)) {
          collections.push({ id: c.id, title: c.title, source: c.source, albumCount: c.albumCount });
          if (collections.length >= limit) break;
        }
      }

      const albums: SearchIndexMatches['albums'] = [];
      for (const a of index.albums) {
        let matchedReviewNote: string | null = null;
        for (const r of a.reviews) {
          if (r.noteLower.includes(needle)) {
            matchedReviewNote = r.note;
            break;
          }
        }
        if (
          matchedReviewNote !== null
          || a.titleLower.includes(needle)
          || a.artistNameLower.includes(needle)
          || a.stylesLower.includes(needle)
          || a.notesLower.includes(needle)
        ) {
          albums.push({
            id: a.id,
            title: a.title,
            releaseYear: a.releaseYear,
            albumType: a.albumType,
            coverUrl: a.coverUrl,
            styles: a.styles,
            artistId: a.artistId,
            artistName: a.artistName,
            matchedReviewNote,
          });
          if (albums.length >= limit) break;
        }
      }

      const artists: SearchIndexMatches['artists'] = [];
      for (const ar of index.artists) {
        if (
          ar.nameLower.includes(needle)
          || ar.sortNameLower.includes(needle)
          || ar.notesLower.includes(needle)
        ) {
          artists.push({
            id: ar.id,
            name: ar.name,
            country: ar.country,
            beginYear: ar.beginYear,
            endYear: ar.endYear,
            albumCount: ar.albumCount,
          });
          if (artists.length >= limit) break;
        }
      }

      return { query, collections, albums, artists };
    },

    invalidate(): void {
      version += 1;
      compiled = undefined;
      inFlight = undefined;
    },
  };
}
