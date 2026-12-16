import type { Context, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import { sign, verify } from 'hono/jwt';
import type { UserInfo } from '@teacher-gen/shared';
import { config } from '../config.js';
import { getDb } from '../db/index.js';

export const AUTH_COOKIE_NAME = 'tg_session';

export interface AuthVariables {
  user: UserInfo;
}

export async function createSessionToken(userId: number, tokenVersion = 0): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14; // 14 days
  return sign({ sub: userId, tv: tokenVersion, exp }, config.jwtSecret, 'HS256');
}

export function getUserTokenVersion(userId: number): number {
  const db = getDb();
  const row = db
    .prepare(`SELECT token_version FROM users WHERE id = ?`)
    .get(userId) as { token_version?: number } | undefined;
  return Number(row?.token_version ?? 0);
}

export function findUserById(userId: number): UserInfo | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, username, display_name, password_reset_required, role, subject, credits, is_active, created_at FROM users WHERE id = ?`,
    )
    .get(userId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: Number(row.id),
    username: String(row.username),
    displayName: String(row.display_name || row.username),
    mustChangePassword: Number(row.password_reset_required) === 1,
    role: row.role as UserInfo['role'],
    subject: (String(row.subject ?? '') as UserInfo['subject']) || '',
    credits: Math.round(Number(row.credits) * 100) / 100,
    isActive: Number(row.is_active) === 1,
    createdAt: String(row.created_at),
  };
}

export async function requireAuth(c: Context<{ Variables: AuthVariables }>, next: Next) {
  const token = getCookie(c, AUTH_COOKIE_NAME);
  if (!token) {
    return c.json({ error: '请先登录' }, 401);
  }
  try {
    const payload = await verify(token, config.jwtSecret, 'HS256');
    const userId = Number(payload.sub);
    const tokenTv = Number(payload.tv ?? 0);
    const currentTv = getUserTokenVersion(userId);
    if (tokenTv !== currentTv) {
      return c.json({ error: '密码已变更，请重新登录' }, 401);
    }
    const user = findUserById(userId);
    if (!user) {
      return c.json({ error: '登录已失效，请重新登录' }, 401);
    }
    if (!user.isActive) {
      return c.json({ error: '账号已被禁用，请联系管理员' }, 403);
    }
    const passwordChangeAllowedPaths = new Set([
      '/api/auth/me',
      '/api/auth/change-password',
    ]);
    if (user.mustChangePassword && !passwordChangeAllowedPaths.has(c.req.path)) {
      return c.json({ error: '请先修改临时密码后再继续使用', mustChangePassword: true }, 403);
    }
    c.set('user', user);
    await next();
  } catch {
    return c.json({ error: '登录凭证无效，请重新登录' }, 401);
  }
}

export async function requireAdmin(c: Context<{ Variables: AuthVariables }>, next: Next) {
  const user = c.get('user');
  if (!user || user.role !== 'admin') {
    return c.json({ error: '仅管理员可访问' }, 403);
  }
  await next();
}
