// @vitest-environment node
import { Client } from 'pg';
import { expect, it } from 'vitest';
import { adminCatalogQueries, CatalogRecordNotFound } from '../src/admin-catalog.js';
import { readCatalogBody } from '../src/admin-catalog-input.js';
import { adminCurationQueries } from '../src/admin-curation.js';
import { CATALOG_NORMALIZATION_BACKFILL_SQL } from '../src/migrations/catalog-normalization-and-runtime-access.js';
import { COLLECTION_SORT_ORDER_MIGRATION } from '../src/migrations/collection-sort-order.js';
import { DATABASE_MIGRATIONS } from '../src/migrations/index.js';
import { publicAlbumQueries } from '../src/public-albums.js';
import { publicCatalogQueries } from '../src/public-catalog.js';

const url = process.env.ROCKROLL_ALBUM_TEST_DATABASE_URL;
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

async function withCatalogDatabase(test: (client: Client) => Promise<void>) {
  const target = new URL(url!);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) || target.pathname !== '/rockroll_album_test') {
    throw new Error('Expected a dedicated local rockroll_album_test database');
  }
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 3000 });
  await client.connect();
  try {
    await client.query('begin');
    await client.query('create schema rockroll_meta');
    await client.query(`do $$ begin
      if not exists (select from pg_roles where rolname = 'rockroll_runtime') then
        create role rockroll_runtime;
      end if;
    end $$`);
    for (const migration of DATABASE_MIGRATIONS) await client.query(migration.sql);
    await client.query("insert into rockroll_auth.users (id,email) values ($1,'fixture@example.invalid')", [id(1)]);
    await test(client);
  } finally {
    try { await client.query('rollback'); } finally { await client.end(); }
  }
}

it.skipIf(!url)('normalizes formal catalog columns idempotently and enforces Fastify runtime boundaries in PostgreSQL', async () => {
  await withCatalogDatabase(async (client) => {
    await client.query("insert into public.artists(id,user_id,name) values ($1,$2,'Private name')", [id(2), id(1)]);
    await client.query(`insert into public.albums(id,user_id,artist_id,title,visibility,styles) values
      ($1,$4,$5,'A','public','{}'),($2,$4,null,'B','public','{Jazz}'),($3,$4,null,'Hidden','private','{}')`,
    [id(3), id(4), id(5), id(1), id(2)]);
    await client.query(`insert into public.archive_collections(id,user_id,title,visibility)
      values ($1,$3,'Rank','public'),($2,$3,'Hidden','private')`, [id(6), id(7), id(1)]);
    await client.query(`insert into public.archive_items(user_id,collection_id,entity_type,entity_id,display_title,position,visibility) values
      ($1,$2,'album',$4,'A',3,'public'),($1,$2,'album',$5,'B',1,'public'),
      ($1,$2,'album',$6,'Hidden album',2,'public'),($1,$3,'album',$5,'Hidden parent',1,'public')`,
    [id(1), id(6), id(7), id(3), id(4), id(5)]);
    await client.query(`insert into public.external_sources(user_id,entity_type,entity_id,source_name,source_id,raw_payload,visibility)
      values ($1,'album',$2,'anontraveler','one','{"metadata":{"styles":["Jazz"],"coverUrl":"https://cdn.example/a.jpg","note":"Good"}}','public'),
      ($1,'album',$3,'anontraveler','two','{"metadata":{"artistName":"Private Leak","styles":["Private style"],"note":"Private note"}}','private')`,
    [id(1), id(3), id(4)]);

    // 连续执行两次回填，验证幂等性与 public/private 隔离。
    await client.query(CATALOG_NORMALIZATION_BACKFILL_SQL);
    await client.query(CATALOG_NORMALIZATION_BACKFILL_SQL);

    const normalizedAlbum = await client.query(
      'select cover_url, styles from public.albums where id = $1',
      [id(3)],
    );
    expect(normalizedAlbum.rows[0]).toEqual({
      cover_url: 'https://cdn.example/a.jpg',
      styles: ['Jazz'],
    });
    const publicAlbumB = await client.query(
      'select artist_id, styles from public.albums where id = $1',
      [id(4)],
    );
    expect(publicAlbumB.rows[0]).toEqual({ artist_id: null, styles: ['Jazz'] });

    await client.query('set local role rockroll_runtime');
    const catalog = publicAlbumQueries(client);
    expect(await catalog.findPublicAlbum(id(5))).toBeUndefined();
    expect(await catalog.findPublicAlbum(id(3))).toMatchObject({ artistId: null, artistName: 'Unknown artist' });
    expect(await catalog.listAlbumCollectionOptions()).toHaveLength(1);
    expect(await catalog.findAlbumCollection(id(7), 0, 25, '')).toBeUndefined();
    const page = await catalog.findAlbumCollection(id(6), 1, 1, 'Jazz');
    expect(page).toMatchObject({
      availableStyles: ['Jazz'],
      totalAlbumCount: 2,
      albums: [{ rank: 3, coverUrl: 'https://cdn.example/a.jpg', reviewNote: 'Good' }],
    });
    expect(await catalog.findAlbumCollection(id(6), 0, 25, 'Private style')).toMatchObject({
      availableStyles: ['Jazz'], totalAlbumCount: 0, albums: [],
    });
    const privileges = await client.query(`select
      has_table_privilege(current_user, 'public.albums', 'UPDATE') as album_write,
      has_table_privilege(current_user, 'rockroll_auth.sessions', 'INSERT') as session_write,
      has_table_privilege(current_user, 'rockroll_auth.credentials', 'SELECT') as credential_read,
      has_table_privilege(current_user, 'rockroll_auth.credentials', 'UPDATE') as credential_write,
      has_table_privilege(current_user, 'public.import_jobs', 'SELECT') as legacy_import_read`);
    expect(privileges.rows[0]).toEqual({
      album_write: true,
      session_write: true,
      credential_read: true,
      credential_write: false,
      legacy_import_read: false,
    });
  });
});

it.skipIf(!url)('searches the public catalog in Chinese and English and aggregates only public relationships', async () => {
  await withCatalogDatabase(async (client) => {
    await client.query(`insert into public.artists(id,user_id,name,sort_name,notes,visibility) values
      ($2,$1,'The Live Artist','Artist, Live','来自日本的艺人','public'),
      ($3,$1,'保密艺人','Private Sort','Private notes','private')`,
    [id(1), id(2), id(3)]);
    await client.query(`insert into public.albums (id,user_id,artist_id,title,release_year,visibility,styles,notes,cover_url) values
      ($4,$1,$2,'Neon',2000,'public','{日本朋克}','English NOTES','https://example.invalid/neon.jpg'),
      ($5,$1,$2,'Earlier',1990,'public','{}','',''),
      ($6,$1,$3,'100%_Live',null,'public','{}','',''),
      ($7,$1,$2,'Private album',1970,'private','{摇滚}','保密专辑',''),
      ($8,$1,null,'100XA Live',null,'public','{}','','')`,
    [id(1), id(2), id(3), id(20), id(21), id(22), id(23), id(24)]);
    await client.query(`insert into public.archive_collections (id,user_id,title,description,visibility,source_url) values
      ($2,$1,'Alpha','日本摇滚档案','public','https://example.invalid/alpha'),($3,$1,'Zebra Live','', 'public',''),
      ($4,$1,'私有榜单','禁止外泄四','private',''),($5,$1,'Quiet','', 'public','')`,
    [id(1), id(10), id(11), id(12), id(13)]);
    await client.query(`insert into public.archive_items
      (user_id,collection_id,entity_type,entity_id,display_title,position,visibility,note) values
      ($1,$2,'album',$6,'Neon',4,'public','独立摇滚评论'),
      ($1,$3,'album',$6,'Neon',1,'public','摇滚的另一篇评价'),
      ($1,$4,'album',$6,'Neon',1,'public','禁止外泄一'),
      ($1,$5,'album',$6,'Neon',1,'private','禁止外泄二'),
      ($1,$2,'album',$7,'Private album',2,'public','禁止外泄三'),
      ($1,$2,'album',$8,'Earlier',3,'public','')`,
    [id(1), id(10), id(11), id(12), id(13), id(20), id(23), id(21)]);

    await client.query('set local role rockroll_runtime');
    const albums = publicAlbumQueries(client);
    const catalog = publicCatalogQueries(client);
    expect(await catalog.searchPublicCatalog('摇滚', 20)).toEqual({
      query: '摇滚',
      collections: [{ id: id(10), title: 'Alpha', source: 'manual', albumCount: 2 }],
      albums: [{
        id: id(20), title: 'Neon', artistId: id(2), artistName: 'The Live Artist', releaseYear: 2000,
        albumType: 'album', coverUrl: 'https://example.invalid/neon.jpg', styles: ['日本朋克'], matchedReviewNote: '独立摇滚评论',
      }],
      artists: [],
    });
    expect((await catalog.searchPublicCatalog('朋克', 20)).albums.map((album) => album.id)).toEqual([id(20)]);
    expect((await catalog.searchPublicCatalog('日本', 20)).artists).toMatchObject([{ id: id(2), albumCount: 2 }]);
    expect((await catalog.searchPublicCatalog('english notes', 20)).albums).toMatchObject([{ id: id(20), matchedReviewNote: null }]);
    expect((await catalog.searchPublicCatalog('artist, live', 20)).artists.map((artist) => artist.id)).toEqual([id(2)]);
    expect((await catalog.searchPublicCatalog('the live', 20)).albums.map((album) => album.id)).toEqual([id(21), id(20)]);
    expect((await catalog.searchPublicCatalog('LIVE', 1)).albums).toHaveLength(1);
    expect((await catalog.searchPublicCatalog('%_', 20)).albums).toMatchObject([{ id: id(22), artistId: null }]);
    for (const query of ['保密', '禁止外泄', "Neon' OR '1'='1"]) {
      expect(await catalog.searchPublicCatalog(query, 20)).toEqual({ query, albums: [], artists: [], collections: [] });
    }

    expect(await albums.listAlbumCollectionOptions('ALP')).toEqual([{
      id: id(10), title: 'Alpha', description: '', source: 'manual', sourceUrl: 'https://example.invalid/alpha', albumCount: 2,
      sortOrder: null,
    }]);
    expect(await albums.findAlbumCollection(id(10), 0, 25, '')).toMatchObject({ description: '日本摇滚档案' });
    expect(await albums.listAlbumCollectionOptions('摇滚')).toEqual([]);
    expect(await albums.findPublicAlbum(id(20))).toMatchObject({
      styles: ['日本朋克'],
      rankings: [
        { collectionId: id(10), collectionTitle: 'Alpha', rank: 4, reviewNote: '独立摇滚评论' },
        { collectionId: id(11), collectionTitle: 'Zebra Live', rank: 1, reviewNote: '摇滚的另一篇评价' },
      ],
    });
    expect(await albums.findPublicAlbum(id(23))).toBeUndefined();
    expect(await catalog.listPublicArtists('日本', 1, 0)).toMatchObject([{ id: id(2), albumCount: 2 }]);
    expect(await catalog.listPublicArtists('日本', 1, 1)).toEqual([]);
    expect(await catalog.findPublicArtistById(id(2))).toMatchObject({ albums: [{ id: id(21) }, { id: id(20) }] });
    expect(await catalog.findPublicArtistById(id(3))).toBeUndefined();
  });
});

it.skipIf(!url)('backfills and reorders public collections without refreshing their timestamps in PostgreSQL', async () => {
  await withCatalogDatabase(async (client) => {
    const featuredTitle = '郭佳 的 新人入门必了解的通俗音乐坐标专辑';
    const featuredUrl = 'https://www.anontraveler.com/rank/version/5e9fb16311ee091e615c2a7f';
    await client.query(`insert into public.archive_collections
      (id, user_id, title, source_url, visibility, updated_at, sort_order) values
      ($2, $1, 'Imported', $6, 'public', '2026-01-01T00:00:00Z', null),
      ($3, $1, $7, '', 'public', '2026-02-01T00:00:00Z', null),
      ($4, $1, 'Latest', '', 'public', '2026-03-01T00:00:00Z', null),
      ($5, $1, $7, '', 'private', '2026-04-01T00:00:00Z', 9)`,
    [id(1), id(10), id(11), id(12), id(13), featuredUrl, featuredTitle]);

    const orderState = async () => (await client.query(
      'select id, sort_order, updated_at from public.archive_collections order by id',
    )).rows;
    const initial = await orderState();
    await client.query(COLLECTION_SORT_ORDER_MIGRATION.sql);
    await client.query(COLLECTION_SORT_ORDER_MIGRATION.sql);
    expect(await orderState()).toEqual(initial.map(row => row.id === id(11) ? { ...row, sort_order: 1 } : row));

    await client.query('set local role rockroll_runtime');
    const catalog = publicAlbumQueries(client);
    const directoryOrder = async () => (await catalog.listAlbumCollectionOptions()).map(row => [row.id, row.sortOrder]);
    const curation = adminCurationQueries({ withTransaction: fn => fn(client) });
    expect(await directoryOrder()).toEqual([[id(11), 1], [id(12), null], [id(10), null]]);
    await expect(curation.reorderCollections([id(10), id(13)])).rejects.toThrow(CatalogRecordNotFound);
    expect(await directoryOrder()).toEqual([[id(11), 1], [id(12), null], [id(10), null]]);
    await curation.reorderCollections([id(10), id(12)]);
    expect(await directoryOrder()).toEqual([[id(10), 1], [id(12), 2], [id(11), null]]);

    await client.query('reset role');
    await client.query(COLLECTION_SORT_ORDER_MIGRATION.sql);
    expect(await directoryOrder()).toEqual([[id(10), 1], [id(12), 2], [id(11), null]]);
    await client.query('set local role rockroll_runtime');
    await curation.reorderCollections([]);
    expect(await orderState()).toEqual(initial);
    expect(await directoryOrder()).toEqual([[id(12), null], [id(11), null], [id(10), null]]);

    await client.query("update public.archive_collections set title = 'Edited' where id = $1", [id(10)]);
    expect((await orderState())[0].updated_at).not.toEqual(initial[0].updated_at);
  });
});

it.skipIf(!url)('persists admin catalog mutations and checks public references and collection ownership in PostgreSQL', async () => {
  await withCatalogDatabase(async (client) => {
    await client.query("insert into rockroll_auth.users (id,email) values ($1,'second@example.invalid')", [id(2)]);
    await client.query("insert into public.artists (id,user_id,name) values ($1,$2,'Private artist')", [id(3), id(1)]);
    await client.query('set local role rockroll_runtime');
    const catalog = adminCatalogQueries({
      async withTransaction(fn) {
        await client.query('savepoint catalog_write');
        try {
          return await fn(client);
        } catch (error) {
          await client.query('rollback to savepoint catalog_write');
          throw error;
        } finally {
          await client.query('release savepoint catalog_write');
        }
      },
    });
    const artist = await catalog.create({ resource: 'artists' }, id(1),
      readCatalogBody('artists', { name: 'Admin artist', beginYear: 1980, user_id: id(2) }, true));
    await expect(catalog.update({ resource: 'artists', id: artist.id }, readCatalogBody('artists', { endYear: 1970 }, false)))
      .rejects.toThrow('endYear must not precede beginYear');
    await expect(catalog.create({ resource: 'albums' }, id(1),
      readCatalogBody('albums', { title: 'Invalid album', artistId: id(3) }, true)))
      .rejects.toBeInstanceOf(CatalogRecordNotFound);
    const album = await catalog.create({ resource: 'albums' }, id(1),
      readCatalogBody('albums', { title: 'Admin album', artistId: artist.id, albumType: ' EP ', styles: [' Rock ', 'Rock'] }, true));
    const collection = await catalog.create({ resource: 'collections' }, id(2),
      readCatalogBody('collections', { title: 'Admin collection' }, true));
    const itemTarget = { resource: 'items', collectionId: collection.id } as const;
    const itemValues = readCatalogBody('items', { entityType: 'album', entityId: album.id, displayTitle: 'Album' }, true);
    const item = await catalog.create(itemTarget, id(1), itemValues);
    await expect(catalog.create(itemTarget, id(1), itemValues)).rejects.toMatchObject({ code: '23505' });
    await expect(catalog.update({ ...itemTarget, id: item.id },
      readCatalogBody('items', { note: 'Edited note', position: 1 }, false))).resolves.toMatchObject({ note: 'Edited note', position: 1 });
    const owners = await client.query(`select user_id from public.artists where id = $1
      union all select user_id from public.archive_items where id = $2`, [artist.id, item.id]);
    expect(owners.rows).toEqual([{ user_id: id(1) }, { user_id: id(2) }]);
    expect(await publicAlbumQueries(client).findPublicAlbum(album.id)).toMatchObject({
      albumType: 'ep', styles: ['Rock'], rankings: [{ collectionId: collection.id, rank: 1, reviewNote: 'Edited note' }],
    });
    await catalog.delete({ ...itemTarget, id: item.id });
    await expect(catalog.delete({ ...itemTarget, id: item.id })).rejects.toBeInstanceOf(CatalogRecordNotFound);
    const referenced = await catalog.create(itemTarget, id(1), itemValues);
    await catalog.delete({ resource: 'albums', id: album.id });
    await expect(catalog.delete({ ...itemTarget, id: referenced.id })).rejects.toBeInstanceOf(CatalogRecordNotFound);
    await catalog.delete({ resource: 'collections', id: collection.id });
    await catalog.delete({ resource: 'artists', id: artist.id });
  });
});
