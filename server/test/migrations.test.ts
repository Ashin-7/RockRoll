// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { IDENTITY_FOUNDATION_MIGRATION } from '../src/migrations/identity-foundation.js';
import { IDENTITY_SESSION_READ_MIGRATION } from '../src/migrations/identity-session-read.js';
import { BUSINESS_FOUNDATION_MIGRATION } from '../src/migrations/business-foundation.js';
import { CATALOG_NORMALIZATION_AND_RUNTIME_ACCESS_MIGRATION } from '../src/migrations/catalog-normalization-and-runtime-access.js';
import { CATALOG_SEARCH_TRGM_AND_CLEANUP_MIGRATION } from '../src/migrations/catalog-search-trgm-and-cleanup.js';
import { COLLECTION_SORT_ORDER_MIGRATION } from '../src/migrations/collection-sort-order.js';
import { DATABASE_MIGRATIONS } from '../src/migrations/index.js';
import { PUBLIC_ARTISTS_READ_MIGRATION } from '../src/migrations/public-artists-read.js';
import { PUBLIC_ALBUMS_READ_MIGRATION } from '../src/migrations/public-albums-read.js';
import {
  defineMigration,
  loadMigrationConfig,
  runMigrations,
  type MigrationConnection,
  validateMigrationRegistry,
} from '../src/migrations/runner.js';

interface CapturedQuery {
  text: string;
  values?: readonly unknown[];
}

interface MigrationPreflightRow {
  database_name: string;
  role_name: string;
  is_superuser: boolean;
  bypass_rls: boolean;
}

interface ConnectionOptions {
  appliedRows?: Array<{ id: string; checksum: string }>;
  preflightError?: Error;
  preflightRow?: Partial<MigrationPreflightRow>;
}

const migrationRunOptions = { expectedDatabaseName: 'rockroll_app' } as const;

function createConnection(options: ConnectionOptions = {}): {
  connection: MigrationConnection;
  queries: CapturedQuery[];
} {
  const queries: CapturedQuery[] = [];
  const preflightRow: MigrationPreflightRow = {
    database_name: 'rockroll_app',
    role_name: 'rockroll_migrator',
    is_superuser: false,
    bypass_rls: false,
    ...options.preflightRow,
  };
  const connection: MigrationConnection = {
    async query<Row>(text: string, values?: readonly unknown[]) {
      queries.push({ text, values });

      if (/current_database\(\)/i.test(text) && /current_user/i.test(text)) {
        if (options.preflightError) {
          throw options.preflightError;
        }

        return { rows: [preflightRow as Row] };
      }

      if (/select id, checksum\s+from rockroll_meta\.schema_migrations/i.test(text)) {
        return { rows: (options.appliedRows ?? []) as Row[] };
      }

      return { rows: [] };
    },
  };

  return { connection, queries };
}

describe('self-hosted database migrations', () => {
  it('requires a dedicated management connection without falling back to runtime', () => {
    expect(() => loadMigrationConfig({
      ROCKROLL_DATABASE_URL: 'postgresql://runtime-only',
    })).toThrow('ROCKROLL_MIGRATION_DATABASE_URL is required');

    expect(() => loadMigrationConfig({
      ROCKROLL_MIGRATION_DATABASE_URL: 'postgresql://management-only',
    })).toThrow('ROCKROLL_MIGRATION_DATABASE_NAME is required');

    expect(loadMigrationConfig({
      ROCKROLL_DATABASE_URL: 'postgresql://runtime-only',
      ROCKROLL_MIGRATION_DATABASE_URL: 'postgresql://management-only',
      ROCKROLL_MIGRATION_DATABASE_NAME: 'rockroll_app',
    })).toEqual({
      databaseUrl: 'postgresql://management-only',
      expectedDatabaseName: 'rockroll_app',
    });

    expect(() => loadMigrationConfig({
      ROCKROLL_DATABASE_URL: 'postgresql://same-database',
      ROCKROLL_MIGRATION_DATABASE_URL: 'postgresql://same-database',
      ROCKROLL_MIGRATION_DATABASE_NAME: 'rockroll_app',
    })).toThrow('Migration and runtime database connections must be different');

    expect(() => loadMigrationConfig({
      ROCKROLL_MIGRATION_DATABASE_URL: 'postgresql://management-only',
      ROCKROLL_MIGRATION_DATABASE_NAME: 'rockroll_migration',
    })).toThrow('Migration target database is forbidden');
  });

  it('keeps one validated, strictly ordered migration registry', () => {
    expect(DATABASE_MIGRATIONS).toEqual([
      IDENTITY_FOUNDATION_MIGRATION,
      IDENTITY_SESSION_READ_MIGRATION,
      BUSINESS_FOUNDATION_MIGRATION,
      PUBLIC_ARTISTS_READ_MIGRATION,
      PUBLIC_ALBUMS_READ_MIGRATION,
      CATALOG_NORMALIZATION_AND_RUNTIME_ACCESS_MIGRATION,
      COLLECTION_SORT_ORDER_MIGRATION,
      CATALOG_SEARCH_TRGM_AND_CLEANUP_MIGRATION,
    ]);
    expect(() => validateMigrationRegistry(DATABASE_MIGRATIONS)).not.toThrow();
  });

  it('rejects empty, duplicate, or non-increasing migration ids', () => {
    const first = defineMigration('202608250010_first', 'select 1;');
    const second = defineMigration('202608250011_second', 'select 2;');

    expect(() => validateMigrationRegistry([
      defineMigration('   ', 'select 1;'),
    ])).toThrow('Migration id must not be empty');
    expect(() => validateMigrationRegistry([first, first]))
      .toThrow('Migration ids must be unique');
    expect(() => validateMigrationRegistry([second, first]))
      .toThrow('Migration ids must be strictly increasing');
  });

  it('defines the first identity and session contract without raw secrets', () => {
    const sql = IDENTITY_FOUNDATION_MIGRATION.sql;

    expect(sql).toMatch(/create schema rockroll_auth/i);
    expect(sql).toMatch(/create table rockroll_auth\.users/i);
    expect(sql).toMatch(/email_verified_at timestamptz/i);
    expect(sql).toMatch(/role text not null default 'user'/i);
    expect(sql).toMatch(/check \(role in \('user', 'admin'\)\)/i);
    expect(sql).toMatch(/create unique index users_email_normalized_key[\s\S]+lower\(email\)/i);

    expect(sql).toMatch(/create table rockroll_auth\.credentials/i);
    expect(sql).toMatch(/password_hash text not null/i);
    expect(sql).toMatch(/create table rockroll_auth\.sessions/i);
    expect(sql).toMatch(/token_hash bytea not null unique/i);
    expect(sql).toMatch(/expires_at timestamptz not null/i);
    expect(sql).toMatch(/revoked_at timestamptz/i);

    expect(sql).toMatch(/create table rockroll_auth\.password_reset_tokens/i);
    expect(sql).toMatch(/used_at timestamptz/i);
    expect(sql).not.toMatch(/\btoken\s+text/i);
    expect(sql).not.toMatch(/service[_ ]role/i);
    expect(sql).toMatch(/revoke all on schema rockroll_auth from public/i);
    expect(sql).not.toMatch(/grant[\s\S]+rockroll_runtime/i);
  });

  it('grants the runtime role only the identity reads needed for session validation', () => {
    const sql = IDENTITY_SESSION_READ_MIGRATION.sql;

    expect(sql).toMatch(/grant usage on schema rockroll_auth to rockroll_runtime/i);
    expect(sql).toMatch(
      /grant select on rockroll_auth\.users, rockroll_auth\.sessions to rockroll_runtime/i,
    );
    expect(sql).not.toMatch(/grant[\s\S]+rockroll_auth\.credentials/i);
    expect(sql).not.toMatch(/grant[\s\S]+rockroll_auth\.password_reset_tokens/i);
    expect(sql).not.toMatch(/grant[\s\S]+rockroll_meta/i);
    expect(sql).not.toMatch(/grant\s+(insert|update|delete|all)/i);
    expect(sql).not.toMatch(/alter\s+(role|user)/i);
  });

  it('defines the write-fenced business baseline without Supabase auth dependencies', () => {
    const sql = BUSINESS_FOUNDATION_MIGRATION.sql;
    const createdTables = Array.from(
      sql.matchAll(/create table public\.([a-z_]+)/gi),
      (match) => match[1],
    );
    const rlsTables = Array.from(
      sql.matchAll(/alter table public\.([a-z_]+) enable row level security/gi),
      (match) => match[1],
    );

    expect(createdTables).toEqual([
      'profiles',
      'artists',
      'albums',
      'genres',
      'songs',
      'song_artists',
      'song_genres',
      'practice_sessions',
      'media_assets',
      'media_links',
      'archive_collections',
      'archive_items',
      'external_sources',
      'import_jobs',
      'import_candidates',
      'import_drafts',
      'import_review_items',
    ]);
    expect(createdTables).toHaveLength(17);
    expect(rlsTables).toEqual(createdTables);
    expect(sql.match(/references rockroll_auth\.users\(id\)/gi)).toHaveLength(17);
    expect(sql).not.toMatch(/auth\.uid\(\)/i);
    expect(sql).not.toMatch(/\bauth\.users\b/i);
    expect(sql).not.toMatch(/\bto\s+(anon|authenticated)\b/i);

    expect(sql).toMatch(
      /revoke all on all tables in schema public from public, rockroll_runtime/i,
    );
    expect(sql).toMatch(
      /revoke all on schema public from public, rockroll_runtime/i,
    );
    expect(sql).toMatch(
      /alter default privileges in schema public revoke all on tables from public, rockroll_runtime/i,
    );
    expect(sql).not.toMatch(
      /grant\s+(select|insert|update|delete|truncate|references|trigger|all)\s+on\s+(all tables|public\.)/i,
    );
  });

  it('keeps media link identity and data import evidence explicit', () => {
    const sql = BUSINESS_FOUNDATION_MIGRATION.sql;

    expect(sql).toMatch(
      /constraint media_links_target_key unique \(media_asset_id, entity_type, entity_id\)/i,
    );
    expect(sql).toMatch(/create table rockroll_meta\.data_imports/i);
    expect(sql).toMatch(/transform_version text primary key/i);
    expect(sql).toMatch(/source_checksum text not null/i);
    expect(sql).toMatch(/table_counts jsonb not null/i);
    expect(sql).toMatch(/table_checksums jsonb not null/i);
    expect(sql).toMatch(/applied_at timestamptz not null default now\(\)/i);
    expect(sql).toMatch(/source_checksum ~ '\^\[0-9a-f\]\{64\}\$'/i);
    expect(sql).toMatch(
      /revoke all on rockroll_meta\.data_imports from public, rockroll_runtime/i,
    );
  });

  it('grants only public Artist reads to the runtime role', () => {
    const migration = DATABASE_MIGRATIONS[3];
    const sql = migration?.sql ?? '';

    expect(sql).toMatch(/grant select on public\.artists to rockroll_runtime/i);
    expect(sql).toMatch(
      /create policy artists_public_read[\s\S]+on public\.artists[\s\S]+for select[\s\S]+to rockroll_runtime[\s\S]+using \(visibility = 'public'\)/i,
    );
    expect(sql).not.toMatch(/grant\s+(insert|update|delete|truncate|references|trigger|all)/i);
    expect(sql).not.toMatch(/grant select on public\.(?!artists\b)/i);
  });

  it('restricts album reads to public rows and projects only public collection metadata', () => {
    const sql = PUBLIC_ALBUMS_READ_MIGRATION.sql;
    expect(sql).toContain("using (visibility = 'public')");
    for (const alias of ['c', 'i', 'a', 'ar']) {
      expect(sql).toContain(alias + ".visibility = 'public'");
    }
    expect(sql).toContain("where entity_type = 'album' and entity_id = a.id and visibility = 'public'");
    expect(sql.match(/security_barrier = true/g)).toHaveLength(2);
    expect(sql).not.toMatch(/grant (insert|update|delete|all)/i);
    expect(sql).not.toMatch(/grant select[^;]*on public\.(archive_items|external_sources)\b/i);
  });

  it('normalizes formal catalog columns, removes runtime jsonb lateral joins, adds indexes, and opens runtime privileges', () => {
    const sql = CATALOG_NORMALIZATION_AND_RUNTIME_ACCESS_MIGRATION.sql;

    // 幂等回填：封面、曲风、艺人、乐评均从 external_sources 写回正式列，且 public 不读取 private 来源。
    expect(sql).toMatch(/insert into public\.artists \(user_id, name, visibility\)/i);
    expect(sql).toMatch(/update public\.albums as a/i);
    expect(sql).toMatch(/update public\.archive_items as i/i);
    expect(sql).toMatch(/a\.visibility = 'public' and es\.visibility = 'public'/i);

    // 视图重建：不再在运行时 lateral join external_sources 或解析 jsonb。
    const viewMatch = sql.match(/create or replace view public\.album_catalog_entries[\s\S]*?;/i);
    expect(viewMatch?.[0]).toBeTruthy();
    expect(viewMatch![0]).not.toMatch(/external_sources/i);
    expect(viewMatch![0]).not.toMatch(/jsonb_array_elements/i);
    expect(viewMatch![0]).not.toMatch(/left join lateral/i);

    // 检索与曲风索引：不依赖 superuser 才能安装的扩展。
    expect(sql).toMatch(/create index if not exists albums_styles_gin_idx[\s\S]+using gin \(styles\)/i);
    expect(sql).toMatch(/create index if not exists albums_search_tsv_idx[\s\S]+to_tsvector/i);
    expect(sql).toMatch(/create index if not exists artists_search_tsv_idx[\s\S]+to_tsvector/i);
    expect(sql).toMatch(/create index if not exists archive_items_search_tsv_idx[\s\S]+to_tsvector/i);
    expect(sql).not.toMatch(/create extension/i);

    // Fastify 独占权限：放开正式业务表与会话读写，同时保持退役 import_* 表、rockroll_meta 与账号写权限隔离。
    expect(sql).toMatch(/alter table public\.songs disable row level security/i);
    expect(sql).toMatch(/alter table public\.practice_sessions disable row level security/i);
    expect(sql).toMatch(/grant select, insert, update, delete on[\s\S]+public\.albums[\s\S]+public\.media_links[\s\S]+to rockroll_runtime/i);
    expect(sql).toMatch(/grant select on rockroll_auth\.credentials to rockroll_runtime/i);
    expect(sql).toMatch(/grant select, insert, update, delete on rockroll_auth\.sessions to rockroll_runtime/i);
    expect(sql).not.toMatch(/grant[\s\S]+(import_jobs|import_candidates|import_drafts|import_review_items)/i);
    expect(sql).not.toMatch(/grant[\s\S]+rockroll_auth\.password_reset_tokens/i);
    expect(sql).not.toMatch(/grant\s+(insert|update|delete|all)[^;]+rockroll_auth\.(users|credentials)/i);
    expect(sql).not.toMatch(/grant[\s\S]+rockroll_meta/i);
  });

  it('applies an unapplied migration in one locked transaction and records its checksum', async () => {
    const { connection, queries } = createConnection();

    const result = await runMigrations(
      connection,
      [IDENTITY_FOUNDATION_MIGRATION],
      migrationRunOptions,
    );

    expect(result).toEqual({
      applied: [IDENTITY_FOUNDATION_MIGRATION.id],
      skipped: [],
    });
    expect(queries[0].text).toMatch(/current_database\(\)/i);
    expect(queries[1].text).toBe('begin');
    expect(queries.some((query) => /pg_advisory_xact_lock/i.test(query.text))).toBe(true);
    expect(queries.some((query) => /create table if not exists rockroll_meta\.schema_migrations/i.test(query.text))).toBe(true);
    expect(queries.some((query) => query.text === IDENTITY_FOUNDATION_MIGRATION.sql)).toBe(true);
    expect(queries.some((query) => (
      /insert into rockroll_meta\.schema_migrations/i.test(query.text)
      && query.values?.[0] === IDENTITY_FOUNDATION_MIGRATION.id
      && query.values?.[1] === IDENTITY_FOUNDATION_MIGRATION.checksum
    ))).toBe(true);
    expect(queries.at(-1)?.text).toBe('commit');
  });

  it('skips a migration only when the recorded checksum matches', async () => {
    const { connection, queries } = createConnection({
      appliedRows: [{
        id: IDENTITY_FOUNDATION_MIGRATION.id,
        checksum: IDENTITY_FOUNDATION_MIGRATION.checksum,
      }],
    });

    const result = await runMigrations(
      connection,
      [IDENTITY_FOUNDATION_MIGRATION],
      migrationRunOptions,
    );

    expect(result).toEqual({
      applied: [],
      skipped: [IDENTITY_FOUNDATION_MIGRATION.id],
    });
    expect(queries.some((query) => query.text === IDENTITY_FOUNDATION_MIGRATION.sql)).toBe(false);
    expect(queries.at(-1)?.text).toBe('commit');
  });

  it('rolls back when an applied migration checksum has drifted', async () => {
    const { connection, queries } = createConnection({
      appliedRows: [{
        id: IDENTITY_FOUNDATION_MIGRATION.id,
        checksum: 'different-checksum',
      }],
    });

    await expect(runMigrations(
      connection,
      [IDENTITY_FOUNDATION_MIGRATION],
      migrationRunOptions,
    ))
      .rejects.toThrow(`Migration checksum mismatch: ${IDENTITY_FOUNDATION_MIGRATION.id}`);

    expect(queries.at(-1)?.text).toBe('rollback');
  });

  it.each([
    ['an unexpected database', { database_name: 'another_database' }],
    ['the migration snapshot database', { database_name: 'rockroll_migration' }],
    ['the runtime role', { role_name: 'rockroll_runtime' }],
    ['a superuser role', { is_superuser: true }],
    ['a BYPASSRLS role', { bypass_rls: true }],
  ])('rejects %s before opening a migration transaction', async (_label, preflightRow) => {
    const { connection, queries } = createConnection({ preflightRow });

    await expect(runMigrations(
      connection,
      [IDENTITY_FOUNDATION_MIGRATION],
      migrationRunOptions,
    )).rejects.toThrow(/Migration (target database|role) validation failed/);

    expect(queries).toHaveLength(1);
    expect(queries[0].text).toMatch(/current_database\(\)/i);
    expect(queries.some((query) => query.text === 'begin')).toBe(false);
    expect(queries.some((query) => /create\s+(schema|table)/i.test(query.text))).toBe(false);
  });

  it('sanitizes database preflight failures before any transaction starts', async () => {
    const secret = 'postgresql://migration-user:secret@internal-host/rockroll_app';
    const { connection, queries } = createConnection({
      preflightError: new Error(secret),
    });

    let caughtError: unknown;
    try {
      await runMigrations(
        connection,
        [IDENTITY_FOUNDATION_MIGRATION],
        migrationRunOptions,
      );
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(Error);
    expect((caughtError as Error).message).toBe('Migration target validation failed');
    expect((caughtError as Error).message).not.toContain(secret);
    expect(queries).toHaveLength(1);
  });

  it('rejects an invalid migration registry before querying the database', async () => {
    const { connection, queries } = createConnection();

    await expect(runMigrations(
      connection,
      [
        defineMigration('202608250011_second', 'select 2;'),
        defineMigration('202608250010_first', 'select 1;'),
      ],
      migrationRunOptions,
    )).rejects.toThrow('Migration ids must be strictly increasing');

    expect(queries).toEqual([]);
  });

  it('pins historical migration checksums', () => {
    expect(IDENTITY_FOUNDATION_MIGRATION.checksum)
      .toBe('36b3286373fe0b9ddf566828495be0f59c55cb569de4e3ac29c8a6138b86d1ea');
    expect(IDENTITY_SESSION_READ_MIGRATION.checksum)
      .toBe('c482485762883f92bea37b67be2ca47836d3f42f7b100089db02b66048439dd9');
    expect(BUSINESS_FOUNDATION_MIGRATION.checksum)
      .toBe('d6b15a4788cb090960ca98e53bc876aab34f10847f3604d64566a85940fece7d');
    expect(PUBLIC_ARTISTS_READ_MIGRATION.checksum)
      .toBe('866bc9808aa845640e6d733679732533a7f2ce611b94bba192db89b918acd6de');
  });
});
