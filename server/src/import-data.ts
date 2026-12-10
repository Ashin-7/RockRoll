import { Client } from 'pg';
import {
  DataImportError,
  LOSSLESS_IMPORT_TYPES,
  loadDataImportConfig,
  runDataImport,
} from './data-import/runner.js';

async function main(): Promise<void> {
  let sourceClient: Client | undefined;
  let targetClient: Client | undefined;

  try {
    const config = loadDataImportConfig();
    sourceClient = new Client({
      connectionString: config.sourceDatabaseUrl,
      application_name: 'rockroll-data-import-source',
      connectionTimeoutMillis: 5_000,
      types: LOSSLESS_IMPORT_TYPES,
    });
    targetClient = new Client({
      connectionString: config.targetDatabaseUrl,
      application_name: 'rockroll-data-import-target',
      connectionTimeoutMillis: 5_000,
      types: LOSSLESS_IMPORT_TYPES,
    });

    await sourceClient.connect();
    await targetClient.connect();
    const result = await runDataImport(sourceClient, targetClient, config);
    const rowCount = Object.values(result.tableCounts).reduce((sum, count) => sum + count, 0);
    process.stdout.write(
      `Data import ${result.status}: transform=${result.transformVersion}, checksum=${result.sourceChecksum}, tables=${Object.keys(result.tableCounts).length}, rows=${rowCount}.\n`,
    );
  } catch (error) {
    process.stderr.write(`${error instanceof DataImportError ? error.message : 'Data import failed'}\n`);
    process.exitCode = 1;
  } finally {
    await Promise.all([
      sourceClient?.end().catch(() => undefined),
      targetClient?.end().catch(() => undefined),
    ]);
  }
}

await main();
