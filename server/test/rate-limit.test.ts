import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveClientIp } from '../src/middleware/rate-limit.js';

test('ignores forwarded IP headers from an untrusted peer', () => {
  assert.equal(
    resolveClientIp('198.51.100.23', '203.0.113.99', '203.0.113.99', ['127.0.0.1']),
    '198.51.100.23',
  );
});

test('uses forwarded IP headers only from an explicitly trusted proxy', () => {
  assert.equal(
    resolveClientIp('::ffff:127.0.0.1', '203.0.113.24, 10.0.0.2', '203.0.113.24', ['127.0.0.1']),
    '203.0.113.24',
  );
});

test('falls back to the proxy peer when its forwarded headers are empty', () => {
  assert.equal(resolveClientIp('127.0.0.1', undefined, undefined, ['127.0.0.1']), '127.0.0.1');
});
