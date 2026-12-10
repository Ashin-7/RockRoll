import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

const HASH_PREFIX = 'scrypt';
const DEFAULT_COST = 16_384;
const DEFAULT_BLOCK_SIZE = 8;
const DEFAULT_PARALLELIZATION = 1;
const KEY_LENGTH_BYTES = 64;
const SALT_LENGTH_BYTES = 16;
const MAX_SCRYPT_MEMORY_BYTES = 64 * 1024 * 1024;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

// 用于未知邮箱或尚未初始化密码的账号，保持校验耗时与正常 scrypt 路径接近。
const DUMMY_SALT = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
const DUMMY_KEY = Buffer.alloc(KEY_LENGTH_BYTES, 0x5a);

function deriveScryptKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: { N: number; r: number; p: number; maxmem: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}

export function validateNewPassword(password: string): void {
  if (typeof password !== 'string' || password.trim().length === 0) {
    throw new Error('Password must not be empty');
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Password must be at most ${MAX_PASSWORD_LENGTH} characters`);
  }
}

export async function hashPassword(password: string): Promise<string> {
  validateNewPassword(password);
  const salt = randomBytes(SALT_LENGTH_BYTES);
  const derivedKey = await deriveScryptKey(password, salt, KEY_LENGTH_BYTES, {
    N: DEFAULT_COST,
    r: DEFAULT_BLOCK_SIZE,
    p: DEFAULT_PARALLELIZATION,
    maxmem: MAX_SCRYPT_MEMORY_BYTES,
  });

  return [
    HASH_PREFIX,
    String(DEFAULT_COST),
    String(DEFAULT_BLOCK_SIZE),
    String(DEFAULT_PARALLELIZATION),
    salt.toString('hex'),
    derivedKey.toString('hex'),
  ].join('$');
}

function parseStoredHash(storedHash: string): {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  expectedKey: Buffer;
} | null {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== HASH_PREFIX) {
    return null;
  }

  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const saltHex = parts[4];
  const keyHex = parts[5];

  if (
    !Number.isInteger(N) || N < 1024 || N > 131_072 || (N & (N - 1)) !== 0
    || !Number.isInteger(r) || r < 1 || r > 32
    || !Number.isInteger(p) || p < 1 || p > 16
    || !/^[0-9a-f]+$/i.test(saltHex) || saltHex.length < 16 || saltHex.length % 2 !== 0
    || !/^[0-9a-f]+$/i.test(keyHex) || keyHex.length < 32 || keyHex.length % 2 !== 0
  ) {
    return null;
  }

  // 限制单次验证内存，拒绝被篡改的超高代价参数。
  if (128 * N * r > MAX_SCRYPT_MEMORY_BYTES / 2) {
    return null;
  }

  return {
    N,
    r,
    p,
    salt: Buffer.from(saltHex, 'hex'),
    expectedKey: Buffer.from(keyHex, 'hex'),
  };
}

export async function verifyPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    return false;
  }

  const parsed = storedHash ? parseStoredHash(storedHash) : null;
  if (!parsed) {
    const dummy = await deriveScryptKey(password, DUMMY_SALT, KEY_LENGTH_BYTES, {
      N: DEFAULT_COST,
      r: DEFAULT_BLOCK_SIZE,
      p: DEFAULT_PARALLELIZATION,
      maxmem: MAX_SCRYPT_MEMORY_BYTES,
    });
    timingSafeEqual(dummy, DUMMY_KEY);
    return false;
  }

  const derivedKey = await deriveScryptKey(password, parsed.salt, parsed.expectedKey.length, {
    N: parsed.N,
    r: parsed.r,
    p: parsed.p,
    maxmem: MAX_SCRYPT_MEMORY_BYTES,
  });

  if (derivedKey.length !== parsed.expectedKey.length) {
    return false;
  }

  return timingSafeEqual(derivedKey, parsed.expectedKey);
}
