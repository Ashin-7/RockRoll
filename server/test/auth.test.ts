// @vitest-environment node

import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer, requireAdmin, requireAuthenticated } from '../src/app.js';
import { SESSION_COOKIE_NAME } from '../src/auth.js';
import type {
  AuthUserLoginRecord,
  DatabaseConnection,
  SessionRecord,
} from '../src/database.js';
import { createLoginThrottle } from '../src/login-throttle.js';
import { hashPassword, verifyPassword } from '../src/password.js';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

function extractCookiePair(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  expect(raw).toBeTruthy();
  return raw!.split(';', 1)[0];
}

function createInMemoryAuthDatabase(users: AuthUserLoginRecord[]): {
  database: DatabaseConnection;
  sessions: Map<string, SessionRecord>;
} {
  const usersByEmail = new Map(users.map((user) => [user.email.toLowerCase(), user]));
  const usersById = new Map(users.map((user) => [user.id, user]));
  const sessions = new Map<string, SessionRecord>();

  const database: DatabaseConnection = {
    ping: async () => undefined,
    withTransaction: async (fn) => fn({ query: async () => ({ rows: [] }) }),
    listPublicAlbums: vi.fn(async () => []),
    findPublicAlbumCoverUrl: vi.fn(async () => undefined),
    findPublicAlbum: vi.fn(async () => undefined),
    listAlbumCollectionOptions: vi.fn(async () => []),
    searchPublicCatalog: vi.fn(),
    findAlbumCollection: vi.fn(async () => undefined),
    listPublicArtists: vi.fn(async () => [{
      albumCount: 0,
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'Miles Davis',
      country: 'US',
      beginYear: 1926,
      endYear: 1991,
      notes: '',
    }]),
    findPublicArtistById: vi.fn(async () => undefined),
    close: async () => undefined,
    async findAuthUserByEmail(normalizedEmail) {
      return usersByEmail.get(normalizedEmail);
    },
    async findPrimaryAdminUserId() {
      return users.find((user) => user.role === 'admin')?.id;
    },
    async createSession(input) {
      const user = usersById.get(input.userId);
      if (!user) {
        throw new Error('Unknown user');
      }
      sessions.set(input.tokenHash.toString('hex'), {
        sessionId: input.id,
        userId: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        expiresAt: input.expiresAt,
        revokedAt: null,
      });
    },
    async findSessionByTokenHash(tokenHash) {
      return sessions.get(tokenHash.toString('hex'));
    },
    async revokeSessionByTokenHash(tokenHash) {
      const key = tokenHash.toString('hex');
      const existing = sessions.get(key);
      if (!existing || existing.revokedAt !== null) {
        return false;
      }
      existing.revokedAt = new Date();
      return true;
    },
  };

  return { database, sessions };
}

describe('scrypt password hashing', () => {
  it('hashes with unique random salts and verifies matching passwords only', async () => {
    const hashA = await hashPassword('CorrectHorseBattery9!');
    const hashB = await hashPassword('CorrectHorseBattery9!');

    expect(hashA).toMatch(/^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(hashA).not.toBe(hashB);
    expect(await verifyPassword('CorrectHorseBattery9!', hashA)).toBe(true);
    expect(await verifyPassword('WrongPassword9!', hashA)).toBe(false);
    expect(await verifyPassword('CorrectHorseBattery9!', null)).toBe(false);
    expect(await verifyPassword('CorrectHorseBattery9!', 'malformed-hash')).toBe(false);
  });

  it('rejects empty or too-short new passwords', async () => {
    await expect(hashPassword('   ')).rejects.toThrow('Password must not be empty');
    await expect(hashPassword('short7')).rejects.toThrow('Password must be at least 8 characters');
  });
});

describe('login throttle', () => {
  it('applies exponential backoff after free failures and clears on success', () => {
    let clock = 1_000_000;
    const throttle = createLoginThrottle({
      freeFailures: 2,
      baseBackoffMs: 2_000,
      maxBackoffMs: 10_000,
      windowMs: 60_000,
      now: () => clock,
    });

    expect(throttle.check(['email:a@example.com'])).toEqual({ allowed: true });
    throttle.recordFailure(['email:a@example.com']);
    throttle.recordFailure(['email:a@example.com']);
    expect(throttle.check(['email:a@example.com'])).toEqual({ allowed: true });

    // 第 3 次失败触发 2 秒退避。
    throttle.recordFailure(['email:a@example.com']);
    expect(throttle.check(['email:a@example.com'])).toEqual({ allowed: false, retryAfterSeconds: 2 });

    clock += 2_001;
    expect(throttle.check(['email:a@example.com'])).toEqual({ allowed: true });

    // 第 4 次失败触发 4 秒退避。
    throttle.recordFailure(['email:a@example.com']);
    expect(throttle.check(['email:a@example.com'])).toEqual({ allowed: false, retryAfterSeconds: 4 });

    throttle.recordSuccess(['email:a@example.com']);
    expect(throttle.check(['email:a@example.com'])).toEqual({ allowed: true });
  });
});

describe('Cookie Session authentication API', () => {
  it('supports login, session persistence across requests, role checks, and logout invalidation', async () => {
    const userHash = await hashPassword('MemberPass123!');
    const adminHash = await hashPassword('AdminPass123!');
    const { database, sessions } = createInMemoryAuthDatabase([
      {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'member@example.com',
        displayName: 'Invited Player',
        role: 'user',
        passwordHash: userHash,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        email: 'admin@example.com',
        displayName: 'Curator',
        role: 'admin',
        passwordHash: adminHash,
      },
    ]);

    app = buildServer({ logger: false }, { database, sessionTtlDays: 7 });
    app.get('/api/test/private', { preHandler: requireAuthenticated }, async (request) => ({
      data: { userId: request.authContext.kind === 'authenticated' ? request.authContext.userId : null },
    }));
    app.post('/api/test/admin-only', { preHandler: requireAdmin }, async () => ({
      data: { ok: true },
    }));

    // 未登录调用 /api/auth/me 和受保护路由统一 401；不存在公开注册路由。
    expect((await app.inject({ method: 'GET', url: '/api/auth/me' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/test/private' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/test/admin-only' })).statusCode).toBe(401);
    expect((await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'new@example.com', password: 'Password123!' },
    })).statusCode).toBe(404);

    // 普通用户登录（大小写与首尾空格不敏感）并验证 HttpOnly; SameSite=Lax Cookie 与 HTTPS Secure 判定。
    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'x-forwarded-proto': 'https' },
      payload: { email: '  Member@Example.COM ', password: 'MemberPass123!' },
    });

    expect(loginResponse.statusCode).toBe(200);
    expect(loginResponse.headers['cache-control']).toBe('no-store');
    expect(loginResponse.json()).toEqual({
      data: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'member@example.com',
        displayName: 'Invited Player',
        role: 'user',
      },
    });

    const setCookie = String(loginResponse.headers['set-cookie']);
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).toContain('Max-Age=604800');
    expect(setCookie).toContain('Secure');

    const cookiePair = extractCookiePair(loginResponse.headers['set-cookie']);
    const rawToken = cookiePair.slice(SESSION_COOKIE_NAME.length + 1);
    const expectedHashHex = createHash('sha256').update(rawToken, 'utf8').digest('hex');
    expect(sessions.has(expectedHashHex)).toBe(true);
    expect(loginResponse.body).not.toContain(userHash);
    expect(loginResponse.body).not.toContain(rawToken);

    // 跨刷新保持：后续请求仅携带 Cookie 即可通过 /api/auth/me 和私有路由。
    const meFirst = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: cookiePair },
    });
    const meSecond = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: `other=1; ${cookiePair}` },
    });
    expect(meFirst.statusCode).toBe(200);
    expect(meFirst.json()).toEqual(loginResponse.json());
    expect(meSecond.statusCode).toBe(200);
    expect(meSecond.json()).toEqual(loginResponse.json());

    // 普通用户访问管理员接口返回 403。
    const forbiddenResponse = await app.inject({
      method: 'POST',
      url: '/api/test/admin-only',
      headers: { cookie: cookiePair },
    });
    expect(forbiddenResponse.statusCode).toBe(403);
    expect(forbiddenResponse.json().error.code).toBe('FORBIDDEN');

    // 登出清除 Cookie 并撤销服务端会话；重放旧 Cookie 必须返回 401，但不阻断公开只读接口。
    const logoutResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie: cookiePair },
    });
    expect(logoutResponse.statusCode).toBe(200);
    expect(logoutResponse.json()).toEqual({ data: { loggedOut: true } });
    expect(String(logoutResponse.headers['set-cookie'])).toContain('Max-Age=0');

    const afterLogoutMe = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: cookiePair },
    });
    expect(afterLogoutMe.statusCode).toBe(401);

    const publicWithStaleCookie = await app.inject({
      method: 'GET',
      url: '/api/artists',
      headers: { cookie: cookiePair },
    });
    expect(publicWithStaleCookie.statusCode).toBe(200);

    // 管理员登录后可访问管理员接口。
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'admin@example.com', password: 'AdminPass123!' },
    });
    expect(adminLogin.statusCode).toBe(200);
    expect(String(adminLogin.headers['set-cookie'])).not.toContain('Secure');

    const adminCookie = extractCookiePair(adminLogin.headers['set-cookie']);
    const adminAllowed = await app.inject({
      method: 'POST',
      url: '/api/test/admin-only',
      headers: { cookie: adminCookie },
    });
    expect(adminAllowed.statusCode).toBe(200);
    expect(adminAllowed.json()).toEqual({ data: { ok: true } });
  });

  it('returns one generic 401 for bad credentials and applies backoff on repeated failures', async () => {
    const userHash = await hashPassword('MemberPass123!');
    const { database } = createInMemoryAuthDatabase([
      {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'member@example.com',
        displayName: 'Invited Player',
        role: 'user',
        passwordHash: userHash,
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        email: 'migrated@example.com',
        displayName: 'No Password Yet',
        role: 'user',
        passwordHash: null,
      },
    ]);

    let clock = 5_000_000;
    const throttle = createLoginThrottle({
      freeFailures: 1,
      baseBackoffMs: 3_000,
      now: () => clock,
    });
    app = buildServer({ logger: false }, { database, loginThrottle: throttle });

    const wrongPassword = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'member@example.com', password: 'WrongPassword!' },
    });
    const unknownUser = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'nobody@example.com', password: 'WrongPassword!' },
    });
    expect(wrongPassword.statusCode).toBe(401);
    expect(unknownUser.statusCode).toBe(401);
    expect(wrongPassword.json().error.code).toBe('INVALID_CREDENTIALS');
    expect(unknownUser.json().error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPassword.json().error.message).toBe(unknownUser.json().error.message);

    // IP key 已经累计 2 次失败，第 3 次请求应触发 429 退避。
    const throttled = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'migrated@example.com', password: 'AnyPassword!' },
    });
    expect(throttled.statusCode).toBe(429);
    expect(throttled.json().error.code).toBe('TOO_MANY_REQUESTS');
    expect(Number(throttled.headers['retry-after'])).toBeGreaterThanOrEqual(1);

    // 等待退避过期后，尚未设密码的迁移用户仍统一返回 401 INVALID_CREDENTIALS。
    clock += 4_000;
    const noPasswordUser = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'migrated@example.com', password: 'AnyPassword!' },
    });
    expect(noPasswordUser.statusCode).toBe(401);
    expect(noPasswordUser.json().error.code).toBe('INVALID_CREDENTIALS');
  });

  it('revokes an existing session cookie when logging in again', async () => {
    const userHash = await hashPassword('MemberPass123!');
    const { database } = createInMemoryAuthDatabase([
      {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'member@example.com',
        displayName: 'Invited Player',
        role: 'user',
        passwordHash: userHash,
      },
    ]);
    app = buildServer({ logger: false }, { database });

    const firstLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'member@example.com', password: 'MemberPass123!' },
    });
    const firstCookie = extractCookiePair(firstLogin.headers['set-cookie']);

    const secondLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { cookie: firstCookie },
      payload: { email: 'member@example.com', password: 'MemberPass123!' },
    });
    const secondCookie = extractCookiePair(secondLogin.headers['set-cookie']);

    expect(secondCookie).not.toBe(firstCookie);
    expect((await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: firstCookie },
    })).statusCode).toBe(401);
    expect((await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: secondCookie },
    })).statusCode).toBe(200);
  });
});
