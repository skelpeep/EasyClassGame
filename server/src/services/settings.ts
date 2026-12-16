import type { SystemSettings } from '@teacher-gen/shared';
import { getDb } from '../db/index.js';

export function getSystemSettings(): SystemSettings {
  const db = getDb();
  const rows = db
    .prepare(`SELECT key, value FROM system_settings`)
    .all() as Array<{ key: string; value: string }>;

  const map = new Map(rows.map((r) => [r.key, r.value]));

  const priceInputPerM = Math.max(0, Number(map.get('price_input_per_m') ?? 2));
  const priceCacheHitPerM = Math.max(0, Number(map.get('price_cache_hit_per_m') ?? 0.04));
  const priceOutputPerM = Math.max(0, Number(map.get('price_output_per_m') ?? 8));

  return {
    llmBaseUrl: map.get('llm_base_url') ?? 'https://api.deepseek.com/v1',
    llmApiKey: map.get('llm_api_key') ?? '',
    llmModel: map.get('llm_model') ?? 'deepseek-chat',
    planLlmBaseUrl: map.get('plan_llm_base_url') ?? '',
    planLlmApiKey: map.get('plan_llm_api_key') ?? '',
    planLlmModel: map.get('plan_llm_model') ?? '',
    planPriceInputPerM: Math.max(
      0,
      Number(map.get('plan_price_input_per_m') ?? priceInputPerM),
    ),
    planPriceCacheHitPerM: Math.max(
      0,
      Number(map.get('plan_price_cache_hit_per_m') ?? priceCacheHitPerM),
    ),
    planPriceOutputPerM: Math.max(
      0,
      Number(map.get('plan_price_output_per_m') ?? priceOutputPerM),
    ),
    initialRegisterCredits: Math.max(0, Number(map.get('initial_register_credits') ?? 100)),
    priceInputPerM,
    priceCacheHitPerM,
    priceOutputPerM,
    creditsPerYuan: Math.max(1, Number(map.get('credits_per_yuan') ?? 100)),
    priceMarkup: Math.max(0.1, Number(map.get('price_markup') ?? 1.5)),
    allowRegistration: (map.get('allow_registration') ?? 'true') === 'true',
    registrationInviteCode: map.get('registration_invite_code') ?? '',
  };
}

export interface ResolvedModelConfig {
  tier: 'main' | 'plan';
  isDedicatedPlan: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  priceInputPerM: number;
  priceCacheHitPerM: number;
  priceOutputPerM: number;
}

export function resolveModelConfig(target: 'main' | 'plan' = 'main'): ResolvedModelConfig {
  const s = getSystemSettings();
  const usePlan = target === 'plan' && Boolean(s.planLlmModel.trim());
  if (usePlan) {
    return {
      tier: 'plan',
      isDedicatedPlan: true,
      baseUrl: (s.planLlmBaseUrl.trim() || s.llmBaseUrl).replace(/\/+$/, ''),
      apiKey: s.planLlmApiKey.trim() || s.llmApiKey,
      model: s.planLlmModel.trim(),
      priceInputPerM: s.planPriceInputPerM,
      priceCacheHitPerM: s.planPriceCacheHitPerM,
      priceOutputPerM: s.planPriceOutputPerM,
    };
  }
  return {
    tier: 'main',
    isDedicatedPlan: false,
    baseUrl: s.llmBaseUrl.replace(/\/+$/, ''),
    apiKey: s.llmApiKey,
    model: s.llmModel,
    priceInputPerM: s.priceInputPerM,
    priceCacheHitPerM: s.priceCacheHitPerM,
    priceOutputPerM: s.priceOutputPerM,
  };
}

export function updateSystemSettings(patch: Partial<SystemSettings>): SystemSettings {
  const db = getDb();
  const upsert = db.prepare(
    `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  );

  const pairs: Array<[string, string | undefined]> = [
    ['llm_base_url', patch.llmBaseUrl?.trim()],
    [
      'llm_api_key',
      patch.llmApiKey !== undefined && !patch.llmApiKey.includes('••••')
        ? patch.llmApiKey.trim()
        : undefined,
    ],
    ['llm_model', patch.llmModel?.trim()],
    ['plan_llm_base_url', patch.planLlmBaseUrl !== undefined ? patch.planLlmBaseUrl.trim() : undefined],
    [
      'plan_llm_api_key',
      patch.planLlmApiKey !== undefined && !patch.planLlmApiKey.includes('••••')
        ? patch.planLlmApiKey.trim()
        : undefined,
    ],
    ['plan_llm_model', patch.planLlmModel !== undefined ? patch.planLlmModel.trim() : undefined],
    [
      'plan_price_input_per_m',
      patch.planPriceInputPerM !== undefined
        ? String(Math.max(0, Number(patch.planPriceInputPerM)))
        : undefined,
    ],
    [
      'plan_price_cache_hit_per_m',
      patch.planPriceCacheHitPerM !== undefined
        ? String(Math.max(0, Number(patch.planPriceCacheHitPerM)))
        : undefined,
    ],
    [
      'plan_price_output_per_m',
      patch.planPriceOutputPerM !== undefined
        ? String(Math.max(0, Number(patch.planPriceOutputPerM)))
        : undefined,
    ],
    [
      'initial_register_credits',
      patch.initialRegisterCredits !== undefined
        ? String(Math.max(0, Math.round(Number(patch.initialRegisterCredits))))
        : undefined,
    ],
    [
      'price_input_per_m',
      patch.priceInputPerM !== undefined
        ? String(Math.max(0, Number(patch.priceInputPerM)))
        : undefined,
    ],
    [
      'price_cache_hit_per_m',
      patch.priceCacheHitPerM !== undefined
        ? String(Math.max(0, Number(patch.priceCacheHitPerM)))
        : undefined,
    ],
    [
      'price_output_per_m',
      patch.priceOutputPerM !== undefined
        ? String(Math.max(0, Number(patch.priceOutputPerM)))
        : undefined,
    ],
    [
      'credits_per_yuan',
      patch.creditsPerYuan !== undefined
        ? String(Math.max(1, Number(patch.creditsPerYuan)))
        : undefined,
    ],
    [
      'price_markup',
      patch.priceMarkup !== undefined
        ? String(Math.max(0.1, Number(patch.priceMarkup)))
        : undefined,
    ],
    [
      'allow_registration',
      patch.allowRegistration !== undefined ? String(Boolean(patch.allowRegistration)) : undefined,
    ],
    [
      'registration_invite_code',
      patch.registrationInviteCode !== undefined
        ? patch.registrationInviteCode.trim().slice(0, 64)
        : undefined,
    ],
  ];

  for (const [key, val] of pairs) {
    if (val !== undefined) {
      upsert.run(key, val);
    }
  }

  return getSystemSettings();
}

export function maskApiKey(key: string): string {
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}
