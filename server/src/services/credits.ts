import type { CreditLedgerItem } from '@teacher-gen/shared';
import { DatabaseSync } from 'node:sqlite';
import { getDb, withTransaction } from '../db/index.js';
import { findModelPricing } from './pricing.js';
import { getSystemSettings, resolveModelConfig } from './settings.js';

export interface UsageSegment {
  tier: 'main' | 'plan';
  model?: string;
  promptTokens: number;
  cachedTokens?: number;
  cacheWriteTokens?: number;
  completionTokens: number;
  reasoningTokens?: number;
}

export function roundCredits(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function roundYuan(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1_000_000) / 1_000_000;
}

/**
 * Resolves exact per-1M RMB pricing for a segment:
 * 1) Independent `model_pricing` table match (case-insensitive)
 * 2) Fallback to configured tier default pricing in `system_settings`
 */
function resolveSegmentPricing(seg: UsageSegment) {
  const custom = findModelPricing(seg.model);
  if (custom) {
    return {
      inputPerM: custom.inputPerM,
      cacheHitPerM: custom.cacheHitPerM,
      cacheWritePerM: custom.cacheWritePerM,
      outputPerM: custom.outputPerM,
    };
  }
  const cfg = resolveModelConfig(seg.tier);
  return {
    inputPerM: cfg.priceInputPerM,
    cacheHitPerM: cfg.priceCacheHitPerM,
    cacheWritePerM: cfg.priceInputPerM,
    outputPerM: cfg.priceOutputPerM,
  };
}

/**
 * Computes exact credits cost (precision: 0.01 credit) across one or more model calls,
 * following official API token accounting:
 *   officialYuan = (uncachedInput * inputPerM + cacheRead * cacheHitPerM + cacheWrite * cacheWritePerM + completion * outputPerM) / 1e6
 *   credits = round2(officialYuan * priceMarkup * creditsPerYuan)
 */
export function calculateSegmentedCreditsCost(
  segments: UsageSegment[],
): { credits: number; officialYuan: number; billedYuan: number } {
  const s = getSystemSettings();
  let officialYuan = 0;

  for (const seg of segments) {
    const p = resolveSegmentPricing(seg);
    const safePrompt = Math.max(0, seg.promptTokens);
    const safeCached = Math.min(safePrompt, Math.max(0, seg.cachedTokens ?? 0));
    const safeCacheWrite = Math.min(
      Math.max(0, safePrompt - safeCached),
      Math.max(0, seg.cacheWriteTokens ?? 0),
    );
    const uncachedInput = Math.max(0, safePrompt - safeCached - safeCacheWrite);
    const safeCompletion = Math.max(0, seg.completionTokens);

    officialYuan +=
      (uncachedInput * p.inputPerM +
        safeCached * p.cacheHitPerM +
        safeCacheWrite * p.cacheWritePerM +
        safeCompletion * p.outputPerM) /
      1_000_000;
  }

  if (officialYuan <= 0) {
    return { credits: 0, officialYuan: 0, billedYuan: 0 };
  }

  const billedYuan = officialYuan * s.priceMarkup;
  const rawCredits = billedYuan * s.creditsPerYuan;
  const credits = Math.max(0.01, roundCredits(rawCredits));
  return {
    credits,
    officialYuan: roundYuan(officialYuan),
    billedYuan: roundYuan(billedYuan),
  };
}

export function calculateCreditsCost(
  promptTokens: number,
  completionTokens: number,
  cachedTokens = 0,
  tier: 'main' | 'plan' = 'main',
  model?: string,
  cacheWriteTokens = 0,
): { credits: number; officialYuan: number; billedYuan: number } {
  return calculateSegmentedCreditsCost([
    { tier, model, promptTokens, cachedTokens, cacheWriteTokens, completionTokens },
  ]);
}

export interface DeductCreditsParams {
  userId: number;
  gameId: string | null;
  actionType: 'generate' | 'chat_edit' | 'repair_free';
  promptTokens: number;
  cachedTokens?: number;
  cacheWriteTokens?: number;
  completionTokens: number;
  reasoningTokens?: number;
  modelName?: string;
  segments?: UsageSegment[];
  remark: string;
}

export function deductCreditsForUsageInTransaction(
  db: DatabaseSync,
  params: DeductCreditsParams,
): { creditsCost: number; officialYuan: number; balanceAfter: number } {
  const cachedTokens = Math.max(0, params.cachedTokens ?? 0);
  const cacheWriteTokens = Math.max(0, params.cacheWriteTokens ?? 0);
  const reasoningTokens = Math.max(0, params.reasoningTokens ?? 0);
  const modelName = String(params.modelName ?? '').trim();

  const calc =
    params.segments && params.segments.length > 0
      ? calculateSegmentedCreditsCost(params.segments)
      : calculateCreditsCost(
          params.promptTokens,
          params.completionTokens,
          cachedTokens,
          'main',
          modelName || undefined,
          cacheWriteTokens,
        );

  const creditsCost = params.actionType === 'repair_free' ? 0 : calc.credits;

  const row = db
    .prepare(`SELECT credits FROM users WHERE id = ?`)
    .get(params.userId) as { credits: number } | undefined;
  if (!row) {
    throw new Error('用户不存在');
  }

  const currentBalance = roundCredits(Number(row.credits));
  const nextBalance = Math.max(0, roundCredits(currentBalance - creditsCost));
  const actualDelta = roundCredits(nextBalance - currentBalance);

  if (actualDelta !== 0) {
    db.prepare(`UPDATE users SET credits = ? WHERE id = ?`).run(nextBalance, params.userId);
  }

  db.prepare(
    `INSERT INTO credit_ledger (
       user_id, game_id, action_type, delta_credits, balance_after,
       prompt_tokens, cached_tokens, cache_write_tokens, completion_tokens, reasoning_tokens,
       model_name, official_yuan, remark
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    params.userId,
    params.gameId,
    params.actionType,
    actualDelta,
    nextBalance,
    params.promptTokens,
    cachedTokens,
    cacheWriteTokens,
    params.completionTokens,
    reasoningTokens,
    modelName,
    calc.officialYuan,
    params.remark,
  );

  return {
    creditsCost: Math.abs(actualDelta),
    officialYuan: calc.officialYuan,
    balanceAfter: nextBalance,
  };
}

export function deductCreditsForUsage(
  params: DeductCreditsParams,
): { creditsCost: number; officialYuan: number; balanceAfter: number } {
  return withTransaction((db) => deductCreditsForUsageInTransaction(db, params));
}

export function adminAdjustCredits(params: {
  userId: number;
  delta: number;
  remark: string;
}): { balanceAfter: number } {
  return withTransaction((db) => {
    const row = db
      .prepare(`SELECT credits FROM users WHERE id = ?`)
      .get(params.userId) as { credits: number } | undefined;
    if (!row) {
      throw new Error('用户不存在');
    }

    const currentBalance = roundCredits(Number(row.credits));
    const nextBalance = Math.max(0, roundCredits(currentBalance + roundCredits(params.delta)));
    const actualDelta = roundCredits(nextBalance - currentBalance);

    db.prepare(`UPDATE users SET credits = ? WHERE id = ?`).run(nextBalance, params.userId);
    db.prepare(
      `INSERT INTO credit_ledger (user_id, game_id, action_type, delta_credits, balance_after, remark)
       VALUES (?, NULL, 'admin_adjust', ?, ?, ?)`,
    ).run(params.userId, actualDelta, nextBalance, params.remark || '管理员调整积分');

    return { balanceAfter: nextBalance };
  });
}

export function getUserLedger(userId: number, limit = 50): CreditLedgerItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, user_id, game_id, action_type, delta_credits, balance_after,
              prompt_tokens, cached_tokens, cache_write_tokens, completion_tokens, reasoning_tokens,
              model_name, official_yuan, remark, created_at
       FROM credit_ledger
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT ?`,
    )
    .all(userId, limit) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    userId: Number(r.user_id),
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
}
