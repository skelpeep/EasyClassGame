import dns from 'node:dns/promises';
import net from 'node:net';
import { config } from '../config.js';

export type LookupFn = (
  hostname: string,
) => Promise<Array<{ address: string; family: number }>>;

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

function isBlockedIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return true;

  const first = (n >>> 24) & 0xff;
  const second = (n >>> 16) & 0xff;
  const third = (n >>> 8) & 0xff;

  if (first === 0) return true; // 0.0.0.0/8 (this network)
  if (first === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (first === 127) return true; // 127.0.0.0/8 (loopback)
  if (first === 169 && second === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (first === 192 && second === 0 && third === 0) return true; // 192.0.0.0/24 (IETF protocol)
  if (first === 192 && second === 0 && third === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (first === 192 && second === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (first === 198 && (second === 18 || second === 19)) return true; // 198.18.0.0/15 (benchmark)
  if (first === 198 && second === 51 && third === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (first === 203 && second === 0 && third === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (first >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved/broadcast

  return false;
}

function expandIpv6(ip: string): number[] | null {
  const clean = ip.toLowerCase().split('%')[0];
  if (!clean) return null;

  // Handle IPv4-embedded suffix (e.g. ::ffff:127.0.0.1)
  let normalized = clean;
  const lastColon = clean.lastIndexOf(':');
  if (lastColon !== -1 && clean.slice(lastColon + 1).includes('.')) {
    const v4Int = ipv4ToInt(clean.slice(lastColon + 1));
    if (v4Int === null) return null;
    const hi = ((v4Int >>> 16) & 0xffff).toString(16);
    const lo = (v4Int & 0xffff).toString(16);
    normalized = `${clean.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = normalized.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = halves.length === 2 ? 8 - (left.length + right.length) : 0;
  if (missing < 0 || (halves.length === 1 && left.length !== 8)) return null;

  const groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  if (groups.length !== 8) return null;

  const out: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    out.push(parseInt(g, 16));
  }
  return out;
}

function isBlockedIpv6(ip: string): boolean {
  const groups = expandIpv6(ip);
  if (!groups) return true;

  const allZeroPrefix6 =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0;

  // Unspecified (::) and loopback (::1)
  if (allZeroPrefix6 && groups[6] === 0 && (groups[7] === 0 || groups[7] === 1)) {
    return true;
  }

  // IPv4-mapped IPv6 (::ffff:a.b.c.d) or IPv4-compatible (::a.b.c.d)
  const isV4Mapped =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff;
  if (isV4Mapped || allZeroPrefix6) {
    const v4 = `${(groups[6] >>> 8) & 0xff}.${groups[6] & 0xff}.${(groups[7] >>> 8) & 0xff}.${groups[7] & 0xff}`;
    return isBlockedIpv4(v4);
  }

  // Unique local addresses fc00::/7
  if ((groups[0] & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((groups[0] & 0xffc0) === 0xfe80) return true;
  // Deprecated site-local fec0::/10
  if ((groups[0] & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8
  if ((groups[0] & 0xff00) === 0xff00) return true;
  // Documentation 2001:db8::/32
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true;

  return false;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) return isBlockedIpv6(ip);
  return true;
}

function stripBrackets(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

function isDisallowedHostname(hostname: string): boolean {
  if (!hostname) return true;
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    return true;
  }
  return false;
}

/**
 * Validates an upstream LLM Base URL to prevent SSRF attacks against localhost,
 * private networks, link-local addresses, and cloud metadata endpoints.
 * Operators who intentionally use an internal relay can allowlist its hostname/IP
 * via ALLOWED_LLM_HOSTS.
 */
export async function validateOutboundLlmUrl(
  rawUrl: string,
  options: {
    allowedHosts?: readonly string[];
    lookup?: LookupFn;
  } = {},
): Promise<string> {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('请填写有效的模型 API Base URL');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('模型 API Base URL 格式无效');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('模型 API Base URL 仅支持 http 或 https 协议');
  }

  if (parsed.username || parsed.password) {
    throw new Error('模型 API Base URL 不允许包含认证凭据');
  }

  const hostname = stripBrackets(parsed.hostname);
  const allowedHosts = new Set(
    (options.allowedHosts ?? config.allowedLlmHosts).map((h) => stripBrackets(h.trim())),
  );

  if (allowedHosts.has(hostname)) {
    return trimmed;
  }

  if (isDisallowedHostname(hostname)) {
    throw new Error(`不允许访问内网或本机地址: ${hostname}`);
  }

  const ipVersion = net.isIP(hostname);
  if (ipVersion !== 0) {
    if (isBlockedIpAddress(hostname)) {
      throw new Error(`不允许访问内网或保留 IP 地址: ${hostname}`);
    }
    return trimmed;
  }

  const lookupFn: LookupFn =
    options.lookup ?? ((host) => dns.lookup(host, { all: true, verbatim: true }));

  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookupFn(hostname);
  } catch {
    throw new Error(`无法解析模型服务域名: ${hostname}`);
  }

  if (!records || records.length === 0) {
    throw new Error(`无法解析模型服务域名: ${hostname}`);
  }

  for (const record of records) {
    if (isBlockedIpAddress(record.address)) {
      throw new Error(`目标域名 ${hostname} 解析到了受限内网或保留地址，已拒绝请求`);
    }
  }

  return trimmed;
}
