import type { AnontravelerSyncScope } from './anontraveler-sync.js';

export type CookieSecureMode = 'auto' | 'always' | 'never';

export interface ServerConfig {
  host: string;
  port: number;
  databaseUrl: string | undefined;
  webDir: string | undefined;
  filesDir: string | undefined;
  audioDir: string | undefined;
  cookieSecure: CookieSecureMode;
  sessionTtlDays: number;
  anontravelerSyncIntervalHours: number;
  anontravelerSyncScope: AnontravelerSyncScope;
  anontravelerSyncDelayMs: number;
}

function parsePort(value: string | undefined): number {
  const port = Number(value ?? '8787');

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('ROCKROLL_API_PORT must be an integer between 1 and 65535');
  }

  return port;
}

function parseCookieSecureMode(value: string | undefined): CookieSecureMode {
  const normalized = value?.trim().toLowerCase();
  if (!normalized || normalized === 'auto') {
    return 'auto';
  }
  if (normalized === 'true' || normalized === '1' || normalized === 'always') {
    return 'always';
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'never') {
    return 'never';
  }

  throw new Error('ROCKROLL_COOKIE_SECURE must be auto, true, or false');
}

function parseSessionTtlDays(value: string | undefined): number {
  const normalized = value?.trim();
  if (!normalized) {
    return 30;
  }

  const days = Number(normalized);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    throw new Error('ROCKROLL_SESSION_TTL_DAYS must be an integer between 1 and 365');
  }

  return days;
}

function parseSyncIntervalHours(value: string | undefined): number {
  const normalized = value?.trim();
  if (!normalized) {
    return 0;
  }

  const hours = Number(normalized);
  if (!Number.isInteger(hours) || hours < 0 || hours > 8_760) {
    throw new Error('ROCKROLL_ANONTRAVELER_SYNC_INTERVAL_HOURS must be an integer between 0 and 8760');
  }

  return hours;
}

function parseSyncScope(value: string | undefined): AnontravelerSyncScope {
  const normalized = value?.trim().toLowerCase();
  if (!normalized || normalized === 'ranks') {
    return 'ranks';
  }
  if (normalized === 'ranks_and_versions') {
    return 'ranks_and_versions';
  }
  throw new Error('ROCKROLL_ANONTRAVELER_SYNC_SCOPE must be ranks or ranks_and_versions');
}

function parseSyncDelayMs(value: string | undefined): number {
  const normalized = value?.trim();
  if (!normalized) {
    return 300;
  }

  const delayMs = Number(normalized);
  if (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 10_000) {
    throw new Error('ROCKROLL_ANONTRAVELER_SYNC_DELAY_MS must be an integer between 0 and 10000');
  }

  return delayMs;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    host: env.ROCKROLL_API_HOST?.trim() || '127.0.0.1',
    port: parsePort(env.ROCKROLL_API_PORT),
    databaseUrl: env.ROCKROLL_DATABASE_URL?.trim() || undefined,
    webDir: env.ROCKROLL_WEB_DIR?.trim() || undefined,
    filesDir: env.ROCKROLL_FILES_DIR?.trim() || undefined,
    audioDir: env.ROCKROLL_AUDIO_DIR?.trim() || undefined,
    cookieSecure: parseCookieSecureMode(env.ROCKROLL_COOKIE_SECURE),
    sessionTtlDays: parseSessionTtlDays(env.ROCKROLL_SESSION_TTL_DAYS),
    anontravelerSyncIntervalHours: parseSyncIntervalHours(env.ROCKROLL_ANONTRAVELER_SYNC_INTERVAL_HOURS),
    anontravelerSyncScope: parseSyncScope(env.ROCKROLL_ANONTRAVELER_SYNC_SCOPE),
    anontravelerSyncDelayMs: parseSyncDelayMs(env.ROCKROLL_ANONTRAVELER_SYNC_DELAY_MS),
  };
}
