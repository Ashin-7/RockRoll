import { buildServer } from './app.js';
import { loadServerConfig } from './config.js';
import { createPostgresDatabase } from './database.js';

const config = loadServerConfig();
const database = config.databaseUrl
  ? createPostgresDatabase(config.databaseUrl)
  : undefined;
const app = buildServer({ logger: true }, { database });

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
