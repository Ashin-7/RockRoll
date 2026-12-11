// @vitest-environment node
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildServer } from '../src/app.js';
import { createPostgresDatabase } from '../src/database.js';

const client = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn() }));
vi.mock('pg', () => ({ Pool: class {
  async connect() { return client; }
  async end() {}
} }));

const adminId = '11111111-1111-4111-8111-111111111111';
const ownerId = '22222222-2222-4222-8222-222222222222';
const collectionId = '33333333-3333-4333-8333-333333333333';
const otherCollectionId = 'aaaabbbb-cccc-4ddd-8eee-000000000002';
const album = { id: 'aaaabbbb-cccc-4ddd-8eee-ffffffffffff', title: 'Record',
  artistName: 'Artist', releaseYear: 1973, coverUrl: '', styles: ['Funk'] };
const otherAlbum = { ...album, id: '10000000-0000-4000-8000-000000000002', title: 'Another record' };
const itemPath = '/collections/' + collectionId + '/items';
const orderPath = '/collections/order';
const payload = { title: '榜单', items: [{ albumId: album.id }] };
const authHeaders = { authorization: 'Bearer fixture-curation-session' };
const routes = [
  ['GET', itemPath],
  ['PUT', orderPath, { orderedIds: [] }],
  ['GET', '/curation/candidates'],
  ['POST', '/curation/resolve-draft', { items: [{ albumId: album.id }] }],
  ['POST', '/curation/lookup-covers', { items: [{ title: 'Record', artistName: 'Artist' }] }],
  ['POST', '/curation/publish', payload],
] as const;

let app: FastifyInstance;

function fixture(role: 'admin' | 'user' = 'admin') {
  const database = createPostgresDatabase('postgresql://localhost/unused');
  vi.spyOn(database, 'findSessionByTokenHash').mockResolvedValue({
    userId: adminId, role, expiresAt: new Date('2099-01-01'), revokedAt: null,
  });
  app = buildServer({}, { database });
}

function inject(method: 'GET' | 'POST' | 'PUT', path: string, body?: object, authenticated = true) {
  return app.inject({ method, url: '/api/admin' + path, payload: body, headers: authenticated ? authHeaders : undefined });
}

function sqlCommands() {
  return client.query.mock.calls.map(([sql]) => String(sql).trim());
}

beforeEach(() => {
  client.query.mockReset().mockResolvedValue({ rows: [] });
});
afterEach(() => app?.close());

describe('admin collection order', () => {
  it.each([
    ['missing body', undefined],
    ['missing orderedIds', {}],
    ['non-array orderedIds', { orderedIds: collectionId }],
    ['too many ids', { orderedIds: Array.from({ length: 2001 }, (_, index) =>
      '00000000-0000-4000-8000-' + String(index).padStart(12, '0')) }],
    ['non-string id', { orderedIds: [1] }],
    ['invalid UUID', { orderedIds: ['not-a-uuid'] }],
    ['duplicate ids after normalization', { orderedIds: [otherCollectionId, otherCollectionId.toUpperCase()] }],
  ])('rejects %s without writing', async (_label, body) => {
    fixture();
    const response = await inject('PUT', orderPath, body);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_REQUEST');
    expect(client.query).not.toHaveBeenCalled();
  });

  it('returns 404 and rolls back before changing any order if an id does not match a public collection', async () => {
    fixture();
    client.query.mockImplementation(async sql => ({
      rows: sql.includes('select id from public.archive_collections') ? [{ id: collectionId }] : [],
    }));
    const response = await inject('PUT', orderPath, { orderedIds: [collectionId, otherCollectionId] });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('NOT_FOUND');
    expect(sqlCommands()).toEqual([
      'begin',
      expect.stringContaining('pg_advisory_xact_lock'),
      expect.stringContaining("where visibility = 'public' and id = any($1::uuid[])"),
      'rollback',
    ]);
    expect(client.query.mock.calls[2][1]).toEqual([[collectionId, otherCollectionId]]);
  });

  it('clears all public order values on an empty request', async () => {
    fixture();
    const response = await inject('PUT', orderPath, { orderedIds: [] });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: { orderedIds: [] } });
    expect(client.query.mock.calls).toEqual([
      ['begin'],
      [expect.stringContaining('pg_advisory_xact_lock'), ['rockroll', 'collection order']],
      [expect.stringContaining("where visibility = 'public' and sort_order is not null and not (id = any($1::uuid[]))"), [[]]],
      ['commit'],
    ]);
    expect(sqlCommands()[2]).toContain('set sort_order = null');
    expect(sqlCommands()[2]).not.toContain('updated_at');
  });

  it('normalizes ids, clears omitted ranks and assigns new ranks in one transaction', async () => {
    fixture();
    client.query.mockImplementation(async sql => ({
      rows: sql.includes('select id from public.archive_collections') ? [{ id: collectionId }, { id: otherCollectionId }] : [],
    }));
    const orderedIds = [otherCollectionId, collectionId];
    const response = await inject('PUT', orderPath, { orderedIds: [otherCollectionId.toUpperCase(), collectionId] });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.json()).toEqual({ data: { orderedIds } });
    expect(client.query.mock.calls).toEqual([
      ['begin'],
      [expect.stringContaining('pg_advisory_xact_lock'), ['rockroll', 'collection order']],
      [expect.stringContaining('for no key update'), [orderedIds]],
      [expect.stringContaining('set sort_order = null'), [orderedIds]],
      [expect.stringContaining('from unnest($1::uuid[]) with ordinality as u(id, ord)'), [orderedIds]],
      ['commit'],
    ]);
    const [, , , clear, assign] = sqlCommands();
    expect(clear).toContain("visibility = 'public' and sort_order is not null and not (id = any($1::uuid[]))");
    expect(assign).toContain("where c.id = u.id and c.visibility = 'public'");
    expect(assign).toContain('set sort_order = u.ord::int');
    expect(clear + assign).not.toContain('updated_at');
  });

  it('rolls back the clear if assigning new ranks fails', async () => {
    fixture();
    client.query.mockImplementation(async sql => {
      if (sql.includes('set sort_order = u.ord::int')) throw new Error('fixture write failure');
      return { rows: sql.includes('select id from public.archive_collections') ? [{ id: collectionId }] : [] };
    });
    const response = await inject('PUT', orderPath, { orderedIds: [collectionId] });
    expect(response.statusCode).toBe(500);
    expect(sqlCommands().slice(-3)).toEqual([
      expect.stringContaining('set sort_order = null'),
      expect.stringContaining('set sort_order = u.ord::int'),
      'rollback',
    ]);
  });
});

describe('admin curation', () => {
  it.each(routes)('%s %s rejects anonymous and regular users', async (method, path, body?) => {
    fixture('user');
    const anonymous = await inject(method, path, body, false);
    const user = await inject(method, path, body);
    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.json().error.code).toBe('AUTHENTICATION_REQUIRED');
    expect(user.statusCode).toBe(403);
    expect(user.json().error.code).toBe('FORBIDDEN');
    expect(client.query).not.toHaveBeenCalled();
  });

  it.each([
    '/curation/candidates?limit=81', '/curation/candidates?limit=1.5', '/curation/candidates?yearFrom=1899',
    '/curation/candidates?yearFrom=2000&yearTo=1990', '/curation/candidates?q=%00', '/curation/candidates?style=%00',
  ])('rejects invalid candidate filters (%s)', async path => {
    fixture();
    const response = await inject('GET', path);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_REQUEST');
    expect(client.query).not.toHaveBeenCalled();
  });

  it.each([
    { items: [] }, { items: Array.from({ length: 101 }, () => ({})) }, { items: [null] },
    { items: [{ note: 'bad\u0000note' }] }, { items: [{ position: 2_147_483_648 }] }, { items: [{ position: '1' }] },
  ])('rejects invalid draft items', async body => {
    fixture();
    const response = await inject('POST', '/curation/resolve-draft', body);
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_REQUEST');
    expect(client.query).not.toHaveBeenCalled();
  });

  it('returns 404 for invalid and missing collections and 200 for empty collections', async () => {
    fixture();
    const invalid = await inject('GET', '/collections/not-a-uuid/items');
    expect(invalid.statusCode).toBe(404);
    expect(invalid.json().error.code).toBe('NOT_FOUND');
    expect(client.query).not.toHaveBeenCalled();
    expect((await inject('GET', itemPath)).statusCode).toBe(404);
    client.query.mockImplementation(async sql => ({ rows: sql.includes('json_agg') ? [{ items: [] }] : [] }));
    const empty = await inject('GET', itemPath);
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({ data: [] });
  });

  it('reads only public album items in rank order', async () => {
    fixture();
    const { id: albumId, ...fields } = album;
    const item = { ...fields, albumId, itemId: 'item', position: 1, note: '专辑乐评' };
    client.query.mockImplementation(async sql => ({ rows: sql.includes('json_agg') ? [{ items: [item] }] : [] }));
    const response = await inject('GET', itemPath);
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.json()).toEqual({ data: [item] });
    const [sql, values] = client.query.mock.calls[1];
    expect(sql).toContain('order by entry.position nulls last, entry."itemId"');
    for (const alias of ['c', 'i', 'a', 'ar']) expect(sql).toContain(alias + ".visibility = 'public'");
    expect(values).toEqual([collectionId]);
  });

  it('binds escaped filters and aggregates public list counts and review snippets once', async () => {
    fixture();
    const candidate = { ...album, appearanceCount: 4, existingReviewSnippet: '别榜短评' };
    client.query.mockImplementation(async sql => ({ rows: sql.includes('with appearances') ? [candidate] : [] }));
    const response = await inject('GET', '/curation/candidates?q=%20A%25_%21%20&style=%20Funk%20&yearFrom=1970&yearTo=1979&limit=8');
    expect(response.json()).toEqual({ data: [candidate] });
    const [sql, values] = client.query.mock.calls[1];
    expect(values).toEqual([['%A!%!_!!%'], ['%Funk%'], 1970, 1979, 8]);
    expect(sql).toContain('unnest($2::text[]) as term(pattern)');
    expect(sql).toContain("array_to_string(a.styles, E'\\x1f') ilike term.pattern escape '!'");
    expect(sql).toContain('left(i.note, 160)');
    expect(sql).toContain("c.visibility = 'public'");
    expect(sql).toContain('order by "appearanceCount" desc, a.release_year asc nulls last, a.id');
    expect(sqlCommands()).toHaveLength(3);
  });

  it('splits multi-word filters into any-match patterns', async () => {
    fixture();
    client.query.mockImplementation(async () => ({ rows: [] }));
    const response = await inject('GET', '/curation/candidates?q=&style=' + encodeURIComponent('blues 乡村，funk、blues'));
    expect(response.statusCode).toBe(200);
    const [, values] = client.query.mock.calls[1];
    expect(values).toEqual([null, ['%blues%', '%乡村%', '%funk%'], null, null, 50]);
  });

  it('resolves IDs first and falls back to a trimmed title and optional artist in one batch', async () => {
    fixture();
    client.query.mockImplementation(async sql => ({
      rows: sql.includes('jsonb_to_recordset') ? [
        { index: 0, album, matchMethod: 'id' }, { index: 1, album: otherAlbum, matchMethod: 'title' },
      ] : [],
    }));
    const response = await inject('POST', '/curation/resolve-draft', { items: [
      { albumId: album.id, title: 'Other', position: 2, note: '乐评' },
      { albumId: 'invented', title: ' Another record ', artistName: ' Artist ' },
      { title: 'Absent' },
    ] });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.items).toEqual([
      { index: 0, matched: true, album, matchMethod: 'id', position: 2, note: '乐评' },
      { index: 1, matched: true, album: otherAlbum, matchMethod: 'title', position: null, note: '' },
      { index: 2, matched: false, inputAlbumId: '', inputTitle: 'Absent', inputArtistName: '',
        position: null, note: '', reason: 'Album not found in public catalog' },
    ]);
    const [sql, values] = client.query.mock.calls[1];
    expect(sql).toContain("and (a.id = d.album_id or (d.title <> '' and lower(btrim(a.title)) = lower(d.title)");
    expect(sql).toContain("and (d.artist_name = '' or lower(btrim(ar.name)) = lower(d.artist_name))");
    expect(sql).toContain('order by (a.id = d.album_id) desc nulls last');
    expect(JSON.parse(values[0])).toContainEqual({ index: 1, album_id: null, title: 'Another record', artist_name: 'Artist' });
    expect(sqlCommands()).toHaveLength(3);
  });
});

function mockPublish(options: { missingAlbum?: boolean; missingCollection?: boolean } = {}) {
  client.query.mockImplementation(async sql => {
    if (sql.includes('insert into public.archive_collections')) return { rows: [{ id: collectionId, user_id: adminId }] };
    if (sql.includes('for update')) return { rows: options.missingCollection ? [] : [{ id: collectionId, user_id: ownerId }] };
    if (sql.includes('for key share')) return { rows: options.missingAlbum ? [album] : [album, otherAlbum] };
    return { rows: [] };
  });
}

describe('publish', () => {
  const publishPath = '/curation/publish';
  const items = [{ albumId: album.id, note: ' 第一条 ' }, { albumId: otherAlbum.id, position: null }];

  it('creates a manual collection and commits ranked items together', async () => {
    fixture();
    mockPublish();
    const response = await inject('POST', publishPath, { title: ' 新榜单 ', items });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ data: { collectionId, title: '新榜单', itemCount: 2, createdAlbumCount: 0 } });
    const [begin, insert, lock, write, commit] = sqlCommands();
    expect(begin).toBe('begin');
    expect(insert).toContain("'manual', '', 'album_rank'");
    expect(lock).toContain("visibility = 'public'");
    expect(write).toContain('order by entry.input_order');
    expect(commit).toBe('commit');
    expect(client.query.mock.calls[1][1]).toEqual([adminId, '新榜单', '']);
    expect(client.query.mock.calls[3][1]).toEqual([collectionId, adminId,
      [album.id, otherAlbum.id], [album.title, otherAlbum.title], [1, null], [' 第一条 ', '']]);
  });

  it.each([true, false])('updates under the collection lock and inherits its owner (replaceItems=%s)', async replaceItems => {
    fixture();
    mockPublish();
    const response = await inject('POST', publishPath, { collectionId, title: '更新榜单', replaceItems, items });
    expect(response.statusCode).toBe(200);
    const sql = sqlCommands();
    expect(sql[1]).toContain('for update');
    expect(sql[2]).toContain('updated_at = now()');
    expect(sql.some(statement => statement.startsWith('delete from public.archive_items'))).toBe(replaceItems);
    if (replaceItems) expect(sql[3]).toContain("visibility = 'public' and entity_type = 'album'");
    const insert = client.query.mock.calls.find(([query]) => query.includes('insert into public.archive_items'));
    expect(insert?.[1].slice(0, 2)).toEqual([collectionId, ownerId]);
    expect(sql.at(-1)).toBe('commit');
  });

  it('rejects duplicate UUIDs across case and invalid album IDs before opening a transaction', async () => {
    fixture();
    for (const items of [[{ albumId: album.id }, { albumId: album.id.toUpperCase() }], [{ albumId: 'missing-id' }]]) {
      const response = await inject('POST', publishPath, { title: '榜单', items });
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('INVALID_REQUEST');
    }
    expect(client.query).not.toHaveBeenCalled();
  });

  it.each([
    [{}], [{ albumId: album.id, newAlbum: { title: 'Record' } }], [{ newAlbum: null }],
    [{ newAlbum: { title: ' ' } }], [{ newAlbum: { title: 'a'.repeat(201) } }],
    [{ newAlbum: { title: 'Record', artistName: 'a'.repeat(201) } }],
    ...[1899, 2101, 1970.5, '1970'].map(releaseYear => [{ newAlbum: { title: 'Record', releaseYear } }]),
    ...[null, [7], ['a'.repeat(41)], Array(13).fill('Jazz')].map(styles => [{ newAlbum: { title: 'Record', styles } }]),
    [{ newAlbum: { title: 'Record', coverUrl: 'ftp://example.com/cover.jpg' } }],
    [{ albumId: album.id, coverUrl: 'javascript:alert(1)' }],
    [{ newAlbum: { title: ' Record ', artistName: ' Artist ' } }, { newAlbum: { title: 'record', artistName: 'artist' } }],
  ].map(items => ({ items })))('rejects invalid new albums before opening a transaction (%j)', async ({ items }) => {
    fixture();
    const response = await inject('POST', publishPath, { title: '榜单', items });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_REQUEST');
    expect(client.query).not.toHaveBeenCalled();
  });

  it.each([false, true])('reuses albums and same-batch artists transactionally (duplicate=%s)', async duplicate => {
    fixture();
    const third = { ...album, id: '10000000-0000-4000-8000-000000000003', title: 'Third' };
    let artistExists = false;
    client.query.mockImplementation(async (sql, values) => {
      if (sql.includes('select a.id from public.albums')) return { rows: values[0] === album.title ? [album] : [] };
      if (sql.includes('select id from public.artists')) return { rows: artistExists ? [{ id: ownerId }] : [] };
      if (sql.includes('insert into public.artists')) {
        artistExists = true;
        return { rows: [{ id: ownerId }] };
      }
      if (sql.includes('insert into public.albums')) return { rows: [values[1] === otherAlbum.title ? otherAlbum : third] };
      if (sql.includes('insert into public.archive_collections')) return { rows: [{ id: collectionId, user_id: adminId }] };
      if (sql.includes('select id, title from public.albums')) return { rows: [album, otherAlbum, third] };
      return { rows: [] };
    });
    const response = await inject('POST', publishPath, { title: '榜单', items: [
      { newAlbum: { title: ' Record ', artistName: 'Artist' } },
      { newAlbum: { title: otherAlbum.title, artistName: 'New Artist', releaseYear: 1900, styles: ['Jazz'], coverUrl: 'https://img.example/other.jpg' }, note: '新评' },
      { newAlbum: { title: third.title, artistName: ' new artist ', releaseYear: null } },
      ...(duplicate ? [{ albumId: album.id }] : []),
    ] });
    const callsFor = (statement: string) => client.query.mock.calls.filter(([sql]) => sql.includes(statement));
    expect(callsFor('select a.id from public.albums')[0][0]).toContain(
      'and ($2::text is null or lower(btrim(ar.name)) = lower($2))',
    );
    expect(callsFor('insert into public.artists').map(([, params]) => params)).toEqual([[adminId, 'New Artist']]);
    expect(callsFor('insert into public.albums').map(([, params]) => params)).toEqual([
      [adminId, otherAlbum.title, ownerId, 1900, ['Jazz'], 'https://img.example/other.jpg'],
      [adminId, third.title, ownerId, null, [], ''],
    ]);
    if (duplicate) {
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('INVALID_REQUEST');
      expect(callsFor('insert into public.archive_items')).toHaveLength(0);
      expect(sqlCommands().at(-1)).toBe('rollback');
    } else {
      expect(response.statusCode).toBe(201);
      expect(response.json().data).toEqual({ collectionId, title: '榜单', itemCount: 3, createdAlbumCount: 2 });
      expect(callsFor('insert into public.archive_items')[0][1]).toEqual([collectionId, adminId,
        [album.id, otherAlbum.id, third.id], [album.title, otherAlbum.title, third.title], [1, 2, 3], ['', '新评', '']]);
      expect(sqlCommands().at(-1)).toBe('commit');
    }
  });

  it('publishes two albums with the same title by different artists', async () => {
    fixture();
    const hurt = { ...album, title: 'Today!', artistName: 'Mississippi John Hurt' };
    const james = { ...otherAlbum, title: hurt.title, artistName: 'Skip James' };
    client.query.mockImplementation(async (sql, values) => {
      if (sql.includes('select a.id from public.albums')) {
        const [title, artistName] = values;
        const matchesArtist = !sql.includes('and ($2::text is null or') || !artistName || artistName === hurt.artistName;
        return { rows: title === hurt.title && matchesArtist ? [hurt] : [] };
      }
      if (sql.includes('insert into public.artists')) return { rows: [{ id: ownerId }] };
      if (sql.includes('insert into public.albums')) return { rows: [james] };
      if (sql.includes('insert into public.archive_collections')) return { rows: [{ id: collectionId, user_id: adminId }] };
      if (sql.includes('select id, title from public.albums')) return { rows: [hurt, james] };
      return { rows: [] };
    });
    const response = await inject('POST', publishPath, { title: '蓝调选集', items: [
      { newAlbum: { title: hurt.title, artistName: hurt.artistName } },
      { newAlbum: { title: james.title, artistName: james.artistName } },
    ] });

    expect(response.statusCode).toBe(201);
    expect(response.json().data).toEqual({ collectionId, title: '蓝调选集', itemCount: 2, createdAlbumCount: 1 });
    const callsFor = (statement: string) => client.query.mock.calls.filter(([sql]) => sql.includes(statement));
    expect(callsFor('select a.id from public.albums').map(([, params]) => params)).toEqual([
      [hurt.title, hurt.artistName], [james.title, james.artistName],
    ]);
    expect(callsFor('select id from public.artists').map(([, params]) => params)).toEqual([[james.artistName]]);
    expect(callsFor('insert into public.artists').map(([, params]) => params)).toEqual([[adminId, james.artistName]]);
    expect(callsFor('insert into public.albums').map(([, params]) => params)).toEqual([
      [adminId, james.title, ownerId, null, [], ''],
    ]);
    expect(callsFor('insert into public.archive_items')[0][1]).toEqual([collectionId, adminId,
      [hurt.id, james.id], [hurt.title, james.title], [1, 2], ['', '']]);
    expect(sqlCommands().at(-1)).toBe('commit');
  });

  it.each([{}, { collectionId, replaceItems: true }])('rolls back all changes when an album is missing (%j)', async changes => {
    fixture();
    mockPublish({ missingAlbum: true });
    const response = await inject('POST', publishPath, { title: '榜单', items, ...changes });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('NOT_FOUND');
    const sql = sqlCommands();
    expect(sql.at(-1)).toBe('rollback');
    expect(sql).not.toContain('commit');
    expect(sql.some(statement => statement.startsWith('insert into public.archive_items'))).toBe(false);
  });

  it('returns 404 and rolls back when the collection is missing', async () => {
    fixture();
    mockPublish({ missingCollection: true });
    const response = await inject('POST', publishPath, { title: '榜单', items, collectionId });
    expect(response.statusCode).toBe(404);
    expect(sqlCommands().at(-1)).toBe('rollback');
  });

  it('backfills empty coverUrl for matched albums during publish', async () => {
    fixture();
    mockPublish();
    const response = await inject('POST', publishPath, {
      title: '榜单',
      items: [
        { albumId: album.id, coverUrl: 'https://img.example/head-hunters.jpg', note: '补图' },
        { albumId: otherAlbum.id, note: '保留' },
      ],
    });
    expect(response.statusCode).toBe(201);
    const updateCalls = client.query.mock.calls.filter(([sql]) => String(sql).includes('update public.albums'));
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0][1]).toEqual([album.id, 'https://img.example/head-hunters.jpg']);
  });
});
