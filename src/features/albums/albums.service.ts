
import { apiGet, apiGetOrNull, apiQuery } from '../../lib/api';
import type { AlbumCollectionOption, AlbumCollectionSummary, AlbumDetail } from './album.types';

const endpoint = '/api/albums';
const catalogCacheTtlMs = 60_000;
const catalogCacheLimit = 50;

interface CatalogCacheEntry<T> {
  promise: Promise<T>;
  expiresAt?: number;
}

type CollectionOptionResponse = Omit<AlbumCollectionOption, 'sortOrder'> & { sortOrder?: number | null };

const catalogCache = new Map<string, CatalogCacheEntry<unknown>>();
let catalogRevision: string | undefined;

function readCatalog<T>(path: string, load: (path: string) => Promise<T>): Promise<T> {
  const cached = catalogCache.get(path) as CatalogCacheEntry<T> | undefined;
  if (cached && (cached.expiresAt === undefined || cached.expiresAt > Date.now())) return cached.promise;

  catalogCache.delete(path);
  if (catalogCache.size >= catalogCacheLimit) {
    const oldest = catalogCache.keys().next().value;
    if (oldest !== undefined) catalogCache.delete(oldest);
  }

  const entry: CatalogCacheEntry<T> = {
    promise: load(path).then(data => {
      if (data !== null) entry.expiresAt = Date.now() + catalogCacheTtlMs;
      return data;
    }).finally(() => {
      if (entry.expiresAt === undefined && catalogCache.get(path) === entry) catalogCache.delete(path);
    }),
  };
  catalogCache.set(path, entry);
  return entry.promise;
}

export function clearAlbumCatalogCache({ refreshHttpCache = false } = {}): void {
  catalogCache.clear();
  // 同步后尚未访问的分页也可能命中旧的 HTTP 缓存。
  catalogRevision = refreshHttpCache ? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) : undefined;
}

export function getAlbumById(id: string): Promise<AlbumDetail | null> {
  return apiGetOrNull(apiQuery(endpoint + '/' + encodeURIComponent(id), { catalogRevision }));
}

export function listAlbumCollectionOptions(): Promise<AlbumCollectionOption[]> {
  const path = apiQuery(endpoint + '/collections', { catalogRevision });
  return readCatalog(path, async url => {
    const collections = await apiGet<CollectionOptionResponse[]>(url);
    return collections.map(collection => ({ ...collection, sortOrder: collection.sortOrder ?? null }));
  });
}

export function getAlbumCollectionById(id: string, pageIndex: number, pageSize: number, style: string): Promise<AlbumCollectionSummary | null> {
  const path = apiQuery(endpoint + '/collections/' + encodeURIComponent(id), { pageIndex, pageSize, style, catalogRevision });
  return readCatalog(path, apiGetOrNull<AlbumCollectionSummary>);
}
