import { apiGet, apiQuery } from '../../lib/api';

export interface AlbumAudioTrack {
  fileName: string;
  title: string;
  trackNumber: number | null;
  sizeBytes: number;
  mimeType: string;
}

export interface AlbumAudioCollection {
  folderName: string;
  title: string;
  trackCount: number;
  totalSizeBytes: number;
  tracks: AlbumAudioTrack[];
}

export interface AlbumAudioCatalog {
  configured: boolean;
  albums: AlbumAudioCollection[];
}

export interface TrackLyrics {
  found: boolean;
  instrumental: boolean;
  syncedLyrics: string | null;
  plainLyrics: string | null;
  source: 'local' | 'lrclib' | 'netease' | 'none';
  matchedTitle: string | null;
  matchedArtist: string | null;
  cachedAt: string;
}

// 覆盖常见繁简字差异，保证繁体/简体笔记与目录名能稳定对齐。
const TRAD_TO_SIMP: Record<string, string> = {
  飛: '飞',
  樓: '楼',
  時: '时',
  喚: '唤',
  來: '来',
  雲: '云',
  霧: '雾',
  採: '采',
  繞: '绕',
  氣: '气',
  無: '无',
  長: '长',
  搖: '摇',
  滾: '滚',
  萬: '万',
  紅: '红',
  場: '场',
  農: '农',
  給: '给',
  點: '点',
  顏: '颜',
  國: '国',
  樂: '乐',
  歌: '歌',
  愛: '爱',
  夢: '梦',
  聲: '声',
  電: '电',
  風: '风',
  門: '门',
  開: '开',
  關: '关',
  車: '车',
  軍: '军',
  東: '东',
  與: '与',
  為: '为',
  這: '这',
  個: '个',
  們: '们',
  說: '说',
  聽: '听',
  見: '见',
  裏: '里',
  裡: '里',
  舊: '旧',
  記: '记',
  憶: '忆',
  語: '语',
  話: '话',
  誰: '谁',
  還: '还',
  進: '进',
  過: '过',
  邊: '边',
  離: '离',
  難: '难',
  響: '响',
  頭: '头',
  題: '题',
  體: '体',
};

function toSimplified(input: string): string {
  let result = '';
  for (const ch of input) {
    result += TRAD_TO_SIMP[ch] ?? ch;
  }
  return result;
}

export function normalizeMatchText(input: string): string {
  return toSimplified(input)
    .toLowerCase()
    .replace(/^album\s*[-–—:]\s*/i, '')
    .replace(/[《》「」『』“”"'`·•・,，.。!！?？:：;；/\\\-–—_\s()（）[\]【】]+/g, '')
    .trim();
}

function stripParenthetical(input: string): string {
  return input
    .replace(/\([^)]*\)/g, ' ')
    .replace(/（[^）]*）/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/【[^】]*】/g, ' ')
    .trim();
}

export function listAudioAlbums(signal?: AbortSignal): Promise<AlbumAudioCatalog> {
  return apiGet<AlbumAudioCatalog>('/api/audio/albums', signal);
}

export function buildAudioStreamUrl(folderName: string, fileName: string): string {
  return apiQuery('/api/audio/stream', { album: folderName, track: fileName });
}

export function fetchTrackLyrics(
  folderName: string,
  fileName: string,
  options?: { artist?: string | null; duration?: number; refresh?: boolean; signal?: AbortSignal },
): Promise<TrackLyrics> {
  const path = apiQuery('/api/audio/lyrics', {
    album: folderName,
    track: fileName,
    artist: options?.artist?.trim() || undefined,
    duration: options?.duration && options.duration > 0 ? Math.round(options.duration) : undefined,
    refresh: options?.refresh ? 1 : undefined,
  });
  return apiGet<TrackLyrics>(path, options?.signal);
}

function extractParenthetical(input: string): string[] {
  const results: string[] = [];
  const regex = /[（(\[【]([^）)\]】]+)[）)\]】]/g;
  let match: RegExpExecArray | null = regex.exec(input);
  while (match) {
    const cleaned = match[1].replace(/\b(19|20)\d{2}\b.*$/i, '').replace(/[-–—]\s*$/, '').trim();
    if (cleaned.length >= 3) results.push(cleaned);
    match = regex.exec(input);
  }
  return results;
}

interface SearchAlbumHit {
  id: string;
  title: string;
  artistName?: string | null;
  coverUrl?: string | null;
}

interface NoteCoverHit {
  title: string;
  albumTitle?: string | null;
  artistName?: string | null;
  albumCoverUrl?: string | null;
}

const resolvedMetaCache = new Map<string, { coverUrl: string | null; artistName: string | null }>();

// 从抽屉直接点播本地音频文件夹时可能缺少 coverUrl，按专辑名依次从公开曲库与听歌笔记补全。
export async function resolveAlbumCoverMeta(
  folderName: string,
  albumTitle: string,
  signal?: AbortSignal,
): Promise<{ coverUrl: string | null; artistName: string | null }> {
  const cached = resolvedMetaCache.get(folderName);
  if (cached) return cached;

  const baseTitle = stripParenthetical(albumTitle);
  const parenTitles = extractParenthetical(albumTitle);
  const queries = Array.from(
    new Set([baseTitle, ...parenTitles, albumTitle].map(s => s.trim()).filter(Boolean)),
  );
  const targetKeys = queries.map(normalizeMatchText).filter(Boolean);

  for (const q of queries) {
    try {
      const res = await apiGet<{ albums?: SearchAlbumHit[] }>(
        apiQuery('/api/search', { q, limit: 8 }),
        signal,
      );
      const hits = Array.isArray(res?.albums) ? res.albums : [];
      if (!hits.length) continue;

      const withCover = hits.filter(h => Boolean(h.coverUrl?.trim()));
      const pool = withCover.length ? withCover : hits;
      const exact = pool.find(h => {
        const key = normalizeMatchText(h.title);
        const baseKey = normalizeMatchText(stripParenthetical(h.title));
        return targetKeys.includes(key) || targetKeys.includes(baseKey);
      });
      const chosen = exact ?? pool[0];
      if (chosen?.coverUrl?.trim()) {
        const result = {
          coverUrl: chosen.coverUrl.trim(),
          artistName: chosen.artistName?.trim() || null,
        };
        resolvedMetaCache.set(folderName, result);
        return result;
      }
    } catch {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    }
  }

  // 公开搜索未命中封面时，回退从听歌笔记按繁简归一匹配封面与艺人名。
  try {
    const notesRes = await apiGet<{ items?: NoteCoverHit[] }>('/api/notes', signal);
    const notes = Array.isArray(notesRes?.items) ? notesRes.items : [];
    const matchedNote = notes.find(n => {
      if (!n.albumCoverUrl?.trim()) return false;
      const keys = [n.albumTitle, n.title]
        .filter((v): v is string => Boolean(v?.trim()))
        .flatMap(v => [normalizeMatchText(v), normalizeMatchText(stripParenthetical(v))])
        .filter(Boolean);
      return keys.some(k => targetKeys.some(tk => tk === k || tk.includes(k) || k.includes(tk)));
    });
    if (matchedNote?.albumCoverUrl?.trim()) {
      const result = {
        coverUrl: matchedNote.albumCoverUrl.trim(),
        artistName: matchedNote.artistName?.trim() || null,
      };
      resolvedMetaCache.set(folderName, result);
      return result;
    }
  } catch {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  }

  const empty = { coverUrl: null, artistName: null };
  resolvedMetaCache.set(folderName, empty);
  return empty;
}

export function matchAudioAlbum(
  albums: AlbumAudioCollection[],
  target: { albumTitle?: string | null; title?: string | null },
): AlbumAudioCollection | null {
  if (!albums.length) return null;

  const rawCandidates = [target.albumTitle, target.title]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  if (!rawCandidates.length) return null;

  const exactKeys = rawCandidates.map(normalizeMatchText).filter(Boolean);
  const baseKeys = rawCandidates.map(v => normalizeMatchText(stripParenthetical(v))).filter(Boolean);

  // 1. 完整名称精确匹配（区分 2017 Mix / 2024 Mix 等版本后缀）
  for (const key of exactKeys) {
    const found = albums.find(a => normalizeMatchText(a.title) === key);
    if (found) return found;
  }

  // 2. 去括号后的主标题精确匹配
  for (const key of baseKeys) {
    if (key.length < 2) continue;
    const found = albums.find(a => normalizeMatchText(stripParenthetical(a.title)) === key);
    if (found) return found;
  }

  // 3. 较长标题的包含匹配（兼容笔记标题包含“深度听记 / 专辑名”等前缀后缀）
  let best: { album: AlbumAudioCollection; score: number } | null = null;
  for (const album of albums) {
    const albumBase = normalizeMatchText(stripParenthetical(album.title));
    if (albumBase.length < 2) continue;
    for (const key of [...exactKeys, ...baseKeys]) {
      if (key.length < 2) continue;
      if (key.includes(albumBase) || albumBase.includes(key)) {
        const overlap = Math.min(key.length, albumBase.length);
        const score = overlap / Math.max(key.length, albumBase.length) + overlap * 0.01;
        if (!best || score > best.score) {
          best = { album, score };
        }
      }
    }
  }

  return best ? best.album : null;
}

export function matchAudioTrackIndex(
  album: AlbumAudioCollection,
  track: { indexLabel?: string; title?: string; fallbackIndex?: number },
): number {
  if (!album.tracks.length) return -1;

  const targetTitle = track.title ? normalizeMatchText(track.title) : '';
  const targetBase = track.title ? normalizeMatchText(stripParenthetical(track.title)) : '';

  if (targetTitle) {
    const exactIdx = album.tracks.findIndex(item => normalizeMatchText(item.title) === targetTitle);
    if (exactIdx >= 0) return exactIdx;
  }

  if (targetBase && targetBase.length >= 2) {
    const baseIdx = album.tracks.findIndex(item => {
      const itemBase = normalizeMatchText(stripParenthetical(item.title));
      return itemBase === targetBase
        || (itemBase.length >= 2 && (itemBase.includes(targetBase) || targetBase.includes(itemBase)));
    });
    if (baseIdx >= 0) return baseIdx;
  }

  if (track.indexLabel) {
    const numMatch = /(\d{1,3})/.exec(track.indexLabel);
    if (numMatch) {
      const trackNum = Number(numMatch[1]);
      const byNum = album.tracks.findIndex(item => item.trackNumber === trackNum);
      if (byNum >= 0) return byNum;
    }
  }

  if (
    typeof track.fallbackIndex === 'number'
    && track.fallbackIndex >= 0
    && track.fallbackIndex < album.tracks.length
  ) {
    return track.fallbackIndex;
  }

  return -1;
}

export function formatPlayerTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
