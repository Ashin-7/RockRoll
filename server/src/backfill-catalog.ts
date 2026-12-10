import { Client } from 'pg';
import { CATALOG_NORMALIZATION_BACKFILL_SQL } from './migrations/catalog-normalization-and-runtime-access.js';
import { loadMigrationConfig, MigrationError } from './migrations/runner.js';

async function main(): Promise<void> {
  let client: Client | undefined;

  try {
    const config = loadMigrationConfig();
    client = new Client({
      connectionString: config.databaseUrl,
      application_name: 'rockroll-catalog-backfill',
      connectionTimeoutMillis: 5_000,
    });
    await client.connect();

    const preflight = await client.query<{ database_name: string; role_name: string }>(
      'select current_database()::text as database_name, current_user::text as role_name',
    );
    const target = preflight.rows[0];
    if (
      !target
      || target.database_name !== config.expectedDatabaseName
      || target.database_name === 'rockroll_migration'
      || target.role_name === 'rockroll_runtime'
    ) {
      throw new MigrationError('Catalog backfill target validation failed');
    }

    await client.query('begin');
    try {
      await client.query(CATALOG_NORMALIZATION_BACKFILL_SQL);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    }

    const summary = await client.query<{
      public_albums: number;
      albums_with_artist: number;
      albums_with_cover: number;
      albums_with_styles: number;
      items_with_note: number;
    }>(`
      select
        count(*) filter (where visibility = 'public')::int as public_albums,
        count(*) filter (where visibility = 'public' and artist_id is not null)::int as albums_with_artist,
        count(*) filter (where visibility = 'public' and nullif(btrim(cover_url), '') is not null)::int as albums_with_cover,
        count(*) filter (where visibility = 'public' and cardinality(styles) > 0)::int as albums_with_styles,
        (
          select count(*)::int
          from public.archive_items
          where visibility = 'public' and nullif(btrim(note), '') is not null
        ) as items_with_note
      from public.albums
    `);

    process.stdout.write(`Catalog backfill complete: ${JSON.stringify(summary.rows[0])}\n`);
  } catch (error) {
    const message = error instanceof MigrationError ? error.message : 'Catalog backfill failed';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => undefined);
  }
}

await main();
