export interface LoginThrottleOptions {
  /** 允许连续失败多少次后开始退避冷却。 */
  freeFailures?: number;
  /** 首次冷却的基础毫秒数（后续按指数翻倍）。 */
  baseBackoffMs?: number;
  /** 单次冷却上限毫秒数。 */
  maxBackoffMs?: number;
  /** 失败计数重置窗口毫秒数。 */
  windowMs?: number;
  /** 内存中最多跟踪的 key 数量，防止异常流量撑爆内存。 */
  maxEntries?: number;
  now?: () => number;
}

interface FailureState {
  failures: number;
  firstFailedAt: number;
  blockedUntil: number;
}

export interface LoginThrottle {
  check(keys: readonly string[]): { allowed: true } | { allowed: false; retryAfterSeconds: number };
  recordFailure(keys: readonly string[]): void;
  recordSuccess(keys: readonly string[]): void;
}

export function createLoginThrottle(options: LoginThrottleOptions = {}): LoginThrottle {
  const freeFailures = options.freeFailures ?? 4;
  const baseBackoffMs = options.baseBackoffMs ?? 2_000;
  const maxBackoffMs = options.maxBackoffMs ?? 15 * 60 * 1_000;
  const windowMs = options.windowMs ?? 15 * 60 * 1_000;
  const maxEntries = options.maxEntries ?? 1_000;
  const now = options.now ?? (() => Date.now());

  const states = new Map<string, FailureState>();

  function pruneIfNeeded(currentTime: number): void {
    if (states.size < maxEntries) {
      return;
    }

    for (const [key, state] of states.entries()) {
      if (state.blockedUntil <= currentTime && currentTime - state.firstFailedAt > windowMs) {
        states.delete(key);
      }
    }

    // 仍超出上限时按插入顺序淘汰最旧记录。
    while (states.size >= maxEntries) {
      const oldestKey = states.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      states.delete(oldestKey);
    }
  }

  return {
    check(keys) {
      const currentTime = now();
      let maxRemainingMs = 0;

      for (const key of keys) {
        if (!key) continue;
        const state = states.get(key);
        if (!state) continue;

        if (state.blockedUntil > currentTime) {
          maxRemainingMs = Math.max(maxRemainingMs, state.blockedUntil - currentTime);
        } else if (currentTime - state.firstFailedAt > windowMs) {
          states.delete(key);
        }
      }

      if (maxRemainingMs > 0) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil(maxRemainingMs / 1_000)),
        };
      }

      return { allowed: true };
    },

    recordFailure(keys) {
      const currentTime = now();
      pruneIfNeeded(currentTime);

      for (const key of keys) {
        if (!key) continue;
        const existing = states.get(key);
        const withinWindow = existing && currentTime - existing.firstFailedAt <= windowMs;
        const failures = withinWindow ? existing.failures + 1 : 1;
        const firstFailedAt = withinWindow ? existing.firstFailedAt : currentTime;

        let blockedUntil = 0;
        if (failures > freeFailures) {
          const exponent = failures - freeFailures - 1;
          const delayMs = Math.min(maxBackoffMs, baseBackoffMs * (2 ** exponent));
          blockedUntil = currentTime + delayMs;
        }

        states.set(key, { failures, firstFailedAt, blockedUntil });
      }
    },

    recordSuccess(keys) {
      for (const key of keys) {
        if (key) {
          states.delete(key);
        }
      }
    },
  };
}
