// @vitest-environment node

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  AnontravelerFetchError,
  createAnontravelerClient,
  normalizeAnontravelerPayload,
  parseAnontravelerUrl,
  type AnontravelerClient,
  type AnontravelerFetchLike,
} from '../src/anontraveler-client.js';
import {
  AnontravelerSyncConflictError,
  createAnontravelerSyncManager,
  upsertAnontravelerCollection,
  type SyncSqlClient,
  type SyncTransactionRunner,
} from '../src/anontraveler-sync.js';
import { buildServer } from '../src/app.js';
import { SESSION_COOKIE_NAME } from '../src/auth.js';
import type { DatabaseConnection, SessionRecord } from '../src/database.js';
import { parseSyncAnontravelerCliArgs } from '../src/sync-anontraveler-cli.js';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('Anontraveler client & payload normalization', () => {
  it('validates public version and rank URLs and rejects other origins', () => {
    expect(parseAnontravelerUrl('https://www.anontraveler.com/rank/version/65f3e6194e5b897fbb0a7bfa')).toEqual({
      sourceKind: 'version',
      externalId: '65f3e6194e5b897fbb0a7bfa',
      sourceUrl: 'https://www.anontraveler.com/rank/version/65f3e6194e5b897fbb0a7bfa',
      apiUrl: 'https://www.anontraveler.com/api/rank/version/65f3e6194e5b897fbb0a7bfa',
    });
    expect(parseAnontravelerUrl('https://anontraveler.com/rank/rank/5e9f0f6711ee090e6b7069d5/')).toEqual({
      sourceKind: 'rank',
      externalId: '5e9f0f6711ee090e6b7069d5',
      sourceUrl: 'https://www.anontraveler.com/rank/rank/5e9f0f6711ee090e6b7069d5',
      apiUrl: 'https://www.anontraveler.com/api/rank/rank/5e9f0f6711ee090e6b7069d5',
    });

    expect(() => parseAnontravelerUrl('https://evil.example/rank/version/123'))
      .toThrow(AnontravelerFetchError);
    expect(() => parseAnontravelerUrl('https://www.anontraveler.com/meta/albums/123'))
      .toThrow(AnontravelerFetchError);
  });

  it('paginates POST /api/rank/ranks/all/0 with 1-based form page and keeps only album ranks', async () => {
    const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
    const fetchMock: AnontravelerFetchLike = async (url, init) => {
      calls.push({ url, method: init?.method, body: init?.body });
      if (init?.body === 'page=1') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              pages: { total: 3, pageNow: '1', perPage: 2 },
              ranks: [
                { _id: 'r1', title: '最佳朋克专辑', desc: 'desc 1', type: { index: 2, name: '专辑榜' } },
                { _id: 'r2', title: '最佳艺人榜', desc: 'skip artist rank', type: { index: 1, name: '艺人榜' } },
              ],
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            pages: { total: 3, pageNow: '2', perPage: 2 },
            ranks: [
              { _id: 'r3', title: '日本音乐', desc: 'desc 3', type: { index: 2, name: '专辑榜' } },
            ],
          },
        }),
      };
    };

    const client = createAnontravelerClient({ fetchImpl: fetchMock });
    const ranks = await client.fetchAllAlbumRanks();

    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual({
      url: 'https://www.anontraveler.com/api/rank/ranks/all/0',
      method: 'POST',
      body: 'page=1',
    });
    expect(calls[1].body).toBe('page=2');
    expect(ranks).toEqual([
      {
        rankId: 'r1',
        title: '最佳朋克专辑',
        description: 'desc 1',
        sourceUrl: 'https://www.anontraveler.com/rank/rank/r1',
        typeIndex: 2,
        typeName: '专辑榜',
        updatedAtTimestamp: null,
      },
      {
        rankId: 'r3',
        title: '日本音乐',
        description: 'desc 3',
        sourceUrl: 'https://www.anontraveler.com/rank/rank/r3',
        typeIndex: 2,
        typeName: '专辑榜',
        updatedAtTimestamp: null,
      },
    ]);
  });

  it('normalizes version and rank payloads including rank offsets, styles, cover URL, and deduplication', () => {
    const parsed = parseAnontravelerUrl('https://www.anontraveler.com/rank/version/65f3e6194e5b897fbb0a7bfa');
    const normalized = normalizeAnontravelerPayload({
      data: {
        article: {
          _id: '65f3e6194e5b897fbb0a7bfa',
          title: '泛摇滚领域坐标专辑 - 经典摇滚年代篇',
          content: '经典年代导读',
        },
        items: [
          {
            _id: 'item1',
            rank_order: 0,
            content: '开山之作',
            main_artist_id: { _id: 'ar1', name: 'The Velvet Underground' },
            main_album: {
              _id: 'al1',
              title: 'The Velvet Underground & Nico',
              year: 1967,
              primary_img: 'https://pic.anontraveler.com/cover1.jpg',
              album_type: 'LP',
              styles: [{ name: 'Art Rock' }, { name: 'Art Rock' }],
              relate_styles: [{ title: 'Proto-Punk' }],
            },
          },
          {
            // 重复专辑应按首次排名收敛，不产生冲突项。
            _id: 'item1-dup',
            rank_order: 1,
            content: '重复项',
            main_artist_id: { _id: 'ar1', name: 'The Velvet Underground' },
            main_album: {
              _id: 'al1',
              title: 'The Velvet Underground & Nico',
              year: 1967,
            },
          },
        ],
      },
    }, parsed);

    expect(normalized.title).toBe('泛摇滚领域坐标专辑 - 经典摇滚年代篇');
    expect(normalized.artists).toEqual([{ externalId: 'ar1', name: 'The Velvet Underground' }]);
    expect(normalized.albums).toEqual([{
      externalId: 'al1',
      title: 'The Velvet Underground & Nico',
      artistExternalId: 'ar1',
      artistName: 'The Velvet Underground',
      releaseYear: 1967,
      coverUrl: 'https://pic.anontraveler.com/cover1.jpg',
      styles: ['Art Rock', 'Proto-Punk'],
      albumType: 'album',
      note: '开山之作',
    }]);
    expect(normalized.archiveItems).toEqual([{
      externalId: '65f3e6194e5b897fbb0a7bfa:item:item1:al1',
      albumExternalId: 'al1',
      displayTitle: 'The Velvet Underground & Nico',
      position: 1,
      note: '开山之作',
    }]);
  });
});

describe('transactional Anontraveler upsert and sync manager', () => {
  it('upserts artists, albums, collection, and items in one transaction preserving existing collection owner', async () => {
    const queries: Array<{ text: string; values?: readonly unknown[] }> = [];
    const existingCollectionOwner = '99999999-9999-4999-8999-999999999999';
    const currentAdminId = '11111111-1111-4111-8111-111111111111';

    const sqlClient: SyncSqlClient = {
      async query<Row>(text: string, values?: readonly unknown[]) {
        queries.push({ text, values });
        if (/insert into public\.artists/i.test(text)) {
          return { rows: [{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } as Row] };
        }
        if (/insert into public\.albums/i.test(text)) {
          return { rows: [{ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' } as Row] };
        }
        if (/from public\.archive_collections/i.test(text) && /source_url = \$1/i.test(text)) {
          return {
            rows: [{
              id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
              user_id: existingCollectionOwner,
            } as Row],
          };
        }
        if (/delete from public\.archive_items/i.test(text)) {
          return { rows: [{ id: 'old-item' } as Row], rowCount: 1 };
        }
        return { rows: [] };
      },
    };

    let txCount = 0;
    const runner: SyncTransactionRunner = {
      async withTransaction(fn) {
        txCount += 1;
        return fn(sqlClient);
      },
    };

    const result = await upsertAnontravelerCollection(runner, currentAdminId, {
      sourceKind: 'version',
      externalId: '65f3e6194e5b897fbb0a7bfa',
      title: '泛摇滚领域坐标专辑 - 经典摇滚年代篇',
      description: '导读',
      sourceUrl: 'https://www.anontraveler.com/rank/version/65f3e6194e5b897fbb0a7bfa',
      artists: [{ externalId: 'ar1', name: 'Pink Floyd' }],
      albums: [{
        externalId: 'al1',
        title: 'Animals',
        artistExternalId: 'ar1',
        artistName: 'Pink Floyd',
        releaseYear: 1977,
        coverUrl: 'https://pic.anontraveler.com/animals.jpg',
        styles: ['Progressive Rock'],
        albumType: 'album',
        note: '冷峻讽刺',
      }],
      archiveItems: [{
        externalId: '65f3e6194e5b897fbb0a7bfa:item:1:al1',
        albumExternalId: 'al1',
        displayTitle: 'Animals',
        position: 1,
        note: '冷峻讽刺',
      }],
    });

    expect(txCount).toBe(1);
    expect(result).toEqual({
      collectionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      externalId: '65f3e6194e5b897fbb0a7bfa',
      title: '泛摇滚领域坐标专辑 - 经典摇滚年代篇',
      sourceUrl: 'https://www.anontraveler.com/rank/version/65f3e6194e5b897fbb0a7bfa',
      artistsUpserted: 1,
      albumsUpserted: 1,
      itemsUpserted: 1,
      itemsRemoved: 1,
    });

    const itemInsert = queries.find((q) => /insert into public\.archive_items/i.test(q.text));
    expect(itemInsert?.values?.[0]).toBe(existingCollectionOwner);
    const albumInsert = queries.find((q) => /insert into public\.albums/i.test(q.text));
    expect(albumInsert?.values?.[5]).toBe('https://pic.anontraveler.com/animals.jpg');
    expect(albumInsert?.values?.[6]).toEqual(['Progressive Rock']);
  });

  it('syncs directory targets with fault tolerance and rejects concurrent syncAll runs', async () => {
    let releaseFirstTarget!: () => void;
    const firstTargetGate = new Promise<void>((resolve) => {
      releaseFirstTarget = resolve;
    });

    const client: AnontravelerClient = {
      async fetchAllAlbumRanks() {
        return [
          {
            rankId: 'r1',
            title: 'Rank 1',
            description: '',
            sourceUrl: 'https://www.anontraveler.com/rank/rank/r1',
            typeIndex: 2,
            typeName: '专辑榜',
            updatedAtTimestamp: null,
          },
          {
            rankId: 'r2',
            title: 'Rank 2 (fails)',
            description: '',
            sourceUrl: 'https://www.anontraveler.com/rank/rank/r2',
            typeIndex: 2,
            typeName: '专辑榜',
            updatedAtTimestamp: null,
          },
        ];
      },
      async fetchRankVersions() {
        return [];
      },
      async fetchCollectionByUrl(rawUrl) {
        if (rawUrl.endsWith('/r1')) {
          await firstTargetGate;
          return {
            sourceKind: 'rank',
            externalId: 'r1',
            title: 'Rank 1',
            description: '',
            sourceUrl: rawUrl,
            artists: [],
            albums: [],
            archiveItems: [],
          };
        }
        throw new AnontravelerFetchError('Upstream 503');
      },
    };

    const runner: SyncTransactionRunner = {
      async withTransaction(fn) {
        return fn({
          async query<Row>(text: string) {
            if (/insert into public\.archive_collections/i.test(text)) {
              return { rows: [{ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', user_id: '11111111-1111-4111-8111-111111111111' } as Row] };
            }
            return { rows: [] };
          },
        });
      },
    };

    const manager = createAnontravelerSyncManager({
      client,
      runner,
      sleep: async () => undefined,
    });

    const runPromise = manager.syncAll('11111111-1111-4111-8111-111111111111', { delayMs: 0 });
    await expect(manager.syncAll('11111111-1111-4111-8111-111111111111', { delayMs: 0 }))
      .rejects.toThrow(AnontravelerSyncConflictError);

    releaseFirstTarget();
    const summary = await runPromise;
    expect(summary).toMatchObject({
      state: 'idle',
      scope: 'ranks',
      discoveredTargets: 2,
      processedTargets: 2,
      succeededTargets: 1,
      failedTargets: 1,
    });
    expect(summary.failures).toHaveLength(1);
    expect(summary.failures[0].reason).toBe('Upstream 503');
  });
});

describe('Admin Anontraveler import API & CLI args', () => {
  function createStubDatabase(session?: SessionRecord): DatabaseConnection {
    return {
      ping: async () => undefined,
      withTransaction: async (fn) => fn({
        async query<Row>(text: string) {
          if (/insert into public\.archive_collections/i.test(text)) {
            return { rows: [{ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', user_id: session?.userId ?? '11111111-1111-4111-8111-111111111111' } as Row] };
          }
          return { rows: [] };
        },
      }),
      listPublicAlbums: vi.fn(async () => []),
      findPublicAlbumCoverUrl: vi.fn(async () => undefined),
      findPublicAlbum: vi.fn(async () => undefined),
      listAlbumCollectionOptions: vi.fn(async () => []),
      searchPublicCatalog: vi.fn(),
      findAlbumCollection: vi.fn(async () => undefined),
      listPublicArtists: vi.fn(async () => []),
      findPublicArtistById: vi.fn(async () => undefined),
      findSessionByTokenHash: vi.fn(async () => session),
      findAuthUserByEmail: vi.fn(async () => undefined),
      findPrimaryAdminUserId: vi.fn(async () => session?.userId),
      createSession: vi.fn(async () => undefined),
      revokeSessionByTokenHash: vi.fn(async () => false),
      close: async () => undefined,
    };
  }

  it('enforces 401/403 on admin import routes and allows admin single-url & sync-all runs', async () => {
    const client: AnontravelerClient = {
      fetchAllAlbumRanks: vi.fn(async () => [{
        rankId: 'r1',
        title: 'Best Punk',
        description: '',
        sourceUrl: 'https://www.anontraveler.com/rank/rank/r1',
        typeIndex: 2,
        typeName: '专辑榜',
        updatedAtTimestamp: null,
      }]),
      fetchRankVersions: vi.fn(async () => []),
      fetchCollectionByUrl: vi.fn(async (rawUrl) => ({
        sourceKind: 'version',
        externalId: '65f3e6194e5b897fbb0a7bfa',
        title: '经典摇滚年代篇',
        description: '',
        sourceUrl: rawUrl,
        artists: [],
        albums: [],
        archiveItems: [],
      })),
    };

    // 普通用户 -> 403，未登录 -> 401。
    app = buildServer({ logger: false }, {
      database: createStubDatabase({
        userId: '11111111-1111-4111-8111-111111111111',
        role: 'user',
        expiresAt: new Date('2099-01-01T00:00:00.000Z'),
        revokedAt: null,
      }),
      anontravelerClient: client,
    });

    expect((await app.inject({
      method: 'POST',
      url: '/api/admin/import/anontraveler',
      payload: { url: 'https://www.anontraveler.com/rank/version/65f3e6194e5b897fbb0a7bfa' },
    })).statusCode).toBe(401);

    expect((await app.inject({
      method: 'POST',
      url: '/api/admin/import/anontraveler/sync-all',
      headers: { cookie: `${SESSION_COOKIE_NAME}=user-token` },
      payload: { wait: true },
    })).statusCode).toBe(403);

    await app.close();

    // 管理员 -> 200。
    app = buildServer({ logger: false }, {
      database: createStubDatabase({
        userId: '22222222-2222-4222-8222-222222222222',
        role: 'admin',
        expiresAt: new Date('2099-01-01T00:00:00.000Z'),
        revokedAt: null,
      }),
      anontravelerClient: client,
    });

    const badUrl = await app.inject({
      method: 'POST',
      url: '/api/admin/import/anontraveler',
      headers: { cookie: `${SESSION_COOKIE_NAME}=admin-token` },
      payload: { url: 'https://example.com/bad' },
    });
    expect(badUrl.statusCode).toBe(400);

    const single = await app.inject({
      method: 'POST',
      url: '/api/admin/import/anontraveler',
      headers: { cookie: `${SESSION_COOKIE_NAME}=admin-token` },
      payload: { url: 'https://www.anontraveler.com/rank/version/65f3e6194e5b897fbb0a7bfa' },
    });
    expect(single.statusCode).toBe(200);
    expect(single.json().data).toMatchObject({
      externalId: '65f3e6194e5b897fbb0a7bfa',
      title: '经典摇滚年代篇',
    });

    const syncAll = await app.inject({
      method: 'POST',
      url: '/api/admin/import/anontraveler/sync-all',
      headers: { cookie: `${SESSION_COOKIE_NAME}=admin-token` },
      payload: { scope: 'ranks', delayMs: 0, wait: true },
    });
    expect(syncAll.statusCode).toBe(200);
    expect(syncAll.json().data).toMatchObject({
      state: 'idle',
      discoveredTargets: 1,
      succeededTargets: 1,
      failedTargets: 0,
    });

    const status = await app.inject({
      method: 'GET',
      url: '/api/admin/import/anontraveler/status',
      headers: { cookie: `${SESSION_COOKIE_NAME}=admin-token` },
    });
    expect(status.statusCode).toBe(200);
    expect(status.json().data.succeededTargets).toBe(1);
  });

  it('parses sync CLI arguments and rejects conflicting flags', () => {
    expect(parseSyncAnontravelerCliArgs([
      '--url',
      'https://www.anontraveler.com/rank/version/65f3e6194e5b897fbb0a7bfa',
    ])).toEqual({
      kind: 'single',
      url: 'https://www.anontraveler.com/rank/version/65f3e6194e5b897fbb0a7bfa',
      ownerEmail: undefined,
    });

    expect(parseSyncAnontravelerCliArgs([
      '--all',
      '--scope', 'ranks_and_versions',
      '--delay-ms', '500',
      '--limit', '20',
      '--owner-email', 'Admin@Example.com',
    ])).toEqual({
      kind: 'all',
      scope: 'ranks_and_versions',
      delayMs: 500,
      limit: 20,
      ownerEmail: 'admin@example.com',
    });

    expect(() => parseSyncAnontravelerCliArgs([
      '--all',
      '--url', 'https://www.anontraveler.com/rank/version/65f3e6194e5b897fbb0a7bfa',
    ])).toThrow('Specify either --all or --url, not both');
  });
});
