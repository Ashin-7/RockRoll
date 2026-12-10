// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { loadServerConfig } from '../src/config.js';

describe('server config', () => {
  it('uses local-only defaults', () => {
    expect(loadServerConfig({})).toEqual({
      host: '127.0.0.1',
      port: 8787,
      databaseUrl: undefined,
      webDir: undefined,
      filesDir: undefined,
      cookieSecure: 'auto',
      sessionTtlDays: 30,
      anontravelerSyncIntervalHours: 0,
      anontravelerSyncScope: 'ranks',
      anontravelerSyncDelayMs: 300,
    });
  });

  it('loads cookie security mode, session ttl, and anontraveler sync overrides', () => {
    expect(loadServerConfig({
      ROCKROLL_COOKIE_SECURE: 'true',
      ROCKROLL_SESSION_TTL_DAYS: '14',
      ROCKROLL_ANONTRAVELER_SYNC_INTERVAL_HOURS: '168',
      ROCKROLL_ANONTRAVELER_SYNC_SCOPE: 'ranks_and_versions',
      ROCKROLL_ANONTRAVELER_SYNC_DELAY_MS: '500',
    })).toMatchObject({
      cookieSecure: 'always',
      sessionTtlDays: 14,
      anontravelerSyncIntervalHours: 168,
      anontravelerSyncScope: 'ranks_and_versions',
      anontravelerSyncDelayMs: 500,
    });

    expect(loadServerConfig({ ROCKROLL_COOKIE_SECURE: 'false' }).cookieSecure).toBe('never');
  });

  it('rejects invalid cookie security mode, session ttl, or sync config', () => {
    expect(() => loadServerConfig({ ROCKROLL_COOKIE_SECURE: 'maybe' }))
      .toThrow('ROCKROLL_COOKIE_SECURE must be auto, true, or false');
    expect(() => loadServerConfig({ ROCKROLL_SESSION_TTL_DAYS: '0' }))
      .toThrow('ROCKROLL_SESSION_TTL_DAYS must be an integer between 1 and 365');
    expect(() => loadServerConfig({ ROCKROLL_ANONTRAVELER_SYNC_INTERVAL_HOURS: '-1' }))
      .toThrow('ROCKROLL_ANONTRAVELER_SYNC_INTERVAL_HOURS must be an integer between 0 and 8760');
    expect(() => loadServerConfig({ ROCKROLL_ANONTRAVELER_SYNC_SCOPE: 'everything' }))
      .toThrow('ROCKROLL_ANONTRAVELER_SYNC_SCOPE must be ranks or ranks_and_versions');
  });

  it('loads an optional static web directory', () => {
    expect(loadServerConfig({ ROCKROLL_WEB_DIR: ' /app/dist ' }).webDir).toBe('/app/dist');
  });

  it('loads an optional private file directory', () => {
    expect(loadServerConfig({ ROCKROLL_FILES_DIR: ' /data/rockroll/files ' }).filesDir)
      .toBe('/data/rockroll/files');
  });

  it('loads the PostgreSQL URL without logging or transforming credentials', () => {
    const databaseUrl = 'postgresql://rockroll_runtime:local-only@127.0.0.1:5433/rockroll_app';

    expect(loadServerConfig({ ROCKROLL_DATABASE_URL: databaseUrl }).databaseUrl)
      .toBe(databaseUrl);
  });

  it('rejects an invalid port', () => {
    expect(() => loadServerConfig({ ROCKROLL_API_PORT: '70000' }))
      .toThrow('ROCKROLL_API_PORT must be an integer between 1 and 65535');
  });
});
