import { Client } from 'pg';
import { DATABASE_MIGRATIONS } from './migrations/index.js';
import { loadMigrationConfig, MigrationError, runMigrations } from './migrations/runner.js';

async function main(): Promise<void> {
  let client: Client | undefined;

  try {
    const config = loadMigrationConfig();
    client = new Client({
      connectionString: config.databaseUrl,
      application_name: 'rockroll-database-migration',
      connectionTimeoutMillis: 5_000,
    });
    await client.connect();
    const result = await runMigrations(client, DATABASE_MIGRATIONS, {
      expectedDatabaseName: config.expectedDatabaseName,
    });
    process.stdout.write(
      `Database migrations complete: ${result.applied.length} applied, ${result.skipped.length} skipped.\n`,
    );
  } catch (error) {
    const message = error instanceof MigrationError ? error.message : 'Database migration failed';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => undefined);
  }
}

await main();
