import {
  ENEMY_GROUPS,
  EQUIPMENT_SLOT_LABELS,
  EQUIPMENT_TEMPLATES,
  GENERAL_TEMPLATES,
  ITEMS,
  MAIN_QUESTS,
  MAPS,
  type EnemyDef,
  type EnemyStatRange,
  type MainQuestDef,
} from '@hxsg/shared';
import { db } from '../db.js';
import { snapshotEnemyStats } from '../enemyStats.js';
import './schema.js';

export const CONTENT_TYPES = ['items', 'enemy-groups', 'maps', 'npcs', 'quests'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

type JsonObject = Record<string, unknown>;

// Snapshot of the shipped game data. Overrides are re-applied on top of this
// baseline so resetting an entity always restores the original definition.
const baselineItems = structuredClone(ITEMS) as unknown as Record<string, JsonObject>;
const baselineGroups = structuredClone(ENEMY_GROUPS) as unknown as Record<string, JsonObject>;
const baselineMaps = structuredClone(MAPS) as unknown as Record<string, JsonObject>;
const baselineQuests = structuredClone(MAIN_QUESTS) as MainQuestDef[];

function bad(message: string): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode: 400 });
}

function asRecord(value: unknown, label: string): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw bad(`${label}必须是 JSON 对象`);
  }
  return value as JsonObject;
}

function reqString(
  obj: JsonObject,
  key: string,
  label: string,
  opts: { max?: number; pattern?: RegExp; optional?: boolean } = {},
): string {
  const raw = obj[key];
  if (raw === undefined || raw === null || raw === '') {
    if (opts.optional) return '';
    throw bad(`${label}不能为空`);
  }
  if (typeof raw !== 'string') throw bad(`${label}必须是字符串`);
  const value = raw.trim();
  if (opts.max && value.length > opts.max) throw bad(`${label}不能超过 ${opts.max} 个字符`);
  if (opts.pattern && !opts.pattern.test(value)) throw bad(`${label}格式不正确`);
  return value;
}

function optString(obj: JsonObject, key: string, label: string, max = 500): string | undefined {
  const raw = obj[key];
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw !== 'string') throw bad(`${label}必须是字符串`);
  if (raw.length > max) throw bad(`${label}不能超过 ${max} 个字符`);
  return raw;
}

function reqInt(
  obj: JsonObject,
  key: string,
  label: string,
  min: number,
  max: number,
  opts: { optional?: boolean } = {},
): number | undefined {
  const raw = obj[key];
  if (raw === undefined || raw === null || raw === '') {
    if (opts.optional) return undefined;
    throw bad(`${label}不能为空`);
  }
  const value = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
    throw bad(`${label}必须是整数`);
  }
  if (value < min || value > max) throw bad(`${label}需在 ${min} ~ ${max} 之间`);
  return value;
}

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,40}$/;
const ROLE_CLASSES = new Set(['wushi', 'wenren', 'yiren']);

function validateItem(id: string, raw: unknown): JsonObject {
  const obj = asRecord(raw, '道具数据');
  const itemId = reqString(obj, 'itemId', '道具ID', { max: 40, pattern: ID_PATTERN });
  if (itemId !== id) throw bad('道具ID与路径参数不一致');
  const type = reqString(obj, 'type', '道具类型', { max: 20 });
  if (!['consumable', 'material', 'treasure'].includes(type)) {
    throw bad('道具类型只能是 consumable / material / treasure');
  }
  const item: JsonObject = {
    itemId,
    name: reqString(obj, 'name', '道具名称', { max: 40 }),
    desc: optString(obj, 'desc', '道具描述') ?? '',
    type,
    priceSilver: reqInt(obj, 'priceSilver', '银两价格', 0, 100_000_000) ?? 0,
  };
  const priceGold = reqInt(obj, 'priceGold', '金砖价格', 0, 1_000_000, { optional: true });
  if (priceGold !== undefined) item.priceGold = priceGold;
  for (const key of ['hpRestore', 'mpRestore', 'loyaltyRestore'] as const) {
    const value = reqInt(obj, key, key, 0, 1_000_000, { optional: true });
    if (value !== undefined) item[key] = value;
  }
  const revive = reqInt(obj, 'reviveHpPct', '复活比例', 0, 100, { optional: true });
  if (revive !== undefined) item.reviveHpPct = revive;
  const icon = optString(obj, 'icon', '道具图标', 100);
  if (icon !== undefined) {
    if (!/^[a-zA-Z0-9_-]{1,90}\.png$/.test(icon)) throw bad('道具图标必须是 PNG 文件名');
    item.icon = icon;
  }
  if (obj.shopAvailable !== undefined) item.shopAvailable = Boolean(obj.shopAvailable);
  return item;
}

function reqRange(
  obj: JsonObject,
  key: string,
  label: string,
  min: number,
  max: number,
): [number, number] {
  const raw = obj[key];
  if (!Array.isArray(raw) || raw.length !== 2) {
    throw bad(`${label}必须是 [最小值, 最大值]`);
  }
  const lo = Number(raw[0]);
  const hi = Number(raw[1]);
  if (!Number.isInteger(lo) || !Number.isInteger(hi)) throw bad(`${label}必须是整数`);
  if (lo < min || hi > max || lo > hi) {
    throw bad(`${label}需在 ${min} ~ ${max} 之间且最小值不大于最大值`);
  }
  return [lo, hi];
}

function validateEnemyGroup(id: string, raw: unknown): JsonObject {
  const obj = asRecord(raw, '野怪数据');
  const groupId = reqString(obj, 'id', '野怪组ID', { max: 40, pattern: ID_PATTERN });
  if (groupId !== id) throw bad('野怪组ID与路径参数不一致');
  const mapId = reqString(obj, 'mapId', '所在地图', { max: 40 });
  if (!MAPS[mapId] && !(mapId in baselineMaps)) {
    throw bad(`地图 ${mapId} 不存在`);
  }
  if (!Array.isArray(obj.enemies) || obj.enemies.length < 1 || obj.enemies.length > 10) {
    throw bad('野怪数量需在 1 ~ 10 之间');
  }
  const enemies = obj.enemies.map((rawEnemy, index) => {
    const enemy = asRecord(rawEnemy, `第 ${index + 1} 个野怪`);
    const roleClass = reqString(enemy, 'roleClass', '职业', { max: 20 });
    if (!ROLE_CLASSES.has(roleClass)) throw bad('野怪职业只能是 wushi / wenren / yiren');
    const name = reqString(enemy, 'name', '野怪名称', { max: 40 });
    const level = reqInt(enemy, 'level', '野怪等级', 1, 200) as number;
    const spriteKey = reqString(enemy, 'spriteKey', '造型', { max: 40 });
    const result: JsonObject = { name, level, roleClass, spriteKey };
    if (enemy.random !== undefined) {
      const rawRandom = asRecord(enemy.random, `第 ${index + 1} 个野怪的属性范围`);
      const random: EnemyStatRange = {
        hp: reqRange(rawRandom, 'hp', '气血初值范围', 1, 10_000_000),
        mp: reqRange(rawRandom, 'mp', '精力初值范围', 0, 10_000_000),
        atk: reqRange(rawRandom, 'atk', '攻击初值范围', 0, 1_000_000),
        spd: reqRange(rawRandom, 'spd', '速度初值范围', 0, 1_000_000),
      };
      const snapshot = snapshotEnemyStats(
        {
          name,
          level,
          roleClass,
          spriteKey,
          hp: 0,
          mp: 0,
          atk: 0,
          spd: 0,
          random,
        } as unknown as EnemyDef,
        level,
      );
      result.hp = snapshot.hp;
      result.mp = snapshot.mp;
      result.atk = snapshot.atk;
      result.spd = snapshot.spd;
      result.random = random;
    } else {
      result.hp = reqInt(enemy, 'hp', '气血', 1, 10_000_000);
      result.mp = reqInt(enemy, 'mp', '精力', 0, 10_000_000);
      result.atk = reqInt(enemy, 'atk', '攻击', 0, 1_000_000);
      result.spd = reqInt(enemy, 'spd', '速度', 0, 1_000_000);
    }
    return result;
  });
  const group: JsonObject = {
    id: groupId,
    name: reqString(obj, 'name', '野怪组名称', { max: 40 }),
    mapId,
    minLevel: reqInt(obj, 'minLevel', '最低等级', 0, 200) ?? 1,
    silverReward: reqInt(obj, 'silverReward', '银两奖励', 0, 100_000_000) ?? 0,
    expReward: reqInt(obj, 'expReward', '经验奖励', 0, 100_000_000) ?? 0,
    enemies,
  };
  const capturable = optString(obj, 'capturableTemplateId', '可招募副将', 40);
  if (capturable) group.capturableTemplateId = capturable;
  return group;
}

function validateNpc(raw: unknown, mapId: string): JsonObject {
  const npc = asRecord(raw, 'NPC 数据');
  const action = reqString(npc, 'action', 'NPC 行为', { max: 20 });
  if (!['talk', 'battle'].includes(action)) throw bad('NPC 行为只能是 talk / battle');
  const result: JsonObject = {
    id: reqString(npc, 'id', 'NPC ID', { max: 40, pattern: ID_PATTERN }),
    name: reqString(npc, 'name', 'NPC 名称', { max: 40 }),
    action,
  };
  if (action === 'battle') {
    const groupId = reqString(npc, 'enemyGroupId', '关联野怪组', { max: 40 });
    if (!ENEMY_GROUPS[groupId] && !(groupId in baselineGroups)) {
      throw bad(`野怪组 ${groupId} 不存在`);
    }
    result.enemyGroupId = groupId;
  } else {
    const dialogue = optString(npc, 'dialogue', 'NPC 对话', 500);
    if (dialogue) result.dialogue = dialogue;
  }
  if (!MAPS[mapId] && !(mapId in baselineMaps)) throw bad(`地图 ${mapId} 不存在`);
  return result;
}

function validateMap(id: string, raw: unknown): JsonObject {
  const obj = asRecord(raw, '地图数据');
  const mapId = reqString(obj, 'id', '地图ID', { max: 40, pattern: ID_PATTERN });
  if (mapId !== id) throw bad('地图ID与路径参数不一致');
  if (!Array.isArray(obj.neighbors) || obj.neighbors.length > 20) {
    throw bad('相邻地图必须是数组且不超过 20 个');
  }
  const neighbors: string[] = [];
  for (const rawNeighbor of obj.neighbors) {
    if (typeof rawNeighbor !== 'string') throw bad('相邻地图ID必须是字符串');
    const neighbor = rawNeighbor.trim();
    if (!neighbor || neighbor === mapId) continue;
    if (!MAPS[neighbor] && !(neighbor in baselineMaps)) {
      throw bad(`相邻地图 ${neighbor} 不存在`);
    }
    if (!neighbors.includes(neighbor)) neighbors.push(neighbor);
  }
  const rawNpcs = obj.npcs ?? [];
  if (!Array.isArray(rawNpcs) || rawNpcs.length > 50) {
    throw bad('NPC 列表必须是数组且不超过 50 个');
  }
  const npcs = rawNpcs.map((npc) => validateNpc(npc, mapId));
  const rawFacilities = obj.facilities ?? [];
  if (!Array.isArray(rawFacilities) || rawFacilities.length > 20) {
    throw bad('设施列表必须是数组且不超过 20 个');
  }
  const facilities = rawFacilities.map((rawFacility, index) => {
    const facility = asRecord(rawFacility, `第 ${index + 1} 个设施`);
    return {
      id: reqString(facility, 'id', '设施ID', { max: 40, pattern: ID_PATTERN }),
      name: reqString(facility, 'name', '设施名称', { max: 40 }),
      desc: optString(facility, 'desc', '设施描述', 200) ?? '',
      icon: optString(facility, 'icon', '设施图标', 100) ?? '',
      kind: reqString(facility, 'kind', '设施类型', { max: 40 }),
    };
  });

  const rawEncounters = obj.encounters ?? [];
  if (!Array.isArray(rawEncounters) || rawEncounters.length > 30) {
    throw bad('地图野怪必须是数组且不超过 30 个');
  }
  const encounters: Array<{ groupId: string; level: number }> = [];
  for (const rawEncounter of rawEncounters) {
    const encounter = asRecord(rawEncounter, '地图野怪');
    const groupId = reqString(encounter, 'groupId', '野怪组', { max: 40 });
    if (!ENEMY_GROUPS[groupId] && !(groupId in baselineGroups)) {
      throw bad(`野怪组 ${groupId} 不存在`);
    }
    if (encounters.some((entry) => entry.groupId === groupId)) continue;
    encounters.push({
      groupId,
      level: reqInt(encounter, 'level', '野怪等级', 1, 200) ?? 1,
    });
  }

  return {
    id: mapId,
    name: reqString(obj, 'name', '地图名称', { max: 40 }),
    region: reqString(obj, 'region', '所属区域', { max: 40 }),
    desc: optString(obj, 'desc', '地图描述', 500) ?? '',
    isSafe: Boolean(obj.isSafe),
    recommendedLevel: optString(obj, 'recommendedLevel', '推荐等级', 40) ?? '',
    thumb: optString(obj, 'thumb', '缩略图', 100) ?? '',
    battleBg: optString(obj, 'battleBg', '战斗背景', 100) ?? '',
    neighbors,
    npcs,
    facilities,
    encounters,
  };
}

function validateQuest(id: string, raw: unknown): JsonObject {
  const obj = asRecord(raw, '任务数据');
  const questId = reqString(obj, 'questId', '任务ID', { max: 40, pattern: ID_PATTERN });
  if (questId !== id) throw bad('任务ID与路径参数不一致');

  const objectiveKind = reqString(obj, 'objectiveKind', '任务目标类型', { max: 20 });
  if (!['kill', 'visit_map'].includes(objectiveKind)) {
    throw bad('任务目标类型只能是 kill / visit_map');
  }
  const targetId = reqString(obj, 'targetId', '任务目标ID', { max: 40 });
  if (objectiveKind === 'kill') {
    if (!ENEMY_GROUPS[targetId] && !(targetId in baselineGroups)) {
      throw bad(`任务目标野怪组 ${targetId} 不存在`);
    }
  } else if (!MAPS[targetId] && !(targetId in baselineMaps)) {
    throw bad(`任务目标地图 ${targetId} 不存在`);
  }
  const targetMapId = reqString(obj, 'targetMapId', '任务目标地图', { max: 40 });
  if (!MAPS[targetMapId] && !(targetMapId in baselineMaps)) {
    throw bad(`任务目标地图 ${targetMapId} 不存在`);
  }

  const rawRewards = asRecord(obj.rewards, '任务奖励');
  const rewards: JsonObject = {
    exp: reqInt(rawRewards, 'exp', '经验奖励', 0, 100_000_000) ?? 0,
    silver: reqInt(rawRewards, 'silver', '银两奖励', 0, 100_000_000) ?? 0,
  };
  const gold = reqInt(rawRewards, 'gold', '金砖奖励', 0, 1_000_000, { optional: true });
  if (gold !== undefined) rewards.gold = gold;
  if (rawRewards.item !== undefined && rawRewards.item !== null) {
    const item = asRecord(rawRewards.item, '任务道具奖励');
    const itemId = reqString(item, 'itemId', '奖励道具ID', { max: 40 });
    if (!ITEMS[itemId] && !(itemId in baselineItems)) {
      throw bad(`奖励道具 ${itemId} 不存在`);
    }
    rewards.item = {
      itemId,
      quantity: reqInt(item, 'quantity', '奖励道具数量', 1, 999) ?? 1,
    };
  }
  const equipTemplateId = optString(rawRewards, 'equipTemplateId', '奖励装备模板', 40);
  if (equipTemplateId !== undefined) {
    if (!EQUIPMENT_TEMPLATES[equipTemplateId]) {
      throw bad(`奖励装备模板 ${equipTemplateId} 不存在`);
    }
    rewards.equipTemplateId = equipTemplateId;
  }
  const generalTemplateId = optString(rawRewards, 'generalTemplateId', '奖励副将模板', 40);
  if (generalTemplateId !== undefined) {
    if (!GENERAL_TEMPLATES[generalTemplateId]) {
      throw bad(`奖励副将模板 ${generalTemplateId} 不存在`);
    }
    rewards.generalTemplateId = generalTemplateId;
  }

  return {
    questId,
    chapter: reqInt(obj, 'chapter', '章节', 1, 999) ?? 1,
    title: reqString(obj, 'title', '任务标题', { max: 40 }),
    recLevel: reqInt(obj, 'recLevel', '推荐等级', 0, 200) ?? 1,
    npcName: reqString(obj, 'npcName', '发布 NPC', { max: 40 }),
    dialogue: optString(obj, 'dialogue', '任务对话', 1000) ?? '',
    objectiveKind,
    targetId,
    targetName: reqString(obj, 'targetName', '任务目标名称', { max: 40 }),
    targetMapId,
    requiredCount: reqInt(obj, 'requiredCount', '任务需求数量', 1, 999) ?? 1,
    rewards,
  };
}

export interface ContentMutationResult {
  id: string;
  entity: JsonObject;
}

function deriveId(type: ContentType, payload: JsonObject, pathId?: string): string {
  let id: string;
  if (type === 'items') id = String(payload.itemId ?? '');
  else if (type === 'enemy-groups') id = String(payload.id ?? '');
  else if (type === 'maps') id = String(payload.id ?? '');
  else if (type === 'quests') id = String(payload.questId ?? '');
  else {
    const mapId = String(payload.mapId ?? '');
    const npc = asRecord(payload.npc, 'NPC 数据');
    id = `${mapId}:${String(npc.id ?? '')}`;
  }
  if (pathId && pathId !== id) throw bad('实体ID与请求路径不一致');
  if (!id) throw bad('缺少实体ID');
  return id;
}

function validate(type: ContentType, id: string, payload: unknown): JsonObject {
  if (type === 'items') return validateItem(id, payload);
  if (type === 'enemy-groups') return validateEnemyGroup(id, payload);
  if (type === 'maps') return validateMap(id, payload);
  if (type === 'quests') return validateQuest(id, payload);
  const obj = asRecord(payload, 'NPC 数据');
  const mapId = reqString(obj, 'mapId', '所在地图', { max: 40 });
  const npc = validateNpc(obj.npc, mapId);
  return { mapId, npc };
}

function applyRegistry(type: ContentType, id: string, payload: JsonObject): void {
  if (type === 'items') {
    (ITEMS as unknown as Record<string, JsonObject>)[id] = payload;
    return;
  }
  if (type === 'enemy-groups') {
    (ENEMY_GROUPS as unknown as Record<string, JsonObject>)[id] = payload;
    return;
  }
  if (type === 'maps') {
    (MAPS as unknown as Record<string, JsonObject>)[id] = payload;
    return;
  }
  if (type === 'quests') {
    const quest = payload as unknown as MainQuestDef;
    const index = MAIN_QUESTS.findIndex((entry) => entry.questId === quest.questId);
    if (index >= 0) MAIN_QUESTS[index] = quest;
    else MAIN_QUESTS.push(quest);
    // 任务链按章节推进，新增/调整章节后保持顺序稳定。
    MAIN_QUESTS.sort((a, b) => a.chapter - b.chapter);
    return;
  }
  const mapId = String(payload.mapId);
  const npc = payload.npc as JsonObject;
  const map = (MAPS as unknown as Record<string, JsonObject>)[mapId];
  if (!map) return;
  const list = Array.isArray(map.npcs) ? (map.npcs as JsonObject[]) : [];
  const idx = list.findIndex((entry) => entry.id === npc.id);
  if (idx >= 0) list[idx] = npc;
  else list.push(npc);
  map.npcs = list;
}

function resetRegistry(): void {
  const reset = (
    target: Record<string, unknown>,
    baseline: Record<string, JsonObject>,
  ): void => {
    for (const key of Object.keys(target)) delete target[key];
    Object.assign(target, structuredClone(baseline));
  };
  reset(ITEMS as unknown as Record<string, unknown>, baselineItems);
  reset(ENEMY_GROUPS as unknown as Record<string, unknown>, baselineGroups);
  reset(MAPS as unknown as Record<string, unknown>, baselineMaps);
  MAIN_QUESTS.length = 0;
  MAIN_QUESTS.push(...structuredClone(baselineQuests));
}

export function reloadContent(): void {
  resetRegistry();
  const rows = db
    .prepare('SELECT entity_type, entity_id, payload_json FROM game_content_overrides WHERE deleted = 0')
    .all() as unknown as Array<{ entity_type: string; entity_id: string; payload_json: string }>;
  const ordered = [...rows].sort(
    (a, b) => CONTENT_TYPES.indexOf(a.entity_type as ContentType) - CONTENT_TYPES.indexOf(b.entity_type as ContentType),
  );
  for (const row of ordered) {
    try {
      applyRegistry(
        row.entity_type as ContentType,
        row.entity_id,
        JSON.parse(row.payload_json) as JsonObject,
      );
    } catch {
      // A broken override must not take the whole registry down.
    }
  }
}

function persistOverride(
  type: ContentType,
  id: string,
  payload: JsonObject,
  operatorId: number,
): void {
  db.prepare(
    `INSERT INTO game_content_overrides
       (entity_type, entity_id, payload_json, deleted, updated_by, updated_at)
     VALUES (?, ?, ?, 0, ?, ?)
     ON CONFLICT(entity_type, entity_id) DO UPDATE SET
       payload_json = excluded.payload_json,
       deleted = 0,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`,
  ).run(type, id, JSON.stringify(payload), operatorId, Date.now());
}

/** Keep map travel bidirectional: if A links to B, B is linked back to A. */
function linkNeighbor(mapId: string, neighborId: string, add: boolean, operatorId: number): void {
  const neighbor = (MAPS as unknown as Record<string, JsonObject>)[neighborId];
  if (!neighbor) return;
  const list = Array.isArray(neighbor.neighbors) ? [...(neighbor.neighbors as string[])] : [];
  const has = list.includes(mapId);
  if (add === has) return;
  const next = add ? [...list, mapId] : list.filter((entry) => entry !== mapId);
  const payload = structuredClone(neighbor);
  payload.neighbors = next;
  persistOverride('maps', neighborId, payload, operatorId);
  (MAPS as unknown as Record<string, JsonObject>)[neighborId] = payload;
}

/** 地图挂载野怪：同步野怪组的所在地图与等级；随机属性野怪同时刷新固定快照。 */
function syncMapEncounters(map: JsonObject, operatorId: number): void {
  const mapId = String(map.id);
  const encounters = Array.isArray(map.encounters)
    ? (map.encounters as Array<{ groupId: string; level: number }>)
    : [];
  for (const encounter of encounters) {
    const current = (ENEMY_GROUPS as unknown as Record<string, JsonObject>)[encounter.groupId];
    if (!current) continue;
    const payload = structuredClone(current);
    payload.mapId = mapId;
    const enemies = Array.isArray(payload.enemies) ? (payload.enemies as JsonObject[]) : [];
    payload.enemies = enemies.map((enemy) => {
      const next: JsonObject = { ...enemy, level: encounter.level };
      if (next.random) {
        const snapshot = snapshotEnemyStats(next as unknown as EnemyDef, encounter.level);
        next.hp = snapshot.hp;
        next.mp = snapshot.mp;
        next.atk = snapshot.atk;
        next.spd = snapshot.spd;
      }
      return next;
    });
    persistOverride('enemy-groups', encounter.groupId, payload, operatorId);
    (ENEMY_GROUPS as unknown as Record<string, JsonObject>)[encounter.groupId] = payload;
  }
}

export function upsertContent(
  type: ContentType,
  payload: unknown,
  operatorId: number,
  pathId?: string,
): ContentMutationResult {
  const obj = asRecord(payload, '请求数据');
  const id = deriveId(type, obj, pathId);
  const previousNeighbors =
    type === 'maps'
      ? new Set(
          (((MAPS as unknown as Record<string, JsonObject>)[id]?.neighbors as string[] | undefined) ??
            []),
        )
      : new Set<string>();
  const entity = validate(type, id, obj);
  persistOverride(type, id, entity, operatorId);
  reloadContent();
  if (type === 'maps') {
    // 保存地图时同步反向出口：勾选相邻地图后，对方也会自动获得进入本地图的出口。
    // 每次保存都补一次反向链接，可修复历史数据里缺失的反向出口。
    const nextNeighbors = new Set(
      Array.isArray(entity.neighbors) ? (entity.neighbors as string[]) : [],
    );
    for (const neighbor of nextNeighbors) {
      linkNeighbor(id, neighbor, true, operatorId);
    }
    for (const neighbor of previousNeighbors) {
      if (!nextNeighbors.has(neighbor)) linkNeighbor(id, neighbor, false, operatorId);
    }
    syncMapEncounters(entity, operatorId);
  }
  return { id, entity };
}

export function removeContent(type: ContentType, id: string, operatorId = 0): void {
  if (isStatic(type, id)) {
    throw Object.assign(new Error('内置内容不支持删除，请通过编辑覆盖调整'), { statusCode: 409 });
  }
  if (type === 'maps') {
    const inUse = db.prepare('SELECT COUNT(*) AS cnt FROM characters WHERE map_id = ?').get(id) as {
      cnt: number;
    };
    if (Number(inUse.cnt) > 0 && !(id in baselineMaps)) {
      throw Object.assign(new Error('该地图仍有玩家停留，无法删除'), { statusCode: 409 });
    }
  }
  if (type === 'enemy-groups' && !(id in baselineGroups)) {
    for (const map of Object.values(MAPS)) {
      const npcs = Array.isArray(map.npcs) ? map.npcs : [];
      if (npcs.some((npc) => 'enemyGroupId' in npc && npc.enemyGroupId === id)) {
        throw Object.assign(new Error('该野怪组仍被地图 NPC 引用，请先修改对应地图'), {
          statusCode: 409,
        });
      }
      const encounters = Array.isArray(map.encounters) ? map.encounters : [];
      if (encounters.some((entry) => entry.groupId === id)) {
        throw Object.assign(new Error('该野怪组仍挂载在地图上，请先修改对应地图'), {
          statusCode: 409,
        });
      }
    }
  }
  const wasInsertedMap = type === 'maps' && !(id in baselineMaps);
  const info = db
    .prepare('DELETE FROM game_content_overrides WHERE entity_type = ? AND entity_id = ?')
    .run(type, id);
  if (Number(info.changes) === 0) {
    const exists = findEntity(type, id);
    if (!exists) {
      throw Object.assign(new Error('实体不存在'), { statusCode: 404 });
    }
  }
  reloadContent();
  if (wasInsertedMap) {
    for (const map of Object.values(MAPS) as unknown as JsonObject[]) {
      const neighbors = Array.isArray(map.neighbors) ? (map.neighbors as string[]) : [];
      if (neighbors.includes(id)) {
        linkNeighbor(id, String(map.id), false, operatorId);
      }
    }
  }
  if (type === 'npcs') {
    // 地图覆盖层可能快照了旧 NPC 列表，删除 NPC 后需要同步清理该快照。
    const [mapId, npcId] = splitNpcId(id);
    const hasMapOverride = db
      .prepare(
        "SELECT 1 FROM game_content_overrides WHERE entity_type = 'maps' AND entity_id = ? AND deleted = 0",
      )
      .get(mapId);
    const map = (MAPS as unknown as Record<string, JsonObject>)[mapId];
    if (hasMapOverride && map && Array.isArray(map.npcs)) {
      const payload = structuredClone(map);
      payload.npcs = (payload.npcs as JsonObject[]).filter((npc) => npc.id !== npcId);
      persistOverride('maps', mapId, payload, operatorId);
      (MAPS as unknown as Record<string, JsonObject>)[mapId] = payload;
    }
  }
}

export function listOverridesForClient() {
  const rows = db
    .prepare(
      'SELECT entity_type, entity_id, payload_json, updated_at FROM game_content_overrides WHERE deleted = 0 ORDER BY updated_at ASC',
    )
    .all() as unknown as Array<{
    entity_type: string;
    entity_id: string;
    payload_json: string;
    updated_at: number;
  }>;
  return {
    revision: rows.reduce((max, row) => Math.max(max, row.updated_at), 0),
    overrides: rows.map((row) => ({
      entityType: row.entity_type,
      entityId: row.entity_id,
      payload: JSON.parse(row.payload_json) as unknown,
    })),
  };
}

function findEntity(type: ContentType, id: string): JsonObject | null {
  if (type === 'items') {
    return (ITEMS as unknown as Record<string, JsonObject>)[id] ?? baselineItems[id] ?? null;
  }
  if (type === 'enemy-groups') {
    return (ENEMY_GROUPS as unknown as Record<string, JsonObject>)[id] ?? baselineGroups[id] ?? null;
  }
  if (type === 'maps') {
    return (MAPS as unknown as Record<string, JsonObject>)[id] ?? baselineMaps[id] ?? null;
  }
  if (type === 'quests') {
    const found =
      MAIN_QUESTS.find((quest) => quest.questId === id) ??
      baselineQuests.find((quest) => quest.questId === id);
    return found ? (found as unknown as JsonObject) : null;
  }
  const [mapId, npcId] = splitNpcId(id);
  for (const map of [MAPS[mapId], baselineMaps[mapId]]) {
    const npcs = Array.isArray(map?.npcs) ? (map.npcs as JsonObject[]) : [];
    const found = npcs.find((npc) => npc.id === npcId);
    if (found) return { mapId, npc: found };
  }
  return null;
}

function splitNpcId(id: string): [string, string] {
  const idx = id.indexOf(':');
  if (idx <= 0) throw bad('NPC 实体ID格式应为 mapId:npcId');
  return [id.slice(0, idx), id.slice(idx + 1)];
}

function overrideRows(): Map<string, { updated_at: number; updated_by: number | null; deleted: number }> {
  const rows = db
    .prepare('SELECT entity_type, entity_id, updated_at, updated_by, deleted FROM game_content_overrides')
    .all() as unknown as Array<{
    entity_type: string;
    entity_id: string;
    updated_at: number;
    updated_by: number | null;
    deleted: number;
  }>;
  return new Map(rows.map((r) => [`${r.entity_type}:${r.entity_id}`, r]));
}

function isStatic(type: ContentType, id: string): boolean {
  if (type === 'items') return id in baselineItems;
  if (type === 'enemy-groups') return id in baselineGroups;
  if (type === 'maps') return id in baselineMaps;
  if (type === 'quests') return baselineQuests.some((quest) => quest.questId === id);
  const [mapId, npcId] = splitNpcId(id);
  const map = baselineMaps[mapId];
  const npcs = Array.isArray(map?.npcs) ? (map.npcs as JsonObject[]) : [];
  return npcs.some((npc) => npc.id === npcId);
}

export function listContent(
  type: ContentType,
  query: string,
  page: number,
  pageSize: number,
) {
  const overrides = overrideRows();
  const keyword = query.trim().toLowerCase();
  const rows: Array<{ id: string; name: string; mapId?: string; source: string; overridden: boolean }> = [];

  if (type === 'items') {
    for (const item of Object.values(ITEMS)) {
      rows.push({
        id: item.itemId,
        name: item.name,
        source: 'static',
        overridden: overrides.has(`items:${item.itemId}`),
      });
    }
  } else if (type === 'enemy-groups') {
    for (const group of Object.values(ENEMY_GROUPS)) {
      rows.push({
        id: group.id,
        name: group.name,
        mapId: group.mapId,
        source: 'static',
        overridden: overrides.has(`enemy-groups:${group.id}`),
      });
    }
  } else if (type === 'maps') {
    for (const map of Object.values(MAPS)) {
      rows.push({
        id: map.id,
        name: map.name,
        source: 'static',
        overridden: overrides.has(`maps:${map.id}`),
      });
    }
  } else if (type === 'quests') {
    for (const quest of MAIN_QUESTS) {
      rows.push({
        id: quest.questId,
        name: quest.title,
        mapId: quest.targetMapId,
        source: 'static',
        overridden: overrides.has(`quests:${quest.questId}`),
      });
    }
  } else {
    for (const map of Object.values(MAPS)) {
      for (const npc of map.npcs ?? []) {
        const id = `${map.id}:${npc.id}`;
        rows.push({
          id,
          name: npc.name,
          mapId: map.id,
          source: 'static',
          overridden: overrides.has(`npcs:${id}`),
        });
      }
    }
  }

  const filtered = keyword
    ? rows.filter(
        (row) =>
          row.id.toLowerCase().includes(keyword) || row.name.toLowerCase().includes(keyword),
      )
    : rows;
  filtered.sort((a, b) => a.id.localeCompare(b.id));
  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize).map((row) => ({
    ...row,
    source: isStatic(type, row.id) ? 'static' : 'inserted',
  }));
  return { items, total, page, pageSize };
}

export function getContent(type: ContentType, id: string) {
  const entity = findEntity(type, id);
  if (!entity) {
    throw Object.assign(new Error('实体不存在'), { statusCode: 404 });
  }
  const override = db
    .prepare(
      'SELECT updated_at, updated_by FROM game_content_overrides WHERE entity_type = ? AND entity_id = ? AND deleted = 0',
    )
    .get(type, id) as { updated_at: number; updated_by: number | null } | undefined;
  return {
    entity,
    meta: {
      source: isStatic(type, id) ? 'static' : 'inserted',
      overridden: Boolean(override),
      updatedAt: override?.updated_at ?? null,
      updatedBy: override?.updated_by ?? null,
    },
  };
}

export function contentSummary() {
  return {
    items: Object.keys(ITEMS).length,
    enemyGroups: Object.keys(ENEMY_GROUPS).length,
    maps: Object.keys(MAPS).length,
    npcs: Object.values(MAPS).reduce((sum, map) => sum + (map.npcs?.length ?? 0), 0),
    quests: MAIN_QUESTS.length,
  };
}

export interface ShopItemRow {
  itemId: string;
  name: string;
  type: string;
  priceSilver: number;
  priceGold: number | null;
  shopAvailable: boolean;
  overridden: boolean;
}

export function listShopItems() {
  const overrides = overrideRows();
  const items = Object.values(ITEMS).map((item) => ({
    itemId: item.itemId,
    name: item.name,
    type: item.type,
    priceSilver: item.priceSilver ?? 0,
    priceGold: item.priceGold ?? null,
    shopAvailable: item.shopAvailable !== false,
    overridden: overrides.has(`items:${item.itemId}`),
  }));
  items.sort((a, b) => a.itemId.localeCompare(b.itemId));
  return { items };
}

export function updateShopItem(
  itemId: string,
  patch: { shopAvailable?: unknown; priceSilver?: unknown; priceGold?: unknown },
  operatorId: number,
): ContentMutationResult {
  const current = findEntity('items', itemId);
  if (!current) throw Object.assign(new Error('道具不存在'), { statusCode: 404 });
  const merged: JsonObject = { ...current };
  if (patch.shopAvailable !== undefined) merged.shopAvailable = Boolean(patch.shopAvailable);
  if (patch.priceSilver !== undefined) merged.priceSilver = patch.priceSilver;
  if (patch.priceGold !== undefined) merged.priceGold = patch.priceGold;
  return upsertContent('items', merged, operatorId, itemId);
}

export const CODEX_TYPES = ['items', 'equipment', 'generals', 'enemies', 'maps'] as const;
export type CodexType = (typeof CODEX_TYPES)[number];

const ITEM_TYPE_LABELS: Record<string, string> = {
  consumable: '消耗品',
  material: '材料',
  treasure: '宝物',
};

const QUALITY_LABELS: Record<string, string> = {
  common: '普通',
  fine: '精良',
  rare: '稀有',
  legend: '传说',
};

export function codexPathType(raw: string): CodexType {
  if (!(CODEX_TYPES as readonly string[]).includes(raw)) {
    throw bad('图鉴类型只能是 items / equipment / generals / enemies / maps');
  }
  return raw as CodexType;
}

export interface CodexRow {
  id: string;
  name: string;
  subtitle: string;
  extra: string;
}

export function listCodex(
  type: CodexType,
  query: string,
  page: number,
  pageSize: number,
) {
  const keyword = query.trim().toLowerCase();
  let rows: CodexRow[] = [];

  if (type === 'items') {
    rows = Object.values(ITEMS).map((item) => ({
      id: item.itemId,
      name: item.name,
      subtitle: ITEM_TYPE_LABELS[item.type] ?? item.type,
      extra: `银两 ${item.priceSilver}${item.priceGold ? ` · 金砖 ${item.priceGold}` : ''}`,
    }));
  } else if (type === 'equipment') {
    rows = Object.values(EQUIPMENT_TEMPLATES).map((item) => ({
      id: item.templateId,
      name: item.name,
      subtitle: `${EQUIPMENT_SLOT_LABELS[item.slot] ?? item.slot} · ${QUALITY_LABELS[item.quality] ?? item.quality}`,
      extra: `需求等级 ${item.levelReq} · 攻 ${item.atkBonus ?? 0} 防 ${item.defBonus ?? 0} 血 ${item.hpBonus ?? 0}`,
    }));
  } else if (type === 'generals') {
    rows = Object.values(GENERAL_TEMPLATES).map((item) => ({
      id: item.templateId,
      name: item.name,
      subtitle: `成长 ${item.growthMin} ~ ${item.growthMax}`,
      extra: `血 ${item.baseHp} 精 ${item.baseMp} 攻 ${item.baseAtk} 速 ${item.baseSpd}`,
    }));
  } else if (type === 'enemies') {
    rows = Object.values(ENEMY_GROUPS).map((group) => ({
      id: group.id,
      name: group.name,
      subtitle: `地图 ${group.mapId} · 最低等级 ${group.minLevel}`,
      extra: `${group.enemies.length} 只 · 经验 ${group.expReward} · 银两 ${group.silverReward}`,
    }));
  } else {
    rows = Object.values(MAPS).map((map) => ({
      id: map.id,
      name: map.name,
      subtitle: `${map.region} · 推荐等级 ${map.recommendedLevel || '不限'}`,
      extra: `出口 ${map.neighbors.length} · NPC ${map.npcs.length} · 设施 ${map.facilities.length}`,
    }));
  }

  const filtered = keyword
    ? rows.filter(
        (row) =>
          row.id.toLowerCase().includes(keyword) ||
          row.name.toLowerCase().includes(keyword) ||
          row.subtitle.toLowerCase().includes(keyword),
      )
    : rows;
  filtered.sort((a, b) => a.id.localeCompare(b.id));
  const total = filtered.length;
  const start = (page - 1) * pageSize;
  return {
    items: filtered.slice(start, start + pageSize),
    total,
    page,
    pageSize,
  };
}

// Apply all persisted hot-updates immediately when the server boots.
reloadContent();
