import type { GameMessage, GamePlan } from '@teacher-gen/shared';
import { getDb } from '../db/index.js';
import type { ConversationTurn } from './prompts.js';

export function appendGameMessage(params: {
  gameId: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  tone?: GameMessage['tone'];
  meta?: string | null;
  plan?: GamePlan | null;
  mathFixedCount?: number;
}): number {
  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO game_messages (game_id, role, tone, text, meta, plan_json, math_fixed_count)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      params.gameId,
      params.role,
      params.tone ?? null,
      params.text,
      params.meta ?? null,
      params.plan ? JSON.stringify(params.plan) : null,
      params.mathFixedCount ?? 0,
    );
  return Number(res.lastInsertRowid);
}

export function getGameMessages(gameId: string, limit = 120): GameMessage[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, game_id, role, tone, text, meta, plan_json, math_fixed_count, created_at
       FROM game_messages
       WHERE game_id = ?
       ORDER BY id ASC
       LIMIT ?`,
    )
    .all(gameId, limit) as Array<Record<string, unknown>>;

  return rows.map((r) => {
    let plan: GamePlan | null = null;
    if (typeof r.plan_json === 'string' && r.plan_json) {
      try {
        plan = JSON.parse(r.plan_json) as GamePlan;
      } catch {
        plan = null;
      }
    }
    return {
      id: Number(r.id),
      gameId: String(r.game_id),
      role: r.role as GameMessage['role'],
      tone: (r.tone as GameMessage['tone']) ?? null,
      text: String(r.text),
      meta: (r.meta as string | null) ?? null,
      plan,
      mathFixedCount: Number(r.math_fixed_count ?? 0),
      createdAt: String(r.created_at),
    };
  });
}

export function getConversationHistoryForLLM(gameId: string, maxTurns = 12): ConversationTurn[] {
  const all = getGameMessages(gameId, 200);
  const turns: ConversationTurn[] = [];

  for (const m of all) {
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    let content = m.text.trim();
    if (m.role === 'assistant' && m.plan) {
      const sample = (m.plan.items || [])
        .slice(0, 8)
        .map((it) => `${it.question}=>${it.answer}`)
        .join('；');
      content += `（${m.plan.grade}${m.plan.subject}，共${m.plan.items?.length ?? 0}题：${sample}）`;
    }
    if (content) {
      turns.push({ role: m.role, content });
    }
  }

  return turns.slice(-maxTurns);
}

export function getLatestGamePlan(gameId: string): GamePlan | null {
  const db = getDb();
  const msgRow = db
    .prepare(
      `SELECT plan_json FROM game_messages
       WHERE game_id = ? AND plan_json IS NOT NULL
       ORDER BY id DESC LIMIT 1`,
    )
    .get(gameId) as { plan_json: string } | undefined;

  if (msgRow?.plan_json) {
    try {
      return JSON.parse(msgRow.plan_json) as GamePlan;
    } catch {
      // fall through
    }
  }

  const verRow = db
    .prepare(
      `SELECT plan_json FROM game_versions
       WHERE game_id = ? AND plan_json IS NOT NULL
       ORDER BY version_num DESC LIMIT 1`,
    )
    .get(gameId) as { plan_json: string } | undefined;

  if (verRow?.plan_json) {
    try {
      return JSON.parse(verRow.plan_json) as GamePlan;
    } catch {
      return null;
    }
  }
  return null;
}

export function clearGameMessages(gameId: string): void {
  const db = getDb();
  db.prepare(`DELETE FROM game_messages WHERE game_id = ?`).run(gameId);
}
