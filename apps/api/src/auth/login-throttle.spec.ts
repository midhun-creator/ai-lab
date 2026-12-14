import { describe, expect, it } from 'vitest';
import { LoginThrottle } from './login-throttle.js';

describe('LoginThrottle', () => {
  it('allows 4 failures, locks on the 5th, and backs off exponentially', () => {
    const t = new LoginThrottle();
    const now = 1_000_000;
    for (let i = 0; i < 4; i++) t.recordFailure('Alice', now);
    expect(t.retryAfter('alice', now)).toBe(0);
    t.recordFailure('alice', now);
    expect(t.retryAfter('ALICE', now)).toBe(30);
    t.recordFailure('alice', now);
    expect(t.retryAfter('alice', now)).toBe(60);
  });

  it('caps the lock at 15 minutes and clears on success', () => {
    const t = new LoginThrottle();
    for (let i = 0; i < 30; i++) t.recordFailure('bob', 0);
    expect(t.retryAfter('bob', 0)).toBe(15 * 60);
    t.recordSuccess('bob');
    expect(t.retryAfter('bob', 0)).toBe(0);
  });

  it('forgets stale failures after an hour', () => {
    const t = new LoginThrottle();
    for (let i = 0; i < 5; i++) t.recordFailure('carol', 0);
    expect(t.retryAfter('carol', 60 * 60_000 + 1)).toBe(0);
  });
});
