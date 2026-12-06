import type { EnemyDef } from '@hxsg/shared';

type StatKey = 'hp' | 'mp' | 'atk' | 'spd';
export type EnemyStats = Record<StatKey, number>;

const ORDER: StatKey[] = ['hp', 'mp', 'atk', 'spd'];

/** 每级可分配的成长点。 */
const LEVEL_POINTS = 10;
/** 每点成长折算的属性收益。 */
const PER_POINT: Record<StatKey, number> = { hp: 5.4, mp: 8, atk: 4, spd: 4.6 };
/** 各属性获得成长点的基准权重（气血权重最高）。 */
const BASE_WEIGHT: Record<StatKey, number> = { hp: 6, mp: 0.6, atk: 1.2, spd: 0.35 };

function randomInRange([min, max]: [number, number]): number {
  if (max <= min) return min;
  return min + Math.random() * (max - min);
}

function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.min(200, Math.max(1, Math.floor(level)));
}

function roundStats(stats: EnemyStats): EnemyStats {
  return {
    hp: Math.max(1, Math.round(stats.hp)),
    mp: Math.max(0, Math.round(stats.mp)),
    atk: Math.max(0, Math.round(stats.atk)),
    spd: Math.max(0, Math.round(stats.spd)),
  };
}

/**
 * 普通野怪战斗时随机生成属性：初值在区间内随机，升级点随机分配到四项属性。
 * 没有配置随机区间的野怪（特殊 NPC、BOSS 等）直接使用固定面板。
 */
export function rollEnemyStats(enemy: EnemyDef, level = enemy.level): EnemyStats {
  const range = enemy.random;
  if (!range) {
    return { hp: enemy.hp, mp: enemy.mp, atk: enemy.atk, spd: enemy.spd };
  }
  const stats: EnemyStats = {
    hp: randomInRange(range.hp),
    mp: randomInRange(range.mp),
    atk: randomInRange(range.atk),
    spd: randomInRange(range.spd),
  };
  const levels = clampLevel(level);
  for (let lv = 1; lv < levels; lv += 1) {
    const weights = ORDER.map((key) => BASE_WEIGHT[key] * (0.65 + Math.random() * 0.7));
    const total = weights.reduce((sum, value) => sum + value, 0);
    ORDER.forEach((key, index) => {
      stats[key] += LEVEL_POINTS * (weights[index] / total) * PER_POINT[key];
    });
  }
  return roundStats(stats);
}

/**
 * 非随机场景（特殊 NPC）使用的固定面板：按区间中位值 + 固定加点计算，
 * 结果保存进野怪数据，保证每次战斗一致。
 */
export function snapshotEnemyStats(enemy: EnemyDef, level = enemy.level): EnemyStats {
  const range = enemy.random;
  if (!range) {
    return { hp: enemy.hp, mp: enemy.mp, atk: enemy.atk, spd: enemy.spd };
  }
  const stats: EnemyStats = {
    hp: (range.hp[0] + range.hp[1]) / 2,
    mp: (range.mp[0] + range.mp[1]) / 2,
    atk: (range.atk[0] + range.atk[1]) / 2,
    spd: (range.spd[0] + range.spd[1]) / 2,
  };
  const levels = clampLevel(level);
  const weightTotal = ORDER.reduce((sum, key) => sum + BASE_WEIGHT[key], 0);
  for (let lv = 1; lv < levels; lv += 1) {
    ORDER.forEach((key) => {
      stats[key] += LEVEL_POINTS * (BASE_WEIGHT[key] / weightTotal) * PER_POINT[key];
    });
  }
  return roundStats(stats);
}
