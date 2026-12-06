import { db } from '../db.js';
import './schema.js';

type ParamType = 'number' | 'boolean' | 'string';

interface ParamDef {
  type: ParamType;
  default: number | boolean | string;
  description: string;
  min?: number;
  max?: number;
  maxLength?: number;
}

export const PARAM_DEFS: Record<string, ParamDef> = {
  expMultiplier: {
    type: 'number',
    default: 1,
    description: '战斗经验倍率（0.1 ~ 10）',
    min: 0.1,
    max: 10,
  },
  silverMultiplier: {
    type: 'number',
    default: 1,
    description: '战斗银两倍率（0.1 ~ 10）',
    min: 0.1,
    max: 10,
  },
  dropMultiplier: {
    type: 'number',
    default: 1,
    description: '普通掉落概率倍率（0.1 ~ 10）',
    min: 0.1,
    max: 10,
  },
  maintenanceMode: {
    type: 'boolean',
    default: false,
    description: '维护模式开关：开启后仅 GM 可访问游戏接口',
  },
  maintenanceMessage: {
    type: 'string',
    default: '服务器维护中，请稍后再试',
    description: '维护提示文案（最长 200 字）',
    maxLength: 200,
  },
};

interface ActivitySeed {
  key: string;
  name: string;
  description: string;
}

const ACTIVITY_SEEDS: ActivitySeed[] = [
  { key: 'world_boss', name: '世界BOSS', description: '每日世界BOSS挑战' },
  { key: 'escort', name: '押镖', description: '每日押镖活动' },
  { key: 'paohuan', name: '跑环', description: '跑环任务' },
  { key: 'keju', name: '科举', description: '每日科举答题' },
  { key: 'casino', name: '赌坊', description: '骰宝与赤壁竞猜' },
  { key: 'arena', name: '竞技场', description: '玩家竞技挑战' },
];

let paramCache: Map<string, unknown> | null = null;

function ensureSeeds(): void {
  const now = Date.now();
  const insertParam = db.prepare(
    'INSERT OR IGNORE INTO game_configs (key, value_json, updated_at) VALUES (?, ?, ?)',
  );
  for (const [key, def] of Object.entries(PARAM_DEFS)) {
    insertParam.run(key, JSON.stringify(def.default), now);
  }
  const insertActivity = db.prepare(
    `INSERT OR IGNORE INTO game_activities
      (key, name, description, enabled, starts_at, ends_at, config_json, updated_at)
     VALUES (?, ?, ?, 1, NULL, NULL, '{}', ?)`,
  );
  for (const seed of ACTIVITY_SEEDS) {
    insertActivity.run(seed.key, seed.name, seed.description, now);
  }
}

function loadParams(): Map<string, unknown> {
  ensureSeeds();
  const rows = db.prepare('SELECT key, value_json FROM game_configs').all() as unknown as Array<{
    key: string;
    value_json: string;
  }>;
  const map = new Map<string, unknown>();
  for (const row of rows) {
    try {
      map.set(row.key, JSON.parse(row.value_json));
    } catch {
      const def = PARAM_DEFS[row.key];
      if (def) map.set(row.key, def.default);
    }
  }
  return map;
}

function params(): Map<string, unknown> {
  if (!paramCache) paramCache = loadParams();
  return paramCache;
}

export function getParam<T = unknown>(key: string): T {
  return params().get(key) as T;
}

function validateParam(key: string, raw: unknown): number | boolean | string {
  const def = PARAM_DEFS[key];
  if (!def) {
    throw Object.assign(new Error('未知的配置项'), { statusCode: 404 });
  }
  if (def.type === 'number') {
    const value = typeof raw === 'string' ? Number(raw) : raw;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw Object.assign(new Error('该配置项必须是数字'), { statusCode: 400 });
    }
    if (def.min !== undefined && value < def.min) {
      throw Object.assign(new Error(`数值不能小于 ${def.min}`), { statusCode: 400 });
    }
    if (def.max !== undefined && value > def.max) {
      throw Object.assign(new Error(`数值不能大于 ${def.max}`), { statusCode: 400 });
    }
    return Math.round(value * 1000) / 1000;
  }
  if (def.type === 'boolean') {
    if (typeof raw !== 'boolean') {
      throw Object.assign(new Error('该配置项必须是布尔值'), { statusCode: 400 });
    }
    return raw;
  }
  if (typeof raw !== 'string') {
    throw Object.assign(new Error('该配置项必须是字符串'), { statusCode: 400 });
  }
  const value = raw.trim();
  if (!value) {
    throw Object.assign(new Error('配置内容不能为空'), { statusCode: 400 });
  }
  if (def.maxLength !== undefined && value.length > def.maxLength) {
    throw Object.assign(new Error(`内容不能超过 ${def.maxLength} 个字符`), { statusCode: 400 });
  }
  return value;
}

export function getConfigView() {
  const rows = db
    .prepare('SELECT key, value_json, updated_at FROM game_configs')
    .all() as unknown as Array<{ key: string; value_json: string; updated_at: number }>;
  const updated = new Map(rows.map((r) => [r.key, r.updated_at]));
  return Object.entries(PARAM_DEFS).map(([key, def]) => ({
    key,
    value: getParam(key),
    type: def.type,
    description: def.description,
    min: def.min,
    max: def.max,
    maxLength: def.maxLength,
    updatedAt: updated.get(key) ?? null,
  }));
}

export function setParam(key: string, raw: unknown, operatorId: number) {
  const value = validateParam(key, raw);
  db.prepare(
    `INSERT INTO game_configs (key, value_json, updated_by, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value_json = excluded.value_json,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`,
  ).run(key, JSON.stringify(value), operatorId, Date.now());
  if (paramCache) paramCache.set(key, value);
  return value;
}

export function getRewardMultipliers(): { exp: number; silver: number; drop: number } {
  const exp = Number(getParam('expMultiplier'));
  const silver = Number(getParam('silverMultiplier'));
  const drop = Number(getParam('dropMultiplier'));
  return {
    exp: Number.isFinite(exp) ? exp : 1,
    silver: Number.isFinite(silver) ? silver : 1,
    drop: Number.isFinite(drop) ? drop : 1,
  };
}

export function isMaintenanceEnabled(): boolean {
  return Boolean(getParam('maintenanceMode'));
}

export function getMaintenanceMessage(): string {
  const msg = getParam('maintenanceMessage');
  return typeof msg === 'string' && msg ? msg : '服务器维护中，请稍后再试';
}

interface ActivityRow {
  key: string;
  name: string;
  description: string | null;
  enabled: number;
  starts_at: number | null;
  ends_at: number | null;
  updated_at: number;
}

function mapActivity(row: ActivityRow, now = Date.now()) {
  const windowOpen =
    (row.starts_at === null || row.starts_at <= now) && (row.ends_at === null || row.ends_at >= now);
  return {
    key: row.key,
    name: row.name,
    description: row.description ?? '',
    enabled: Boolean(row.enabled),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    updatedAt: row.updated_at,
    active: Boolean(row.enabled) && windowOpen,
  };
}

export function listActivities() {
  ensureSeeds();
  const rows = db
    .prepare('SELECT * FROM game_activities ORDER BY key ASC')
    .all() as unknown as ActivityRow[];
  return rows.map((row) => mapActivity(row));
}

export function isActivityEnabled(key: string, now = Date.now()): boolean {
  ensureSeeds();
  const row = db.prepare('SELECT * FROM game_activities WHERE key = ?').get(key) as
    | ActivityRow
    | undefined;
  if (!row) return true;
  return mapActivity(row, now).active;
}

function parseTime(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Date.parse(String(value));
  if (!Number.isFinite(num)) {
    throw Object.assign(new Error(`${label}格式不正确`), { statusCode: 400 });
  }
  return num;
}

export function setActivity(
  key: string,
  patch: { enabled?: unknown; startsAt?: unknown; endsAt?: unknown },
  operatorId: number,
) {
  ensureSeeds();
  const row = db.prepare('SELECT * FROM game_activities WHERE key = ?').get(key) as
    | ActivityRow
    | undefined;
  if (!row) {
    throw Object.assign(new Error('活动不存在'), { statusCode: 404 });
  }

  const enabled =
    patch.enabled === undefined ? Boolean(row.enabled) : Boolean(patch.enabled);
  const startsAt =
    patch.startsAt === undefined ? row.starts_at : parseTime(patch.startsAt, '开始时间');
  const endsAt = patch.endsAt === undefined ? row.ends_at : parseTime(patch.endsAt, '结束时间');

  if (startsAt !== null && endsAt !== null && startsAt >= endsAt) {
    throw Object.assign(new Error('开始时间必须早于结束时间'), { statusCode: 400 });
  }

  db.prepare(
    `UPDATE game_activities
        SET enabled = ?, starts_at = ?, ends_at = ?, updated_by = ?, updated_at = ?
      WHERE key = ?`,
  ).run(enabled ? 1 : 0, startsAt, endsAt, operatorId, Date.now(), key);

  const updated = db
    .prepare('SELECT * FROM game_activities WHERE key = ?')
    .get(key) as unknown as ActivityRow;
  return mapActivity(updated);
}

// Ensure defaults exist as soon as the module is loaded by any consumer.
ensureSeeds();
