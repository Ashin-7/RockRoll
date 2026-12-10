// @vitest-environment node
import { Client } from 'pg';
import { expect, it } from 'vitest';
import { CATALOG_NORMALIZATION_BACKFILL_SQL } from '../src/migrations/catalog-normalization-and-runtime-access.js';
import { DATABASE_MIGRATIONS } from '../src/migrations/index.js';
import { publicAlbumQueries } from '../src/public-albums.js';

const url = process.env.ROCKROLL_ALBUM_TEST_DATABASE_URL;
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

it.skipIf(!url)('normalizes formal catalog columns idempotently and enforces Fastify runtime boundaries in PostgreSQL', async () => {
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
  } finally {
    try { await client.query('rollback'); } finally { await client.end(); }
  }
});
