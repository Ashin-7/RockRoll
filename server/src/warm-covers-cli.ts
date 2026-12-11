import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { createCoverCache } from './cover-cache.js';

function integerFlag(value: string, flag: string, minimum: number, maximum = Number.MAX_SAFE_INTEGER): number {
  const parsed = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(`${flag} 必须是 ${minimum} 到 ${maximum} 之间的整数`);
  }
  return parsed;
}

async function main(): Promise<void> {
  let values;
  try {
    ({ values } = parseArgs({ options: {
      help: { type: 'boolean', short: 'h' },
      limit: { type: 'string' },
      concurrency: { type: 'string', default: '4' },
      'delay-ms': { type: 'string', default: '100' },
    } }));
  } catch {
    throw new Error('命令参数无效，运行 --help 查看用法');
  }
  if (values.help) {
    process.stdout.write('用法：node server/dist/warm-covers-cli.js [--limit 数量] [--concurrency 4] [--delay-ms 100]\n');
    return;
  }

  const limit = values.limit === undefined ? null : integerFlag(values.limit, '--limit', 1);
  const concurrency = integerFlag(values.concurrency, '--concurrency', 1);
  const delayMs = integerFlag(values['delay-ms'], '--delay-ms', 0, 2 ** 31 - 1);
  const databaseUrl = process.env.ROCKROLL_DATABASE_URL?.trim();
  const filesDir = process.env.ROCKROLL_FILES_DIR?.trim();
  if (!databaseUrl || !filesDir) throw new Error('需要配置 ROCKROLL_DATABASE_URL 和 ROCKROLL_FILES_DIR');

  const pool = new Pool({ connectionString: databaseUrl });
  const { rows } = await pool.query<{ cover_url: string }>(`
    select distinct btrim(cover_url) as cover_url from public.albums
    where visibility = 'public' and nullif(btrim(cover_url), '') is not null
    order by cover_url limit $1
  `, [limit]).catch(() => {
    throw new Error('查询公开专辑封面失败');
  }).finally(() => pool.end());

  const cache = createCoverCache({ filesDir });
  const summary = { hit: 0, cached: 0, failed: 0 };
  let next = 0;
  async function warmWorker() {
    while (next < rows.length) {
      const { cover_url: coverUrl } = rows[next++];
      try {
        if (await cache.has(coverUrl) || (await cache.get(coverUrl)).cacheStatus === 'HIT') {
          summary.hit += 1;
          continue;
        }
        summary.cached += 1;
      } catch {
        summary.failed += 1;
      }
      if (delayMs > 0 && next < rows.length) await sleep(delayMs);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, warmWorker));
  process.stdout.write(`${JSON.stringify(summary)}\n`);
  if (summary.failed > 0) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((error: Error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
