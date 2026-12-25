import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { cleanAlbumFolderTitle, parseTrackFileName } from './album-audio.js';

export type LyricsSource = 'local' | 'lrclib' | 'netease' | 'none';

export interface TrackLyricsResult {
  found: boolean;
  instrumental: boolean;
  syncedLyrics: string | null;
  plainLyrics: string | null;
  source: LyricsSource;
  matchedTitle: string | null;
  matchedArtist: string | null;
  cachedAt: string;
}

export interface LyricsLookupQuery {
  albumFolder: string;
  trackFile: string;
  artistHint?: string;
  durationSec?: number;
  audioFilePath?: string;
  cacheDir?: string;
  forceRefresh?: boolean;
  fetchImpl?: typeof fetch;
}

interface LrclibRecord {
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

interface NeteaseSearchResponse {
  result?: {
    songs?: {
      id?: number;
      name?: string;
      duration?: number;
      artists?: { name?: string }[];
      album?: { name?: string };
    }[];
  };
}

interface NeteaseLyricResponse {
  nolyric?: boolean;
  uncollected?: boolean;
  lrc?: { lyric?: string };
}

const REQUEST_TIMEOUT_MS = 6_000;
const MISS_CACHE_TTL_MS = 12 * 60 * 60 * 1_000;
const USER_AGENT = 'RockRoll/1.0 (https://github.com/Ashin-7/RockRoll)';
const BROWSER_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const LRC_TIMESTAMP_PATTERN = /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/;

const TRAD_TO_SIMP: Record<string, string> = {
  飛: '飞', 樓: '楼', 時: '时', 喚: '唤', 來: '来', 雲: '云', 霧: '雾', 採: '采',
  繞: '绕', 氣: '气', 無: '无', 長: '长', 搖: '摇', 滾: '滚', 萬: '万', 紅: '红',
  場: '场', 農: '农', 給: '给', 點: '点', 顏: '颜', 國: '国', 樂: '乐', 愛: '爱',
  夢: '梦', 聲: '声', 電: '电', 風: '风', 門: '门', 開: '开', 關: '关', 車: '车',
  軍: '军', 東: '东', 與: '与', 為: '为', 這: '这', 個: '个', 們: '们', 說: '说',
  聽: '听', 見: '见', 裏: '里', 裡: '里', 舊: '旧', 記: '记', 憶: '忆', 語: '语',
  話: '话', 誰: '谁', 還: '还', 進: '进', 過: '过', 邊: '边', 離: '离', 難: '难',
  響: '响', 頭: '头', 題: '题', 體: '体', 歲: '岁', 塵: '尘', 淚: '泪', 歸: '归',
  遠: '远', 處: '处', 畫: '画', 決: '决', 羅: '罗', 廠: '厂', 頌: '颂', 爺: '爷',
  鋼: '钢', 調: '调', 著: '着', 燒: '烧', 縣: '县', 兩: '两', 鄉: '乡', 隊: '队',
  條: '条', 藝: '艺', 雜: '杂', 機: '机', 鐵: '铁', 貓: '猫', 魚: '鱼', 鳥: '鸟',
  馬: '马', 龍: '龙', 鳳: '凤', 華: '华', 漢: '汉', 詩: '诗', 詞: '词', 曲: '曲',
};

// 常见拼音专辑目录名到中文专辑/艺人的轻量别名映射，便于检索中文歌词库。
const ALBUM_ALIAS_MAP: Record<string, { album: string; artist?: string; trackAliases?: Record<string, string> }> = {
  'fei gou': {
    album: '飞狗',
    artist: '崔健',
    trackAliases: {
      'fei gou': '飞狗',
      'shi jian de b mian': '时间的B面',
      'liu shou zhe': '留守者',
      'mo ri hai tan': '末日海滩',
      'ai qing liang zi ding lv': '爱情量子定律',
      'tu zi niu': '兔子牛',
      'ban bian er tian': '半边儿天',
      'ji xu': '继续',
    },
  },
};

function toSimplified(input: string): string {
  let out = '';
  for (const ch of input) out += TRAD_TO_SIMP[ch] ?? ch;
  return out;
}

function stripParenthetical(input: string): string {
  return input
    // 兼容混用全角/半角括号（如 "北归 （Heading Back North)"）
    .replace(/[（(][^）)]*[）)]/g, ' ')
    .replace(/[【[][^】\]]*[】\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractInlineArtistAndTitle(trackTitle: string): { title: string; inlineArtist?: string } {
  // 兼容 "交工樂隊-縣道184" 这种文件名内置艺人前缀
  const match = /^([\u4e00-\u9fffA-Za-z0-9&.\s]{2,18}?)\s*[-–—]\s*(.+)$/.exec(trackTitle.trim());
  if (!match) return { title: trackTitle };
  const left = match[1].trim();
  const right = match[2].trim();
  if (!right || /^\d+$/.test(left)) return { title: trackTitle };
  return { title: right, inlineArtist: left };
}

function normalizeText(input: string): string {
  return toSimplified(input)
    .replace(/\u0000|\ufeff/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function textSimilarity(expected: string, actual: string): number {
  const left = normalizeText(expected);
  const right = normalizeText(actual);
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.includes(right) || right.includes(left)) return 0.85;

  if (CJK_PATTERN.test(left) || CJK_PATTERN.test(right)) {
    const a = new Set([...left.replace(/\s+/g, '')]);
    const b = new Set([...right.replace(/\s+/g, '')]);
    if (!a.size || !b.size) return 0;
    let shared = 0;
    for (const ch of a) if (b.has(ch)) shared++;
    return shared / Math.max(a.size, b.size);
  }

  const a = new Set(left.split(' ').filter(Boolean));
  const b = new Set(right.split(' ').filter(Boolean));
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared++;
  return shared / Math.max(a.size, b.size);
}

function cleanSyncedLyrics(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.replace(/\r\n/g, '\n').trim();
  if (!trimmed || !LRC_TIMESTAMP_PATTERN.test(trimmed)) return null;
  return trimmed;
}

function cleanPlainLyrics(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.replace(/\r\n/g, '\n').trim();
  return trimmed || null;
}

function stripLrcTimestamps(synced: string): string {
  return synced
    .split('\n')
    .map(line => line.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, '').trim())
    .filter(line => line && !/^\[(?:ti|ar|al|by|offset|re|ve):.*\]$/i.test(line))
    .join('\n')
    .trim();
}

function cacheFilePath(cacheDir: string, albumFolder: string, trackFile: string): string {
  const key = createHash('sha256')
    .update(`${albumFolder}\0${trackFile}`)
    .digest('hex');
  return path.join(cacheDir, `${key}.json`);
}

async function readLocalSidecarLrc(audioFilePath?: string): Promise<TrackLyricsResult | null> {
  if (!audioFilePath) return null;
  const ext = path.extname(audioFilePath);
  const lrcPath = `${audioFilePath.slice(0, audioFilePath.length - ext.length)}.lrc`;
  const raw = await readFile(lrcPath, 'utf8').catch(() => null);
  if (!raw || !raw.trim()) return null;

  const syncedLyrics = cleanSyncedLyrics(raw);
  const plainLyrics = syncedLyrics ? stripLrcTimestamps(syncedLyrics) : cleanPlainLyrics(raw);
  return {
    found: true,
    instrumental: false,
    syncedLyrics,
    plainLyrics,
    source: 'local',
    matchedTitle: parseTrackFileName(path.basename(audioFilePath)).title,
    matchedArtist: null,
    cachedAt: new Date().toISOString(),
  };
}

async function readDiskCache(cacheDir: string, albumFolder: string, trackFile: string): Promise<TrackLyricsResult | null> {
  const file = cacheFilePath(cacheDir, albumFolder, trackFile);
  const raw = await readFile(file, 'utf8').catch(() => null);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as TrackLyricsResult;
    if (!parsed || typeof parsed.found !== 'boolean' || typeof parsed.cachedAt !== 'string') {
      return null;
    }
    if (!parsed.found) {
      const age = Date.now() - Date.parse(parsed.cachedAt);
      if (!Number.isFinite(age) || age > MISS_CACHE_TTL_MS) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function writeDiskCache(
  cacheDir: string,
  albumFolder: string,
  trackFile: string,
  result: TrackLyricsResult,
): Promise<void> {
  try {
    await mkdir(cacheDir, { recursive: true });
    await writeFile(
      cacheFilePath(cacheDir, albumFolder, trackFile),
      JSON.stringify(result, null, 2),
      'utf8',
    );
  } catch {
    // 缓存写入失败不影响接口正常返回。
  }
}

async function fetchJson<T>(
  fetchImpl: typeof fetch,
  url: string,
  headers: Record<string, string>,
): Promise<T | null> {
  try {
    const res = await fetchImpl(url, {
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function searchLrclib(
  fetchImpl: typeof fetch,
  trackTitle: string,
  albumTitle: string,
  artistHint?: string,
  durationSec?: number,
): Promise<TrackLyricsResult | null> {
  const cleanTrack = stripParenthetical(trackTitle) || trackTitle;
  const cleanAlbum = stripParenthetical(albumTitle) || albumTitle;
  const simpTrack = toSimplified(cleanTrack);
  const simpAlbum = toSimplified(cleanAlbum);

  const queries: URLSearchParams[] = [];
  const primary = new URLSearchParams({ track_name: cleanTrack, album_name: cleanAlbum });
  if (artistHint) primary.set('artist_name', artistHint);
  queries.push(primary);

  if (simpTrack !== cleanTrack || simpAlbum !== cleanAlbum) {
    const simpParams = new URLSearchParams({ track_name: simpTrack, album_name: simpAlbum });
    if (artistHint) simpParams.set('artist_name', artistHint);
    queries.push(simpParams);
  }

  // 兜底：仅按歌名 + 艺人搜索，覆盖专辑名带 Mix/版本后缀的条目
  const trackOnly = new URLSearchParams({ track_name: simpTrack });
  if (artistHint) trackOnly.set('artist_name', artistHint);
  queries.push(trackOnly);

  let best: { score: number; record: LrclibRecord } | null = null;

  for (const params of queries) {
    const url = `https://lrclib.net/api/search?${params.toString()}`;
    const items = await fetchJson<LrclibRecord[]>(fetchImpl, url, { 'User-Agent': USER_AGENT });
    if (!Array.isArray(items) || !items.length) continue;

    for (const item of items) {
      const candidateTitle = (item.trackName || '').replace(/\u0000|\ufeff/g, '');
      const titleScore = Math.max(
        textSimilarity(trackTitle, candidateTitle),
        textSimilarity(cleanTrack, stripParenthetical(candidateTitle)),
      );
      if (titleScore < 0.65) continue;

      const albumScore = item.albumName
        ? Math.max(
          textSimilarity(albumTitle, item.albumName),
          textSimilarity(cleanAlbum, stripParenthetical(item.albumName)),
        )
        : 0;
      const artistScore = artistHint && item.artistName
        ? textSimilarity(artistHint, item.artistName)
        : 0;

      // 未匹配到专辑且未匹配到艺人时，要求歌名几乎完全一致且不能有明显时长冲突
      if (albumScore < 0.45 && artistScore < 0.45 && titleScore < 0.95) continue;

      let durationBonus = 0;
      if (durationSec && durationSec > 0 && typeof item.duration === 'number' && item.duration > 0) {
        const diff = Math.abs(durationSec - item.duration);
        if (diff <= 5) durationBonus = 0.25;
        else if (diff <= 15) durationBonus = 0.1;
        else if (diff > 60) durationBonus = -0.3;
      }

      const synced = cleanSyncedLyrics(item.syncedLyrics);
      const plain = cleanPlainLyrics(item.plainLyrics);
      const hasLyrics = Boolean(synced || plain || item.instrumental);
      if (!hasLyrics) continue;

      const formatBonus = synced ? 0.35 : (plain ? 0.15 : 0.05);
      const score = titleScore * 1.4 + albumScore * 1.0 + artistScore * 0.6 + durationBonus + formatBonus;

      if (!best || score > best.score) {
        best = { score, record: item };
      }
    }

    if (best && best.score >= 2.2 && cleanSyncedLyrics(best.record.syncedLyrics)) {
      break;
    }
  }

  if (!best) return null;

  const syncedLyrics = cleanSyncedLyrics(best.record.syncedLyrics);
  const plainLyrics = cleanPlainLyrics(best.record.plainLyrics)
    ?? (syncedLyrics ? stripLrcTimestamps(syncedLyrics) : null);

  return {
    found: true,
    instrumental: Boolean(best.record.instrumental && !syncedLyrics && !plainLyrics),
    syncedLyrics,
    plainLyrics,
    source: 'lrclib',
    matchedTitle: best.record.trackName?.replace(/\u0000|\ufeff/g, '') || null,
    matchedArtist: best.record.artistName || null,
    cachedAt: new Date().toISOString(),
  };
}

async function searchNetease(
  fetchImpl: typeof fetch,
  trackTitle: string,
  albumTitle: string,
  artistHint?: string,
  durationSec?: number,
): Promise<TrackLyricsResult | null> {
  const cleanTrack = toSimplified(stripParenthetical(trackTitle) || trackTitle);
  const cleanAlbum = toSimplified(stripParenthetical(albumTitle) || albumTitle);

  const keywords = [
    [cleanTrack, artistHint || cleanAlbum].filter(Boolean).join(' '),
    artistHint ? `${cleanTrack} ${cleanAlbum}` : '',
    cleanTrack,
  ].filter((v, idx, arr) => v && arr.indexOf(v) === idx);

  const headers = {
    'User-Agent': BROWSER_USER_AGENT,
    Referer: 'https://music.163.com/',
  };

  const candidates = new Map<number, {
    id: number;
    name: string;
    artist: string | null;
    score: number;
  }>();

  for (const keyword of keywords) {
    const searchUrl = `https://music.163.com/api/search/get?type=1&limit=10&s=${encodeURIComponent(keyword)}`;
    const payload = await fetchJson<NeteaseSearchResponse>(fetchImpl, searchUrl, headers);
    const songs = payload?.result?.songs;
    if (!Array.isArray(songs) || !songs.length) continue;

    for (const song of songs) {
      if (!song.id || !song.name) continue;
      const titleScore = Math.max(
        textSimilarity(trackTitle, song.name),
        textSimilarity(cleanTrack, stripParenthetical(song.name)),
      );
      if (titleScore < 0.6) continue;

      const albumName = song.album?.name ?? '';
      const albumScore = albumName
        ? Math.max(
          textSimilarity(albumTitle, albumName),
          textSimilarity(cleanAlbum, stripParenthetical(albumName)),
        )
        : 0;
      const artistName = song.artists?.[0]?.name ?? '';
      const artistScore = artistHint && artistName ? textSimilarity(artistHint, artistName) : 0;

      if (albumScore < 0.4 && artistScore < 0.4 && titleScore < 0.92) continue;

      let durationBonus = 0;
      if (durationSec && durationSec > 0 && typeof song.duration === 'number' && song.duration > 0) {
        const diff = Math.abs(durationSec - song.duration / 1000);
        if (diff <= 5) durationBonus = 0.25;
        else if (diff <= 15) durationBonus = 0.1;
        else if (diff > 60) durationBonus = -0.3;
      }

      const score = titleScore * 1.4 + albumScore * 1.0 + artistScore * 0.6 + durationBonus;
      const existing = candidates.get(song.id);
      if (!existing || score > existing.score) {
        candidates.set(song.id, {
          id: song.id,
          name: song.name,
          artist: artistName || null,
          score,
        });
      }
    }
  }

  const ranked = [...candidates.values()].sort((a, b) => b.score - a.score).slice(0, 4);
  if (!ranked.length) return null;

  let instrumentalFallback: TrackLyricsResult | null = null;
  let plainFallback: TrackLyricsResult | null = null;

  // 依次检查前 4 个高分候选，优先返回带同步时间戳的歌词，避免混音版缺词时漏掉原版词。
  for (const song of ranked) {
    const lyricUrl = `https://music.163.com/api/song/lyric?id=${song.id}&lv=1&tv=1`;
    const lyricPayload = await fetchJson<NeteaseLyricResponse>(fetchImpl, lyricUrl, headers);
    if (!lyricPayload) continue;

    if (lyricPayload.nolyric) {
      if (!instrumentalFallback) {
        instrumentalFallback = {
          found: true,
          instrumental: true,
          syncedLyrics: null,
          plainLyrics: null,
          source: 'netease',
          matchedTitle: song.name,
          matchedArtist: song.artist,
          cachedAt: new Date().toISOString(),
        };
      }
      continue;
    }

    const rawLrc = lyricPayload.lrc?.lyric ?? null;
    const syncedLyrics = cleanSyncedLyrics(rawLrc);
    const plainLyrics = syncedLyrics ? stripLrcTimestamps(syncedLyrics) : cleanPlainLyrics(rawLrc);
    if (syncedLyrics) {
      return {
        found: true,
        instrumental: false,
        syncedLyrics,
        plainLyrics,
        source: 'netease',
        matchedTitle: song.name,
        matchedArtist: song.artist,
        cachedAt: new Date().toISOString(),
      };
    }
    if (plainLyrics && !plainFallback) {
      plainFallback = {
        found: true,
        instrumental: false,
        syncedLyrics: null,
        plainLyrics,
        source: 'netease',
        matchedTitle: song.name,
        matchedArtist: song.artist,
        cachedAt: new Date().toISOString(),
      };
    }
  }

  return plainFallback ?? instrumentalFallback;
}

export async function lookupTrackLyrics(query: LyricsLookupQuery): Promise<TrackLyricsResult> {
  const local = await readLocalSidecarLrc(query.audioFilePath);
  if (local) return local;

  if (query.cacheDir && !query.forceRefresh) {
    const cached = await readDiskCache(query.cacheDir, query.albumFolder, query.trackFile);
    if (cached) return cached;
  }

  const fetchImpl = query.fetchImpl ?? fetch;
  const rawAlbumTitle = cleanAlbumFolderTitle(query.albumFolder);
  const rawTrackTitle = parseTrackFileName(query.trackFile).title;
  const extracted = extractInlineArtistAndTitle(rawTrackTitle);

  const albumAlias = ALBUM_ALIAS_MAP[normalizeText(rawAlbumTitle)];
  const albumTitle = albumAlias?.album ?? rawAlbumTitle;
  const trackAlias = albumAlias?.trackAliases?.[normalizeText(extracted.title)];
  const trackTitle = trackAlias ?? extracted.title;
  const artistHint = query.artistHint ?? albumAlias?.artist ?? extracted.inlineArtist;

  const lrclibResult = await searchLrclib(
    fetchImpl,
    trackTitle,
    albumTitle,
    artistHint,
    query.durationSec,
  );
  if (lrclibResult && (lrclibResult.syncedLyrics || lrclibResult.instrumental)) {
    if (query.cacheDir) {
      await writeDiskCache(query.cacheDir, query.albumFolder, query.trackFile, lrclibResult);
    }
    return lrclibResult;
  }

  const neteaseResult = await searchNetease(
    fetchImpl,
    trackTitle,
    albumTitle,
    artistHint,
    query.durationSec,
  );

  const finalResult: TrackLyricsResult =
    (neteaseResult?.syncedLyrics ? neteaseResult : null)
    ?? lrclibResult
    ?? neteaseResult
    ?? {
      found: false,
      instrumental: false,
      syncedLyrics: null,
      plainLyrics: null,
      source: 'none',
      matchedTitle: null,
      matchedArtist: null,
      cachedAt: new Date().toISOString(),
    };

  if (query.cacheDir) {
    await writeDiskCache(query.cacheDir, query.albumFolder, query.trackFile, finalResult);
  }

  return finalResult;
}
