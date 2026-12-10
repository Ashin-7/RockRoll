// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { loadServerConfig } from '../src/config.js';

describe('server config', () => {
  it('uses local-only defaults', () => {
    expect(loadServerConfig({})).toEqual({
      host: '127.0.0.1',
      port: 8787,
      databaseUrl: undefined,
    });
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
