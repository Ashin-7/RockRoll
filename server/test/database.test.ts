// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';

const poolMocks = vi.hoisted(() => ({
  end: vi.fn(),
  query: vi.fn(),
}));

vi.mock('pg', () => ({
  Pool: vi.fn(function PoolMock() {
    return poolMocks;
  }),
}));

import { createPostgresDatabase } from '../src/database.js';

describe('self-hosted database Artist reads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists only public Artist fields with an explicit visibility predicate', async () => {
    poolMocks.query.mockResolvedValue({
      rows: [{
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Jimi Hendrix',
        country: 'US',
        beginYear: 1942,
        endYear: 1970,
        notes: 'Electric blues vocabulary.',
        albumCount: 2,
      }],
    });
    const database = createPostgresDatabase('postgresql://runtime@localhost/rockroll_app');

    await expect(database.listPublicArtists()).resolves.toEqual([{
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Jimi Hendrix',
      country: 'US',
      beginYear: 1942,
      endYear: 1970,
      notes: 'Electric blues vocabulary.',
      albumCount: 2,
    }]);

    const sql = poolMocks.query.mock.calls[0]?.[0] as string;
    expect(sql).toMatch(/from public\.artists/i);
    expect(sql).toMatch(/where ar\.visibility = 'public'/i);
    expect(sql).toMatch(/a\.visibility = 'public'/i);
    expect(sql).toMatch(/left join \(\s*select a\.artist_id, count\(\*\)::int as album_count/i);
    expect(sql).not.toMatch(/select count\(\*\)::int from public\.albums a where a\.artist_id = ar\.id/i);
    expect(sql).toMatch(/order by ar\.updated_at desc, ar\.id/i);
    expect(sql).not.toMatch(/\buser_id\b/i);
    expect(sql).not.toMatch(/\bvisibility\b\s*,/i);
  });

  it('uses the same public predicate for detail and returns no private row', async () => {
    poolMocks.query.mockResolvedValue({ rows: [] });
    const database = createPostgresDatabase('postgresql://runtime@localhost/rockroll_app');
    const artistId = '22222222-2222-4222-8222-222222222222';

    await expect(database.findPublicArtistById(artistId)).resolves.toBeUndefined();

    const [sql, values] = poolMocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/where ar\.id = \$1 and ar\.visibility = 'public'/i);
    expect(sql).toMatch(/where a\.artist_id = ar\.id and a\.visibility = 'public'/i);
    expect(values).toEqual([artistId]);
  });

  it('aggregates collection album counts without the catalog entries view', async () => {
    poolMocks.query.mockResolvedValue({ rows: [] });
    const database = createPostgresDatabase('postgresql://runtime@localhost/rockroll_app');

    await expect(database.listAlbumCollectionOptions()).resolves.toEqual([]);

    const sql = poolMocks.query.mock.calls[0]?.[0] as string;
    expect(sql).toMatch(/left join \(\s*select i\.collection_id, count\(\*\)::int as album_count/i);
    expect(sql).toMatch(/inner join public\.albums a on a\.id = i\.entity_id and a\.visibility = 'public'/i);
    expect(sql).not.toContain('album_catalog_entries');
  });

  it('passes the escaped substring pattern and limit as bound catalog search values', async () => {
    poolMocks.query.mockResolvedValue({ rows: [{ collections: [], albums: [], artists: [] }] });
    const database = createPostgresDatabase('postgresql://runtime@localhost/rockroll_app');
    const query = "日本!%_Rock'";

    await expect(database.searchPublicCatalog(query, 5)).resolves.toEqual({
      query, collections: [], albums: [], artists: [],
    });
    const [sql, values] = poolMocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toContain(query);
    expect(sql).toContain("ilike $1 escape '!'");
    expect(sql).toContain("array_to_string(a.styles, E'\\x1f')");
    expect(sql).toContain("i.note <> ''");
    expect(sql).not.toContain('unnest(a.styles)');
    expect(sql).not.toContain('album_catalog_entries');
    expect(values).toEqual(["%日本!!!%!_Rock'%", 5]);
  });

  it('queries auth login, session lookup, creation, and revocation with parameterized SQL', async () => {
    const database = createPostgresDatabase('postgresql://runtime@localhost/rockroll_app');
    const tokenHash = Buffer.alloc(32, 0xab);

    poolMocks.query.mockResolvedValueOnce({
      rows: [{
        id: '11111111-1111-4111-8111-111111111111',
        email: 'admin@example.com',
        display_name: 'Owner',
        role: 'admin',
        password_hash: 'scrypt$16384$8$1$00$00',
      }],
    });
    const loginUser = await database.findAuthUserByEmail('admin@example.com');
    expect(loginUser).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'admin@example.com',
      displayName: 'Owner',
      role: 'admin',
      passwordHash: 'scrypt$16384$8$1$00$00',
    });

    poolMocks.query.mockResolvedValueOnce({ rows: [] });
    await database.createSession({
      id: '22222222-2222-4222-8222-222222222222',
      userId: '11111111-1111-4111-8111-111111111111',
      tokenHash,
      expiresAt: new Date('2099-01-01T00:00:00.000Z'),
    });
    expect(poolMocks.query.mock.calls[1]?.[0]).toMatch(/insert into rockroll_auth\.sessions/i);

    poolMocks.query.mockResolvedValueOnce({ rows: [{ id: '22222222-2222-4222-8222-222222222222' }], rowCount: 1 });
    expect(await database.revokeSessionByTokenHash(tokenHash)).toBe(true);
    expect(poolMocks.query.mock.calls[2]?.[0]).toMatch(/update rockroll_auth\.sessions/i);
  });
});
