// @vitest-environment node

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BUSINESS_TABLES,
  SOURCE_IDENTITY_QUERY,
  type ImportSnapshot,
  type ImportTableRows,
  validateImportSnapshot,
} from '../src/data-import/tables.js';
import {
  loadDataImportConfig,
  LOSSLESS_IMPORT_TYPES,
  runDataImport,
  type DataImportConnection,
  type DataImportResult,
} from '../src/data-import/runner.js';

interface CapturedQuery {
  text: string;
  values?: readonly unknown[];
}

const userId = '00000000-0000-4000-8000-000000000001';
const otherUserId = '00000000-0000-4000-8000-000000000002';
const timestamp = '2026-08-25T00:00:00.000Z';
const expectedSourceCounts = Object.fromEntries([
  ['auth.users', 1],
  ...BUSINESS_TABLES.map((table) => [
    `public.${table.name}`,
    table.name === 'profiles' ? 1 : 0,
  ]),
]);
const expectedSourceCountsJson = JSON.stringify(expectedSourceCounts);
const sourceExportSql = readFileSync(
  new URL('../src/data-import/source-export.sql', import.meta.url),
  'utf8',
);

function createEmptyTables(): ImportTableRows {
  return Object.fromEntries(BUSINESS_TABLES.map((table) => [table.name, []])) as ImportTableRows;
}

function createSnapshot(): ImportSnapshot {
  const tables = createEmptyTables();
  tables.profiles = [{
    id: userId,
    display_name: 'Migration user',
    created_at: timestamp,
    updated_at: timestamp,
    role: 'user',
  }];

  return {
    identities: [{
      id: userId,
      email: 'migration@example.test',
      email_confirmed_at: timestamp,
      created_at: timestamp,
      updated_at: timestamp,
      is_anonymous: false,
      role: 'user',
    }],
    tables,
  };
}

function targetUsers(snapshot: ImportSnapshot): Array<Record<string, unknown>> {
  return snapshot.identities.map((identity) => ({
    id: identity.id,
    email: identity.email,
    email_verified_at: identity.email_confirmed_at,
    role: identity.role ?? 'user',
    created_at: identity.created_at,
    updated_at: identity.updated_at,
  }));
}

function extractTable(text: string): { schema: string; table: string } | undefined {
  const match = text.match(/from\s+"([^"]+)"\."([^"]+)"/i);
  return match ? { schema: match[1], table: match[2] } : undefined;
}

function createSourceConnection(
  snapshot: ImportSnapshot,
  options: { databaseName?: string; roleName?: string; hasWritePrivileges?: boolean } = {},
): { connection: DataImportConnection; queries: CapturedQuery[] } {
  const queries: CapturedQuery[] = [];

  return {
    queries,
    connection: {
      async query<Row>(text: string, values?: readonly unknown[]) {
        queries.push({ text, values });

        if (/current_database\(\).*database_name/is.test(text)) {
          return {
            rows: [{
              database_name: options.databaseName ?? 'rockroll_migration',
              role_name: options.roleName ?? 'rockroll_source_read',
              is_superuser: false,
              bypass_rls: false,
              has_write_privileges: options.hasWritePrivileges ?? false,
            }] as Row[],
          };
        }
        if (/from\s+rockroll_export\.identities/i.test(text)) {
          return { rows: snapshot.identities as Row[] };
        }

        const selectedTable = extractTable(text);
        if (selectedTable?.schema === 'rockroll_export' && selectedTable.table in snapshot.tables) {
          return { rows: snapshot.tables[selectedTable.table as keyof ImportTableRows] as Row[] };
        }

        return { rows: [] };
      },
    },
  };
}

function createTargetConnection(
  snapshot: ImportSnapshot,
  options: {
    databaseName?: string;
    roleName?: string;
    initialNonEmpty?: boolean;
    verificationMismatch?: boolean;
  } = {},
): {
  connection: DataImportConnection;
  queries: CapturedQuery[];
  getLedger: () => Record<string, unknown> | undefined;
} {
  const queries: CapturedQuery[] = [];
  let dataPresent = options.initialNonEmpty ?? false;
  let ledger: Record<string, unknown> | undefined;

  return {
    queries,
    getLedger: () => ledger,
    connection: {
      async query<Row>(text: string, values?: readonly unknown[]) {
        queries.push({ text, values });

        if (/current_database\(\).*database_name/is.test(text)) {
          return {
            rows: [{
              database_name: options.databaseName ?? 'rockroll_app',
              role_name: options.roleName ?? 'rockroll_migrator',
              is_superuser: false,
              bypass_rls: false,
              has_write_privileges: true,
            }] as Row[],
          };
        }
        if (/from\s+rockroll_meta\.data_imports/i.test(text)) {
          return { rows: ledger ? [ledger as Row] : [] };
        }
        if (/insert\s+into\s+rockroll_meta\.data_imports/i.test(text)) {
          ledger = {
            transform_version: values?.[0],
            source_checksum: values?.[1],
            table_counts: JSON.parse(String(values?.[2])),
            table_checksums: JSON.parse(String(values?.[3])),
          };
          return { rows: [] };
        }
        if (/insert\s+into\s+"(?:rockroll_auth|public)"\./i.test(text)) {
          dataPresent = true;
          return { rows: [] };
        }

        const selectedTable = extractTable(text);
        if (selectedTable && /count\(\*\)/i.test(text)) {
          if (!dataPresent) {
            return { rows: [{ count: '0' }] as Row[] };
          }
          if (selectedTable.schema === 'rockroll_auth' && selectedTable.table === 'users') {
            return { rows: [{ count: String(targetUsers(snapshot).length) }] as Row[] };
          }
          if (selectedTable.schema === 'public' && selectedTable.table in snapshot.tables) {
            return {
              rows: [{ count: String(snapshot.tables[selectedTable.table as keyof ImportTableRows].length) }] as Row[],
            };
          }
        }
        if (selectedTable?.schema === 'rockroll_auth' && selectedTable.table === 'users') {
          return {
            rows: (dataPresent && !options.verificationMismatch ? targetUsers(snapshot) : []) as Row[],
          };
        }
        if (selectedTable?.schema === 'public' && selectedTable.table in snapshot.tables) {
          return {
            rows: (dataPresent && !options.verificationMismatch
              ? snapshot.tables[selectedTable.table as keyof ImportTableRows]
              : []) as Row[],
          };
        }

        return { rows: [] };
      },
    },
  };
}

const config = loadDataImportConfig({
  ROCKROLL_SOURCE_DATABASE_URL: 'postgresql://source@source.example/rockroll_migration',
  ROCKROLL_SOURCE_DATABASE_NAME: 'rockroll_migration',
  ROCKROLL_SOURCE_EXPECTED_COUNTS: expectedSourceCountsJson,
  ROCKROLL_MIGRATION_DATABASE_URL: 'postgresql://target@target.example/rockroll_app',
  ROCKROLL_MIGRATION_DATABASE_NAME: 'rockroll_app',
});

describe('self-hosted data import', () => {
  it('requires explicit isolated source and target database settings', () => {
    expect(() => loadDataImportConfig({})).toThrow('ROCKROLL_SOURCE_DATABASE_URL is required');
    expect(() => loadDataImportConfig({
      ROCKROLL_SOURCE_DATABASE_URL: 'postgresql://source@db.example/rockroll_migration',
      ROCKROLL_SOURCE_DATABASE_NAME: 'rockroll_migration',
      ROCKROLL_SOURCE_EXPECTED_COUNTS: expectedSourceCountsJson,
      ROCKROLL_MIGRATION_DATABASE_URL: 'postgresql://target@DB.EXAMPLE:5432/rockroll_migration',
      ROCKROLL_MIGRATION_DATABASE_NAME: 'rockroll_migration',
    })).toThrow('Source and target databases must be different');
    expect(() => loadDataImportConfig({
      ROCKROLL_SOURCE_DATABASE_URL: 'postgresql://source@source.example/wrong',
      ROCKROLL_SOURCE_DATABASE_NAME: 'rockroll_migration',
      ROCKROLL_SOURCE_EXPECTED_COUNTS: expectedSourceCountsJson,
      ROCKROLL_MIGRATION_DATABASE_URL: 'postgresql://target@target.example/rockroll_app',
      ROCKROLL_MIGRATION_DATABASE_NAME: 'rockroll_app',
    })).toThrow('ROCKROLL_SOURCE_DATABASE_NAME must match its connection URL');
    expect(() => loadDataImportConfig({
      ROCKROLL_SOURCE_DATABASE_URL: 'postgresql://source@localhost/shared_database',
      ROCKROLL_SOURCE_DATABASE_NAME: 'shared_database',
      ROCKROLL_SOURCE_EXPECTED_COUNTS: expectedSourceCountsJson,
      ROCKROLL_MIGRATION_DATABASE_URL: 'postgresql://target@127.0.0.1/shared_database',
      ROCKROLL_MIGRATION_DATABASE_NAME: 'shared_database',
    })).toThrow('Source and target databases must be different');
    expect(() => loadDataImportConfig({
      ROCKROLL_SOURCE_DATABASE_URL: 'postgresql://source@source.example/source_snapshot',
      ROCKROLL_SOURCE_DATABASE_NAME: 'source_snapshot',
      ROCKROLL_SOURCE_EXPECTED_COUNTS: expectedSourceCountsJson,
      ROCKROLL_MIGRATION_DATABASE_URL: 'postgresql://target@target.example/rockroll_migration',
      ROCKROLL_MIGRATION_DATABASE_NAME: 'rockroll_migration',
    })).toThrow('Data import target database is forbidden');
  });

  it('keeps identity reads on an explicit allowlist', () => {
    expect(SOURCE_IDENTITY_QUERY).toMatch(/select[\s\S]+\bid\b/i);
    expect(SOURCE_IDENTITY_QUERY).toMatch(/email_confirmed_at/i);
    expect(SOURCE_IDENTITY_QUERY).toMatch(/is_anonymous/i);
    expect(SOURCE_IDENTITY_QUERY).toMatch(/\brole\b/i);
    expect(SOURCE_IDENTITY_QUERY).toMatch(/from\s+rockroll_export\.identities/i);
    expect(SOURCE_IDENTITY_QUERY).not.toMatch(/auth\.users|public\.profiles/i);
    expect(SOURCE_IDENTITY_QUERY).not.toMatch(/encrypted_password|token|metadata|phone/i);
  });

  it('defines a read-only, column-allowlisted RLS export boundary', () => {
    expect(sourceExportSql.match(/create or replace view rockroll_export\./gi)).toHaveLength(18);
    expect(sourceExportSql.match(/security_invoker\s*=\s*false/gi)).toHaveLength(18);
    expect(sourceExportSql).toMatch(/revoke all on schema rockroll_export from public/i);
    expect(sourceExportSql).toMatch(/revoke all on all tables in schema rockroll_export from public/i);
    expect(sourceExportSql).not.toMatch(/select\s+\*/i);
    expect(sourceExportSql).not.toMatch(/\b(insert|update|delete|truncate)\b/i);
  });

  it('keeps timestamp precision and JSON numbers as PostgreSQL text during transfer', () => {
    const timestampValue = '2026-08-25 09:10:11.123456+00';
    const jsonValue = '{"large":9007199254740993123456789}';

    expect(LOSSLESS_IMPORT_TYPES.getTypeParser(1184, 'text')(timestampValue))
      .toBe(timestampValue);
    expect(LOSSLESS_IMPORT_TYPES.getTypeParser(3802, 'text')(jsonValue))
      .toBe(jsonValue);
  });

  it('validates polymorphic targets, owner chains and natural keys in memory', () => {
    const anonymousIdentity = createSnapshot();
    anonymousIdentity.identities[0].is_anonymous = true;
    expect(() => validateImportSnapshot(anonymousIdentity)).toThrow(/anonymous account/i);

    const missingTarget = createSnapshot();
    missingTarget.tables.media_assets = [{ id: '00000000-0000-4000-8000-000000000010', user_id: userId }];
    missingTarget.tables.media_links = [{
      id: '00000000-0000-4000-8000-000000000011',
      user_id: userId,
      media_asset_id: '00000000-0000-4000-8000-000000000010',
      entity_type: 'song',
      entity_id: '00000000-0000-4000-8000-000000000099',
    }];
    expect(() => validateImportSnapshot(missingTarget)).toThrow(/media_links/i);

    const ownerMismatch = createSnapshot();
    ownerMismatch.identities.push({
      id: otherUserId,
      email: 'other@example.test',
      email_confirmed_at: timestamp,
      created_at: timestamp,
      updated_at: timestamp,
      is_anonymous: false,
      role: 'user',
    });
    ownerMismatch.tables.profiles.push({
      id: otherUserId,
      display_name: 'Other user',
      created_at: timestamp,
      updated_at: timestamp,
      role: 'user',
    });
    ownerMismatch.tables.songs = [{ id: '00000000-0000-4000-8000-000000000020', user_id: userId, album_id: null }];
    ownerMismatch.tables.practice_sessions = [{
      id: '00000000-0000-4000-8000-000000000021',
      user_id: otherUserId,
      song_id: '00000000-0000-4000-8000-000000000020',
    }];
    expect(() => validateImportSnapshot(ownerMismatch)).toThrow(/practice_sessions/i);

    const duplicateNaturalKey = createSnapshot();
    duplicateNaturalKey.tables.genres = [
      { id: '00000000-0000-4000-8000-000000000030', user_id: userId, name: 'Rock', parent_id: null },
      { id: '00000000-0000-4000-8000-000000000031', user_id: userId, name: 'Rock', parent_id: null },
    ];
    expect(() => validateImportSnapshot(duplicateNaturalKey)).toThrow(/genres/i);

    const validPolymorphicTargets = createSnapshot();
    validPolymorphicTargets.tables.artists = [{
      id: '00000000-0000-4000-8000-000000000040',
      user_id: userId,
    }];
    validPolymorphicTargets.tables.archive_collections = [{
      id: '00000000-0000-4000-8000-000000000041',
      user_id: userId,
    }];
    validPolymorphicTargets.tables.archive_items = [{
      id: '00000000-0000-4000-8000-000000000042',
      user_id: userId,
      collection_id: '00000000-0000-4000-8000-000000000041',
      entity_type: 'artist',
      entity_id: '00000000-0000-4000-8000-000000000040',
    }];
    validPolymorphicTargets.tables.external_sources = [{
      id: '00000000-0000-4000-8000-000000000043',
      user_id: userId,
      entity_type: 'artist',
      entity_id: '00000000-0000-4000-8000-000000000040',
      source_name: 'musicbrainz',
      source_id: 'source-1',
    }];
    expect(() => validateImportSnapshot(validPolymorphicTargets)).not.toThrow();
  });

  it('imports in locked transactions, records a checksum ledger and safely skips the same snapshot', async () => {
    const snapshot = createSnapshot();
    const source = createSourceConnection(snapshot);
    const target = createTargetConnection(snapshot);

    const applied = await runDataImport(source.connection, target.connection, config);
    expect(applied.status).toBe('applied');
    expect(applied.sourceChecksum).toMatch(/^[a-f0-9]{64}$/);
    expect(source.queries[0].text).toMatch(/begin isolation level repeatable read read only/i);
    expect(target.queries[0].text).toBe('begin');
    expect(target.queries.some((query) => /pg_advisory_xact_lock/i.test(query.text))).toBe(true);
    expect(target.queries.some((query) => /on conflict do nothing/i.test(query.text))).toBe(true);
    expect(target.getLedger()?.source_checksum).toBe(applied.sourceChecksum);
    expect(source.queries.at(-1)?.text).toBe('rollback');
    expect(target.queries.at(-1)?.text).toBe('commit');

    const skipped = await runDataImport(source.connection, target.connection, config);
    expect(skipped).toEqual<DataImportResult>({ ...applied, status: 'skipped' });
    expect(target.queries.at(-1)?.text).toBe('rollback');
  });

  it('rejects writable source roles and runtime or shared target roles', async () => {
    const snapshot = createSnapshot();
    const writableSource = createSourceConnection(snapshot, { hasWritePrivileges: true });
    const target = createTargetConnection(snapshot);
    await expect(runDataImport(writableSource.connection, target.connection, config))
      .rejects.toThrow('Source database role must be read-only');

    const source = createSourceConnection(snapshot, { roleName: 'shared_role' });
    const sharedTarget = createTargetConnection(snapshot, { roleName: 'shared_role' });
    await expect(runDataImport(source.connection, sharedTarget.connection, config))
      .rejects.toThrow('Target database role must be isolated from source and runtime roles');

    const runtimeTarget = createTargetConnection(snapshot, { roleName: 'rockroll_runtime' });
    await expect(runDataImport(source.connection, runtimeTarget.connection, config))
      .rejects.toThrow('Target database role must be isolated from source and runtime roles');
  });

  it('rejects database identity mismatches before reading source data', async () => {
    const snapshot = createSnapshot();
    const source = createSourceConnection(snapshot, { databaseName: 'unexpected_source' });
    const target = createTargetConnection(snapshot);

    await expect(runDataImport(source.connection, target.connection, config))
      .rejects.toThrow('Connected source database does not match the configured name');
    expect(source.queries.some((query) => /from\s+rockroll_export\.identities/i.test(query.text))).toBe(false);
    expect(source.queries.at(-1)?.text).toBe('rollback');
    expect(target.queries.at(-1)?.text).toBe('rollback');
  });

  it('refuses an untracked non-empty target and rolls back verification mismatches', async () => {
    const snapshot = createSnapshot();
    const source = createSourceConnection(snapshot);
    const nonEmptyTarget = createTargetConnection(snapshot, { initialNonEmpty: true });
    await expect(runDataImport(source.connection, nonEmptyTarget.connection, config))
      .rejects.toThrow('Target database contains untracked import data');

    const mismatchedTarget = createTargetConnection(snapshot, { verificationMismatch: true });
    await expect(runDataImport(source.connection, mismatchedTarget.connection, config))
      .rejects.toThrow('Target verification failed');
    expect(mismatchedTarget.queries.at(-1)?.text).toBe('rollback');
  });

  it('refuses a source snapshot that differs from the audited count manifest', async () => {
    const snapshot = createSnapshot();
    const source = createSourceConnection(snapshot);
    const target = createTargetConnection(snapshot);

    await expect(runDataImport(source.connection, target.connection, {
      ...config,
      expectedSourceCounts: {
        ...config.expectedSourceCounts,
        'public.artists': 1,
      },
    })).rejects.toThrow('Source snapshot counts do not match the audited manifest');

    expect(target.queries.some((query) => /insert\s+into/i.test(query.text))).toBe(false);
    expect(target.queries.at(-1)?.text).toBe('rollback');
  });
});
