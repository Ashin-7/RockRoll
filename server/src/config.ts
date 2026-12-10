export interface ServerConfig {
  host: string;
  port: number;
  databaseUrl: string | undefined;
}

function parsePort(value: string | undefined): number {
  const port = Number(value ?? '8787');

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('ROCKROLL_API_PORT must be an integer between 1 and 65535');
  }

  return port;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    host: env.ROCKROLL_API_HOST?.trim() || '127.0.0.1',
    port: parsePort(env.ROCKROLL_API_PORT),
    databaseUrl: env.ROCKROLL_DATABASE_URL?.trim() || undefined,
  };
}
