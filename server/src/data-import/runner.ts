import { createHash } from 'node:crypto';
import { types, type CustomTypesConfig } from 'pg';
import {
  BUSINESS_TABLES,
  SOURCE_IDENTITY_QUERY,
  TARGET_USERS_TABLE,
  orderRowsForInsert,
  type ImportRow,
  type ImportSnapshot,
  type ImportTableDefinition,
  type ImportTableRows,
  type SourceIdentityRow,
  validateImportSnapshot,
} from './tables.js';

export const DATA_IMPORT_TRANSFORM_VERSION = '202608250001_supabase_snapshot_v1';

export interface DataImportConfig {
  sourceDatabaseUrl: string;
  sourceDatabaseName: string;
  expectedSourceCounts: Record<string, number>;
  targetDatabaseUrl: string;
  targetDatabaseName: string;
}

export interface DataImportConnection {
  query<Row>(text: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}

export interface DataImportResult {
  status: 'applied' | 'skipped';
  transformVersion: string;
  sourceChecksum: string;
  tableCounts: Record<string, number>;
  tableChecksums: Record<string, string>;
}

interface ConnectionIdentityRow {
  database_name: string;
  role_name: string;
  is_superuser: boolean;
  bypass_rls: boolean;
  has_write_privileges: boolean;
}

interface DataImportLedgerRow {
  transform_version: string;
  source_checksum: string;
  table_counts: unknown;
  table_checksums: unknown;
}

interface PreparedSnapshot {
  snapshot: ImportSnapshot;
  targetUsers: ImportRow[];
  sourceChecksum: string;
  sourceCounts: Record<string, number>;
  tableCounts: Record<string, number>;
  tableChecksums: Record<string, string>;
}

interface NormalizedDatabaseEndpoint {
  host: string;
  port: string;
  database: string;
}

export class DataImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataImportError';
  }
}

const LOSSLESS_TEXT_TYPE_OIDS = new Set([
  20, // int8
  114, // json
  1082, // date
  1114, // timestamp
  1184, // timestamptz
  1700, // numeric
  3802, // jsonb
]);

export const LOSSLESS_IMPORT_TYPES: CustomTypesConfig = {
  getTypeParser(oid, format) {
    if (format !== 'binary' && LOSSLESS_TEXT_TYPE_OIDS.has(oid)) {
      return (value: string) => value;
    }
    return types.getTypeParser(oid, format);
  },
};

const SOURCE_EXPORT_SCHEMA = 'rockroll_export';
const SOURCE_COUNT_KEYS = [
  'auth.users',
  ...BUSINESS_TABLES.map((definition) => `public.${definition.name}`),
] as const;

const CONNECTION_IDENTITY_QUERY = `
select
  current_database() as database_name,
  current_user as role_name,
  roles.rolsuper as is_superuser,
  roles.rolbypassrls as bypass_rls,
  (
    has_database_privilege(current_user, current_database(), 'CREATE')
    or exists (
      select 1
      from pg_namespace as namespaces
      where namespaces.nspname not in ('information_schema', 'pg_catalog')
        and namespaces.nspname not like 'pg_toast%'
        and namespaces.nspname not like 'pg_temp_%'
        and has_schema_privilege(current_user, namespaces.oid, 'CREATE')
    )
    or exists (
      select 1
      from pg_class as relations
      inner join pg_namespace as namespaces on namespaces.oid = relations.relnamespace
      where namespaces.nspname not in ('information_schema', 'pg_catalog')
        and namespaces.nspname not like 'pg_toast%'
        and namespaces.nspname not like 'pg_temp_%'
        and relations.relkind in ('r', 'p', 'v', 'm')
        and (
          pg_has_role(current_user, relations.relowner, 'USAGE')
          or has_table_privilege(current_user, relations.oid, 'INSERT')
          or has_table_privilege(current_user, relations.oid, 'UPDATE')
          or has_table_privilege(current_user, relations.oid, 'DELETE')
          or has_table_privilege(current_user, relations.oid, 'TRUNCATE')
          or has_table_privilege(current_user, relations.oid, 'REFERENCES')
          or has_table_privilege(current_user, relations.oid, 'TRIGGER')
        )
    )
    or exists (
      select 1
      from pg_class as sequences
      inner join pg_namespace as namespaces on namespaces.oid = sequences.relnamespace
      where namespaces.nspname not in ('information_schema', 'pg_catalog')
        and namespaces.nspname not like 'pg_toast%'
        and namespaces.nspname not like 'pg_temp_%'
        and sequences.relkind = 'S'
        and (
          pg_has_role(current_user, sequences.relowner, 'USAGE')
          or has_sequence_privilege(current_user, sequences.oid, 'USAGE')
          or has_sequence_privilege(current_user, sequences.oid, 'UPDATE')
        )
    )
  ) as has_write_privileges
from pg_roles as roles
where roles.rolname = current_user
`;

function requiredEnv(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new DataImportError(`${name} is required`);
  }
  return value;
}

function normalizeDatabaseEndpoint(connectionUrl: string, variableName: string): NormalizedDatabaseEndpoint {
  let parsed: URL;
  try {
    parsed = new URL(connectionUrl);
  } catch {
    throw new DataImportError(`${variableName} must be a valid PostgreSQL URL`);
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new DataImportError(`${variableName} must be a PostgreSQL URL`);
  }

  let database: string;
  try {
    database = decodeURIComponent(parsed.pathname.replace(/^\/+|\/+$/g, ''));
  } catch {
    throw new DataImportError(`${variableName} must contain a valid database name`);
  }
  if (!parsed.hostname || !database || database.includes('/')) {
    throw new DataImportError(`${variableName} must contain a host and database name`);
  }

  return {
    host: parsed.hostname.toLocaleLowerCase('en-US').replace(/\.$/, ''),
    port: parsed.port || '5432',
    database,
  };
}

function sameEndpoint(left: NormalizedDatabaseEndpoint, right: NormalizedDatabaseEndpoint): boolean {
  return left.host === right.host && left.port === right.port && left.database === right.database;
}

function parseExpectedSourceCounts(serialized: string): Record<string, number> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new DataImportError('ROCKROLL_SOURCE_EXPECTED_COUNTS must be valid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new DataImportError('ROCKROLL_SOURCE_EXPECTED_COUNTS must be a JSON object');
  }

  const counts = parsed as Record<string, unknown>;
  const expectedKeys = new Set<string>(SOURCE_COUNT_KEYS);
  if (Object.keys(counts).length !== expectedKeys.size
    || Object.keys(counts).some((key) => !expectedKeys.has(key))) {
    throw new DataImportError('ROCKROLL_SOURCE_EXPECTED_COUNTS must contain the complete table manifest');
  }

  return Object.fromEntries(SOURCE_COUNT_KEYS.map((key) => {
    const count = counts[key];
    if (!Number.isSafeInteger(count) || Number(count) < 0) {
      throw new DataImportError('ROCKROLL_SOURCE_EXPECTED_COUNTS contains an invalid count');
    }
    return [key, Number(count)];
  }));
}

export function loadDataImportConfig(env: NodeJS.ProcessEnv = process.env): DataImportConfig {
  const sourceDatabaseUrl = requiredEnv(env, 'ROCKROLL_SOURCE_DATABASE_URL');
  const sourceDatabaseName = requiredEnv(env, 'ROCKROLL_SOURCE_DATABASE_NAME');
  const expectedSourceCounts = parseExpectedSourceCounts(
    requiredEnv(env, 'ROCKROLL_SOURCE_EXPECTED_COUNTS'),
  );
  const targetDatabaseUrl = requiredEnv(env, 'ROCKROLL_MIGRATION_DATABASE_URL');
  const targetDatabaseName = requiredEnv(env, 'ROCKROLL_MIGRATION_DATABASE_NAME');
  const sourceEndpoint = normalizeDatabaseEndpoint(sourceDatabaseUrl, 'ROCKROLL_SOURCE_DATABASE_URL');
  const targetEndpoint = normalizeDatabaseEndpoint(targetDatabaseUrl, 'ROCKROLL_MIGRATION_DATABASE_URL');

  if (sourceEndpoint.database !== sourceDatabaseName) {
    throw new DataImportError('ROCKROLL_SOURCE_DATABASE_NAME must match its connection URL');
  }
  if (targetEndpoint.database !== targetDatabaseName) {
    throw new DataImportError('ROCKROLL_MIGRATION_DATABASE_NAME must match its connection URL');
  }
  if (sourceDatabaseName === targetDatabaseName || sameEndpoint(sourceEndpoint, targetEndpoint)) {
    throw new DataImportError('Source and target databases must be different');
  }
  if (targetDatabaseName === 'rockroll_migration') {
    throw new DataImportError('Data import target database is forbidden');
  }

  return {
    sourceDatabaseUrl,
    sourceDatabaseName,
    expectedSourceCounts,
    targetDatabaseUrl,
    targetDatabaseName,
  };
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function qualifiedTable(schema: string, table: string): string {
  return `${quoteIdentifier(schema)}.${quoteIdentifier(table)}`;
}

function selectRowsSql(
  definition: Pick<ImportTableDefinition, 'schema' | 'name' | 'columns' | 'keyColumns'>,
): string {
  const columns = definition.columns.map(quoteIdentifier).join(', ');
  const order = definition.keyColumns.map(quoteIdentifier).join(', ');
  return `select ${columns} from ${qualifiedTable(definition.schema, definition.name)} order by ${order}`;
}

function stableValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString('hex');
  if (Array.isArray(value)) return value.map(stableValue);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => compareText(left, right))
        .map(([key, entry]) => [key, stableValue(entry)]),
    );
  }
  return String(value);
}

function canonicalRow(row: ImportRow, columns: readonly string[]): string {
  return JSON.stringify(Object.fromEntries(columns.map((column) => [column, stableValue(row[column])])));
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function rowsChecksum(rows: readonly ImportRow[], columns: readonly string[], keyColumns: readonly string[]): string {
  const orderedRows = [...rows].sort((left, right) => {
    const leftKey = canonicalRow(left, keyColumns);
    const rightKey = canonicalRow(right, keyColumns);
    return compareText(leftKey, rightKey);
  });
  const hash = createHash('sha256');
  for (const row of orderedRows) {
    hash.update(canonicalRow(row, columns), 'utf8');
    hash.update('\n', 'utf8');
  }
  return hash.digest('hex');
}

function snapshotChecksum(parts: Array<{ table: string; count: number; checksum: string }>): string {
  return createHash('sha256')
    .update(JSON.stringify({ transformVersion: DATA_IMPORT_TRANSFORM_VERSION, parts }), 'utf8')
    .digest('hex');
}

function targetIdentityRows(identities: readonly SourceIdentityRow[]): ImportRow[] {
  return identities.map((identity) => ({
    id: identity.id,
    email: identity.email,
    email_verified_at: identity.email_confirmed_at,
    role: identity.role ?? 'user',
    created_at: identity.created_at,
    updated_at: identity.updated_at,
  }));
}

function prepareSnapshot(snapshot: ImportSnapshot): PreparedSnapshot {
  try {
    validateImportSnapshot(snapshot);
  } catch (error) {
    throw new DataImportError(error instanceof Error ? error.message : 'Data import validation failed');
  }

  const targetUsers = targetIdentityRows(snapshot.identities);
  const sourceCounts: Record<string, number> = {
    'auth.users': snapshot.identities.length,
  };
  const tableCounts: Record<string, number> = {};
  const tableChecksums: Record<string, string> = {};
  const sourceParts: Array<{ table: string; count: number; checksum: string }> = [];
  const rawIdentityColumns = [
    'id', 'email', 'email_confirmed_at', 'created_at', 'updated_at', 'is_anonymous', 'role',
  ];

  sourceParts.push({
    table: 'auth.users',
    count: snapshot.identities.length,
    checksum: rowsChecksum(snapshot.identities, rawIdentityColumns, ['id']),
  });
  const targetUsersKey = `${TARGET_USERS_TABLE.schema}.${TARGET_USERS_TABLE.name}`;
  tableCounts[targetUsersKey] = targetUsers.length;
  tableChecksums[targetUsersKey] = rowsChecksum(
    targetUsers,
    TARGET_USERS_TABLE.columns,
    TARGET_USERS_TABLE.keyColumns,
  );

  for (const definition of BUSINESS_TABLES) {
    const rows = snapshot.tables[definition.name];
    const tableKey = `${definition.schema}.${definition.name}`;
    const checksum = rowsChecksum(rows, definition.columns, definition.keyColumns);
    sourceParts.push({ table: tableKey, count: rows.length, checksum });
    sourceCounts[tableKey] = rows.length;
    tableCounts[tableKey] = rows.length;
    tableChecksums[tableKey] = checksum;
  }

  return {
    snapshot,
    targetUsers,
    sourceChecksum: snapshotChecksum(sourceParts),
    sourceCounts,
    tableCounts,
    tableChecksums,
  };
}

async function readConnectionIdentity(connection: DataImportConnection): Promise<ConnectionIdentityRow> {
  const result = await connection.query<ConnectionIdentityRow>(CONNECTION_IDENTITY_QUERY);
  const identity = result.rows[0];
  if (!identity) {
    throw new DataImportError('Unable to verify database connection identity');
  }
  return identity;
}

function verifyConnectionIdentities(
  source: ConnectionIdentityRow,
  target: ConnectionIdentityRow,
  config: DataImportConfig,
) {
  if (source.database_name !== config.sourceDatabaseName) {
    throw new DataImportError('Connected source database does not match the configured name');
  }
  if (target.database_name !== config.targetDatabaseName) {
    throw new DataImportError('Connected target database does not match the configured name');
  }
  if (source.is_superuser || source.bypass_rls || target.is_superuser || target.bypass_rls) {
    throw new DataImportError('Data import roles must not be superuser or BYPASSRLS');
  }
  if (source.has_write_privileges) {
    throw new DataImportError('Source database role must be read-only');
  }
  if (!target.has_write_privileges) {
    throw new DataImportError('Target database role must have isolated migration write privileges');
  }
  if (target.role_name === source.role_name || target.role_name.toLocaleLowerCase('en-US') === 'rockroll_runtime') {
    throw new DataImportError('Target database role must be isolated from source and runtime roles');
  }
}

async function readSourceSnapshot(source: DataImportConnection): Promise<ImportSnapshot> {
  const identitiesResult = await source.query<SourceIdentityRow>(SOURCE_IDENTITY_QUERY);
  const entries: Array<[string, ImportRow[]]> = [];
  for (const definition of BUSINESS_TABLES) {
    const result = await source.query<ImportRow>(selectRowsSql({
      ...definition,
      schema: SOURCE_EXPORT_SCHEMA,
    }));
    entries.push([definition.name, result.rows]);
  }
  return {
    identities: identitiesResult.rows,
    tables: Object.fromEntries(entries) as ImportTableRows,
  };
}

async function readLedger(target: DataImportConnection): Promise<DataImportLedgerRow | undefined> {
  const result = await target.query<DataImportLedgerRow>(`
    select transform_version, source_checksum, table_counts, table_checksums
    from rockroll_meta.data_imports
    where transform_version = $1
  `, [DATA_IMPORT_TRANSFORM_VERSION]);
  return result.rows[0];
}

function parseLedgerObject(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as unknown;
      return typeof parsed === 'object' && parsed && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : {};
    } catch {
      return {};
    }
  }
  return typeof value === 'object' && value && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function sameSummary(left: Record<string, unknown>, right: Record<string, number | string>): boolean {
  return JSON.stringify(stableValue(left)) === JSON.stringify(stableValue(right));
}

async function countTargetRows(
  target: DataImportConnection,
  schema: string,
  table: string,
): Promise<number> {
  const result = await target.query<{ count: string | number }>(
    `select count(*)::bigint as count from ${qualifiedTable(schema, table)}`,
  );
  const count = Number(result.rows[0]?.count ?? 0);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new DataImportError('Target database returned an invalid row count');
  }
  return count;
}

async function assertEmptyTarget(target: DataImportConnection): Promise<void> {
  if (await countTargetRows(target, TARGET_USERS_TABLE.schema, TARGET_USERS_TABLE.name) > 0) {
    throw new DataImportError('Target database contains untracked import data');
  }
  for (const definition of BUSINESS_TABLES) {
    if (await countTargetRows(target, definition.schema, definition.name) > 0) {
      throw new DataImportError('Target database contains untracked import data');
    }
  }
}

function buildInsertSql(schema: string, table: string, columns: readonly string[], rowCount: number): string {
  const columnSql = columns.map(quoteIdentifier).join(', ');
  const values: string[] = [];
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const offset = rowIndex * columns.length;
    values.push(`(${columns.map((_column, columnIndex) => `$${offset + columnIndex + 1}`).join(', ')})`);
  }
  return `insert into ${qualifiedTable(schema, table)} (${columnSql}) values ${values.join(', ')} on conflict do nothing`;
}

async function insertRows(
  target: DataImportConnection,
  schema: string,
  table: string,
  columns: readonly string[],
  rows: readonly ImportRow[],
): Promise<void> {
  const batchSize = 200;
  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const values = batch.flatMap((row) => columns.map((column) => row[column] ?? null));
    await target.query(buildInsertSql(schema, table, columns, batch.length), values);
  }
}

async function verifyTarget(target: DataImportConnection, prepared: PreparedSnapshot): Promise<void> {
  const actualCounts: Record<string, number> = {};
  const actualChecksums: Record<string, string> = {};
  const usersKey = `${TARGET_USERS_TABLE.schema}.${TARGET_USERS_TABLE.name}`;
  const usersResult = await target.query<ImportRow>(selectRowsSql(TARGET_USERS_TABLE));
  actualCounts[usersKey] = usersResult.rows.length;
  actualChecksums[usersKey] = rowsChecksum(
    usersResult.rows,
    TARGET_USERS_TABLE.columns,
    TARGET_USERS_TABLE.keyColumns,
  );

  for (const definition of BUSINESS_TABLES) {
    const result = await target.query<ImportRow>(selectRowsSql(definition));
    const key = `${definition.schema}.${definition.name}`;
    actualCounts[key] = result.rows.length;
    actualChecksums[key] = rowsChecksum(result.rows, definition.columns, definition.keyColumns);
  }

  if (!sameSummary(actualCounts, prepared.tableCounts)
    || !sameSummary(actualChecksums, prepared.tableChecksums)) {
    throw new DataImportError('Target verification failed');
  }
}

async function recordLedger(target: DataImportConnection, prepared: PreparedSnapshot): Promise<void> {
  await target.query(`
    insert into rockroll_meta.data_imports (
      transform_version,
      source_checksum,
      table_counts,
      table_checksums
    ) values ($1, $2, $3::jsonb, $4::jsonb)
  `, [
    DATA_IMPORT_TRANSFORM_VERSION,
    prepared.sourceChecksum,
    JSON.stringify(prepared.tableCounts),
    JSON.stringify(prepared.tableChecksums),
  ]);
}

function resultFor(status: DataImportResult['status'], prepared: PreparedSnapshot): DataImportResult {
  return {
    status,
    transformVersion: DATA_IMPORT_TRANSFORM_VERSION,
    sourceChecksum: prepared.sourceChecksum,
    tableCounts: prepared.tableCounts,
    tableChecksums: prepared.tableChecksums,
  };
}

async function safeRollback(connection: DataImportConnection): Promise<void> {
  await connection.query('rollback').catch(() => undefined);
}

export async function runDataImport(
  source: DataImportConnection,
  target: DataImportConnection,
  config: DataImportConfig,
): Promise<DataImportResult> {
  let sourceTransactionOpen = false;
  let targetTransactionOpen = false;

  try {
    await source.query('begin isolation level repeatable read read only');
    sourceTransactionOpen = true;
    await target.query('begin');
    targetTransactionOpen = true;
    await source.query("set local timezone to 'UTC'");
    await source.query("set local datestyle to 'ISO, YMD'");
    await target.query("set local timezone to 'UTC'");
    await target.query("set local datestyle to 'ISO, YMD'");
    await target.query("select pg_advisory_xact_lock(hashtext('rockroll-data-import'))");

    const sourceIdentity = await readConnectionIdentity(source);
    const targetIdentity = await readConnectionIdentity(target);
    verifyConnectionIdentities(sourceIdentity, targetIdentity, config);

    const prepared = prepareSnapshot(await readSourceSnapshot(source));
    if (!sameSummary(prepared.sourceCounts, config.expectedSourceCounts)) {
      throw new DataImportError('Source snapshot counts do not match the audited manifest');
    }
    await source.query('rollback');
    sourceTransactionOpen = false;

    const ledger = await readLedger(target);
    if (ledger) {
      if (ledger.source_checksum !== prepared.sourceChecksum) {
        throw new DataImportError('Data import snapshot checksum does not match the recorded transform');
      }
      if (!sameSummary(parseLedgerObject(ledger.table_counts), prepared.tableCounts)
        || !sameSummary(parseLedgerObject(ledger.table_checksums), prepared.tableChecksums)) {
        throw new DataImportError('Data import ledger verification failed');
      }
      await verifyTarget(target, prepared);
      await target.query('rollback');
      targetTransactionOpen = false;
      return resultFor('skipped', prepared);
    }

    await assertEmptyTarget(target);
    await target.query('set constraints all deferred');
    await insertRows(
      target,
      TARGET_USERS_TABLE.schema,
      TARGET_USERS_TABLE.name,
      TARGET_USERS_TABLE.columns,
      prepared.targetUsers,
    );
    for (const definition of BUSINESS_TABLES) {
      await insertRows(
        target,
        definition.schema,
        definition.name,
        definition.columns,
        orderRowsForInsert(definition, prepared.snapshot.tables[definition.name]),
      );
    }

    await verifyTarget(target, prepared);
    await recordLedger(target, prepared);
    await target.query('commit');
    targetTransactionOpen = false;
    return resultFor('applied', prepared);
  } catch (error) {
    if (sourceTransactionOpen) await safeRollback(source);
    if (targetTransactionOpen) await safeRollback(target);
    if (error instanceof DataImportError) throw error;
    throw new DataImportError(
      error instanceof Error && error.message.startsWith('Data import validation failed')
        ? error.message
        : 'Data import failed',
    );
  }
}
