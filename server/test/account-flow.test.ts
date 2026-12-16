import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Hono } from 'hono';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teacher-gen-account-test-'));
process.env.DATA_DIR = tmpDir;
process.env.NODE_ENV = 'test';
process.env.ADMIN_USERNAME = 'admin_seed';
process.env.ADMIN_PASSWORD = 'SeedAdminPassword123!';

const { getDb } = await import('../src/db/index.js');
const { adminRoutes } = await import('../src/routes/admin.js');
const { authRoutes } = await import('../src/routes/auth.js');
const { AUTH_COOKIE_NAME, createSessionToken, requireAuth } = await import(
  '../src/middleware/auth.js'
);

const app = new Hono();
app.route('/api/auth', authRoutes);
app.route('/api/admin', adminRoutes);
app.get('/api/protected-check', requireAuth, (c) => c.json({ ok: true }));

test.after(() => {
  try {
    getDb().close();
  } catch {
    // ignore
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('initial seeded admin has non-empty display_name in database', () => {
  const db = getDb();
  const row = db
    .prepare(`SELECT username, display_name FROM users WHERE username = ?`)
    .get('admin_seed') as { username: string; display_name: string } | undefined;
  assert.ok(row);
  assert.equal(row.display_name, 'admin_seed');
});

test('admin cannot reset own password via user management endpoint', async () => {
  const db = getDb();
  const adminRow = db
    .prepare(`SELECT id, token_version FROM users WHERE username = 'admin_seed'`)
    .get() as { id: number; token_version: number };
  const token = await createSessionToken(adminRow.id, adminRow.token_version);

  const res = await app.request(`/api/admin/users/${adminRow.id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: `${AUTH_COOKIE_NAME}=${token}`,
    },
    body: JSON.stringify({ newPassword: 'AnotherPassword123' }),
  });

  assert.equal(res.status, 400);
  const json = (await res.json()) as { error?: string };
  assert.match(json.error ?? '', /不能在用户列表重置当前管理员自己/);
});

test('user with mustChangePassword is blocked from normal routes until password is changed', async () => {
  const db = getDb();
  const adminRow = db
    .prepare(`SELECT id, token_version FROM users WHERE username = 'admin_seed'`)
    .get() as { id: number; token_version: number };
  const adminToken = await createSessionToken(adminRow.id, adminRow.token_version);

  const createRes = await app.request('/api/admin/users', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: `${AUTH_COOKIE_NAME}=${adminToken}`,
    },
    body: JSON.stringify({
      username: 'teacher_temp',
      displayName: '王老师',
      password: 'TempPassword123',
      credits: 50,
    }),
  });
  assert.equal(createRes.status, 200);
  const created = (await createRes.json()) as { id: number };
  const teacherToken = await createSessionToken(created.id, 0);

  // Blocked from protected endpoints
  const blockedRes = await app.request('/api/protected-check', {
    headers: { Cookie: `${AUTH_COOKIE_NAME}=${teacherToken}` },
  });
  assert.equal(blockedRes.status, 403);

  // Allowed to fetch /api/auth/me
  const meRes = await app.request('/api/auth/me', {
    headers: { Cookie: `${AUTH_COOKIE_NAME}=${teacherToken}` },
  });
  assert.equal(meRes.status, 200);
  const meJson = (await meRes.json()) as { user: { mustChangePassword: boolean; displayName: string } };
  assert.equal(meJson.user.mustChangePassword, true);
  assert.equal(meJson.user.displayName, '王老师');

  // Allowed to change password and then access protected endpoints with refreshed cookie
  const changeRes = await app.request('/api/auth/change-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: `${AUTH_COOKIE_NAME}=${teacherToken}`,
    },
    body: JSON.stringify({
      currentPassword: 'TempPassword123',
      newPassword: 'MyNewStrongPassword123',
    }),
  });
  assert.equal(changeRes.status, 200);
  const setCookieHeader = changeRes.headers.get('set-cookie') ?? '';
  const match = setCookieHeader.match(new RegExp(`${AUTH_COOKIE_NAME}=([^;]+)`));
  assert.ok(match, 'expected refreshed auth cookie');

  const okRes = await app.request('/api/protected-check', {
    headers: { Cookie: `${AUTH_COOKIE_NAME}=${match[1]}` },
  });
  assert.equal(okRes.status, 200);
});
