import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { hashPassword } from '../services/auth.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(config.dataDir, { recursive: true });
  const dbPath = path.join(config.dataDir, 'app.db');
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT '',
      password_reset_required INTEGER NOT NULL DEFAULT 0,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'teacher',
      credits INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      short_code TEXT NOT NULL UNIQUE,
      current_version_id INTEGER,
      play_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS game_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id TEXT NOT NULL,
      version_num INTEGER NOT NULL,
      edit_type TEXT NOT NULL,
      prompt TEXT NOT NULL,
      plan_json TEXT,
      html_code TEXT NOT NULL,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      credits_cost INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS credit_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      game_id TEXT,
      action_type TEXT NOT NULL,
      delta_credits INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      remark TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS game_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id TEXT NOT NULL,
      role TEXT NOT NULL,
      tone TEXT,
      text TEXT NOT NULL,
      meta TEXT,
      plan_json TEXT,
      math_fixed_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS template_demos (
      template_id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS model_pricing (
      model TEXT PRIMARY KEY,
      input_per_m REAL NOT NULL DEFAULT 2,
      cache_hit_per_m REAL NOT NULL DEFAULT 0.2,
      cache_write_per_m REAL NOT NULL DEFAULT 2,
      output_per_m REAL NOT NULL DEFAULT 8,
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_games_user_id ON games(user_id);
    CREATE INDEX IF NOT EXISTS idx_game_versions_game_id ON game_versions(game_id);
    CREATE INDEX IF NOT EXISTS idx_credit_ledger_user_id ON credit_ledger(user_id);
    CREATE INDEX IF NOT EXISTS idx_game_messages_game_id ON game_messages(game_id);
    CREATE INDEX IF NOT EXISTS idx_template_demos_game_id ON template_demos(game_id);
  `);

  // Safe additive column migrations for existing databases
  const ensureColumn = (table: string, col: string, definition: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${definition}`);
    }
  };
  ensureColumn('game_versions', 'cached_tokens', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('game_versions', 'cache_write_tokens', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('game_versions', 'reasoning_tokens', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('game_versions', 'model_name', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('game_versions', 'official_yuan', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('credit_ledger', 'cached_tokens', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('credit_ledger', 'cache_write_tokens', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('credit_ledger', 'reasoning_tokens', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('credit_ledger', 'model_name', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('credit_ledger', 'official_yuan', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('users', 'subject', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'display_name', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'password_reset_required', 'INTEGER NOT NULL DEFAULT 0');
  db.exec(`UPDATE users SET display_name = username WHERE display_name = ''`);
  ensureColumn('users', 'token_version', 'INTEGER NOT NULL DEFAULT 0');

  // Seed default reference pricing for common models (INSERT OR IGNORE never overwrites admin edits)
  const defaultPricing: Array<[string, number, number, number, number, string]> = [
    ['deepseek-chat', 2, 0.2, 2, 3, 'DeepSeek V3.2 官方参考价'],
    ['deepseek-reasoner', 2, 0.2, 2, 3, 'DeepSeek 思考版官方参考价'],
    ['deepseek-v4.1-flash-1017', 2, 0.04, 2, 8, '中转站 DeepSeek Flash 参考价'],
    ['glm-5.3-flash', 1, 0.1, 1, 4, '智谱 Flash（支持识图）参考价'],
    ['kimi-k2.7-code', 4, 0.4, 4, 16, 'Kimi Code 参考价'],
    ['claude-haiku-5.5', 7, 0.7, 8.75, 35, 'Claude Haiku 参考价'],
    ['gemini-2.5-flash', 1.1, 0.27, 1.1, 4.4, 'Gemini 2.5 Flash 参考价'],
    ['qwen-plus', 0.8, 0.16, 0.8, 2, '通义千问 Plus 参考价'],
  ];
  const insertPrice = db.prepare(
    `INSERT OR IGNORE INTO model_pricing (model, input_per_m, cache_hit_per_m, cache_write_per_m, output_per_m, note)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const row of defaultPricing) {
    insertPrice.run(...row);
  }

  // Seed default system settings if missing (DeepSeek pricing: 2 / 0.04 / 8 RMB per 1M, 100 credits = 1 RMB, x1.5 markup)
  const defaults: Record<string, string> = {
    llm_base_url: config.defaultLlmBaseUrl,
    llm_api_key: config.defaultLlmApiKey,
    llm_model: config.defaultLlmModel,
    plan_llm_base_url: '',
    plan_llm_api_key: '',
    plan_llm_model: '',
    plan_price_input_per_m: '2',
    plan_price_cache_hit_per_m: '0.04',
    plan_price_output_per_m: '8',
    initial_register_credits: '100',
    price_input_per_m: '2',
    price_cache_hit_per_m: '0.04',
    price_output_per_m: '8',
    credits_per_yuan: '100',
    price_markup: '1.5',
    allow_registration: 'true',
    registration_invite_code: '',
  };

  const insertSetting = db.prepare(
    `INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)`,
  );
  for (const [k, v] of Object.entries(defaults)) {
    insertSetting.run(k, v);
  }

  // Seed initial admin user if no admin exists
  const existingAdmin = db
    .prepare(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`)
    .get() as { id: number } | undefined;

  if (!existingAdmin) {
    const hash = hashPassword(config.adminPassword);
    const res = db
      .prepare(
        `INSERT OR IGNORE INTO users (username, display_name, password_hash, role, credits, is_active) VALUES (?, ?, ?, 'admin', 99999, 1)`,
      )
      .run(config.adminUsername, config.adminUsername, hash);
    if (res.changes > 0) {
      db.prepare(
        `INSERT INTO credit_ledger (user_id, action_type, delta_credits, balance_after, remark) VALUES (?, 'register_bonus', 99999, 99999, '初始管理员账户')`,
      ).run(res.lastInsertRowid);
    }
  }

  dbInstance = db;
  return db;
}

export function withTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}
