export type AnontravelerSourceKind = 'version' | 'rank';

export interface ParsedAnontravelerUrl {
  sourceKind: AnontravelerSourceKind;
  externalId: string;
  sourceUrl: string;
  apiUrl: string;
}

export interface AnontravelerDirectoryRank {
  rankId: string;
  title: string;
  description: string;
  sourceUrl: string;
  typeIndex: number | null;
  typeName: string;
  updatedAtTimestamp: number | null;
}

export interface AnontravelerVersionRef {
  versionId: string;
  title: string;
  sourceUrl: string;
  isPublished: boolean;
}

export interface NormalizedAnontravelerArtist {
  externalId: string;
  name: string;
}

export interface NormalizedAnontravelerAlbum {
  externalId: string;
  title: string;
  artistExternalId: string | null;
  artistName: string;
  releaseYear: number | null;
  coverUrl: string;
  styles: string[];
  albumType: 'album' | 'ep' | 'live' | 'compilation';
  note: string;
}

export interface NormalizedAnontravelerArchiveItem {
  externalId: string;
  albumExternalId: string;
  displayTitle: string;
  position: number | null;
  note: string;
}

export interface NormalizedAnontravelerCollection {
  sourceKind: AnontravelerSourceKind;
  externalId: string;
  title: string;
  description: string;
  sourceUrl: string;
  artists: NormalizedAnontravelerArtist[];
  albums: NormalizedAnontravelerAlbum[];
  archiveItems: NormalizedAnontravelerArchiveItem[];
}

export interface AnontravelerFetchLike {
  (input: string, init?: RequestInit): Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
  }>;
}

interface RawArtistPayload {
  _id?: unknown;
  name?: unknown;
}

interface RawStylePayload {
  name?: unknown;
  title?: unknown;
}

interface RawAlbumPayload {
  _id?: unknown;
  title?: unknown;
  primary_img?: unknown;
  year?: unknown;
  album_type?: unknown;
  styles?: unknown;
  relate_styles?: unknown;
  main_artist?: RawArtistPayload;
  artists?: unknown;
}

interface RawItemPayload {
  _id?: unknown;
  content?: unknown;
  rank_order?: unknown;
  main_artist_id?: RawArtistPayload;
  album_id?: { _id?: unknown };
  main_album?: RawAlbumPayload;
}

interface RawVersionOrRankPayload {
  data?: {
    article?: {
      _id?: unknown;
      title?: unknown;
      content?: unknown;
    };
    info?: {
      _id?: unknown;
      title?: unknown;
      desc?: unknown;
    };
    items?: unknown;
  };
}

interface RawVersionsListPayload {
  data?: {
    articles?: Array<{
      _id?: unknown;
      title?: unknown;
      is_published?: unknown;
    }>;
  };
}

interface RawDirectoryPayload {
  data?: {
    pages?: {
      total?: unknown;
      pageNow?: unknown;
      perPage?: unknown;
    };
    ranks?: Array<{
      _id?: unknown;
      title?: unknown;
      desc?: unknown;
      ts_updated?: unknown;
      type?: {
        index?: unknown;
        name?: unknown;
      };
    }>;
  };
}

const ANONTRAVELER_ORIGIN = 'https://www.anontraveler.com';
const ALBUM_RANK_TYPE_INDEX = 2;
const DEFAULT_FETCH_TIMEOUT_MS = 15_000;
const MAX_DIRECTORY_PAGES = 50;

export class AnontravelerFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AnontravelerFetchError';
  }
}

function readTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readStyleText(value: unknown): string {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (value && typeof value === 'object') {
    const record = value as RawStylePayload;
    return readStyleText(record.name ?? record.title);
  }
  return '';
}

function readAlbumStyles(album: RawAlbumPayload): string[] {
  const combined: unknown[] = [
    ...(Array.isArray(album.styles) ? album.styles : []),
    ...(Array.isArray(album.relate_styles) ? album.relate_styles : []),
  ];
  const styles: string[] = [];
  const seen = new Set<string>();

  for (const entry of combined) {
    const name = readStyleText(entry);
    if (!name || seen.has(name)) {
      continue;
    }
    seen.add(name);
    styles.push(name);
  }

  return styles;
}

function normalizeAlbumType(value: unknown): 'album' | 'ep' | 'live' | 'compilation' {
  const normalized = readStyleText(value).toLowerCase();
  if (normalized === 'ep' || normalized === 'live' || normalized === 'compilation') {
    return normalized;
  }
  return 'album';
}

function readReleaseYear(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1800 && value <= 2200) {
    return value;
  }
  if (typeof value === 'string' && /^\d{4}$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (parsed >= 1800 && parsed <= 2200) {
      return parsed;
    }
  }
  return null;
}

export function parseAnontravelerUrl(rawUrl: string): ParsedAnontravelerUrl {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    throw new AnontravelerFetchError('Invalid Anontraveler URL');
  }

  const isAllowedProtocol = parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:';
  const isAllowedHost = parsedUrl.hostname === 'www.anontraveler.com' || parsedUrl.hostname === 'anontraveler.com';
  const match = parsedUrl.pathname.replace(/\/+$/, '').match(/^\/rank\/(version|rank)\/([A-Za-z0-9_-]+)$/);

  if (!isAllowedProtocol || !isAllowedHost || !match) {
    throw new AnontravelerFetchError('Only public Anontraveler /rank/version/:id or /rank/rank/:id URLs are supported');
  }

  const sourceKind = match[1] as AnontravelerSourceKind;
  const externalId = match[2];

  return {
    sourceKind,
    externalId,
    sourceUrl: `${ANONTRAVELER_ORIGIN}/rank/${sourceKind}/${externalId}`,
    apiUrl: `${ANONTRAVELER_ORIGIN}/api/rank/${sourceKind}/${externalId}`,
  };
}

export function normalizeAnontravelerPayload(
  payload: unknown,
  parsed: ParsedAnontravelerUrl,
  fallbackNotesByAlbumId: ReadonlyMap<string, string> = new Map(),
): NormalizedAnontravelerCollection {
  const typed = (payload && typeof payload === 'object' ? payload : {}) as RawVersionOrRankPayload;
  const data = typed.data;
  if (!data || (!data.article && !data.info)) {
    throw new AnontravelerFetchError(`Unexpected Anontraveler payload for ${parsed.sourceKind}/${parsed.externalId}`);
  }

  const header = data.article ?? data.info;
  const externalId = readTrimmedString(header?._id) || parsed.externalId;
  const title = readTrimmedString(header?.title) || `Anontraveler ${parsed.sourceKind} ${externalId}`;
  const description = readTrimmedString(data.article?.content ?? data.info?.desc);
  // 主榜单 API 的 rank_order 从 1 开始，版本页 API 的 rank_order 从 0 开始。
  const rankOrderBase = data.info && !data.article ? 1 : 0;

  const rawItems = Array.isArray(data.items) ? (data.items as RawItemPayload[]) : [];
  const artistsById = new Map<string, NormalizedAnontravelerArtist>();
  const albumsById = new Map<string, NormalizedAnontravelerAlbum>();
  const archiveItemsByAlbumId = new Map<string, NormalizedAnontravelerArchiveItem>();

  const registerArtist = (artist: RawArtistPayload | undefined): NormalizedAnontravelerArtist | null => {
    const artistId = readTrimmedString(artist?._id);
    const artistName = readTrimmedString(artist?.name);
    if (!artistId || !artistName) {
      return null;
    }
    const existing = artistsById.get(artistId);
    if (existing) {
      return existing;
    }
    const created: NormalizedAnontravelerArtist = { externalId: artistId, name: artistName };
    artistsById.set(artistId, created);
    return created;
  };

  for (const rawItem of rawItems) {
    const rawAlbum = rawItem.main_album;
    if (!rawAlbum || typeof rawAlbum !== 'object') {
      continue;
    }

    const albumExternalId = readTrimmedString(rawAlbum._id) || readTrimmedString(rawItem.album_id?._id);
    const albumTitle = readTrimmedString(rawAlbum.title);
    if (!albumExternalId || !albumTitle) {
      continue;
    }

    const albumArtists = Array.isArray(rawAlbum.artists) ? (rawAlbum.artists as RawArtistPayload[]) : [];
    const mainArtistRaw = rawItem.main_artist_id ?? rawAlbum.main_artist ?? albumArtists[0];
    const mainArtist = registerArtist(mainArtistRaw);
    for (const collaborator of albumArtists) {
      registerArtist(collaborator);
    }

    const artistName = mainArtist?.name
      || readTrimmedString(mainArtistRaw?.name)
      || readTrimmedString(rawAlbum.main_artist?.name)
      || readTrimmedString(albumArtists[0]?.name)
      || 'Unknown artist';

    const note = readTrimmedString(rawItem.content) || fallbackNotesByAlbumId.get(albumExternalId) || '';
    const position = typeof rawItem.rank_order === 'number' && Number.isFinite(rawItem.rank_order)
      ? Math.max(1, Math.floor(rawItem.rank_order - rankOrderBase + 1))
      : null;

    if (!albumsById.has(albumExternalId)) {
      albumsById.set(albumExternalId, {
        externalId: albumExternalId,
        title: albumTitle,
        artistExternalId: mainArtist?.externalId ?? null,
        artistName,
        releaseYear: readReleaseYear(rawAlbum.year),
        coverUrl: readStyleText(rawAlbum.primary_img),
        styles: readAlbumStyles(rawAlbum),
        albumType: normalizeAlbumType(rawAlbum.album_type),
        note,
      });
    } else if (note) {
      const existingAlbum = albumsById.get(albumExternalId)!;
      if (!existingAlbum.note) {
        existingAlbum.note = note;
      }
    }

    const itemKey = readTrimmedString(rawItem._id) || (position !== null ? String(position) : 'unknown');
    const existingItem = archiveItemsByAlbumId.get(albumExternalId);
    if (!existingItem) {
      archiveItemsByAlbumId.set(albumExternalId, {
        externalId: `${externalId}:item:${itemKey}:${albumExternalId}`,
        albumExternalId,
        displayTitle: albumTitle,
        position,
        note,
      });
    } else if (!existingItem.note && note) {
      existingItem.note = note;
    }
  }

  return {
    sourceKind: parsed.sourceKind,
    externalId,
    title,
    description,
    sourceUrl: parsed.sourceUrl,
    artists: Array.from(artistsById.values()),
    albums: Array.from(albumsById.values()),
    archiveItems: Array.from(archiveItemsByAlbumId.values()),
  };
}

async function fetchJson(
  fetchImpl: AnontravelerFetchLike,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      ...init,
      headers: {
        accept: 'application/json',
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new AnontravelerFetchError(`Anontraveler API returned HTTP ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    if (error instanceof AnontravelerFetchError) {
      throw error;
    }
    throw new AnontravelerFetchError(
      error instanceof Error && error.name === 'AbortError'
        ? 'Anontraveler API request timed out'
        : 'Unable to reach Anontraveler API',
    );
  } finally {
    clearTimeout(timer);
  }
}

export interface AnontravelerClient {
  fetchAllAlbumRanks(): Promise<AnontravelerDirectoryRank[]>;
  fetchRankVersions(rankId: string): Promise<AnontravelerVersionRef[]>;
  fetchCollectionByUrl(rawUrl: string): Promise<NormalizedAnontravelerCollection>;
}

export function createAnontravelerClient(options: {
  fetchImpl?: AnontravelerFetchLike;
  timeoutMs?: number;
} = {}): AnontravelerClient {
  const fetchImpl: AnontravelerFetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;

  async function fetchRankVersions(rankId: string): Promise<AnontravelerVersionRef[]> {
    const payload = (await fetchJson(
      fetchImpl,
      `${ANONTRAVELER_ORIGIN}/api/rank/versions/${encodeURIComponent(rankId)}`,
      { method: 'GET' },
      timeoutMs,
    )) as RawVersionsListPayload;

    const versions: AnontravelerVersionRef[] = [];
    const seen = new Set<string>();
    for (const article of payload.data?.articles ?? []) {
      const versionId = readTrimmedString(article._id);
      if (!versionId || seen.has(versionId)) {
        continue;
      }
      seen.add(versionId);
      versions.push({
        versionId,
        title: readTrimmedString(article.title) || `Anontraveler version ${versionId}`,
        sourceUrl: `${ANONTRAVELER_ORIGIN}/rank/version/${versionId}`,
        isPublished: article.is_published !== false,
      });
    }
    return versions;
  }

  async function loadPrimaryVersionNotes(rankId: string): Promise<Map<string, string>> {
    try {
      const versions = await fetchRankVersions(rankId);
      const published = versions.find((item) => item.isPublished);
      if (!published) {
        return new Map();
      }

      const detail = (await fetchJson(
        fetchImpl,
        `${ANONTRAVELER_ORIGIN}/api/rank/version/${encodeURIComponent(published.versionId)}`,
        { method: 'GET' },
        timeoutMs,
      )) as RawVersionOrRankPayload;

      const notes = new Map<string, string>();
      const items = Array.isArray(detail.data?.items) ? (detail.data.items as RawItemPayload[]) : [];
      for (const item of items) {
        const albumExternalId = readTrimmedString(item.main_album?._id) || readTrimmedString(item.album_id?._id);
        const note = readTrimmedString(item.content);
        if (albumExternalId && note && !notes.has(albumExternalId)) {
          notes.set(albumExternalId, note);
        }
      }
      return notes;
    } catch {
      return new Map();
    }
  }

  return {
    async fetchAllAlbumRanks() {
      const ranksById = new Map<string, AnontravelerDirectoryRank>();

      for (let page = 1; page <= MAX_DIRECTORY_PAGES; page += 1) {
        // 实测 /api/rank/ranks/all/0 使用 1-based application/x-www-form-urlencoded 的 page 参数翻页。
        const payload = (await fetchJson(
          fetchImpl,
          `${ANONTRAVELER_ORIGIN}/api/rank/ranks/all/0`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: `page=${page}`,
          },
          timeoutMs,
        )) as RawDirectoryPayload;

        const ranks = Array.isArray(payload.data?.ranks) ? payload.data.ranks : [];
        if (ranks.length === 0) {
          break;
        }

        for (const rank of ranks) {
          const rankId = readTrimmedString(rank._id);
          const title = readTrimmedString(rank.title);
          const typeIndex = typeof rank.type?.index === 'number' ? rank.type.index : null;
          if (!rankId || !title || ranksById.has(rankId)) {
            continue;
          }
          // 仅同步专辑榜（type.index === 2），跳过纯艺人榜等非专辑榜单。
          if (typeIndex !== ALBUM_RANK_TYPE_INDEX) {
            continue;
          }

          ranksById.set(rankId, {
            rankId,
            title,
            description: readTrimmedString(rank.desc),
            sourceUrl: `${ANONTRAVELER_ORIGIN}/rank/rank/${rankId}`,
            typeIndex,
            typeName: readTrimmedString(rank.type?.name),
            updatedAtTimestamp: typeof rank.ts_updated === 'number' ? rank.ts_updated : null,
          });
        }

        const total = Number(payload.data?.pages?.total ?? 0);
        const perPage = Number(payload.data?.pages?.perPage ?? ranks.length);
        if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(perPage) || perPage <= 0) {
          break;
        }
        if (page * perPage >= total) {
          break;
        }
      }

      return Array.from(ranksById.values());
    },

    fetchRankVersions,

    async fetchCollectionByUrl(rawUrl) {
      const parsed = parseAnontravelerUrl(rawUrl);
      const payload = await fetchJson(fetchImpl, parsed.apiUrl, { method: 'GET' }, timeoutMs);
      const fallbackNotes = parsed.sourceKind === 'rank'
        ? await loadPrimaryVersionNotes(parsed.externalId)
        : new Map<string, string>();
      return normalizeAnontravelerPayload(payload, parsed, fallbackNotes);
    },
  };
}
