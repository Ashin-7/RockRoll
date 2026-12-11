export interface CoverLookupQuery {
  title: string;
  artistName: string;
  releaseYear?: number | null;
}

export interface CoverLookupResult {
  coverUrl: string;
  candidates: string[];
  source: 'kugou' | 'douban' | 'itunes' | 'coverartarchive' | 'none';
}

export type CoverLookupFetch = (input: string, init?: RequestInit) => Promise<Response>;

interface ItunesAlbumResult {
  collectionName?: string;
  artistName?: string;
  artworkUrl100?: string;
  artworkUrl60?: string;
  releaseDate?: string;
}

interface MusicBrainzReleaseGroup {
  id?: string;
  title?: string;
  'first-release-date'?: string;
  'artist-credit'?: { name?: string }[];
}

interface CoverArtArchiveResponse {
  images?: {
    front?: boolean;
    image?: string;
    thumbnails?: Record<string, string>;
  }[];
}

interface KugouSearchResponse {
  data?: {
    info?: {
      albumname?: string;
      singername?: string;
      publishtime?: string;
      imgurl?: string;
    }[];
  };
}

interface DoubanSearchResponse {
  subjects?: {
    items?: {
      target_type?: string;
      target?: {
        title?: string;
        card_subtitle?: string;
        year?: string;
        cover_url?: string;
      };
    }[];
  };
}

const REQUEST_TIMEOUT_MS = 5_000;
const USER_AGENT = 'RockRoll/1.0 (https://github.com/rockroll-music)';
const BROWSER_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\([^)]*(?:remaster|deluxe|expanded|edition|anniversary|mono|stereo|bonus|reissue)[^)]*\)/gi, ' ')
    .replace(/\[[^\]]*(?:remaster|deluxe|expanded|edition|anniversary|mono|stereo|bonus|reissue)[^\]]*\]/gi, ' ')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function tokenOverlap(left: string, right: string): number {
  if (CJK_PATTERN.test(left) || CJK_PATTERN.test(right)) {
    const a = new Set([...left.replace(/\s+/g, '')]);
    const b = new Set([...right.replace(/\s+/g, '')]);
    if (!a.size || !b.size) return 0;
    let shared = 0;
    for (const ch of a) {
      if (b.has(ch)) shared++;
    }
    return shared / Math.max(a.size, b.size);
  }
  const a = new Set(left.split(' ').filter(Boolean));
  const b = new Set(right.split(' ').filter(Boolean));
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const token of a) {
    if (b.has(token)) shared++;
  }
  return shared / Math.max(a.size, b.size);
}

function textSimilarity(expected: string, actual: string): number {
  const left = normalizeForMatch(expected);
  const right = normalizeForMatch(actual);
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.includes(right) || right.includes(left)) return 0.85;
  return tokenOverlap(left, right);
}

function parseReleaseYear(raw?: string): number | null {
  if (!raw) return null;
  const match = raw.match(/^(\d{4})/);
  return match ? Number(match[1]) : null;
}

function scoreCandidate(
  query: CoverLookupQuery,
  candidateTitle: string,
  candidateArtist: string,
  candidateYear: number | null,
): number {
  const titleScore = textSimilarity(query.title, candidateTitle);
  if (titleScore < 0.45) return 0;

  let score = titleScore * 60;
  if (query.artistName.trim()) {
    const artistScore = textSimilarity(query.artistName, candidateArtist);
    if (artistScore < 0.35) return 0;
    score += artistScore * 35;
  } else {
    score += 20;
  }

  if (query.releaseYear && candidateYear) {
    const diff = Math.abs(query.releaseYear - candidateYear);
    if (diff <= 1) score += 8;
    else if (diff <= 3) score += 4;
  }
  return score;
}

function upgradeItunesArtwork(url: string): string {
  const secure = url.replace(/^http:\/\//i, 'https://');
  return secure.replace(/\/\d+x\d+(?:bb)?(\.[a-z]+)$/i, '/600x600bb$1');
}

function isHttpUrl(url: string): boolean {
  try {
    const protocol = new URL(url).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

async function fetchJson<T>(fetchImpl: CoverLookupFetch, url: string, headers?: Record<string, string>): Promise<T | null> {
  try {
    const response = await fetchImpl(url, {
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function upgradeKugouArtwork(url: string): string {
  const secure = url.replace(/^http:\/\//i, 'https://');
  return secure.replace(/\{size\}/gi, '400');
}

async function searchKugouTerm(query: CoverLookupQuery, term: string, fetchImpl: CoverLookupFetch): Promise<string[]> {
  const url = 'http://mobilecdn.kugou.com/api/v3/search/album?format=json&page=1&pagesize=8&keyword=' + encodeURIComponent(term);
  const payload = await fetchJson<KugouSearchResponse>(fetchImpl, url, {
    'user-agent': BROWSER_USER_AGENT,
    accept: 'application/json',
  });
  const items = payload?.data?.info ?? [];
  if (!items.length) return [];

  const ranked = items
    .map(item => {
      if (!item.imgurl) return null;
      const score = scoreCandidate(
        query,
        item.albumname ?? '',
        item.singername ?? '',
        parseReleaseYear(item.publishtime),
      );
      if (score < 55) return null;
      const upgraded = upgradeKugouArtwork(item.imgurl);
      return isHttpUrl(upgraded) ? { url: upgraded, score } : null;
    })
    .filter((entry): entry is { url: string; score: number } => entry !== null)
    .sort((a, b) => b.score - a.score);

  return [...new Set(ranked.map(entry => entry.url))].slice(0, 5);
}

async function lookupFromKugou(query: CoverLookupQuery, fetchImpl: CoverLookupFetch): Promise<string[]> {
  const title = query.title.trim();
  const artist = query.artistName.trim();
  if (!title) return [];
  const fullTerm = [artist, title].filter(Boolean).join(' ');
  const first = await searchKugouTerm(query, fullTerm, fetchImpl);
  if (first.length || !artist) return first;
  return searchKugouTerm(query, title, fetchImpl);
}

function upgradeDoubanArtwork(url: string): string {
  const secure = url.replace(/^http:\/\//i, 'https://');
  return secure.replace(/\/view\/subject\/[sm]\/public\//i, '/view/subject/l/public/');
}

function parseDoubanSubtitle(subtitle?: string, yearField?: string): { artist: string; year: number | null } {
  const parts = (subtitle ?? '').split('/').map(part => part.trim()).filter(Boolean);
  let year = parseReleaseYear(yearField);
  const artistParts: string[] = [];
  for (const part of parts) {
    const parsedYear = parseReleaseYear(part);
    if (parsedYear && /^\d{4}(?:-\d{1,2}(?:-\d{1,2})?)?$/.test(part)) {
      if (!year) year = parsedYear;
      continue;
    }
    artistParts.push(part);
  }
  return { artist: artistParts[0] ?? '', year };
}

async function searchDoubanTerm(query: CoverLookupQuery, term: string, fetchImpl: CoverLookupFetch): Promise<string[]> {
  const url = 'https://m.douban.com/rexxar/api/v2/search?q=' + encodeURIComponent(term) + '&type=music';
  const payload = await fetchJson<DoubanSearchResponse>(fetchImpl, url, {
    'user-agent': BROWSER_USER_AGENT,
    referer: 'https://m.douban.com/search/',
    accept: 'application/json',
  });
  const items = payload?.subjects?.items ?? [];
  if (!items.length) return [];

  const ranked = items
    .map(item => {
      if (item.target_type !== 'music' || !item.target?.cover_url) return null;
      const { artist, year } = parseDoubanSubtitle(item.target.card_subtitle, item.target.year);
      const score = scoreCandidate(query, item.target.title ?? '', artist, year);
      if (score < 55) return null;
      const upgraded = upgradeDoubanArtwork(item.target.cover_url);
      return isHttpUrl(upgraded) ? { url: upgraded, score } : null;
    })
    .filter((entry): entry is { url: string; score: number } => entry !== null)
    .sort((a, b) => b.score - a.score);

  return [...new Set(ranked.map(entry => entry.url))].slice(0, 5);
}

async function lookupFromDouban(query: CoverLookupQuery, fetchImpl: CoverLookupFetch): Promise<string[]> {
  const title = query.title.trim();
  const artist = query.artistName.trim();
  if (!title) return [];
  const fullTerm = [artist, title].filter(Boolean).join(' ');
  const first = await searchDoubanTerm(query, fullTerm, fetchImpl);
  if (first.length || !artist) return first;
  return searchDoubanTerm(query, title, fetchImpl);
}

async function searchItunes(query: CoverLookupQuery, term: string, country: string | undefined, fetchImpl: CoverLookupFetch): Promise<string[]> {
  const countryParam = country ? `&country=${encodeURIComponent(country)}` : '';
  const url = `https://itunes.apple.com/search?media=music&entity=album&limit=8${countryParam}&term=` + encodeURIComponent(term);
  const payload = await fetchJson<{ results?: ItunesAlbumResult[] }>(fetchImpl, url);
  if (!payload?.results?.length) return [];

  const ranked = payload.results
    .map(item => {
      const rawUrl = item.artworkUrl100 || item.artworkUrl60 || '';
      if (!rawUrl) return null;
      const score = scoreCandidate(
        query,
        item.collectionName ?? '',
        item.artistName ?? '',
        parseReleaseYear(item.releaseDate),
      );
      if (score < 55) return null;
      const upgraded = upgradeItunesArtwork(rawUrl);
      return isHttpUrl(upgraded) ? { url: upgraded, score } : null;
    })
    .filter((entry): entry is { url: string; score: number } => entry !== null)
    .sort((a, b) => b.score - a.score);

  return [...new Set(ranked.map(entry => entry.url))].slice(0, 5);
}

async function lookupFromItunes(query: CoverLookupQuery, fetchImpl: CoverLookupFetch): Promise<string[]> {
  const term = [query.artistName.trim(), query.title.trim()].filter(Boolean).join(' ');
  if (!term) return [];
  if (CJK_PATTERN.test(term)) {
    for (const country of ['CN', 'TW']) {
      const found = await searchItunes(query, term, country, fetchImpl);
      if (found.length) return found;
    }
    return [];
  }
  return searchItunes(query, term, undefined, fetchImpl);
}

function escapeLuceneTerm(value: string): string {
  return value.replace(/["\\]/g, ' ').trim();
}

async function lookupFromCoverArtArchive(query: CoverLookupQuery, fetchImpl: CoverLookupFetch): Promise<string[]> {
  const titleTerm = escapeLuceneTerm(query.title);
  if (!titleTerm) return [];
  const artistTerm = escapeLuceneTerm(query.artistName);
  const lucene = artistTerm
    ? `releasegroup:"${titleTerm}" AND artist:"${artistTerm}"`
    : `releasegroup:"${titleTerm}"`;
  const searchUrl = 'https://musicbrainz.org/ws/2/release-group/?fmt=json&limit=5&query=' + encodeURIComponent(lucene);
  const search = await fetchJson<{ 'release-groups'?: MusicBrainzReleaseGroup[] }>(fetchImpl, searchUrl, {
    'user-agent': USER_AGENT,
    accept: 'application/json',
  });
  const groups = search?.['release-groups'] ?? [];
  if (!groups.length) return [];

  const matchedIds = groups
    .map(group => {
      if (!group.id) return null;
      const artist = (group['artist-credit'] ?? []).map(credit => credit.name ?? '').join(' ').trim();
      const score = scoreCandidate(query, group.title ?? '', artist, parseReleaseYear(group['first-release-date']));
      return score >= 55 ? { id: group.id, score } : null;
    })
    .filter((entry): entry is { id: string; score: number } => entry !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  const covers: string[] = [];
  for (const { id } of matchedIds) {
    const caaUrl = `https://coverartarchive.org/release-group/${encodeURIComponent(id)}`;
    const caa = await fetchJson<CoverArtArchiveResponse>(fetchImpl, caaUrl, {
      'user-agent': USER_AGENT,
      accept: 'application/json',
    });
    const images = caa?.images ?? [];
    const sorted = [...images].sort((a, b) => Number(Boolean(b.front)) - Number(Boolean(a.front)));
    for (const image of sorted) {
      const url = (image.thumbnails?.['500'] ?? image.thumbnails?.large ?? image.image ?? '').replace(/^http:\/\//i, 'https://');
      if (url && isHttpUrl(url)) covers.push(url);
    }
    if (covers.length >= 3) break;
  }
  return [...new Set(covers)].slice(0, 5);
}

export async function lookupSingleAlbumCover(
  query: CoverLookupQuery,
  fetchImpl: CoverLookupFetch = fetch,
): Promise<CoverLookupResult> {
  const hasCjk = CJK_PATTERN.test(query.title + ' ' + query.artistName);
  if (hasCjk) {
    const kugou = await lookupFromKugou(query, fetchImpl);
    if (kugou.length) return { coverUrl: kugou[0], candidates: kugou, source: 'kugou' };
    const itunes = await lookupFromItunes(query, fetchImpl);
    if (itunes.length) return { coverUrl: itunes[0], candidates: itunes, source: 'itunes' };
    const douban = await lookupFromDouban(query, fetchImpl);
    if (douban.length) return { coverUrl: douban[0], candidates: douban, source: 'douban' };
  } else {
    const itunes = await lookupFromItunes(query, fetchImpl);
    if (itunes.length) return { coverUrl: itunes[0], candidates: itunes, source: 'itunes' };
    const kugou = await lookupFromKugou(query, fetchImpl);
    if (kugou.length) return { coverUrl: kugou[0], candidates: kugou, source: 'kugou' };
    const douban = await lookupFromDouban(query, fetchImpl);
    if (douban.length) return { coverUrl: douban[0], candidates: douban, source: 'douban' };
  }
  const caa = await lookupFromCoverArtArchive(query, fetchImpl);
  if (caa.length) {
    return { coverUrl: caa[0], candidates: caa, source: 'coverartarchive' };
  }
  return { coverUrl: '', candidates: [], source: 'none' };
}

export async function lookupAlbumCovers(
  queries: CoverLookupQuery[],
  fetchImpl: CoverLookupFetch = fetch,
  concurrency = 4,
): Promise<CoverLookupResult[]> {
  const results = new Array<CoverLookupResult>(queries.length);
  let cursor = 0;

  async function worker() {
    while (cursor < queries.length) {
      const index = cursor++;
      results[index] = await lookupSingleAlbumCover(queries[index], fetchImpl);
    }
  }

  const workers = Array.from({ length: Math.min(Math.max(concurrency, 1), queries.length) }, () => worker());
  await Promise.all(workers);
  return results;
}
