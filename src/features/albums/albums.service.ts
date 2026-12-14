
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
interface CatalogBootstrapResponse {
  collections: CollectionOptionResponse[];
  defaultCollection: AlbumCollectionSummary | null;
}

const catalogCache = new Map<string, CatalogCacheEntry<unknown>>();
let catalogRevision: string | undefined;

function normalizeCollectionOptions(collections: CollectionOptionResponse[]): AlbumCollectionOption[] {
  return collections.map(collection => ({ ...collection, sortOrder: collection.sortOrder ?? null }));
}

function seedCatalog<T>(path: string, value: T): void {
  catalogCache.delete(path);
  if (catalogCache.size >= catalogCacheLimit) {
    const oldest = catalogCache.keys().next().value;
    if (oldest !== undefined) catalogCache.delete(oldest);
  }
  catalogCache.set(path, {
    promise: Promise.resolve(value),
    expiresAt: Date.now() + catalogCacheTtlMs,
  });
}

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
  return readCatalog(path, async url => normalizeCollectionOptions(await apiGet<CollectionOptionResponse[]>(url)));
}

export function loadAlbumCatalogBootstrap(pageSize = 30): Promise<AlbumCollectionOption[]> {
  const directoryPath = apiQuery(endpoint + '/collections', { catalogRevision });
  const cachedDirectory = catalogCache.get(directoryPath) as CatalogCacheEntry<AlbumCollectionOption[]> | undefined;
  if (cachedDirectory && (cachedDirectory.expiresAt === undefined || cachedDirectory.expiresAt > Date.now())) {
    return cachedDirectory.promise;
  }
  const bootstrapPath = apiQuery(endpoint + '/bootstrap', { pageSize, catalogRevision });
  return readCatalog(bootstrapPath, async url => {
    const payload = await apiGet<CatalogBootstrapResponse>(url);
    const collections = normalizeCollectionOptions(payload.collections);
    seedCatalog(directoryPath, collections);
    if (payload.defaultCollection) {
      const defaultPath = apiQuery(endpoint + '/collections/' + encodeURIComponent(payload.defaultCollection.id), {
        pageIndex: 0,
        pageSize,
        style: '',
        catalogRevision,
      });
      seedCatalog(defaultPath, payload.defaultCollection);
    }
    return collections;
  });
}

export function getAlbumCollectionById(id: string, pageIndex: number, pageSize: number, style: string): Promise<AlbumCollectionSummary | null> {
  const path = apiQuery(endpoint + '/collections/' + encodeURIComponent(id), { pageIndex, pageSize, style, catalogRevision });
  return readCatalog(path, apiGetOrNull<AlbumCollectionSummary>);
}
