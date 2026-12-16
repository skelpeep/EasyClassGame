import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { LoginFailureGuard } from '../src/middleware/rate-limit.js';
import { resolveSafeStaticPath } from '../src/services/static-path.js';

test('resolveSafeStaticPath allows normal files inside baseDir', () => {
  const base = path.resolve('/srv/app/web/dist');
  const resolved = resolveSafeStaticPath(base, '/favicon.svg');
  assert.equal(resolved, path.join(base, 'favicon.svg'));
});

test('resolveSafeStaticPath blocks directory traversal and encoded traversal', () => {
  const base = path.resolve('/srv/app/web/dist');
  assert.equal(resolveSafeStaticPath(base, '/'), null);
  assert.equal(resolveSafeStaticPath(base, '/../../.env'), null);
  assert.equal(resolveSafeStaticPath(base, '/%2e%2e/%2e%2e/.env'), null);
  assert.equal(resolveSafeStaticPath(base, '/assets/../../data/app.db'), null);
  assert.equal(resolveSafeStaticPath(base, '/bad%00.js'), null);
  assert.equal(resolveSafeStaticPath(base, '/%E0%A4%A'), null);
});

test('LoginFailureGuard blocks after maxFailures and prunes expired entries', () => {
  const guard = new LoginFailureGuard(10_000, 3);
  const t0 = 1_000_000;

  guard.recordFailure('198.51.100.1', 'alice', t0);
  guard.recordFailure('198.51.100.1', 'alice', t0 + 100);
  assert.equal(guard.checkBlocked('198.51.100.1', 'alice', t0 + 200).blocked, false);

  guard.recordFailure('198.51.100.1', 'alice', t0 + 300);
  assert.equal(guard.checkBlocked('198.51.100.1', 'alice', t0 + 400).blocked, true);

  guard.recordFailure('198.51.100.2', 'spray-user', t0 + 500);
  assert.equal(guard.trackedCount, 2);

  // After window + prune interval (> 60s), stale entries are removed automatically
  const later = t0 + 120_000;
  assert.equal(guard.checkBlocked('198.51.100.9', 'other', later).blocked, false);
  assert.equal(guard.trackedCount, 0);
});
