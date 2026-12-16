import { Hono } from 'hono';
import {
  getTemplateById,
  type AdminGameOption,
  type AdminStats,
  type AvailableModelInfo,
  type CreditLedgerItem,
  type TemplateDemo,
  type UserInfo,
} from '@teacher-gen/shared';
import { getDb, withTransaction } from '../db/index.js';
import { requireAdmin, requireAuth, type AuthVariables } from '../middleware/auth.js';
import { adminAdjustCredits, roundCredits } from '../services/credits.js';
import { deleteModelPricing, listModelPricing, upsertModelPricing } from '../services/pricing.js';
import { getSystemSettings, maskApiKey, updateSystemSettings } from '../services/settings.js';
import { hashPassword } from '../services/auth.js';
import { validateOutboundLlmUrl } from '../services/url-guard.js';

export const adminRoutes = new Hono<{ Variables: AuthVariables }>();

adminRoutes.use('*', requireAuth, requireAdmin);

adminRoutes.get('/stats', (c) => {
  const db = getDb();
  const totalUsers = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM users`).get() as { c: number }).c,
  );
  const totalGames = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM games`).get() as { c: number }).c,
  );
  const totalVersions = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM game_versions`).get() as { c: number }).c,
  );
  const tokenRow = db
    .prepare(
      `SELECT COALESCE(SUM(prompt_tokens), 0) AS pt,
              COALESCE(SUM(cached_tokens), 0) AS cat,
              COALESCE(SUM(completion_tokens), 0) AS ct,
              COALESCE(SUM(credits_cost), 0) AS cc
       FROM game_versions`,
    )
    .get() as { pt: number; cat: number; ct: number; cc: number };

  const todayTokensRow = db
    .prepare(
      `SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS tt
       FROM game_versions
       WHERE date(created_at) = date('now')`,
    )
    .get() as { tt: number };

  const todayGamesRow = db
    .prepare(`SELECT COUNT(*) AS tg FROM games WHERE date(created_at) = date('now')`)
    .get() as { tg: number };

  const stats: AdminStats = {
    totalUsers,
    totalGames,
    totalVersions,
    totalPromptTokens: Number(tokenRow.pt),
    totalCachedTokens: Number(tokenRow.cat),
    totalCompletionTokens: Number(tokenRow.ct),
    totalCreditsSpent: roundCredits(Number(tokenRow.cc)),
    todayTokens: Number(todayTokensRow.tt),
    todayGames: Number(todayGamesRow.tg),
  };

  return c.json({ stats });
});

adminRoutes.get('/users', (c) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.password_reset_required, u.role, u.credits, u.is_active, u.created_at,
              (SELECT COUNT(*) FROM games g WHERE g.user_id = u.id) AS game_count,
              (SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0) FROM credit_ledger l WHERE l.user_id = u.id) AS total_tokens
       FROM users u
       ORDER BY u.id DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  const users = rows.map((r) => ({
    id: Number(r.id),
    username: String(r.username),
    displayName: String(r.display_name || r.username),
    mustChangePassword: Number(r.password_reset_required) === 1,
    role: r.role as UserInfo['role'],
    credits: roundCredits(Number(r.credits)),
    isActive: Number(r.is_active) === 1,
    createdAt: String(r.created_at),
    gameCount: Number(r.game_count),
    totalTokens: Number(r.total_tokens),
  }));

  return c.json({ users });
});

adminRoutes.post('/users', async (c) => {
  const body = await c.req.json().catch(() => null);
  const username = String(body?.username ?? '').trim();
  const password = String(body?.password ?? '');
  const displayName = String(body?.displayName ?? username).trim();
  const credits = Math.max(0, Math.round(Number(body?.credits ?? 100)));
  const role = body?.role === 'admin' ? 'admin' : 'teacher';

  if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]{2,24}$/.test(username) || password.length < 6 || password.length > 64) {
    return c.json({ error: '登录用户名需为 2~24 位中英文、数字或下划线，密码需为 6~64 位' }, 400);
  }
  if (!displayName || displayName.length > 40) {
    return c.json({ error: '显示名称需为 1~40 个字符' }, 400);
  }

  try {
    const newId = withTransaction((db) => {
      const existing = db.prepare(`SELECT id FROM users WHERE username = ?`).get(username);
      if (existing) {
        return null;
      }

      const res = db
        .prepare(
          `INSERT INTO users (username, display_name, password_hash, password_reset_required, role, credits, is_active) VALUES (?, ?, ?, 1, ?, ?, 1)`,
        )
        .run(username, displayName, hashPassword(password), role, credits);

      const insertedId = Number(res.lastInsertRowid);
      if (credits > 0) {
        db.prepare(
          `INSERT INTO credit_ledger (user_id, action_type, delta_credits, balance_after, remark) VALUES (?, 'admin_adjust', ?, ?, '管理员创建账号初始积分')`,
        ).run(insertedId, credits, credits);
      }
      return insertedId;
    });

    if (newId === null) {
      return c.json({ error: '用户名已存在' }, 409);
    }

    return c.json({ ok: true, id: newId });
  } catch (err) {
    if (err instanceof Error && /UNIQUE/i.test(err.message)) {
      return c.json({ error: '用户名已存在' }, 409);
    }
    return c.json({ error: err instanceof Error ? err.message : '创建用户失败' }, 500);
  }
});

adminRoutes.patch('/users/:id', async (c) => {
  const userId = Number(c.req.param('id'));
  if (!Number.isInteger(userId) || userId <= 0) {
    return c.json({ error: '无效的用户 ID' }, 400);
  }
  const currentAdmin = c.get('user');
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return c.json({ error: '无效请求参数' }, 400);
  }

  if (body.isActive !== undefined && userId === currentAdmin.id && !body.isActive) {
    return c.json({ error: '不能禁用当前管理员自己' }, 400);
  }

  const hasNewPassword = typeof body.newPassword === 'string' && body.newPassword.length > 0;
  if (hasNewPassword && userId === currentAdmin.id) {
    return c.json({ error: '不能在用户列表重置当前管理员自己的密码，请使用右上角「修改密码」' }, 400);
  }
  if (hasNewPassword && (body.newPassword.length < 6 || body.newPassword.length > 64)) {
    return c.json({ error: '新密码长度需在 6~64 位之间' }, 400);
  }

  const found = withTransaction((db) => {
    const existing = db.prepare(`SELECT id FROM users WHERE id = ?`).get(userId);
    if (!existing) return false;

    if (body.isActive !== undefined) {
      db.prepare(`UPDATE users SET is_active = ? WHERE id = ?`).run(body.isActive ? 1 : 0, userId);
    }
    if (hasNewPassword) {
      db.prepare(
        `UPDATE users SET password_hash = ?, token_version = token_version + 1, password_reset_required = 1 WHERE id = ?`,
      ).run(hashPassword(body.newPassword), userId);
    }
    return true;
  });

  if (!found) {
    return c.json({ error: '用户不存在' }, 404);
  }
  return c.json({ ok: true });
});

adminRoutes.post('/credits', async (c) => {
  const body = await c.req.json().catch(() => null);
  const userId = Number(body?.userId);
  const delta = Number(body?.delta);
  const remark = String(body?.remark ?? '').trim();

  if (!Number.isFinite(userId) || !Number.isFinite(delta) || delta === 0) {
    return c.json({ error: '请输入有效的用户和积分变动值' }, 400);
  }

  try {
    const result = adminAdjustCredits({
      userId,
      delta,
      remark: remark || (delta > 0 ? '管理员充值积分' : '管理员扣减积分'),
    });
    return c.json({ ok: true, balanceAfter: result.balanceAfter });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '操作失败' }, 400);
  }
});

adminRoutes.get('/ledger', (c) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT l.id, l.user_id, u.username, l.game_id, l.action_type, l.delta_credits,
              l.balance_after, l.prompt_tokens, l.cached_tokens, l.cache_write_tokens,
              l.completion_tokens, l.reasoning_tokens, l.model_name, l.official_yuan,
              l.remark, l.created_at
       FROM credit_ledger l
       LEFT JOIN users u ON u.id = l.user_id
       ORDER BY l.id DESC
       LIMIT 100`,
    )
    .all() as Array<Record<string, unknown>>;

  const items: CreditLedgerItem[] = rows.map((r) => ({
    id: Number(r.id),
    userId: Number(r.user_id),
    username: String(r.username ?? ''),
    gameId: (r.game_id as string | null) ?? null,
    actionType: r.action_type as CreditLedgerItem['actionType'],
    deltaCredits: roundCredits(Number(r.delta_credits)),
    balanceAfter: roundCredits(Number(r.balance_after)),
    promptTokens: Number(r.prompt_tokens),
    cachedTokens: Number(r.cached_tokens ?? 0),
    cacheWriteTokens: Number(r.cache_write_tokens ?? 0),
    completionTokens: Number(r.completion_tokens),
    reasoningTokens: Number(r.reasoning_tokens ?? 0),
    modelName: String(r.model_name ?? ''),
    officialYuan: Number(r.official_yuan ?? 0),
    remark: String(r.remark ?? ''),
    createdAt: String(r.created_at),
  }));

  return c.json({ items });
});

adminRoutes.get('/settings', (c) => {
  const s = getSystemSettings();
  return c.json({
    settings: {
      ...s,
      llmApiKey: maskApiKey(s.llmApiKey),
      hasApiKey: Boolean(s.llmApiKey),
      planLlmApiKey: maskApiKey(s.planLlmApiKey),
      hasPlanApiKey: Boolean(s.planLlmApiKey),
    },
  });
});

adminRoutes.put('/settings', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return c.json({ error: '无效配置' }, 400);
  }

  const nextPatch = { ...body } as Record<string, unknown>;
  try {
    if (typeof nextPatch.llmBaseUrl === 'string' && nextPatch.llmBaseUrl.trim()) {
      nextPatch.llmBaseUrl = await validateOutboundLlmUrl(nextPatch.llmBaseUrl);
    }
    if (typeof nextPatch.planLlmBaseUrl === 'string' && nextPatch.planLlmBaseUrl.trim()) {
      nextPatch.planLlmBaseUrl = await validateOutboundLlmUrl(nextPatch.planLlmBaseUrl);
    }
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '无效的模型接口地址' }, 400);
  }

  const updated = updateSystemSettings(nextPatch);
  return c.json({
    settings: {
      ...updated,
      llmApiKey: maskApiKey(updated.llmApiKey),
      hasApiKey: Boolean(updated.llmApiKey),
      planLlmApiKey: maskApiKey(updated.planLlmApiKey),
      hasPlanApiKey: Boolean(updated.planLlmApiKey),
    },
  });
});

adminRoutes.post('/test-llm', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const current = getSystemSettings();
  const isPlan = body?.target === 'plan';

  const fallbackBaseUrl = isPlan
    ? current.planLlmBaseUrl || current.llmBaseUrl
    : current.llmBaseUrl;
  const fallbackApiKey = isPlan
    ? current.planLlmApiKey || current.llmApiKey
    : current.llmApiKey;

  const baseUrl = String(body?.llmBaseUrl || fallbackBaseUrl).replace(/\/+$/, '');
  const apiKey =
    body?.llmApiKey && !String(body.llmApiKey).includes('••••')
      ? String(body.llmApiKey).trim()
      : fallbackApiKey;
  const model = String(
    body?.llmModel || (isPlan ? current.planLlmModel || current.llmModel : current.llmModel),
  ).trim();

  if (!baseUrl || !apiKey || !model) {
    return c.json({ ok: false, error: '请先填写完整的 Base URL、API Key 和模型名称' }, 400);
  }

  let validatedBaseUrl: string;
  try {
    validatedBaseUrl = await validateOutboundLlmUrl(baseUrl);
  } catch (err) {
    return c.json(
      { ok: false, error: err instanceof Error ? err.message : '模型 Base URL 不合法' },
      400,
    );
  }

  try {
    const doFetch = (withReasoningNone: boolean) =>
      fetch(`${validatedBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: '回复 OK 两个字母即可。' }],
          max_tokens: 32,
          stream: true,
          ...(withReasoningNone ? { reasoning_effort: 'none' } : {}),
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
      });

    let res = await doFetch(true);
    if (!res.ok && res.status === 400) {
      res = await doFetch(false);
    }

    if (!res.ok) {
      const text = await res.text();
      return c.json(
        { ok: false, error: `上游返回 HTTP ${res.status}: ${text.slice(0, 300)}` },
        400,
      );
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const reply = json.choices?.[0]?.message?.content ?? 'OK';
      return c.json({ ok: true, model, reply, usage: json.usage ?? null });
    }

    // Parse SSE stream chunks so proxies with short non-stream TTFB limits never 524
    let reply = '';
    let usage: Record<string, unknown> | null = null;
    if (res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
              usage?: Record<string, unknown>;
            };
            const piece =
              parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content ?? '';
            if (typeof piece === 'string') reply += piece;
            if (parsed.usage) usage = parsed.usage;
          } catch {
            // ignore non-JSON SSE lines
          }
        }
      }
    }
    return c.json({ ok: true, model, reply: reply.trim() || 'OK', usage });
  } catch (err) {
    return c.json(
      { ok: false, error: err instanceof Error ? err.message : '网络请求失败' },
      400,
    );
  }
});

/**
 * Completed games across the platform (for binding Game Market playable demos).
 */
adminRoutes.get('/games', (c) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT g.id, g.title, g.short_code, g.play_count, g.updated_at, u.username
       FROM games g
       LEFT JOIN users u ON u.id = g.user_id
       WHERE g.current_version_id IS NOT NULL
       ORDER BY g.updated_at DESC, g.created_at DESC
       LIMIT 200`,
    )
    .all() as Array<Record<string, unknown>>;

  const games: AdminGameOption[] = rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    shortCode: String(r.short_code),
    username: String(r.username ?? ''),
    playCount: Number(r.play_count),
    updatedAt: String(r.updated_at),
  }));

  return c.json({ games });
});

adminRoutes.get('/template-demos', (c) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT d.template_id, d.game_id, d.updated_at, g.short_code, g.title
       FROM template_demos d
       JOIN games g ON g.id = d.game_id
       WHERE g.current_version_id IS NOT NULL`,
    )
    .all() as Array<Record<string, unknown>>;

  const demos: Record<string, TemplateDemo> = {};
  for (const r of rows) {
    const templateId = String(r.template_id);
    demos[templateId] = {
      templateId,
      gameId: String(r.game_id),
      shortCode: String(r.short_code),
      title: String(r.title),
      updatedAt: String(r.updated_at),
    };
  }
  return c.json({ demos });
});

adminRoutes.put('/template-demos/:templateId', async (c) => {
  const templateId = c.req.param('templateId').trim();
  const tpl = getTemplateById(templateId);
  if (!tpl) {
    return c.json({ error: '无效的模板 ID' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const gameId = String(body?.gameId ?? '').trim();
  if (!gameId) {
    return c.json({ error: '请选择一个已完成的游戏作为示范样板' }, 400);
  }

  const db = getDb();
  const game = db
    .prepare(
      `SELECT id, title, short_code, current_version_id FROM games WHERE id = ?`,
    )
    .get(gameId) as Record<string, unknown> | undefined;
  if (!game || !game.current_version_id) {
    return c.json({ error: '目标游戏不存在或尚未生成成品代码' }, 400);
  }

  db.prepare(
    `INSERT INTO template_demos (template_id, game_id, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(template_id) DO UPDATE SET game_id = excluded.game_id, updated_at = datetime('now')`,
  ).run(templateId, gameId);

  const row = db
    .prepare(
      `SELECT d.template_id, d.game_id, d.updated_at, g.short_code, g.title
       FROM template_demos d
       JOIN games g ON g.id = d.game_id
       WHERE d.template_id = ?`,
    )
    .get(templateId) as Record<string, unknown>;

  const demo: TemplateDemo = {
    templateId: String(row.template_id),
    gameId: String(row.game_id),
    shortCode: String(row.short_code),
    title: String(row.title),
    updatedAt: String(row.updated_at),
  };

  return c.json({ ok: true, demo });
});

adminRoutes.delete('/template-demos/:templateId', (c) => {
  const templateId = c.req.param('templateId').trim();
  const db = getDb();
  db.prepare(`DELETE FROM template_demos WHERE template_id = ?`).run(templateId);
  return c.json({ ok: true });
});

/**
 * Independent per-model pricing table (official RMB / 1M tokens).
 */
adminRoutes.get('/model-pricing', (c) => {
  return c.json({ items: listModelPricing() });
});

adminRoutes.put('/model-pricing', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return c.json({ error: '无效的价格数据' }, 400);
  }
  try {
    const item = upsertModelPricing({
      model: String(body.model ?? ''),
      inputPerM: Number(body.inputPerM ?? 0),
      cacheHitPerM: Number(body.cacheHitPerM ?? 0),
      cacheWritePerM: Number(body.cacheWritePerM ?? body.inputPerM ?? 0),
      outputPerM: Number(body.outputPerM ?? 0),
      note: typeof body.note === 'string' ? body.note : '',
    });
    return c.json({ ok: true, item, items: listModelPricing() });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '保存失败' }, 400);
  }
});

adminRoutes.delete('/model-pricing/:model', (c) => {
  const model = decodeURIComponent(c.req.param('model')).trim();
  deleteModelPricing(model);
  return c.json({ ok: true, items: listModelPricing() });
});

/**
 * Queries upstream OpenAI-compatible GET /models (i.e. /v1/models) to inspect available models.
 */
adminRoutes.post('/list-models', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const current = getSystemSettings();
  const isPlan = body?.target === 'plan';

  const fallbackBaseUrl = isPlan
    ? current.planLlmBaseUrl || current.llmBaseUrl
    : current.llmBaseUrl;
  const fallbackApiKey = isPlan
    ? current.planLlmApiKey || current.llmApiKey
    : current.llmApiKey;

  const baseUrl = String(body?.llmBaseUrl || fallbackBaseUrl).replace(/\/+$/, '');
  const apiKey =
    body?.llmApiKey && !String(body.llmApiKey).includes('••••')
      ? String(body.llmApiKey).trim()
      : fallbackApiKey;

  if (!baseUrl || !apiKey) {
    return c.json({ ok: false, error: '请先填写 Base URL 和 API Key' }, 400);
  }

  let validatedBaseUrl: string;
  try {
    validatedBaseUrl = await validateOutboundLlmUrl(baseUrl);
  } catch (err) {
    return c.json(
      { ok: false, error: err instanceof Error ? err.message : '模型 Base URL 不合法' },
      400,
    );
  }

  try {
    const res = await fetch(`${validatedBaseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return c.json(
        { ok: false, error: `获取模型列表失败 (HTTP ${res.status}): ${text.slice(0, 260)}` },
        400,
      );
    }

    const json = (await res.json()) as {
      data?: Array<{ id?: string; owned_by?: string }>;
      models?: Array<{ id?: string; name?: string; owned_by?: string }>;
    };

    const rawList = Array.isArray(json.data)
      ? json.data
      : Array.isArray(json.models)
        ? json.models
        : [];

    const seen = new Set<string>();
    const models: AvailableModelInfo[] = [];
    for (const m of rawList) {
      const id = String(m?.id ?? (m as { name?: string })?.name ?? '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      models.push({
        id,
        ownedBy: m?.owned_by ? String(m.owned_by) : undefined,
      });
    }
    models.sort((a, b) => a.id.localeCompare(b.id));

    return c.json({ ok: true, count: models.length, models });
  } catch (err) {
    return c.json(
      { ok: false, error: err instanceof Error ? err.message : '拉取可用模型失败' },
      400,
    );
  }
});
