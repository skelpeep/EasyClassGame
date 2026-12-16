import crypto from 'node:crypto';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import {
  extractGameData,
  getTemplateById,
  injectWhiteboardSDK,
  replaceGameData,
  type GameDetail,
  type GamePlan,
  type GameSummary,
  type GameVersion,
  type GenerationMode,
  type TemplateDemo,
} from '@teacher-gen/shared';
import { getDb, withTransaction } from '../db/index.js';
import { requireAuth, type AuthVariables } from '../middleware/auth.js';
import {
  deductCreditsForUsageInTransaction,
  roundCredits,
} from '../services/credits.js';
import { validateGeneratedHtml } from '../services/html-validator.js';
import {
  cancelJobForUser,
  getActiveJobForUser,
  getJobForUser,
  JobConflictError,
  startGenerationJob,
  subscribeJob,
  toJobSnapshot,
  type JobEvent,
} from '../services/jobs.js';
import {
  callLLM,
  extractHtmlFromOutput,
  extractJsonFromOutput,
} from '../services/llm.js';
import { verifyMathInPlan } from '../services/math-verify.js';
import {
  appendGameMessage,
  clearGameMessages,
  getConversationHistoryForLLM,
  getGameMessages,
  getLatestGamePlan,
} from '../services/messages.js';
import {
  buildRepairMessages,
  buildStage1Messages,
  sanitizeImageDataUrls,
  type ConversationTurn,
} from '../services/prompts.js';

export const gameRoutes = new Hono<{ Variables: AuthVariables }>();

gameRoutes.use('*', requireAuth);

function generateShortCode(): string {
  const db = getDb();
  for (let i = 0; i < 15; i++) {
    const code = String(crypto.randomInt(100000, 999999));
    const exists = db.prepare(`SELECT 1 FROM games WHERE short_code = ?`).get(code);
    if (!exists) return code;
  }
  return crypto.randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
}

function mapGameSummary(row: Record<string, unknown>): GameSummary {
  return {
    id: String(row.id),
    title: String(row.title),
    shortCode: String(row.short_code),
    currentVersionId: row.current_version_id !== null ? Number(row.current_version_id) : null,
    playCount: Number(row.play_count),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapVersion(row: Record<string, unknown>): GameVersion {
  return {
    id: Number(row.id),
    gameId: String(row.game_id),
    versionNum: Number(row.version_num),
    editType: row.edit_type as GameVersion['editType'],
    prompt: String(row.prompt),
    planJson: (row.plan_json as string | null) ?? null,
    htmlCode: String(row.html_code),
    promptTokens: Number(row.prompt_tokens),
    cachedTokens: Number(row.cached_tokens ?? 0),
    cacheWriteTokens: Number(row.cache_write_tokens ?? 0),
    completionTokens: Number(row.completion_tokens),
    reasoningTokens: Number(row.reasoning_tokens ?? 0),
    modelName: String(row.model_name ?? ''),
    officialYuan: Number(row.official_yuan ?? 0),
    creditsCost: Math.round(Number(row.credits_cost) * 100) / 100,
    createdAt: String(row.created_at),
  };
}

function getOwnedGame(gameId: string, userId: number, role: string) {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM games WHERE id = ?`)
    .get(gameId) as Record<string, unknown> | undefined;
  if (!row) return null;
  if (Number(row.user_id) !== userId && role !== 'admin') return null;
  return row;
}

function parseMode(val: unknown): GenerationMode {
  return val === 'fast' ? 'fast' : 'deep';
}

function streamJobToSSE(
  c: Parameters<typeof streamSSE>[0],
  job: ReturnType<typeof startGenerationJob>,
  replaySnapshot: boolean,
) {
  return streamSSE(c, async (stream) => {
    let closed = false;
    stream.onAbort(() => {
      closed = true;
    });

    const writeEv = async (event: string, data: unknown) => {
      if (closed) return;
      try {
        await stream.writeSSE({ event, data: JSON.stringify(data) });
      } catch {
        closed = true;
      }
    };

    if (replaySnapshot) {
      if (job.gameId && job.shortCode) {
        await writeEv('session', {
          gameId: job.gameId,
          shortCode: job.shortCode,
          title: job.title,
        });
      }
      if (job.plan) {
        await writeEv('plan', { plan: job.plan, mathFixedCount: job.mathFixedCount });
      }
      if (job.status === 'done' && job.result) {
        await writeEv('done', job.result);
        return;
      }
      if (job.status === 'error') {
        await writeEv('error', { message: job.error || '生成失败' });
        return;
      }
      await writeEv('status', { stage: job.stage, message: job.statusMessage });
      if (job.chars > 0) {
        await writeEv('progress', { chars: job.chars });
      }
    }

    await new Promise<void>((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        unsub();
        clearInterval(keepalive);
        resolve();
      };

      const onEvent = (ev: JobEvent) => {
        void writeEv(ev.event, ev.data);
        if (ev.event === 'done' || ev.event === 'error') {
          setTimeout(finish, 30);
        }
      };

      const unsub = subscribeJob(job, onEvent);
      stream.onAbort(finish);

      // Re-check in case job finished between snapshot and subscribe
      if (job.status === 'done' && job.result) {
        void writeEv('done', job.result).finally(finish);
        return;
      }
      if (job.status === 'error') {
        void writeEv('error', { message: job.error || '生成失败' }).finally(finish);
        return;
      }

      const keepalive = setInterval(() => {
        if (closed) {
          finish();
          return;
        }
        void stream.writeSSE({ event: 'ping', data: '{}' }).catch(() => finish());
      }, 15000);
    });
  });
}

gameRoutes.get('/', (c) => {
  const user = c.get('user');
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, title, short_code, current_version_id, play_count, created_at, updated_at
       FROM games
       WHERE user_id = ?
       ORDER BY updated_at DESC, created_at DESC`,
    )
    .all(user.id) as Array<Record<string, unknown>>;

  return c.json({ games: rows.map(mapGameSummary) });
});

/**
 * Playable demo games bound to Game Market templates (registered before /:id).
 */
gameRoutes.get('/template-demos', (c) => {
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

/**
 * Background generation job endpoints (registered before /:id to avoid param collision)
 */
gameRoutes.get('/jobs/active', (c) => {
  const user = c.get('user');
  const job = getActiveJobForUser(user.id);
  return c.json({ job: job ? toJobSnapshot(job) : null });
});

gameRoutes.post('/jobs', async (c) => {
  const user = c.get('user');
  if (user.credits <= 0) {
    return c.json({ error: '积分余额不足，请联系管理员充值积分' }, 402);
  }

  const body = await c.req.json().catch(() => null);
  const images = sanitizeImageDataUrls(body?.images);
  const rawPrompt = String(body?.prompt ?? '').trim();
  const prompt =
    rawPrompt ||
    (images.length > 0
      ? '请仔细识别图片中的教材知识点或练习题，抽取核心题目并做成适合小学电子白板互动的课堂小游戏。'
      : '');
  if (!prompt || prompt.length < 2) {
    return c.json({ error: '请输入您的游戏想法或上传教材/习题图片' }, 400);
  }

  try {
    const job = startGenerationJob({
      userId: user.id,
      userRole: user.role,
      prompt,
      userDisplayText:
        typeof body?.userDisplayText === 'string' ? body.userDisplayText.trim() : null,
      gameId: body?.gameId ? String(body.gameId) : null,
      templateId: body?.templateId ? String(body.templateId) : null,
      mode: parseMode(body?.mode),
      approvedPlan: (body?.approvedPlan ?? null) as GamePlan | null,
      clientPrevPlan: (body?.previousPlan ?? null) as GamePlan | null,
      clientHistory: Array.isArray(body?.history)
        ? (body.history as ConversationTurn[])
        : undefined,
      images,
    });
    return c.json({ job: toJobSnapshot(job) }, 202);
  } catch (err) {
    if (err instanceof JobConflictError) {
      return c.json(
        { error: err.message, activeJobId: err.activeJobId, gameId: err.gameId },
        409,
      );
    }
    return c.json({ error: err instanceof Error ? err.message : '任务创建失败' }, 400);
  }
});

gameRoutes.get('/jobs/:jobId/stream', (c) => {
  const user = c.get('user');
  const jobId = c.req.param('jobId');
  const job = getJobForUser(jobId, user.id, user.role);
  if (!job) {
    return c.json({ error: '任务不存在或已过期' }, 404);
  }
  return streamJobToSSE(c, job, true);
});

gameRoutes.post('/jobs/:jobId/cancel', (c) => {
  const user = c.get('user');
  const jobId = c.req.param('jobId');
  const res = cancelJobForUser(jobId, user.id, user.role);
  if (!res.found) {
    return c.json({ error: '任务不存在或已过期' }, 404);
  }
  return c.json({ ok: true, cancelled: res.cancelled });
});

/**
 * Stage 1 only endpoint (used when "先看题目再做游戏" is enabled).
 */
gameRoutes.post('/plan', async (c) => {
  const user = c.get('user');
  if (user.credits <= 0) {
    return c.json({ error: '积分余额不足，请联系管理员充值积分' }, 402);
  }

  const existingActive = getActiveJobForUser(user.id);
  if (existingActive) {
    return c.json({ error: '您已有一个正在生成中的任务，请等待当前任务完成' }, 409);
  }

  const body = await c.req.json().catch(() => null);
  const images = sanitizeImageDataUrls(body?.images);
  const rawPrompt = String(body?.prompt ?? '').trim();
  const prompt =
    rawPrompt ||
    (images.length > 0
      ? '请仔细识别图片中的教材知识点或练习题，抽取核心题目并做成适合小学电子白板互动的课堂小游戏。'
      : '');
  const existingGameId = body?.gameId ? String(body.gameId) : null;
  const template = getTemplateById(body?.templateId ? String(body.templateId) : null);
  const mode = parseMode(body?.mode);
  const clientHistory = Array.isArray(body?.history)
    ? (body.history as ConversationTurn[])
    : undefined;
  const clientPrevPlan = (body?.previousPlan ?? null) as GamePlan | null;

  if (!prompt || prompt.length < 2) {
    return c.json({ error: '请简单描述几年级、什么学科、怎么玩，或上传教材图片' }, 400);
  }

  let existingGame: Record<string, unknown> | null = null;
  if (existingGameId) {
    existingGame = getOwnedGame(existingGameId, user.id, user.role);
  }

  const serverHistory = existingGame
    ? getConversationHistoryForLLM(String(existingGame.id))
    : [];
  const mergedHistory = serverHistory.length > 0 ? serverHistory : clientHistory;
  const effectivePrevPlan =
    clientPrevPlan ?? (existingGame ? getLatestGamePlan(String(existingGame.id)) : null);

  try {
    const result = await callLLM(
      buildStage1Messages(prompt, mergedHistory, effectivePrevPlan, template?.blueprint, images),
      {
        target: 'plan',
        temperature: 0.5,
        reasoningEffort: mode === 'fast' ? 'none' : undefined,
      },
    );

    let parsed: GamePlan;
    try {
      parsed = JSON.parse(extractJsonFromOutput(result.content)) as GamePlan;
    } catch {
      return c.json({ error: '模型返回的策划格式异常，请稍后重试' }, 502);
    }
    const { plan, fixedCount } = verifyMathInPlan(parsed);
    const title = plan.title || prompt.slice(0, 16);

    const { savedSession, billing } = withTransaction((db) => {
      let session: { gameId: string; shortCode: string };
      if (existingGame) {
        const id = String(existingGame.id);
        db.prepare(`UPDATE games SET title = ?, updated_at = datetime('now') WHERE id = ?`).run(
          title,
          id,
        );
        session = { gameId: id, shortCode: String(existingGame.short_code) };
      } else {
        const id = crypto.randomUUID();
        const shortCode = generateShortCode();
        db.prepare(`INSERT INTO games (id, user_id, title, short_code) VALUES (?, ?, ?, ?)`).run(
          id,
          user.id,
          title,
          shortCode,
        );
        session = { gameId: id, shortCode };
      }

      const txBilling = deductCreditsForUsageInTransaction(db, {
        userId: user.id,
        gameId: session.gameId,
        actionType: 'generate',
        promptTokens: result.usage.promptTokens,
        cachedTokens: result.usage.cachedTokens,
        cacheWriteTokens: result.usage.cacheWriteTokens,
        completionTokens: result.usage.completionTokens,
        reasoningTokens: result.usage.reasoningTokens,
        modelName: result.model,
        segments: [
          {
            tier: result.tier,
            model: result.model,
            promptTokens: result.usage.promptTokens,
            cachedTokens: result.usage.cachedTokens,
            cacheWriteTokens: result.usage.cacheWriteTokens,
            completionTokens: result.usage.completionTokens,
            reasoningTokens: result.usage.reasoningTokens,
          },
        ],
        remark: `审题策划 [${result.model}]：${title}`,
      });

      return { savedSession: session, billing: txBilling };
    });

    const uncachedIn = Math.max(
      0,
      result.usage.promptTokens - result.usage.cachedTokens - result.usage.cacheWriteTokens,
    );
    const outPart =
      result.usage.reasoningTokens > 0
        ? `输出 ${result.usage.completionTokens.toLocaleString()}（含思考 ${result.usage.reasoningTokens.toLocaleString()}）`
        : `输出 ${result.usage.completionTokens.toLocaleString()}`;
    const imgPrefix = images.length > 0 ? `[附带 ${images.length} 张教材/习题图片] ` : '';
    appendGameMessage({ gameId: savedSession.gameId, role: 'user', text: `${imgPrefix}${prompt}` });
    appendGameMessage({
      gameId: savedSession.gameId,
      role: 'assistant',
      text: `《${plan.title}》的玩法和 ${plan.items.length} 道题目准备好了。看一下题目，没问题就开始制作。`,
      meta: `策划 [${result.model}] · 未命中输入 ${uncachedIn.toLocaleString()} / 缓存命中 ${result.usage.cachedTokens.toLocaleString()} · ${outPart} · 扣 ${billing.creditsCost.toFixed(2)} 积分`,
      plan,
      mathFixedCount: fixedCount,
    });

    return c.json({
      gameId: savedSession.gameId,
      shortCode: savedSession.shortCode,
      plan,
      mathFixedCount: fixedCount,
      usage: result.usage,
      modelName: result.model,
      officialYuan: billing.officialYuan,
      creditsCost: billing.creditsCost,
      balanceAfter: billing.balanceAfter,
    });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : '策划生成失败，请重试' },
      500,
    );
  }
});

/**
 * Legacy SSE endpoint kept for compatibility; runs through the same background job queue.
 */
gameRoutes.post('/generate', async (c) => {
  const user = c.get('user');
  if (user.credits <= 0) {
    return c.json({ error: '积分余额不足，请联系管理员充值积分' }, 402);
  }

  const body = await c.req.json().catch(() => null);
  const images = sanitizeImageDataUrls(body?.images);
  const rawPrompt = String(body?.prompt ?? '').trim();
  const prompt =
    rawPrompt ||
    (images.length > 0
      ? '请仔细识别图片中的教材知识点或练习题，抽取核心题目并做成适合小学电子白板互动的课堂小游戏。'
      : '');
  if (!prompt || prompt.length < 2) {
    return c.json({ error: '请输入您的游戏想法或上传教材/习题图片' }, 400);
  }

  try {
    const job = startGenerationJob({
      userId: user.id,
      userRole: user.role,
      prompt,
      userDisplayText:
        typeof body?.userDisplayText === 'string' ? body.userDisplayText.trim() : null,
      gameId: body?.gameId ? String(body.gameId) : null,
      templateId: body?.templateId ? String(body.templateId) : null,
      mode: parseMode(body?.mode),
      approvedPlan: (body?.approvedPlan ?? null) as GamePlan | null,
      clientPrevPlan: (body?.previousPlan ?? null) as GamePlan | null,
      clientHistory: Array.isArray(body?.history)
        ? (body.history as ConversationTurn[])
        : undefined,
      images,
    });
    return streamJobToSSE(c, job, false);
  } catch (err) {
    if (err instanceof JobConflictError) {
      return c.json(
        { error: err.message, activeJobId: err.activeJobId, gameId: err.gameId },
        409,
      );
    }
    return c.json({ error: err instanceof Error ? err.message : '生成启动失败' }, 400);
  }
});

gameRoutes.get('/:id', (c) => {
  const user = c.get('user');
  const gameId = c.req.param('id');
  const gameRow = getOwnedGame(gameId, user.id, user.role);
  if (!gameRow) {
    return c.json({ error: '游戏不存在或无权限访问' }, 404);
  }

  const db = getDb();
  const versionRows = db
    .prepare(
      `SELECT id, game_id, version_num, edit_type, prompt, plan_json, prompt_tokens, cached_tokens, completion_tokens, credits_cost, created_at
       FROM game_versions
       WHERE game_id = ?
       ORDER BY version_num DESC`,
    )
    .all(gameId) as Array<Record<string, unknown>>;

  let currentVersion: GameVersion | null = null;
  if (gameRow.current_version_id) {
    const cv = db
      .prepare(`SELECT * FROM game_versions WHERE id = ?`)
      .get(Number(gameRow.current_version_id)) as Record<string, unknown> | undefined;
    if (cv) currentVersion = mapVersion(cv);
  }

  const messages = getGameMessages(gameId);
  const latestPlan = getLatestGamePlan(gameId);

  const detail: GameDetail = {
    ...mapGameSummary(gameRow),
    currentVersion,
    versions: versionRows.map((v) => ({
      id: Number(v.id),
      gameId: String(v.game_id),
      versionNum: Number(v.version_num),
      editType: v.edit_type as GameVersion['editType'],
      prompt: String(v.prompt),
      planJson: (v.plan_json as string | null) ?? null,
      promptTokens: Number(v.prompt_tokens),
      cachedTokens: Number(v.cached_tokens ?? 0),
      completionTokens: Number(v.completion_tokens),
      creditsCost: roundCredits(Number(v.credits_cost)),
      createdAt: String(v.created_at),
      hasHtml: true,
    })),
    messages,
    latestPlan,
  };

  return c.json({ game: detail });
});

gameRoutes.patch('/:id', async (c) => {
  const user = c.get('user');
  const gameId = c.req.param('id');
  const gameRow = getOwnedGame(gameId, user.id, user.role);
  if (!gameRow) {
    return c.json({ error: '游戏不存在或无权限修改' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const title = String(body?.title ?? '').trim();
  if (!title) {
    return c.json({ error: '请输入游戏名称' }, 400);
  }
  if (title.length > 60) {
    return c.json({ error: '游戏名称最多 60 个字' }, 400);
  }

  const db = getDb();
  db.prepare(`UPDATE games SET title = ?, updated_at = datetime('now') WHERE id = ?`).run(
    title,
    gameId,
  );
  const updated = db
    .prepare(
      `SELECT id, title, short_code, current_version_id, play_count, created_at, updated_at
       FROM games WHERE id = ?`,
    )
    .get(gameId) as Record<string, unknown>;

  return c.json({ ok: true, game: mapGameSummary(updated) });
});

/**
 * Zero-credit clone of a completed game for fast lesson reuse.
 */
gameRoutes.post('/:id/clone', async (c) => {
  const user = c.get('user');
  const gameId = c.req.param('id');
  const gameRow = getOwnedGame(gameId, user.id, user.role);
  if (!gameRow) {
    return c.json({ error: '游戏不存在或无权限复制' }, 404);
  }
  if (!gameRow.current_version_id) {
    return c.json({ error: '草稿尚未生成成品代码，无法复制，请先继续制作完成' }, 400);
  }

  const db = getDb();
  const sourceVersion = db
    .prepare(`SELECT html_code, plan_json FROM game_versions WHERE id = ?`)
    .get(Number(gameRow.current_version_id)) as
    | { html_code: string; plan_json: string | null }
    | undefined;
  if (!sourceVersion) {
    return c.json({ error: '未找到可复制的游戏版本' }, 404);
  }

  const body = await c.req.json().catch(() => ({}));
  const rawTitle = typeof body?.title === 'string' ? body.title.trim() : '';
  const sourceTitle = String(gameRow.title);
  const fallbackTitle =
    sourceTitle.length > 54 ? `${sourceTitle.slice(0, 54)} (副本)` : `${sourceTitle} (副本)`;
  const nextTitle = (rawTitle || fallbackTitle).slice(0, 60);

  // If GAME_DATA exists and has a title, keep its title synced with the cloned title (0 token)
  let clonedHtml = sourceVersion.html_code;
  const extracted = extractGameData(clonedHtml);
  if (extracted && typeof extracted.data.title === 'string') {
    const swapped = replaceGameData(clonedHtml, { ...extracted.data, title: nextTitle });
    if (swapped) clonedHtml = swapped;
  }

  const newGameRow = withTransaction((tx) => {
    const newId = crypto.randomUUID();
    const newShortCode = generateShortCode();
    tx.prepare(`INSERT INTO games (id, user_id, title, short_code) VALUES (?, ?, ?, ?)`).run(
      newId,
      user.id,
      nextTitle,
      newShortCode,
    );
    const vRes = tx
      .prepare(
        `INSERT INTO game_versions (game_id, version_num, edit_type, prompt, plan_json, html_code, prompt_tokens, cached_tokens, completion_tokens, credits_cost)
         VALUES (?, 1, 'clone', ?, ?, ?, 0, 0, 0, 0)`,
      )
      .run(
        newId,
        `从《${sourceTitle}》0 积分复制创建`,
        sourceVersion.plan_json,
        clonedHtml,
      );
    const versionId = Number(vRes.lastInsertRowid);
    tx.prepare(
      `UPDATE games SET current_version_id = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(versionId, newId);
    return tx
      .prepare(
        `SELECT id, title, short_code, current_version_id, play_count, created_at, updated_at
         FROM games WHERE id = ?`,
      )
      .get(newId) as Record<string, unknown>;
  });

  appendGameMessage({
    gameId: String(newGameRow.id),
    role: 'system',
    tone: 'data',
    text: `已从《${sourceTitle}》免费复制创建。点上方「改题目」即可 0 积分换上新课题目，或在左侧继续对话调整。`,
  });

  return c.json({ ok: true, game: mapGameSummary(newGameRow) }, 201);
});

gameRoutes.delete('/:id', (c) => {
  const user = c.get('user');
  const gameId = c.req.param('id');
  const gameRow = getOwnedGame(gameId, user.id, user.role);
  if (!gameRow) {
    return c.json({ error: '游戏不存在' }, 404);
  }
  const db = getDb();
  db.prepare(`DELETE FROM games WHERE id = ?`).run(gameId);
  return c.json({ ok: true });
});

gameRoutes.delete('/:id/messages', (c) => {
  const user = c.get('user');
  const gameId = c.req.param('id');
  const gameRow = getOwnedGame(gameId, user.id, user.role);
  if (!gameRow) {
    return c.json({ error: '游戏不存在' }, 404);
  }
  clearGameMessages(gameId);
  return c.json({ ok: true });
});

/**
 * Free runtime error repair (Stage 3 self-healing or user one-click fix).
 */
gameRoutes.post('/:id/repair', async (c) => {
  const user = c.get('user');
  const gameId = c.req.param('id');
  const gameRow = getOwnedGame(gameId, user.id, user.role);
  if (!gameRow) {
    return c.json({ error: '游戏不存在' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const errorInfo = String(body?.errorInfo ?? '画面显示或点击交互异常，请检查并修复').trim();
  const isAuto = Boolean(body?.auto);

  const db = getDb();
  const recentRepairs = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM game_versions
           WHERE game_id = ? AND edit_type IN ('auto_repair', 'manual_repair')
             AND created_at >= datetime('now', '-5 minutes')`,
        )
        .get(gameId) as { c: number }
    ).c,
  );
  if (recentRepairs >= 3) {
    return c.json({ error: '5 分钟内免费修复次数已达上限，请通过对话描述具体问题修改' }, 429);
  }

  const cv = db
    .prepare(`SELECT html_code, version_num FROM game_versions WHERE id = ?`)
    .get(Number(gameRow.current_version_id)) as { html_code: string; version_num: number } | undefined;
  if (!cv) {
    return c.json({ error: '未找到可修复的版本' }, 404);
  }

  try {
    const res = await callLLM(buildRepairMessages(cv.html_code, errorInfo), {
      temperature: 0.3,
      reasoningEffort: 'none',
    });
    const fixedHtml = extractHtmlFromOutput(res.content);
    const check = validateGeneratedHtml(fixedHtml);
    if (!check.valid && fixedHtml.trim().length < 200) {
      return c.json(
        { error: `自动修复返回的代码不完整（${check.issues[0] ?? 'HTML 无效'}），已保留原版本` },
        502,
      );
    }

    const saved = withTransaction((tx) => {
      const repairBilling = deductCreditsForUsageInTransaction(tx, {
        userId: user.id,
        gameId,
        actionType: 'repair_free',
        promptTokens: res.usage.promptTokens,
        cachedTokens: res.usage.cachedTokens,
        cacheWriteTokens: res.usage.cacheWriteTokens,
        completionTokens: res.usage.completionTokens,
        reasoningTokens: res.usage.reasoningTokens,
        modelName: res.model,
        remark: `${isAuto ? '沙盒自动修复' : '一键免费修复'} [${res.model}]：${String(gameRow.title)}`,
      });

      const maxV = tx
        .prepare(`SELECT COALESCE(MAX(version_num), 0) AS m FROM game_versions WHERE game_id = ?`)
        .get(gameId) as { m: number };
      const nextNum = Number(maxV.m) + 1;
      const vRes = tx
        .prepare(
          `INSERT INTO game_versions (
             game_id, version_num, edit_type, prompt, html_code,
             prompt_tokens, cached_tokens, cache_write_tokens, completion_tokens, reasoning_tokens,
             model_name, official_yuan, credits_cost
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        )
        .run(
          gameId,
          nextNum,
          isAuto ? 'auto_repair' : 'manual_repair',
          `[修复] ${errorInfo.slice(0, 200)}`,
          fixedHtml,
          res.usage.promptTokens,
          res.usage.cachedTokens,
          res.usage.cacheWriteTokens,
          res.usage.completionTokens,
          res.usage.reasoningTokens,
          res.model,
          repairBilling.officialYuan,
        );
      const versionId = Number(vRes.lastInsertRowid);
      tx.prepare(
        `UPDATE games SET current_version_id = ?, updated_at = datetime('now') WHERE id = ?`,
      ).run(versionId, gameId);
      return { versionId, versionNum: nextNum };
    });

    appendGameMessage({
      gameId,
      role: 'system',
      tone: 'success',
      text: `修复完成（v${saved.versionNum}，免费），请再试玩一次`,
    });

    return c.json({
      ok: true,
      versionId: saved.versionId,
      versionNum: saved.versionNum,
      htmlCode: fixedHtml,
    });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '自动修复失败' }, 500);
  }
});

/**
 * Zero-token hot-swap of GAME_DATA.
 */
gameRoutes.patch('/:id/data', async (c) => {
  const user = c.get('user');
  const gameId = c.req.param('id');
  const gameRow = getOwnedGame(gameId, user.id, user.role);
  if (!gameRow) {
    return c.json({ error: '游戏不存在' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const newData = body?.data;
  if (!newData || typeof newData !== 'object' || Array.isArray(newData)) {
    return c.json({ error: '无效的题库数据格式' }, 400);
  }

  const db = getDb();
  const cv = db
    .prepare(`SELECT html_code FROM game_versions WHERE id = ?`)
    .get(Number(gameRow.current_version_id)) as { html_code: string } | undefined;
  if (!cv) {
    return c.json({ error: '未找到当前游戏版本' }, 404);
  }

  const updatedHtml = replaceGameData(cv.html_code, newData as Record<string, unknown>);
  if (!updatedHtml) {
    return c.json({ error: '当前游戏不支持免 Token 题库热替换，请通过左侧对话修改' }, 400);
  }

  const nextTitle =
    typeof (newData as Record<string, unknown>).title === 'string' &&
    String((newData as Record<string, unknown>).title).trim()
      ? String((newData as Record<string, unknown>).title).trim()
      : String(gameRow.title);

  const saved = withTransaction((tx) => {
    const maxV = tx
      .prepare(`SELECT COALESCE(MAX(version_num), 0) AS m FROM game_versions WHERE game_id = ?`)
      .get(gameId) as { m: number };
    const nextNum = Number(maxV.m) + 1;
    const vRes = tx
      .prepare(
        `INSERT INTO game_versions (game_id, version_num, edit_type, prompt, html_code, prompt_tokens, completion_tokens, credits_cost)
         VALUES (?, ?, 'data_edit', '教师手动直改题库（0 Token）', ?, 0, 0, 0)`,
      )
      .run(gameId, nextNum, updatedHtml);
    const versionId = Number(vRes.lastInsertRowid);
    tx.prepare(
      `UPDATE games SET title = ?, current_version_id = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(nextTitle, versionId, gameId);
    return { versionId, versionNum: nextNum };
  });

  appendGameMessage({
    gameId,
    role: 'system',
    tone: 'data',
    text: `题目已更新（v${saved.versionNum}，免费）`,
  });

  return c.json({
    ok: true,
    title: nextTitle,
    versionId: saved.versionId,
    versionNum: saved.versionNum,
    htmlCode: updatedHtml,
  });
});

/**
 * Rollback to a previous version (0 token).
 */
gameRoutes.post('/:id/rollback', async (c) => {
  const user = c.get('user');
  const gameId = c.req.param('id');
  const gameRow = getOwnedGame(gameId, user.id, user.role);
  if (!gameRow) {
    return c.json({ error: '游戏不存在' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const targetVersionId = Number(body?.versionId);
  const db = getDb();
  const target = db
    .prepare(`SELECT * FROM game_versions WHERE id = ? AND game_id = ?`)
    .get(targetVersionId, gameId) as Record<string, unknown> | undefined;
  if (!target) {
    return c.json({ error: '目标版本不存在' }, 404);
  }

  db.prepare(
    `UPDATE games SET current_version_id = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(targetVersionId, gameId);

  const mapped = mapVersion(target);
  appendGameMessage({
    gameId,
    role: 'system',
    tone: 'rollback',
    text: `已恢复到 v${mapped.versionNum}`,
  });

  return c.json({
    ok: true,
    version: mapped,
  });
});

/**
 * Export standalone offline .html file with WhiteboardSDK baked in.
 */
gameRoutes.get('/:id/export', (c) => {
  const user = c.get('user');
  const gameId = c.req.param('id');
  const gameRow = getOwnedGame(gameId, user.id, user.role);
  if (!gameRow) {
    return c.json({ error: '游戏不存在' }, 404);
  }

  const db = getDb();
  const cv = db
    .prepare(`SELECT html_code FROM game_versions WHERE id = ?`)
    .get(Number(gameRow.current_version_id)) as { html_code: string } | undefined;
  if (!cv) {
    return c.json({ error: '游戏尚未生成代码' }, 404);
  }

  const title = String(gameRow.title || '课堂小游戏');
  const standaloneHtml = injectWhiteboardSDK(cv.html_code, {
    mode: 'export',
    title,
  });

  const safeFilename = encodeURIComponent(`${title}.html`);
  return new Response(standaloneHtml, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="classroom-game.html"; filename*=UTF-8''${safeFilename}`,
    },
  });
});
