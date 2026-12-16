import assert from 'node:assert/strict';
import test from 'node:test';
import { isBlockedIpAddress, validateOutboundLlmUrl } from '../src/services/url-guard.js';

test('blocks private, loopback, link-local, metadata, CGNAT and IPv4-mapped IPv6 addresses', () => {
  const blocked = [
    '127.0.0.1',
    '127.12.34.56',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:10.0.0.5',
  ];
  for (const ip of blocked) {
    assert.equal(isBlockedIpAddress(ip), true, `expected ${ip} to be blocked`);
  }
});

test('allows public IPv4 and IPv6 addresses', () => {
  const allowed = ['1.1.1.1', '8.8.8.8', '110.41.5.80', '172.32.0.1', '2606:4700:4700::1111'];
  for (const ip of allowed) {
    assert.equal(isBlockedIpAddress(ip), false, `expected ${ip} to be allowed`);
  }
});

test('allows public HTTPS LLM base URLs when DNS resolves to public IPs', async () => {
  const result = await validateOutboundLlmUrl('https://api.deepseek.com/v1/', {
    allowedHosts: [],
    lookup: async () => [{ address: '104.18.27.90', family: 4 }],
  });
  assert.equal(result, 'https://api.deepseek.com/v1');
});

test('rejects localhost, private IPs, metadata endpoints, embedded creds, and non-http protocols', async () => {
  const badUrls = [
    'http://127.0.0.1:3000/v1',
    'http://localhost:3000/v1',
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]:3000/v1',
    'http://[::ffff:127.0.0.1]/v1',
    'http://10.0.0.8:8080/v1',
    'http://user:pass@api.deepseek.com/v1',
    'file:///etc/passwd',
    'ftp://api.deepseek.com/v1',
  ];
  for (const url of badUrls) {
    await assert.rejects(
      () =>
        validateOutboundLlmUrl(url, {
          allowedHosts: [],
          lookup: async () => [{ address: '1.1.1.1', family: 4 }],
        }),
      `expected ${url} to be rejected`,
    );
  }
});

test('rejects DNS names that resolve to private or metadata IPs', async () => {
  await assert.rejects(() =>
    validateOutboundLlmUrl('https://rebind.example.com/v1', {
      allowedHosts: [],
      lookup: async () => [
        { address: '8.8.8.8', family: 4 },
        { address: '169.254.169.254', family: 4 },
      ],
    }),
  );
});

test('permits explicitly allowlisted internal relay hosts via ALLOWED_LLM_HOSTS', async () => {
  const result = await validateOutboundLlmUrl('http://172.17.0.1:3000/v1/', {
    allowedHosts: ['172.17.0.1'],
  });
  assert.equal(result, 'http://172.17.0.1:3000/v1');
});
