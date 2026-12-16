import type { ModelPricingItem } from '@teacher-gen/shared';
import { getDb } from '../db/index.js';

function mapPricingRow(r: Record<string, unknown>): ModelPricingItem {
  return {
    model: String(r.model),
    inputPerM: Number(r.input_per_m),
    cacheHitPerM: Number(r.cache_hit_per_m),
    cacheWritePerM: Number(r.cache_write_per_m),
    outputPerM: Number(r.output_per_m),
    note: String(r.note ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export function listModelPricing(): ModelPricingItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT model, input_per_m, cache_hit_per_m, cache_write_per_m, output_per_m, note, updated_at
       FROM model_pricing
       ORDER BY model ASC`,
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapPricingRow);
}

export function findModelPricing(modelName: string | undefined | null): ModelPricingItem | null {
  const clean = String(modelName ?? '').trim();
  if (!clean) return null;
  const db = getDb();
  const exact = db
    .prepare(
      `SELECT model, input_per_m, cache_hit_per_m, cache_write_per_m, output_per_m, note, updated_at
       FROM model_pricing
       WHERE lower(model) = lower(?)
       LIMIT 1`,
    )
    .get(clean) as Record<string, unknown> | undefined;
  return exact ? mapPricingRow(exact) : null;
}

export function upsertModelPricing(input: {
  model: string;
  inputPerM: number;
  cacheHitPerM: number;
  cacheWritePerM: number;
  outputPerM: number;
  note?: string;
}): ModelPricingItem {
  const model = input.model.trim();
  if (!model) {
    throw new Error('请填写模型名称');
  }
  const inputPerM = Math.max(0, Number(input.inputPerM) || 0);
  const cacheHitPerM = Math.max(0, Number(input.cacheHitPerM) || 0);
  const cacheWritePerM = Math.max(0, Number(input.cacheWritePerM) || 0);
  const outputPerM = Math.max(0, Number(input.outputPerM) || 0);
  const note = String(input.note ?? '').trim().slice(0, 120);

  const db = getDb();
  db.prepare(
    `INSERT INTO model_pricing (model, input_per_m, cache_hit_per_m, cache_write_per_m, output_per_m, note, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(model) DO UPDATE SET
       input_per_m = excluded.input_per_m,
       cache_hit_per_m = excluded.cache_hit_per_m,
       cache_write_per_m = excluded.cache_write_per_m,
       output_per_m = excluded.output_per_m,
       note = excluded.note,
       updated_at = datetime('now')`,
  ).run(model, inputPerM, cacheHitPerM, cacheWritePerM, outputPerM, note);

  return findModelPricing(model)!;
}

export function deleteModelPricing(modelName: string): boolean {
  const db = getDb();
  const res = db
    .prepare(`DELETE FROM model_pricing WHERE lower(model) = lower(?)`)
    .run(modelName.trim());
  return Number(res.changes) > 0;
}
