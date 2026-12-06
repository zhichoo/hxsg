import { ROLE_CLASS_META } from './gameData.js';
import type { GeneralResistances, RoleClass } from './types.js';

export const SKILL_TIER_THRESHOLDS = [0, 200, 700, 1800, 4000, 10000];

export function expRequiredForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  const base = 80 * Math.pow(lv, 1.55) + 40 * lv;
  if (lv <= 12) {
    return Math.floor(base);
  }
  // Smoothly extends mid/late progression (Lv.13 -> Lv.60) for a 2-week to 1-month lifespan
  return Math.floor(base + 320 * Math.pow(lv - 12, 1.85));
}

export function getSkillTier(proficiency: number): { tier: number; nextTierProf: number } {
  const p = Math.max(0, Math.min(10000, proficiency));
  if (p >= 4000) return { tier: 5, nextTierProf: 10000 };
  if (p >= 1800) return { tier: 4, nextTierProf: 4000 };
  if (p >= 700) return { tier: 3, nextTierProf: 1800 };
  if (p >= 200) return { tier: 2, nextTierProf: 700 };
  return { tier: 1, nextTierProf: 200 };
}

export function getSkillMaxTargets(aoe: boolean, proficiency: number): number {
  if (!aoe) return 1;
  const { tier } = getSkillTier(proficiency);
  // Classic HXSG progression: 1阶打2个, 2阶打3个, 3阶打4个, 4阶以上打5个(全屏)
  return Math.min(5, tier + 1);
}

export function getSkillPowerMultiplier(basePower: number, proficiency: number, intPts = 0): number {
  const profBonus = 1 + Math.min(0.65, proficiency / 4500);
  // Gentle capped INT scaling (since INT already contributes to base ATK)
  const intBonus = 1 + Math.min(0.45, intPts * 0.004);
  return basePower * profBonus * intBonus;
}

export function calcRoleStats(
  roleClass: RoleClass,
  level: number,
  alloc: { vit?: number; str?: number; int?: number; agi?: number } = {},
  rebirth = 0,
) {
  const m = ROLE_CLASS_META[roleClass];
  const lv = Math.max(1, level);
  const vit = Math.max(0, alloc.vit ?? 0);
  const str = Math.max(0, alloc.str ?? 0);
  const intel = Math.max(0, alloc.int ?? 0);
  const agi = Math.max(0, alloc.agi ?? 0);

  const hpGain = roleClass === 'wushi' ? 24 : roleClass === 'yiren' ? 19 : 18;
  const mpGain = roleClass === 'wushi' ? 8 : 20;
  const atkGain = roleClass === 'wushi' ? 6 : roleClass === 'yiren' ? 5 : 4;
  const defGain = roleClass === 'wushi' ? 3 : 2;
  const spdGain = roleClass === 'wenren' ? 4 : roleClass === 'yiren' ? 3 : 2;
  const rebirthMult = 1 + Math.max(0, rebirth) * 0.15;

  return {
    maxHp: Math.round((m.baseHp + (lv - 1) * hpGain + vit * 18) * rebirthMult),
    maxMp: Math.round((m.baseMp + (lv - 1) * mpGain + intel * 16) * rebirthMult),
    atk: Math.round(
      (m.baseAtk + (lv - 1) * atkGain + str * 3 + (roleClass !== 'wushi' ? Math.round(intel * 1.5) : 0)) *
        rebirthMult,
    ),
    def: Math.round((m.baseDef + (lv - 1) * defGain + vit * 1) * rebirthMult),
    spd: Math.round((m.baseSpd + (lv - 1) * spdGain + agi * 3) * rebirthMult),
  };
}

export function calcDamage(
  attackerAtk: number,
  targetDefending: boolean,
  powerMultiplier = 1,
  opts: { resistPct?: number; targetTrapped?: boolean } = {},
): { damage: number; crit: boolean } {
  const variance = 0.9 + Math.random() * 0.22;
  const crit = Math.random() < 0.14;
  let dmg = attackerAtk * powerMultiplier * variance * (crit ? 1.55 : 1);
  if (targetDefending) {
    dmg *= 0.5;
  }
  if (opts.targetTrapped) {
    dmg *= 1.25;
  }
  const resist = Math.max(0, Math.min(85, opts.resistPct ?? 0));
  dmg *= 1 - resist / 100;
  return {
    damage: Math.max(1, Math.round(dmg)),
    crit,
  };
}

/** 防御减伤：按等级动态缩放，上限 35%。 */
export function calcDefenseMitigation(def: number, level: number): number {
  const d = Math.max(0, def);
  const scale = 300 + Math.max(1, level) * 20;
  return Math.min(0.35, d / (d + scale));
}

/** 副将防御：随成长、等级、转生与默契成长。 */
export function calcGeneralDefense(
  roleClass: RoleClass,
  level: number,
  growth: number,
  rebirth = 0,
  statPct = 0,
): number {
  const meta = ROLE_CLASS_META[roleClass];
  const lv = Math.max(1, level);
  const lateLv = Math.max(0, lv - 20);
  const tierScale = Math.max(0.2, (growth - 0.92) * 2.5);
  const defGain = roleClass === 'wushi' ? 2.6 : 2.0;
  const base = meta.baseDef * 0.8 + (lv - 1) * defGain * growth + lateLv * 3.2 * tierScale;
  return Math.max(
    0,
    Math.round(
      base * (1 + Math.max(0, rebirth) * 0.15) * (1 + Math.max(0, statPct) / 100),
    ),
  );
}

/** 副将五项抗性：物理/法术成长较慢，乱/封/围成长较快，统一封顶 75%。 */
export function calcGeneralResistances(
  rebirth: number,
  intimacyResistBonus: number,
): GeneralResistances {
  const r = Math.max(0, rebirth);
  const bonus = Math.max(0, intimacyResistBonus);
  const phys = Math.min(75, 5 + r * 6 + bonus);
  const control = Math.min(75, 10 + r * 8 + bonus);
  return { phys, chaos: control, seal: control, trap: control, magic: phys };
}

export function calcControlChance(
  baseRate: number,
  proficiency: number,
  targetResistPct: number,
): number {
  const profBonus = Math.min(0.25, proficiency / 8000);
  const raw = baseRate + profBonus - targetResistPct / 100;
  return Math.max(0.08, Math.min(0.95, raw));
}
