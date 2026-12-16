import crypto from 'node:crypto';
import {
  extractGameData,
  getTemplateById,
  type GamePlan,
  type GenerationJobSnapshot,
  type GenerationMode,
} from '@teacher-gen/shared';
import { getDb, withTransaction } from '../db/index.js';
import { deductCreditsForUsageInTransaction, type UsageSegment } from './credits.js';
import { validateGeneratedHtml } from './html-validator.js';
import {
  callLLM,
  extractHtmlFromOutput,
  extractJsonFromOutput,
  streamLLM,
} from './llm.js';
import { verifyMathInPlan } from './math-verify.js';
import {
  appendGameMessage,
  getConversationHistoryForLLM,
  getLatestGamePlan,
} from './messages.js';
import {
  buildEditMessages,
  buildRepairMessages,
  buildStage1Messages,
  buildStage2Messages,
  type ConversationTurn,
} from './prompts.js';

export interface DonePayload {
  gameId: string;
  shortCode: string;
  title: string;
  versionId: number;
  versionNum: number;
  htmlCode: string;
  plan: GamePlan | null;
  promptTokens: number;
  cachedTokens: number;
  cacheWriteTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  modelName: string;
  officialYuan: number;
  creditsCost: number;
  balanceAfter: number;
  staticFixed?: boolean;
}

export type JobEvent =
  | { event: 'status'; data: { stage: string; message: string } }
  | { event: 'session'; data: { gameId: string; shortCode: string; title: string } }
  | { event: 'plan'; data: { plan: GamePlan; mathFixedCount: number } }
  | { event: 'progress'; data: { chars: number } }
  | { event: 'done'; data: DonePayload }
  | { event: 'error'; data: { message: string } };

interface InternalJob {
  jobId: string;
  userId: number;
  userRole: string;
  gameId: string | null;
  shortCode: string | null;
  title: string;
  mode: GenerationMode;
  status: 'running' | 'done' | 'error';
  stage: 'plan' | 'code' | 'edit' | 'verify' | 'done' | 'error';
  statusMessage: string;
  chars: number;
  plan: GamePlan | null;
  mathFixedCount: number;
  result: DonePayload | null;
  error: string | null;
  startedAt: number;
  updatedAt: number;
  listeners: Set<(ev: JobEvent) => void>;
  abortController: AbortController;
  cancelled: boolean;
}

export class JobConflictError extends Error {
  activeJobId: string;
  gameId: string | null;
  constructor(activeJobId: string, gameId: string | null) {
    super('您已有一个正在生成中的游戏任务，请等待当前任务完成');
    this.activeJobId = activeJobId;
    this.gameId = gameId;
  }
}

export interface StartJobInput {
  userId: number;
  userRole: string;
  prompt: string;
  userDisplayText: string | null;
  gameId: string | null;
  templateId: string | null;
  mode: GenerationMode;
  approvedPlan: GamePlan | null;
  clientPrevPlan: GamePlan | null;
  clientHistory?: ConversationTurn[];
  images?: string[];
}

const jobsById = new Map<string, InternalJob>();
const activeJobByUser = new Map<number, string>();
const JOB_TTL_MS = 10 * 60 * 1000; // keep finished jobs for 10 min for late reconnect

function pruneOldJobs() {
  const now = Date.now();
  for (const [id, job] of jobsById.entries()) {
    if (job.status !== 'running' && now - job.updatedAt > JOB_TTL_MS) {
      jobsById.delete(id);
    }
  }
}

function generateShortCode(): string {
  const db = getDb();
  for (let i = 0; i < 15; i++) {
    const code = String(crypto.randomInt(100000, 999999));
    const exists = db.prepare(`SELECT 1 FROM games WHERE short_code = ?`).get(code);
    if (!exists) return code;
  }
  return crypto.randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
}

export function toJobSnapshot(job: InternalJob): GenerationJobSnapshot {
  return {
    jobId: job.jobId,
    gameId: job.gameId,
    shortCode: job.shortCode,
    title: job.title,
    mode: job.mode,
    status: job.status,
    stage: job.stage,
    statusMessage: job.statusMessage,
    chars: job.chars,
    plan: job.plan,
    mathFixedCount: job.mathFixedCount,
    error: job.error,
    startedAt: job.startedAt,
    updatedAt: job.updatedAt,
  };
}

function emit(job: InternalJob, ev: JobEvent) {
  job.updatedAt = Date.now();
  for (const fn of job.listeners) {
    try {
      fn(ev);
    } catch {
      // ignore disconnected subscriber errors
    }
  }
}

export function getActiveJobForUser(userId: number): InternalJob | null {
  const jobId = activeJobByUser.get(userId);
  if (!jobId) return null;
  const job = jobsById.get(jobId);
  if (!job || job.status !== 'running') {
    activeJobByUser.delete(userId);
    return null;
  }
  return job;
}

export function getJobForUser(
  jobId: string,
  userId: number,
  role: string,
): InternalJob | null {
  const job = jobsById.get(jobId);
  if (!job) return null;
  if (job.userId !== userId && role !== 'admin') return null;
  return job;
}

export function subscribeJob(
  job: InternalJob,
  listener: (ev: JobEvent) => void,
): () => void {
  job.listeners.add(listener);
  return () => {
    job.listeners.delete(listener);
  };
}

export function cancelJobForUser(
  jobId: string,
  userId: number,
  role: string,
): { found: boolean; cancelled: boolean } {
  const job = getJobForUser(jobId, userId, role);
  if (!job) return { found: false, cancelled: false };
  if (job.status !== 'running') return { found: true, cancelled: false };

  job.cancelled = true;
  job.status = 'error';
  job.stage = 'error';
  job.statusMessage = '已手动停止本次生成（不扣积分）';
  job.error = '已手动停止本次生成（不扣积分）';

  if (activeJobByUser.get(job.userId) === job.jobId) {
    activeJobByUser.delete(job.userId);
  }
  job.abortController.abort();

  if (job.gameId) {
    appendGameMessage({
      gameId: job.gameId,
      role: 'system',
      tone: 'info',
      text: '已手动停止本次生成（不扣积分）。如需继续，可重新发送或点「继续制作」。',
    });
  }
  emit(job, { event: 'error', data: { message: job.error } });
  return { found: true, cancelled: true };
}

export function startGenerationJob(input: StartJobInput): InternalJob {
  pruneOldJobs();

  const existingActive = getActiveJobForUser(input.userId);
  if (existingActive) {
    throw new JobConflictError(existingActive.jobId, existingActive.gameId);
  }

  // Verify existing game ownership if gameId provided
  let existingGame: Record<string, unknown> | null = null;
  let existingHtml = '';
  if (input.gameId) {
    const db = getDb();
    const row = db
      .prepare(`SELECT * FROM games WHERE id = ?`)
      .get(input.gameId) as Record<string, unknown> | undefined;
    if (!row || (Number(row.user_id) !== input.userId && input.userRole !== 'admin')) {
      throw new Error('目标游戏不存在或无权修改');
    }
    existingGame = row;
    if (row.current_version_id) {
      const cv = db
        .prepare(`SELECT html_code FROM game_versions WHERE id = ?`)
        .get(Number(row.current_version_id)) as { html_code: string } | undefined;
      existingHtml = cv?.html_code ?? '';
    }
  }

  const jobId = crypto.randomUUID();
  const now = Date.now();
  const job: InternalJob = {
    jobId,
    userId: input.userId,
    userRole: input.userRole,
    gameId: existingGame ? String(existingGame.id) : null,
    shortCode: existingGame ? String(existingGame.short_code) : null,
    title: existingGame ? String(existingGame.title) : '',
    mode: input.mode,
    status: 'running',
    stage: existingGame && existingHtml ? 'edit' : 'plan',
    statusMessage: '正在连接 AI...',
    chars: 0,
    plan: input.approvedPlan,
    mathFixedCount: 0,
    result: null,
    error: null,
    startedAt: now,
    updatedAt: now,
    listeners: new Set(),
    abortController: new AbortController(),
    cancelled: false,
  };

  jobsById.set(jobId, job);
  activeJobByUser.set(input.userId, jobId);

  // Detached background execution (survives browser disconnect/refresh)
  void runGenerationJob(job, input, existingGame, existingHtml);

  return job;
}

async function runGenerationJob(
  job: InternalJob,
  input: StartJobInput,
  existingGame: Record<string, unknown> | null,
  existingHtml: string,
) {
  const reasoningEffort = input.mode === 'fast' ? 'none' : undefined;
  const template = getTemplateById(input.templateId);

  const serverHistory = existingGame
    ? getConversationHistoryForLLM(String(existingGame.id), 12)
    : [];
  const mergedHistory = serverHistory.length > 0 ? serverHistory : input.clientHistory;
  const previousPlan =
    input.clientPrevPlan ?? (existingGame ? getLatestGamePlan(String(existingGame.id)) : null);

  const ensureDraftSession = (sessionTitle: string) => {
    if (job.gameId && job.shortCode) {
      return { gameId: job.gameId, shortCode: job.shortCode };
    }
    const id = crypto.randomUUID();
    const shortCode = generateShortCode();
    const db = getDb();
    db.prepare(`INSERT INTO games (id, user_id, title, short_code) VALUES (?, ?, ?, ?)`).run(
      id,
      input.userId,
      sessionTitle,
      shortCode,
    );
    job.gameId = id;
    job.shortCode = shortCode;
    job.title = sessionTitle;
    return { gameId: id, shortCode };
  };

  const setStatus = (stage: InternalJob['stage'], message: string) => {
    if (job.cancelled) return;
    job.stage = stage;
    job.statusMessage = message;
    emit(job, { event: 'status', data: { stage, message } });
  };
  const jobSignal = job.abortController.signal;

  try {
    let totalPromptTokens = 0;
    let totalCachedTokens = 0;
    let totalCacheWriteTokens = 0;
    let totalCompletionTokens = 0;
    let totalReasoningTokens = 0;
    const usageSegments: UsageSegment[] = [];
    const modelsUsed = new Set<string>();
    let plan: GamePlan | null = input.approvedPlan;
    let htmlCode = '';
    let title = existingGame ? String(existingGame.title) : '';

    if (existingGame && existingHtml) {
      // Conversational edit on an existing playable game
      appendGameMessage({
        gameId: String(existingGame.id),
        role: 'user',
        text: input.userDisplayText || input.prompt,
      });

      setStatus(
        'edit',
        input.mode === 'fast' ? '快速模式：正在按您的要求修改游戏...' : '深度模式：正在按您的要求修改游戏...',
      );

      const editRes = await streamLLM(
        buildEditMessages(existingHtml, input.prompt, mergedHistory),
        (_delta, len) => {
          job.chars = len;
          emit(job, { event: 'progress', data: { chars: len } });
        },
        {
          target: 'main',
          temperature: 0.45,
          reasoningEffort,
          onStatus: (message) => setStatus('edit', message),
          signal: jobSignal,
        },
      );
      totalPromptTokens += editRes.usage.promptTokens;
      totalCachedTokens += editRes.usage.cachedTokens;
      totalCacheWriteTokens += editRes.usage.cacheWriteTokens;
      totalCompletionTokens += editRes.usage.completionTokens;
      totalReasoningTokens += editRes.usage.reasoningTokens;
      usageSegments.push({
        tier: editRes.tier,
        model: editRes.model,
        promptTokens: editRes.usage.promptTokens,
        cachedTokens: editRes.usage.cachedTokens,
        cacheWriteTokens: editRes.usage.cacheWriteTokens,
        completionTokens: editRes.usage.completionTokens,
        reasoningTokens: editRes.usage.reasoningTokens,
      });
      modelsUsed.add(editRes.model);
      htmlCode = extractHtmlFromOutput(editRes.content);
      title = String(existingGame.title);
    } else {
      // Creating a new game or resuming a draft game
      if (!plan) {
        const hasImages = Boolean(input.images && input.images.length > 0);
        setStatus(
          'plan',
          hasImages
            ? `正在识别 ${input.images!.length} 张教材/习题图片并构思玩法与题库...`
            : input.mode === 'fast'
              ? '快速模式：正在构思课堂玩法与题库...'
              : '深度模式：正在构思课堂玩法与题库...',
        );

        const planRes = await callLLM(
          buildStage1Messages(
            input.prompt,
            mergedHistory,
            previousPlan,
            template?.blueprint,
            input.images,
          ),
          {
            target: 'plan',
            temperature: 0.5,
            reasoningEffort,
            onStatus: (message) => setStatus('plan', message),
            signal: jobSignal,
          },
        );
        totalPromptTokens += planRes.usage.promptTokens;
        totalCachedTokens += planRes.usage.cachedTokens;
        totalCacheWriteTokens += planRes.usage.cacheWriteTokens;
        totalCompletionTokens += planRes.usage.completionTokens;
        totalReasoningTokens += planRes.usage.reasoningTokens;
        usageSegments.push({
          tier: planRes.tier,
          model: planRes.model,
          promptTokens: planRes.usage.promptTokens,
          cachedTokens: planRes.usage.cachedTokens,
          cacheWriteTokens: planRes.usage.cacheWriteTokens,
          completionTokens: planRes.usage.completionTokens,
          reasoningTokens: planRes.usage.reasoningTokens,
        });
        modelsUsed.add(planRes.model);

        let fixedCount = 0;
        try {
          const rawPlan = JSON.parse(extractJsonFromOutput(planRes.content)) as GamePlan;
          const verified = verifyMathInPlan(rawPlan);
          plan = verified.plan;
          fixedCount = verified.fixedCount;
        } catch {
          plan = previousPlan ?? {
            title: input.prompt.slice(0, 14),
            grade: '小学',
            subject: '通用',
            playMode: 'single',
            summary: input.prompt,
            rules: ['点击屏幕参与答题互动'],
            theme: '童趣校园',
            items: [],
          };
        }

        job.plan = plan;
        job.mathFixedCount = fixedCount;
        title = plan.title || input.prompt.slice(0, 16);
        const session = ensureDraftSession(title);
        emit(job, {
          event: 'session',
          data: { gameId: session.gameId, shortCode: session.shortCode, title },
        });

        const imgPrefix = hasImages ? `[附带 ${input.images!.length} 张教材/习题图片] ` : '';
        appendGameMessage({
          gameId: session.gameId,
          role: 'user',
          text: `${imgPrefix}${input.userDisplayText || input.prompt}`,
        });
        appendGameMessage({
          gameId: session.gameId,
          role: 'assistant',
          text: `玩法定好了：《${plan.title}》。${plan.summary}`,
          plan,
          mathFixedCount: fixedCount,
        });

        emit(job, { event: 'plan', data: { plan, mathFixedCount: fixedCount } });
      } else {
        const verified = verifyMathInPlan(plan);
        plan = verified.plan;
        job.plan = plan;
        title = plan.title || title || input.prompt.slice(0, 16);
        const session = ensureDraftSession(title);
        emit(job, {
          event: 'session',
          data: { gameId: session.gameId, shortCode: session.shortCode, title },
        });

        if (input.userDisplayText) {
          appendGameMessage({
            gameId: session.gameId,
            role: 'user',
            text: input.userDisplayText,
          });
        }
      }

      setStatus(
        'code',
        input.mode === 'fast' ? '快速模式：正在编写白板互动小游戏...' : '深度模式：正在编写白板互动小游戏...',
      );

      const codeRes = await streamLLM(
        buildStage2Messages(input.prompt, plan, template?.blueprint),
        (_delta, len) => {
          job.chars = len;
          emit(job, { event: 'progress', data: { chars: len } });
        },
        {
          target: 'main',
          temperature: 0.5,
          reasoningEffort,
          onStatus: (message) => setStatus('code', message),
          signal: jobSignal,
        },
      );
      totalPromptTokens += codeRes.usage.promptTokens;
      totalCachedTokens += codeRes.usage.cachedTokens;
      totalCacheWriteTokens += codeRes.usage.cacheWriteTokens;
      totalCompletionTokens += codeRes.usage.completionTokens;
      totalReasoningTokens += codeRes.usage.reasoningTokens;
      usageSegments.push({
        tier: codeRes.tier,
        model: codeRes.model,
        promptTokens: codeRes.usage.promptTokens,
        cachedTokens: codeRes.usage.cachedTokens,
        cacheWriteTokens: codeRes.usage.cacheWriteTokens,
        completionTokens: codeRes.usage.completionTokens,
        reasoningTokens: codeRes.usage.reasoningTokens,
      });
      modelsUsed.add(codeRes.model);
      htmlCode = extractHtmlFromOutput(codeRes.content);
    }

    // Stage 2.5: Server-side zero-execution static HTML/JS/GAME_DATA pre-check
    let staticFixed = false;
    const check = validateGeneratedHtml(htmlCode);
    if (!check.valid) {
      setStatus(
        'verify',
        `服务端预检发现 ${check.issues.length} 处代码语法问题，正在免费静默修正...`,
      );
      try {
        const repairRes = await callLLM(
          buildRepairMessages(htmlCode, check.issues.join('\n')),
          {
            temperature: 0.25,
            reasoningEffort: 'none',
            onStatus: (message) => setStatus('verify', message),
            signal: jobSignal,
          },
        );
        const repairedHtml = extractHtmlFromOutput(repairRes.content);
        const recheck = validateGeneratedHtml(repairedHtml);
        if (recheck.valid || recheck.issues.length < check.issues.length) {
          htmlCode = repairedHtml;
          staticFixed = true;
        }
      } catch {
        // Keep original htmlCode so browser sandbox can still try or user can click Repair
      }
    }

    if (job.cancelled || jobSignal.aborted) {
      return;
    }

    const extracted = extractGameData(htmlCode);
    if (extracted && typeof extracted.data.title === 'string' && extracted.data.title.trim()) {
      title = extracted.data.title.trim();
    }

    const session = ensureDraftSession(title || '课堂小游戏');
    const targetGameId = session.gameId;
    const isEdit = Boolean(existingGame && existingHtml);
    const actionType = isEdit ? 'chat_edit' : 'generate';

    const modelNameStr = [...modelsUsed].join(' + ');
    const modelNote = modelsUsed.size > 0 ? ` [${modelNameStr}]` : '';
    const { saved, billing } = withTransaction((db) => {
      const billing = deductCreditsForUsageInTransaction(db, {
        userId: input.userId,
        gameId: targetGameId,
        actionType,
        promptTokens: totalPromptTokens,
        cachedTokens: totalCachedTokens,
        cacheWriteTokens: totalCacheWriteTokens,
        completionTokens: totalCompletionTokens,
        reasoningTokens: totalReasoningTokens,
        modelName: modelNameStr,
        segments: usageSegments,
        remark: `${isEdit ? '对话修改' : '生成游戏'}（${input.mode === 'fast' ? '快速' : '深度'}）${modelNote}：${title}`,
      });
      const maxV = db
        .prepare(`SELECT COALESCE(MAX(version_num), 0) AS m FROM game_versions WHERE game_id = ?`)
        .get(targetGameId) as { m: number };
      const nextVersionNum = Number(maxV.m) + 1;

      const vRes = db
        .prepare(
          `INSERT INTO game_versions (
             game_id, version_num, edit_type, prompt, plan_json, html_code,
             prompt_tokens, cached_tokens, cache_write_tokens, completion_tokens, reasoning_tokens,
             model_name, official_yuan, credits_cost
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          targetGameId,
          nextVersionNum,
          isEdit ? 'chat_edit' : 'create',
          input.prompt,
          plan ? JSON.stringify(plan) : null,
          htmlCode,
          totalPromptTokens,
          totalCachedTokens,
          totalCacheWriteTokens,
          totalCompletionTokens,
          totalReasoningTokens,
          modelNameStr,
          billing.officialYuan,
          billing.creditsCost,
        );

      const versionId = Number(vRes.lastInsertRowid);
      db.prepare(
        `UPDATE games SET title = ?, current_version_id = ?, updated_at = datetime('now') WHERE id = ?`,
      ).run(title, versionId, targetGameId);

      return {
        saved: {
          gameId: targetGameId,
          shortCode: session.shortCode,
          versionId,
          versionNum: nextVersionNum,
        },
        billing,
      };
    });

    const uncachedIn = Math.max(0, totalPromptTokens - totalCachedTokens - totalCacheWriteTokens);
    const cacheNote = `未命中输入 ${uncachedIn.toLocaleString()} / 缓存命中 ${totalCachedTokens.toLocaleString()}${totalCacheWriteTokens > 0 ? ` / 缓存写 ${totalCacheWriteTokens.toLocaleString()}` : ''}`;
    const outNote =
      totalReasoningTokens > 0
        ? `输出 ${totalCompletionTokens.toLocaleString()}（含思考 ${totalReasoningTokens.toLocaleString()}）`
        : `输出 ${totalCompletionTokens.toLocaleString()}`;
    const fixNote = staticFixed ? '（已自动通过服务端语法预检修正）' : '';
    appendGameMessage({
      gameId: targetGameId,
      role: 'assistant',
      tone: 'success',
      text: `《${title}》做好了${fixNote}，右边黑板上可以直接试玩。想改玩法就接着说；只改题目点“改题”，不扣积分。`,
      meta: `v${saved.versionNum} · ${cacheNote} · ${outNote} · 扣 ${billing.creditsCost.toFixed(2)} 积分，余额 ${billing.balanceAfter.toFixed(2)}`,
    });

    const donePayload: DonePayload = {
      gameId: saved.gameId,
      shortCode: saved.shortCode,
      title,
      versionId: saved.versionId,
      versionNum: saved.versionNum,
      htmlCode,
      plan,
      promptTokens: totalPromptTokens,
      cachedTokens: totalCachedTokens,
      cacheWriteTokens: totalCacheWriteTokens,
      completionTokens: totalCompletionTokens,
      reasoningTokens: totalReasoningTokens,
      modelName: modelNameStr,
      officialYuan: billing.officialYuan,
      creditsCost: billing.creditsCost,
      balanceAfter: billing.balanceAfter,
      staticFixed,
    };

    job.title = title;
    job.stage = 'done';
    job.status = 'done';
    job.statusMessage = '生成完成';
    job.result = donePayload;
    emit(job, { event: 'done', data: donePayload });
  } catch (err) {
    if (job.cancelled || jobSignal.aborted) {
      return;
    }
    const msg = err instanceof Error ? err.message : '生成过程发生错误，请重试';
    job.stage = 'error';
    job.status = 'error';
    job.statusMessage = msg;
    job.error = msg;
    if (job.gameId) {
      appendGameMessage({
        gameId: job.gameId,
        role: 'system',
        tone: 'error',
        text: msg,
      });
    }
    emit(job, { event: 'error', data: { message: msg } });
  } finally {
    if (activeJobByUser.get(input.userId) === job.jobId) {
      activeJobByUser.delete(input.userId);
    }
  }
}
