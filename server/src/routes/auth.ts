import crypto from 'node:crypto';
import { Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import { getDb, withTransaction } from '../db/index.js';
import {
  AUTH_COOKIE_NAME,
  createSessionToken,
  findUserById,
  getUserTokenVersion,
  requireAuth,
  type AuthVariables,
} from '../middleware/auth.js';
import {
  createRateLimiter,
  getClientIp,
  LoginFailureGuard,
} from '../middleware/rate-limit.js';
import { hashPassword, verifyPassword } from '../services/auth.js';
import { getUserLedger } from '../services/credits.js';
import { getSystemSettings } from '../services/settings.js';
import { config } from '../config.js';

export const authRoutes = new Hono<{ Variables: AuthVariables }>();

const loginIpLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 30,
  keyPrefix: 'login-ip',
});

const registerIpLimiter = createRateLimiter({
  windowMs: 60 * 60_000,
  max: 15,
  keyPrefix: 'register-ip',
});

const changePasswordLimiter = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 10,
  keyPrefix: 'chpwd-ip',
});

const loginFailureGuard = new LoginFailureGuard(10 * 60_000, 8);

function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function setSessionCookie(c: Parameters<typeof setCookie>[0], token: string) {
  setCookie(c, AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: config.nodeEnv === 'production' && process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: 60 * 60 * 24 * 14,
  });
}

authRoutes.get('/public-info', (c) => {
  const settings = getSystemSettings();
  return c.json({
    allowRegistration: settings.allowRegistration,
    initialRegisterCredits: settings.initialRegisterCredits,
    requireInviteCode: Boolean(settings.registrationInviteCode.trim()),
  });
});

authRoutes.post('/register', registerIpLimiter, async (c) => {
  const settings = getSystemSettings();
  if (!settings.allowRegistration) {
    return c.json({ error: '当前暂未开放新用户注册，请联系管理员' }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const expectedInvite = settings.registrationInviteCode.trim();
  if (expectedInvite) {
    const providedInvite = String(body?.inviteCode ?? '').trim();
    if (!providedInvite || !safeStringEqual(providedInvite, expectedInvite)) {
      return c.json({ error: '注册邀请码不正确，请联系学校管理员获取' }, 403);
    }
  }

  const username = String(body?.username ?? '').trim();
  const password = String(body?.password ?? '');
  const displayName = String(body?.displayName ?? username).trim();
  const allowedSubjects = new Set(['', '数学', '语文', '英语', '科学', '通用']);
  const rawSubject = String(body?.subject ?? '').trim();
  const subject = allowedSubjects.has(rawSubject) ? rawSubject : '';

  if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]{2,24}$/.test(username)) {
    return c.json({ error: '登录用户名需为 2~24 位中英文、数字或下划线' }, 400);
  }
  if (!displayName || displayName.length > 40) {
    return c.json({ error: '显示名称需为 1~40 个字符' }, 400);
  }
  if (password.length < 6 || password.length > 64) {
    return c.json({ error: '密码长度需在 6~64 位之间' }, 400);
  }

  const db = getDb();
  const existing = db
    .prepare(`SELECT id FROM users WHERE username = ?`)
    .get(username) as { id: number } | undefined;
  if (existing) {
    return c.json({ error: '该用户名已被注册' }, 409);
  }

  const passwordHash = hashPassword(password);
  const initialCredits = settings.initialRegisterCredits;

  const userId = withTransaction((tx) => {
    const res = tx
      .prepare(
        `INSERT INTO users (username, display_name, password_hash, role, subject, credits, is_active) VALUES (?, ?, ?, 'teacher', ?, ?, 1)`,
      )
      .run(username, displayName, passwordHash, subject, initialCredits);
    const id = Number(res.lastInsertRowid);
    if (initialCredits > 0) {
      tx.prepare(
        `INSERT INTO credit_ledger (user_id, action_type, delta_credits, balance_after, remark) VALUES (?, 'register_bonus', ?, ?, '新用户注册赠送积分')`,
      ).run(id, initialCredits, initialCredits);
    }
    return id;
  });

  const user = findUserById(userId)!;
  const token = await createSessionToken(user.id, getUserTokenVersion(user.id));
  setSessionCookie(c, token);

  return c.json({ user });
});

authRoutes.post('/login', loginIpLimiter, async (c) => {
  const body = await c.req.json().catch(() => null);
  const username = String(body?.username ?? '').trim();
  const password = String(body?.password ?? '');

  if (!username || !password) {
    return c.json({ error: '请输入用户名和密码' }, 400);
  }

  const clientIp = getClientIp(c);
  const guard = loginFailureGuard.checkBlocked(clientIp, username);
  if (guard.blocked) {
    c.header('Retry-After', String(guard.retryAfterSec));
    return c.json(
      {
        error: `该账号密码错误次数过多，请 ${guard.retryAfterSec} 秒后再试`,
        retryAfterSec: guard.retryAfterSec,
      },
      429,
    );
  }

  const db = getDb();
  const row = db
    .prepare(`SELECT id, password_hash, is_active FROM users WHERE username = ?`)
    .get(username) as { id: number; password_hash: string; is_active: number } | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    loginFailureGuard.recordFailure(clientIp, username);
    return c.json({ error: '用户名或密码错误' }, 401);
  }
  if (row.is_active !== 1) {
    return c.json({ error: '该账号已被禁用，请联系管理员' }, 403);
  }

  loginFailureGuard.clear(clientIp, username);
  const user = findUserById(row.id)!;
  const token = await createSessionToken(user.id, getUserTokenVersion(user.id));
  setSessionCookie(c, token);

  return c.json({ user });
});

authRoutes.post('/logout', (c) => {
  deleteCookie(c, AUTH_COOKIE_NAME, { path: '/' });
  return c.json({ ok: true });
});

authRoutes.get('/me', requireAuth, (c) => {
  return c.json({ user: c.get('user') });
});

authRoutes.post('/change-password', requireAuth, changePasswordLimiter, async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const currentPassword = String(body?.currentPassword ?? '');
  const newPassword = String(body?.newPassword ?? '');

  if (!currentPassword || !newPassword) {
    return c.json({ error: '请填写当前密码和新密码' }, 400);
  }
  if (newPassword.length < 6 || newPassword.length > 64) {
    return c.json({ error: '新密码长度需在 6~64 位之间' }, 400);
  }
  if (currentPassword === newPassword) {
    return c.json({ error: '新密码不能与当前密码相同' }, 400);
  }

  const db = getDb();
  const row = db
    .prepare(`SELECT password_hash FROM users WHERE id = ?`)
    .get(user.id) as { password_hash: string } | undefined;
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    return c.json({ error: '当前密码不正确' }, 400);
  }

  const nextHash = hashPassword(newPassword);
  db.prepare(
    `UPDATE users SET password_hash = ?, token_version = token_version + 1, password_reset_required = 0 WHERE id = ?`,
  ).run(nextHash, user.id);

  // Refresh session token with incremented token_version (immediately invalidates old cookies on other devices)
  const token = await createSessionToken(user.id, getUserTokenVersion(user.id));
  setSessionCookie(c, token);

  return c.json({ ok: true });
});

authRoutes.patch('/profile', requireAuth, async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const allowed = new Set(['', '数学', '语文', '英语', '科学', '通用']);
  const displayName = String(body?.displayName ?? user.displayName).trim();
  const subject = String(body?.subject ?? user.subject).trim();
  if (!displayName || displayName.length > 40) {
    return c.json({ error: '显示名称需为 1~40 个字符' }, 400);
  }
  if (!allowed.has(subject)) {
    return c.json({ error: '无效的学科选项' }, 400);
  }
  const db = getDb();
  db.prepare(`UPDATE users SET display_name = ?, subject = ? WHERE id = ?`).run(displayName, subject, user.id);
  const updated = findUserById(user.id)!;
  return c.json({ user: updated });
});

authRoutes.get('/ledger', requireAuth, (c) => {
  const user = c.get('user');
  return c.json({ items: getUserLedger(user.id, 50) });
});
