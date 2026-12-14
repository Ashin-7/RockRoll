interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface PublicCatalogCacheOptions {
  ttlMs?: number;
  coverTtlMs?: number;
  maxEntries?: number;
  maxCoverEntries?: number;
  now?: () => number;
}

export interface PublicCatalogCache {
  getOrLoad<T>(key: string, loader: () => Promise<T | undefined>): Promise<T | undefined>;
  getCoverUrl(albumId: string, loader: () => Promise<string | undefined>): Promise<string | undefined>;
  invalidate(): void;
}

function setBounded<K, V>(map: Map<K, V>, key: K, value: V, limit: number): void {
  map.delete(key);
  if (map.size >= limit) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

// 公开目录属极低写频准静态数据；按全局版本号统一失效，避免写后脏读。
export function createPublicCatalogCache({
  ttlMs = 60_000,
  coverTtlMs = 5 * 60_000,
  maxEntries = 256,
  maxCoverEntries = 4_096,
  now = Date.now,
}: PublicCatalogCacheOptions = {}): PublicCatalogCache {
  let version = 0;
  const entries = new Map<string, CacheEntry<unknown>>();
  const inFlight = new Map<string, Promise<unknown>>();
  const coverUrls = new Map<string, CacheEntry<string>>();
  const coverInFlight = new Map<string, Promise<string | undefined>>();

  return {
    async getOrLoad<T>(key: string, loader: () => Promise<T | undefined>): Promise<T | undefined> {
      if (ttlMs <= 0 || maxEntries <= 0) return loader();
      const cached = entries.get(key) as CacheEntry<T> | undefined;
      const currentTime = now();
      if (cached) {
        if (cached.expiresAt > currentTime) {
          entries.delete(key);
          entries.set(key, cached);
          return cached.value;
        }
        entries.delete(key);
      }

      const pending = inFlight.get(key) as Promise<T | undefined> | undefined;
      if (pending) return pending;

      const startVersion = version;
      const task = loader().then((value) => {
        if (value !== undefined && version === startVersion) {
          setBounded(entries, key, { value, expiresAt: now() + ttlMs }, maxEntries);
        }
        return value;
      });
      inFlight.set(key, task);
      try {
        return await task;
      } finally {
        if (inFlight.get(key) === task) inFlight.delete(key);
      }
    },

    async getCoverUrl(albumId: string, loader: () => Promise<string | undefined>): Promise<string | undefined> {
      if (coverTtlMs <= 0 || maxCoverEntries <= 0) return (await loader())?.trim() || undefined;
      const cached = coverUrls.get(albumId);
      const currentTime = now();
      if (cached) {
        if (cached.expiresAt > currentTime) {
          coverUrls.delete(albumId);
          coverUrls.set(albumId, cached);
          return cached.value;
        }
        coverUrls.delete(albumId);
      }

      const pending = coverInFlight.get(albumId);
      if (pending) return pending;

      const startVersion = version;
      const task = loader().then((raw) => {
        const value = raw?.trim() || undefined;
        if (value && version === startVersion) {
          setBounded(coverUrls, albumId, { value, expiresAt: now() + coverTtlMs }, maxCoverEntries);
        }
        return value;
      });
      coverInFlight.set(albumId, task);
      try {
        return await task;
      } finally {
        if (coverInFlight.get(albumId) === task) coverInFlight.delete(albumId);
      }
    },

    invalidate(): void {
      version += 1;
      entries.clear();
      inFlight.clear();
      coverUrls.clear();
      coverInFlight.clear();
    },
  };
}
