// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createPublicCatalogCache } from '../src/public-catalog-cache.js';

describe('public catalog cache', () => {
  it('deduplicates concurrent loads, serves cached values, and evicts oldest entries', async () => {
    let now = 1_000;
    const cache = createPublicCatalogCache({ ttlMs: 10_000, maxEntries: 2, now: () => now });
    let resolveFirst!: (value: string) => void;
    const loader = vi.fn(() => new Promise<string>((resolve) => { resolveFirst = resolve; }));

    const pendingA = cache.getOrLoad('a', loader);
    const pendingB = cache.getOrLoad('a', loader);
    expect(loader).toHaveBeenCalledTimes(1);
    resolveFirst('alpha');
    expect(await Promise.all([pendingA, pendingB])).toEqual(['alpha', 'alpha']);
    expect(await cache.getOrLoad('a', loader)).toBe('alpha');
    expect(loader).toHaveBeenCalledTimes(1);

    await cache.getOrLoad('b', async () => 'beta');
    await cache.getOrLoad('a', loader);
    await cache.getOrLoad('c', async () => 'gamma');

    const reloadB = vi.fn(async () => 'beta-2');
    expect(await cache.getOrLoad('b', reloadB)).toBe('beta-2');
    expect(reloadB).toHaveBeenCalledTimes(1);

    now += 15_000;
    const reloadA = vi.fn(async () => 'alpha-2');
    expect(await cache.getOrLoad('a', reloadA)).toBe('alpha-2');
    expect(reloadA).toHaveBeenCalledTimes(1);
  });

  it('invalidates cached entries, cover URLs, and stale in-flight loads', async () => {
    const cache = createPublicCatalogCache();
    let resolveStale!: (value: string) => void;
    const staleLoad = cache.getOrLoad('collections', () => new Promise<string>((resolve) => {
      resolveStale = resolve;
    }));
    const coverLoader = vi.fn(async () => '  https://img.example/a.webp  ');
    expect(await cache.getCoverUrl('album-1', coverLoader)).toBe('https://img.example/a.webp');
    expect(await cache.getCoverUrl('album-1', coverLoader)).toBe('https://img.example/a.webp');
    expect(coverLoader).toHaveBeenCalledTimes(1);

    cache.invalidate();
    resolveStale('stale-value');
    expect(await staleLoad).toBe('stale-value');

    const freshLoader = vi.fn(async () => 'fresh-value');
    expect(await cache.getOrLoad('collections', freshLoader)).toBe('fresh-value');
    expect(freshLoader).toHaveBeenCalledTimes(1);

    await cache.getCoverUrl('album-1', coverLoader);
    expect(coverLoader).toHaveBeenCalledTimes(2);
  });

  it('never caches undefined records or empty cover URLs', async () => {
    const cache = createPublicCatalogCache();
    const missLoader = vi.fn(async () => undefined);
    expect(await cache.getOrLoad('missing', missLoader)).toBeUndefined();
    expect(await cache.getOrLoad('missing', missLoader)).toBeUndefined();
    expect(missLoader).toHaveBeenCalledTimes(2);

    const emptyCover = vi.fn(async () => '   ');
    expect(await cache.getCoverUrl('album-2', emptyCover)).toBeUndefined();
    expect(await cache.getCoverUrl('album-2', emptyCover)).toBeUndefined();
    expect(emptyCover).toHaveBeenCalledTimes(2);
  });
});
