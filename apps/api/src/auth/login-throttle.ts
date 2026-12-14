import { Injectable } from '@nestjs/common';

interface Entry {
  failures: number;
  lockedUntil: number;
  lastFailure: number;
}

const FREE_ATTEMPTS = 5;
const BASE_LOCK_MS = 30_000;
const MAX_LOCK_MS = 15 * 60_000;
const FORGET_AFTER_MS = 60 * 60_000;

/**
 * Per-identifier brute-force protection with exponential lockout.
 * In-memory for a single API instance; moves to Redis when the API is scaled out.
 */
@Injectable()
export class LoginThrottle {
  private readonly entries = new Map<string, Entry>();

  private key(identifier: string) {
    return identifier.trim().toLowerCase();
  }

  /** Seconds until the identifier may try again, or 0. */
  retryAfter(identifier: string, now = Date.now()): number {
    const e = this.entries.get(this.key(identifier));
    if (!e) return 0;
    if (now - e.lastFailure > FORGET_AFTER_MS) {
      this.entries.delete(this.key(identifier));
      return 0;
    }
    return e.lockedUntil > now ? Math.ceil((e.lockedUntil - now) / 1000) : 0;
  }

  recordFailure(identifier: string, now = Date.now()) {
    const k = this.key(identifier);
    const e = this.entries.get(k) ?? { failures: 0, lockedUntil: 0, lastFailure: now };
    e.failures += 1;
    e.lastFailure = now;
    if (e.failures >= FREE_ATTEMPTS) {
      const lock = Math.min(BASE_LOCK_MS * 2 ** (e.failures - FREE_ATTEMPTS), MAX_LOCK_MS);
      e.lockedUntil = now + lock;
    }
    this.entries.set(k, e);
  }

  recordSuccess(identifier: string) {
    this.entries.delete(this.key(identifier));
  }
}
