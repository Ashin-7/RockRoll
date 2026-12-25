import { randomUUID } from 'node:crypto';
import path from 'node:path';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify';
import { registerAdminCatalogRoutes } from './admin-catalog-routes.js';
import { registerAdminCurationRoutes } from './admin-curation-routes.js';
import { registerAdminNotesRoutes } from './admin-notes-routes.js';
import { registerAlbumAudioRoutes } from './album-audio-routes.js';
import { createErrorPayload } from './api-errors.js';
import {
  AnontravelerFetchError,
  createAnontravelerClient,
  parseAnontravelerUrl,
  type AnontravelerClient,
} from './anontraveler-client.js';
import {
  AnontravelerSyncConflictError,
  createAnontravelerSyncManager,
  type AnontravelerSyncManager,
  type AnontravelerSyncScope,
} from './anontraveler-sync.js';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  extractSessionTokenHash,
  generateSessionToken,
  InvalidSessionError,
  resolveRequestSession,
  SessionLookupUnavailableError,
} from './auth.js';
import type { CookieSecureMode } from './config.js';
import type { CoverFetch } from './cover-cache.js';
import type { DatabaseConnection } from './database.js';
import { createLoginThrottle, type LoginThrottle } from './login-throttle.js';
import { registerMediaRoutes } from './media-routes.js';
import { verifyPassword } from './password.js';
import { registerPracticeRoutes } from './practice-routes.js';
import { createPublicCatalogCache, type PublicCatalogCache } from './public-catalog-cache.js';
import { albumCoverRoute, registerPublicCatalogRoutes } from './public-catalog-routes.js';
import type { PublicSearchIndex } from './public-search-index.js';
import { isReservedApiPath, tryServeStaticWeb } from './static-web.js';

export interface ServerDependencies {
  database?: DatabaseConnection;
  webDir?: string;
  filesDir?: string;
  audioDir?: string;
  lyricsCacheDir?: string;
  lyricsFetch?: typeof fetch;
  coverFetch?: CoverFetch;
  cookieSecure?: CookieSecureMode;
  sessionTtlDays?: number;
  loginThrottle?: LoginThrottle;
  anontravelerClient?: AnontravelerClient;
  anontravelerSyncManager?: AnontravelerSyncManager;
  anontravelerSyncDelayMs?: number;
  anontravelerSyncScope?: AnontravelerSyncScope;
  catalogCache?: PublicCatalogCache;
  searchIndex?: PublicSearchIndex;
  now?: () => Date;
}

interface LoginBody {
  email?: unknown;
  password?: unknown;
}

interface ImportAnontravelerBody {
  url?: unknown;
}

interface SyncAllAnontravelerBody {
  scope?: unknown;
  delayMs?: unknown;
  limit?: unknown;
  wait?: unknown;
}

const DEFAULT_SESSION_TTL_DAYS = 30;
const SECONDS_PER_DAY = 86_400;
const MAX_EMAIL_LENGTH = 320;
const MAX_PASSWORD_LENGTH = 128;

function shouldSetSecureCookie(request: FastifyRequest, mode: CookieSecureMode): boolean {
  if (mode === 'always') {
    return true;
  }
  if (mode === 'never') {
    return false;
  }

  const forwardedProto = request.headers['x-forwarded-proto'];
  const firstProto = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)
    ?.split(',', 1)[0]
    ?.trim()
    .toLowerCase();

  return firstProto === 'https' || request.protocol === 'https';
}

export async function requireAuthenticated(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply | undefined> {
  if (request.authContext.kind === 'authenticated') {
    return undefined;
  }

  return reply
    .code(401)
    .send(createErrorPayload(request.id, 'AUTHENTICATION_REQUIRED', 'Authentication required'));
}

export async function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply | undefined> {
  if (request.authContext.kind === 'anon') {
    return requireAuthenticated(request, reply);
  }
  if (request.authContext.role === 'admin') {
    return undefined;
  }

  return reply
    .code(403)
    .send(createErrorPayload(request.id, 'FORBIDDEN', 'Insufficient permissions'));
}

export function buildServer(
  options: FastifyServerOptions = {},
  dependencies: ServerDependencies = {},
): FastifyInstance {
  const app = Fastify(options);
  const cookieSecureMode = dependencies.cookieSecure ?? 'auto';
  const sessionTtlSeconds = (dependencies.sessionTtlDays ?? DEFAULT_SESSION_TTL_DAYS) * SECONDS_PER_DAY;
  const loginThrottle = dependencies.loginThrottle ?? createLoginThrottle();
  const now = dependencies.now ?? (() => new Date());
  const defaultSyncDelayMs = dependencies.anontravelerSyncDelayMs ?? 300;
  const defaultSyncScope = dependencies.anontravelerSyncScope ?? 'ranks';
  const catalogCache = dependencies.catalogCache ?? createPublicCatalogCache();
  const searchIndex = dependencies.searchIndex;
  const invalidateCatalogCache = () => {
    catalogCache.invalidate();
    searchIndex?.invalidate();
  };
  const anontravelerSyncManager = dependencies.anontravelerSyncManager
    ?? (dependencies.database
      ? createAnontravelerSyncManager({
        client: dependencies.anontravelerClient ?? createAnontravelerClient(),
        runner: dependencies.database,
        now,
        onSynced: invalidateCatalogCache,
      })
      : undefined);

  // Fastify 要求引用类型装饰器以 null 初始化；认证 hook 会为受保护请求写入独立上下文。
  app.decorateRequest('authContext', null as never);
  app.decorateRequest('authProfile', null);
  app.decorateRequest('sessionTokenHash', null);

  app.get('/health', async () => ({
    data: {
      service: 'rockroll-api',
      status: 'ok',
    },
  }));

  app.get('/health/database', async (request, reply) => {
    if (!dependencies.database) {
      return reply
        .code(503)
        .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }

    try {
      await dependencies.database.ping();
      return {
        data: {
          component: 'database',
          status: 'ok',
        },
      };
    } catch {
      return reply
        .code(503)
        .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }
  });

  registerPublicCatalogRoutes(app, dependencies.database, {
    filesDir: dependencies.filesDir,
    fetchImpl: dependencies.coverFetch,
  }, catalogCache, searchIndex);

  app.addHook('onRequest', async (request, reply) => {
    const routeUrl = request.routeOptions.url;
    if (
      routeUrl === '/health'
      || routeUrl === '/health/database'
      || routeUrl === '/api/search'
      || routeUrl === albumCoverRoute
      || routeUrl === '/api/auth/login'
      || routeUrl === '/api/auth/logout'
      || (dependencies.webDir && !routeUrl && !isReservedApiPath(request.url))
    ) {
      request.authContext = { kind: 'anon' };
      request.authProfile = null;
      request.sessionTokenHash = null;
      return;
    }

    try {
      const resolved = await resolveRequestSession(
        {
          cookie: request.headers.cookie,
          authorization: request.headers.authorization,
        },
        dependencies.database,
        now(),
      );
      request.authContext = resolved.authContext;
      request.authProfile = resolved.authProfile;
      request.sessionTokenHash = resolved.sessionTokenHash;
    } catch (error) {
      if (error instanceof InvalidSessionError) {
        return reply
          .code(401)
          .send(createErrorPayload(
            request.id,
            'AUTHENTICATION_REQUIRED',
            'Authentication required',
          ));
      }
      if (error instanceof SessionLookupUnavailableError) {
        return reply
          .code(503)
          .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
      }

      throw error;
    }
  });

  registerPracticeRoutes(app, requireAuthenticated, dependencies.database);
  registerMediaRoutes(app, requireAuthenticated, dependencies.database, dependencies.filesDir);

  app.post<{ Body: LoginBody }>('/api/auth/login', async (request, reply) => {
    reply.header('cache-control', 'no-store');

    if (!dependencies.database) {
      return reply
        .code(503)
        .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }

    const body = request.body && typeof request.body === 'object' ? request.body : {};
    const rawEmail = typeof body.email === 'string' ? body.email.trim() : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';

    if (
      !rawEmail
      || rawEmail.length > MAX_EMAIL_LENGTH
      || !rawPassword
      || rawPassword.length > MAX_PASSWORD_LENGTH
    ) {
      return reply
        .code(400)
        .send(createErrorPayload(request.id, 'INVALID_REQUEST', 'Email and password are required'));
    }

    const normalizedEmail = rawEmail.toLowerCase();
    const throttleKeys = [`email:${normalizedEmail}`, `ip:${request.ip || 'unknown'}`];
    const throttleDecision = loginThrottle.check(throttleKeys);
    if (!throttleDecision.allowed) {
      reply.header('retry-after', String(throttleDecision.retryAfterSeconds));
      return reply
        .code(429)
        .send(createErrorPayload(
          request.id,
          'TOO_MANY_REQUESTS',
          'Too many login attempts. Please try again later.',
        ));
    }

    let user;
    try {
      user = await dependencies.database.findAuthUserByEmail(normalizedEmail);
    } catch {
      return reply
        .code(503)
        .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }

    const passwordValid = await verifyPassword(rawPassword, user?.passwordHash);
    if (!user || !passwordValid) {
      loginThrottle.recordFailure(throttleKeys);
      return reply
        .code(401)
        .send(createErrorPayload(request.id, 'INVALID_CREDENTIALS', 'Invalid email or password'));
    }

    loginThrottle.recordSuccess(throttleKeys);

    // 重新登录时撤销旧会话，防止旧 Cookie 继续生效。
    const previousTokenHash = extractSessionTokenHash(
      request.headers.cookie,
      request.headers.authorization,
    );
    if (previousTokenHash) {
      await dependencies.database.revokeSessionByTokenHash(previousTokenHash).catch(() => undefined);
    }

    const { token, tokenHash } = generateSessionToken();
    const expiresAt = new Date(now().getTime() + sessionTtlSeconds * 1_000);

    try {
      await dependencies.database.createSession({
        id: randomUUID(),
        userId: user.id,
        tokenHash,
        expiresAt,
      });
    } catch {
      return reply
        .code(503)
        .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
    }

    reply.header(
      'set-cookie',
      buildSessionCookie(token, {
        maxAgeSeconds: sessionTtlSeconds,
        secure: shouldSetSecureCookie(request, cookieSecureMode),
      }),
    );

    return {
      data: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
      },
    };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    reply.header('cache-control', 'no-store');
    const clearCookie = buildClearSessionCookie({
      secure: shouldSetSecureCookie(request, cookieSecureMode),
    });

    const tokenHash = extractSessionTokenHash(
      request.headers.cookie,
      request.headers.authorization,
    );
    if (tokenHash && dependencies.database) {
      try {
        await dependencies.database.revokeSessionByTokenHash(tokenHash);
      } catch {
        return reply
          .code(503)
          .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
      }
    }

    reply.header('set-cookie', clearCookie);
    return { data: { loggedOut: true } };
  });

  app.get('/api/auth/me', { preHandler: requireAuthenticated }, async (request, reply) => {
    reply.header('cache-control', 'no-store');
    if (request.authProfile) {
      return { data: request.authProfile };
    }

    const auth = request.authContext;
    return {
      data: {
        id: auth.kind === 'authenticated' ? auth.userId : '',
        email: '',
        displayName: null,
        role: auth.kind === 'authenticated' ? auth.role : 'user',
      },
    };
  });

  app.get('/auth/session', { preHandler: requireAuthenticated }, async (request) => ({
    data: request.authContext,
  }));

  registerAdminCatalogRoutes(app, requireAdmin, dependencies.database, invalidateCatalogCache);
  registerAdminCurationRoutes(app, requireAdmin, dependencies.database, dependencies.filesDir, invalidateCatalogCache);
  registerAdminNotesRoutes(app, requireAdmin, dependencies.database);
  const resolvedAudioDir = dependencies.audioDir
    ?? (dependencies.filesDir ? path.join(dependencies.filesDir, 'albums-audio') : undefined);
  const resolvedLyricsCacheDir = dependencies.lyricsCacheDir
    ?? (dependencies.filesDir ? path.join(dependencies.filesDir, 'lyrics-cache') : undefined);
  registerAlbumAudioRoutes(
    app,
    requireAuthenticated,
    resolvedAudioDir,
    resolvedLyricsCacheDir,
    dependencies.lyricsFetch,
  );

  app.post<{ Body: ImportAnontravelerBody }>(
    '/api/admin/import/anontraveler',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!anontravelerSyncManager || request.authContext.kind !== 'authenticated') {
        return reply
          .code(503)
          .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
      }

      const body = request.body && typeof request.body === 'object' ? request.body : {};
      const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
      if (!rawUrl) {
        return reply
          .code(400)
          .send(createErrorPayload(request.id, 'INVALID_REQUEST', 'url is required'));
      }

      try {
        parseAnontravelerUrl(rawUrl);
      } catch (error) {
        return reply
          .code(400)
          .send(createErrorPayload(
            request.id,
            'INVALID_REQUEST',
            error instanceof Error ? error.message : 'Invalid Anontraveler URL',
          ));
      }

      try {
        const result = await anontravelerSyncManager.syncSingleUrl(request.authContext.userId, rawUrl);
        invalidateCatalogCache();
        return { data: result };
      } catch (error) {
        if (error instanceof AnontravelerFetchError) {
          return reply
            .code(502)
            .send(createErrorPayload(request.id, 'UPSTREAM_UNAVAILABLE', error.message));
        }
        throw error;
      }
    },
  );

  app.post<{ Body: SyncAllAnontravelerBody }>(
    '/api/admin/import/anontraveler/sync-all',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!anontravelerSyncManager || request.authContext.kind !== 'authenticated') {
        return reply
          .code(503)
          .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
      }

      const body = request.body && typeof request.body === 'object' ? request.body : {};
      let scope: AnontravelerSyncScope = defaultSyncScope;
      if (body.scope !== undefined) {
        if (body.scope !== 'ranks' && body.scope !== 'ranks_and_versions') {
          return reply
            .code(400)
            .send(createErrorPayload(request.id, 'INVALID_REQUEST', 'scope must be ranks or ranks_and_versions'));
        }
        scope = body.scope;
      }

      let delayMs = defaultSyncDelayMs;
      if (body.delayMs !== undefined) {
        if (typeof body.delayMs !== 'number' || !Number.isInteger(body.delayMs) || body.delayMs < 0 || body.delayMs > 10_000) {
          return reply
            .code(400)
            .send(createErrorPayload(request.id, 'INVALID_REQUEST', 'delayMs must be an integer between 0 and 10000'));
        }
        delayMs = body.delayMs;
      }

      let limit: number | undefined;
      if (body.limit !== undefined) {
        if (typeof body.limit !== 'number' || !Number.isInteger(body.limit) || body.limit < 1 || body.limit > 2_000) {
          return reply
            .code(400)
            .send(createErrorPayload(request.id, 'INVALID_REQUEST', 'limit must be an integer between 1 and 2000'));
        }
        limit = body.limit;
      }

      const wait = body.wait === true;

      try {
        if (wait) {
          const result = await anontravelerSyncManager.syncAll(request.authContext.userId, {
            scope,
            delayMs,
            limit,
          });
          invalidateCatalogCache();
          return { data: result };
        }

        const started = anontravelerSyncManager.startSyncAllInBackground(request.authContext.userId, {
          scope,
          delayMs,
          limit,
        });
        return reply.code(202).send({ data: started.status });
      } catch (error) {
        if (error instanceof AnontravelerSyncConflictError) {
          return reply
            .code(409)
            .send(createErrorPayload(request.id, 'SYNC_IN_PROGRESS', error.message));
        }
        throw error;
      }
    },
  );

  app.get(
    '/api/admin/import/anontraveler/status',
    { preHandler: requireAdmin },
    async (request, reply) => {
      if (!anontravelerSyncManager) {
        return reply
          .code(503)
          .send(createErrorPayload(request.id, 'DATABASE_UNAVAILABLE', 'Database unavailable'));
      }

      return { data: anontravelerSyncManager.getStatus() };
    },
  );

  app.addHook('onClose', async () => {
    await dependencies.database?.close();
  });

  app.setNotFoundHandler(async (request, reply) => {
    if (dependencies.webDir) {
      const served = await tryServeStaticWeb(
        dependencies.webDir,
        request.url,
        request.method,
        reply,
        request.headers['if-none-match'],
      );
      if (served) {
        return;
      }
    }

    return reply
      .code(404)
      .send(createErrorPayload(request.id, 'NOT_FOUND', 'Route not found'));
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    const statusCode = error.statusCode && error.statusCode >= 400
      ? error.statusCode
      : 500;
    const isClientError = statusCode < 500;

    return reply.code(statusCode).send(createErrorPayload(
      request.id,
      isClientError ? error.code || 'REQUEST_FAILED' : 'INTERNAL_SERVER_ERROR',
      isClientError ? error.message : 'Internal server error',
    ));
  });

  return app;
}
