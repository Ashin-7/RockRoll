import { createHash } from 'node:crypto';

export interface DatabaseMigration {
  id: string;
  checksum: string;
  sql: string;
}

export interface MigrationConnection {
  query<Row>(text: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}

export interface MigrationConfig {
  databaseUrl: string;
  expectedDatabaseName: string;
}

export interface MigrationRunOptions {
  expectedDatabaseName: string;
}

interface MigrationTargetRow {
  database_name: string;
  role_name: string;
  is_superuser: boolean;
  bypass_rls: boolean;
}

const LEDGER_SQL = `
create schema if not exists rockroll_meta;
revoke all on schema rockroll_meta from public;

create table if not exists rockroll_meta.schema_migrations (
  id text primary key,
  checksum text not null,
  applied_at timestamptz not null default now()
);

revoke all on rockroll_meta.schema_migrations from public;
`;

const MIGRATION_TARGET_PREFLIGHT_SQL = `
select
  current_database()::text as database_name,
  current_user::text as role_name,
  role.rolsuper as is_superuser,
  role.rolbypassrls as bypass_rls
from pg_roles as role
where role.rolname = current_user
limit 1
`;

export class MigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MigrationError';
  }
}

export function defineMigration(id: string, sql: string): DatabaseMigration {
  return {
    id,
    sql,
    checksum: createHash('sha256').update(sql, 'utf8').digest('hex'),
  };
}

export function validateMigrationRegistry(migrations: readonly DatabaseMigration[]): void {
  const seenIds = new Set<string>();
  let previousId: string | undefined;

  for (const migration of migrations) {
    const migrationId = migration.id.trim();
    if (!migrationId) {
      throw new MigrationError('Migration id must not be empty');
    }
    if (seenIds.has(migrationId)) {
      throw new MigrationError('Migration ids must be unique');
    }
    if (previousId !== undefined && migrationId <= previousId) {
      throw new MigrationError('Migration ids must be strictly increasing');
    }

    seenIds.add(migrationId);
    previousId = migrationId;
  }
}

export function loadMigrationConfig(env: NodeJS.ProcessEnv = process.env): MigrationConfig {
  const databaseUrl = env.ROCKROLL_MIGRATION_DATABASE_URL?.trim();
  const expectedDatabaseName = env.ROCKROLL_MIGRATION_DATABASE_NAME?.trim();

  if (!databaseUrl) {
    throw new MigrationError('ROCKROLL_MIGRATION_DATABASE_URL is required');
  }
  if (!expectedDatabaseName) {
    throw new MigrationError('ROCKROLL_MIGRATION_DATABASE_NAME is required');
  }
  if (databaseUrl === env.ROCKROLL_DATABASE_URL?.trim()) {
    throw new MigrationError('Migration and runtime database connections must be different');
  }
  if (expectedDatabaseName === 'rockroll_migration') {
    throw new MigrationError('Migration target database is forbidden');
  }

  return { databaseUrl, expectedDatabaseName };
}

async function validateMigrationTarget(
  connection: MigrationConnection,
  expectedDatabaseName: string,
): Promise<void> {
  let result: { rows: MigrationTargetRow[] };
  try {
    result = await connection.query<MigrationTargetRow>(MIGRATION_TARGET_PREFLIGHT_SQL);
  } catch {
    throw new MigrationError('Migration target validation failed');
  }

  const target = result.rows[0];
  if (
    !target
    || target.database_name !== expectedDatabaseName
    || target.database_name === 'rockroll_migration'
  ) {
    throw new MigrationError('Migration target database validation failed');
  }
  if (
    target.role_name === 'rockroll_runtime'
    || target.is_superuser !== false
    || target.bypass_rls !== false
  ) {
    throw new MigrationError('Migration role validation failed');
  }
}

export async function runMigrations(
  connection: MigrationConnection,
  migrations: readonly DatabaseMigration[],
  options: MigrationRunOptions,
): Promise<{ applied: string[]; skipped: string[] }> {
  validateMigrationRegistry(migrations);
  const expectedDatabaseName = options.expectedDatabaseName.trim();
  if (!expectedDatabaseName || expectedDatabaseName === 'rockroll_migration') {
    throw new MigrationError('Migration target database validation failed');
  }
  await validateMigrationTarget(connection, expectedDatabaseName);

  const applied: string[] = [];
  const skipped: string[] = [];

  await connection.query('begin');
  try {
    await connection.query("select pg_advisory_xact_lock(hashtext('rockroll-database-migrations'))");
    await connection.query(LEDGER_SQL);

    const result = await connection.query<{ id: string; checksum: string }>(`
      select id, checksum
      from rockroll_meta.schema_migrations
      order by id
    `);
    const recordedChecksums = new Map(
      result.rows.map((row) => [row.id, row.checksum]),
    );

    for (const migration of migrations) {
      const recordedChecksum = recordedChecksums.get(migration.id);
      if (recordedChecksum) {
        if (recordedChecksum !== migration.checksum) {
          throw new MigrationError(`Migration checksum mismatch: ${migration.id}`);
        }
        skipped.push(migration.id);
        continue;
      }

      await connection.query(migration.sql);
      await connection.query(
        `insert into rockroll_meta.schema_migrations (id, checksum)
         values ($1, $2)`,
        [migration.id, migration.checksum],
      );
      applied.push(migration.id);
    }

    await connection.query('commit');
    return { applied, skipped };
  } catch (error) {
    await connection.query('rollback');
    throw error;
  }
}
