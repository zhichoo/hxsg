import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENEMY_GROUPS, ITEMS, MAPS } from '@hxsg/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const dataDir = process.env.HXSG_DATA_DIR || path.resolve(process.cwd(), '../../data');
export const assetsRoot = path.join(dataDir, 'assets');
const enemyDir = path.join(assetsRoot, 'enemy');
const npcDir = path.join(assetsRoot, 'npc');
const itemDir = path.join(assetsRoot, 'item');
const mapDir = path.join(assetsRoot, 'map');
const mapBgDir = path.join(assetsRoot, 'mapbg');
fs.mkdirSync(enemyDir, { recursive: true });
fs.mkdirSync(npcDir, { recursive: true });
fs.mkdirSync(itemDir, { recursive: true });
fs.mkdirSync(mapDir, { recursive: true });
fs.mkdirSync(mapBgDir, { recursive: true });

export type AssetKind = 'enemy' | 'npc' | 'item' | 'map' | 'mapbg';
export type AssetSource = 'builtin' | 'custom' | 'content';

export interface EnemyAsset {
  key: string;
  label?: string;
  source: AssetSource;
  urls: { head: string; body: string; legs: string };
  updatedAt: string | null;
}

export interface NpcAsset {
  key: string;
  label?: string;
  source: AssetSource;
  url: string;
  updatedAt: string | null;
}

export interface ItemAsset {
  key: string;
  label?: string;
  source: AssetSource;
  url: string;
  updatedAt: string | null;
}

export interface MapAsset {
  key: string;
  label?: string;
  source: AssetSource;
  url: string;
  updatedAt: string | null;
}

export interface MapBgAsset {
  key: string;
  label?: string;
  source: AssetSource;
  urls: { topLeft: string; topRight: string; bottomLeft: string; bottomRight: string };
  updatedAt: string | null;
}

export interface AssetBundle {
  enemies: EnemyAsset[];
  npcs: NpcAsset[];
  items: ItemAsset[];
  maps: MapAsset[];
  mapbgs: MapBgAsset[];
}

const KEY_RE = /^[a-zA-Z0-9_-]{1,40}$/;
const MAP_KEY_RE = /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,88}\.png$/;
const BG_KEY_RE = /^[a-zA-Z0-9_-]{1,60}$/;
const BG_PARTS = ['3', '4', '5', '6'] as const;

function assetError(message: string, statusCode = 400): Error {
  return Object.assign(new Error(message), { statusCode });
}

function builtinDir(): string | null {
  const candidates = [
    // 编译后 dist/admin/assets.js
    path.resolve(__dirname, '../../../web/dist/assets/hxsg'),
    path.resolve(__dirname, '../../../web/public/assets/hxsg'),
    // 源码运行 src/admin/assets.ts
    path.resolve(__dirname, '../../web/dist/assets/hxsg'),
    path.resolve(__dirname, '../../web/public/assets/hxsg'),
    // 以 apps/server 为工作目录的进程
    path.resolve(process.cwd(), '../web/dist/assets/hxsg'),
    path.resolve(process.cwd(), '../web/public/assets/hxsg'),
  ];
  return candidates.find((dir) => fs.existsSync(dir)) ?? null;
}

function customEnemyKeys(): string[] {
  if (!fs.existsSync(enemyDir)) return [];
  return fs
    .readdirSync(enemyDir)
    .filter((name) => name.endsWith('_h.png'))
    .map((name) => name.slice(0, -'_h.png'.length))
    .filter(
      (key) =>
        fs.existsSync(path.join(enemyDir, `${key}_b.png`)) &&
        fs.existsSync(path.join(enemyDir, `${key}_f.png`)),
    );
}

function customNpcKeys(): string[] {
  if (!fs.existsSync(npcDir)) return [];
  return fs
    .readdirSync(npcDir)
    .filter((name) => name.endsWith('.png'))
    .map((name) => name.slice(0, -'.png'.length));
}

function customItemKeys(): string[] {
  if (!fs.existsSync(itemDir)) return [];
  return fs
    .readdirSync(itemDir)
    .filter((name) => name.endsWith('.png'))
    .map((name) => name.slice(0, -'.png'.length));
}

function builtinEnemyKeys(): string[] {
  const dir = builtinDir();
  if (!dir) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('_h.png'))
    .map((name) => name.slice(0, -'_h.png'.length))
    .filter(
      (key) =>
        fs.existsSync(path.join(dir, `${key}_b.png`)) &&
        fs.existsSync(path.join(dir, `${key}_f.png`)),
    );
}

function builtinNpcKeys(): string[] {
  const dir = builtinDir();
  if (!dir) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => /^npc_.+\.png$/.test(name) && name !== 'npc_ico.png')
    .map((name) => name.slice(0, -'.png'.length));
}

function builtinItemKeys(): string[] {
  const dir = builtinDir();
  if (!dir) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => /^sg4b_item\d+\.png$/.test(name))
    .map((name) => name.slice(0, -'.png'.length));
}

function customMapKeys(): string[] {
  if (!fs.existsSync(mapDir)) return [];
  return fs
    .readdirSync(mapDir)
    .filter((name) => name.endsWith('.png'))
    .map((name) => name.slice(0, -'.png'.length));
}

function builtinMapKeys(): string[] {
  const dir = builtinDir();
  if (!dir) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => /^site_m\d+\.png$/.test(name))
    .map((name) => name.slice(0, -'.png'.length));
}

function customMapBgKeys(): string[] {
  const keys = new Set<string>();
  if (!fs.existsSync(mapBgDir)) return [];
  for (const name of fs.readdirSync(mapBgDir)) {
    const match = /^(.+)_([3456])\.png$/.exec(name);
    if (match) keys.add(match[1]);
  }
  return [...keys].filter((key) => hasBgSlices(mapBgDir, key));
}

function builtinMapBgKeys(): string[] {
  const dir = builtinDir();
  if (!dir) return [];
  const keys = new Set<string>();
  for (const name of fs.readdirSync(dir)) {
    const match = /^(f_bg[0-9a-z]*)_([3456])\.png$/.exec(name);
    if (match) keys.add(match[1]);
  }
  return [...keys].filter((key) => hasBgSlices(dir, key));
}

function hasBgSlices(dir: string, key: string): boolean {
  return BG_PARTS.every((part) => fs.existsSync(path.join(dir, `${key}_${part}.png`)));
}

/** 内容库里引用到的素材编号，用于自动生成素材条目。 */
function referencedAssetKeys(): {
  enemies: Map<string, string>;
  npcs: Map<string, string>;
  items: Map<string, string>;
  mapThumbs: Map<string, string>;
  mapBgs: Map<string, string>;
} {
  const enemies = new Map<string, string>();
  const npcs = new Map<string, string>();
  const items = new Map<string, string>();
  const mapThumbs = new Map<string, string>();
  const mapBgs = new Map<string, string>();

  for (const [groupId, group] of Object.entries(ENEMY_GROUPS)) {
    for (const enemy of group.enemies ?? []) {
      const key = String(enemy.spriteKey ?? '').trim();
      if (key) enemies.set(key, group.name || groupId);
    }
  }
  for (const item of Object.values(ITEMS)) {
    const icon = String(item.icon ?? '').trim();
    if (icon) items.set(icon.replace(/\.png$/i, ''), item.name);
  }
  for (const map of Object.values(MAPS)) {
    const thumb = String(map.thumb ?? '').trim();
    if (thumb) mapThumbs.set(thumb, map.name);
    else mapThumbs.set(`map_${map.id}.png`, map.name);
    const bg = String(map.battleBg ?? '').trim();
    if (bg) mapBgs.set(bg, map.name);
    for (const npc of map.npcs ?? []) {
      const avatar = String(npc.avatar ?? '').trim();
      if (avatar) npcs.set(avatar.replace(/\.png$/i, ''), npc.name);
    }
  }
  return { enemies, npcs, items, mapThumbs, mapBgs };
}

function fileTime(file: string): string | null {
  try {
    return fs.statSync(file).mtime.toISOString();
  } catch {
    return null;
  }
}

export function listAssets(): AssetBundle {
  const customEnemies = new Set(customEnemyKeys());
  const customNpcs = new Set(customNpcKeys());
  const customItems = new Set(customItemKeys());

  const enemies = new Map<string, EnemyAsset>();
  for (const key of builtinEnemyKeys()) {
    enemies.set(key, {
      key,
      source: 'builtin',
      urls: {
        head: `/assets/hxsg/${key}_h.png`,
        body: `/assets/hxsg/${key}_b.png`,
        legs: `/assets/hxsg/${key}_f.png`,
      },
      updatedAt: null,
    });
  }
  for (const key of customEnemies) {
    enemies.set(key, {
      key,
      source: 'custom',
      urls: {
        head: `/custom-assets/enemy/${key}_h.png`,
        body: `/custom-assets/enemy/${key}_b.png`,
        legs: `/custom-assets/enemy/${key}_f.png`,
      },
      updatedAt: fileTime(path.join(enemyDir, `${key}_h.png`)),
    });
  }

  const npcs = new Map<string, NpcAsset>();
  for (const key of builtinNpcKeys()) {
    npcs.set(key, {
      key,
      source: 'builtin',
      url: `/assets/hxsg/${key}.png`,
      updatedAt: null,
    });
  }
  for (const key of customNpcs) {
    npcs.set(key, {
      key,
      source: 'custom',
      url: `/custom-assets/npc/${key}.png`,
      updatedAt: fileTime(path.join(npcDir, `${key}.png`)),
    });
  }

  const items = new Map<string, ItemAsset>();
  for (const key of builtinItemKeys()) {
    items.set(key, {
      key,
      source: 'builtin',
      url: `/assets/hxsg/${key}.png`,
      updatedAt: null,
    });
  }
  for (const key of customItems) {
    items.set(key, {
      key,
      source: 'custom',
      url: `/custom-assets/item/${key}.png`,
      updatedAt: fileTime(path.join(itemDir, `${key}.png`)),
    });
  }

  const referenced = referencedAssetKeys();
  for (const [key, label] of referenced.enemies) {
    if (!enemies.has(key)) {
      enemies.set(key, {
        key,
        label,
        source: 'content',
        urls: { head: '', body: '', legs: '' },
        updatedAt: null,
      });
    }
  }
  for (const [key, label] of referenced.npcs) {
    if (!npcs.has(key)) {
      npcs.set(key, { key, label, source: 'content', url: '', updatedAt: null });
    }
  }
  for (const [key, label] of referenced.items) {
    if (!items.has(key)) {
      items.set(key, { key, label, source: 'content', url: '', updatedAt: null });
    }
  }

  const maps = new Map<string, MapAsset>();
  const addMap = (key: string, label?: string) => {
    if (!key || maps.has(key)) return;
    const dir = builtinDir();
    const customFile = path.join(mapDir, key);
    const builtinFile = dir ? path.join(dir, key) : '';
    if (fs.existsSync(customFile)) {
      maps.set(key, {
        key,
        label,
        source: 'custom',
        url: `/custom-assets/map/${key}`,
        updatedAt: fileTime(customFile),
      });
    } else if (builtinFile && fs.existsSync(builtinFile)) {
      maps.set(key, { key, label, source: 'builtin', url: `/assets/hxsg/${key}`, updatedAt: null });
    } else {
      maps.set(key, { key, label, source: 'content', url: '', updatedAt: null });
    }
  };
  for (const key of customMapKeys()) addMap(`${key}.png`);
  for (const key of builtinMapKeys()) addMap(`${key}.png`);
  for (const [key, label] of referenced.mapThumbs) addMap(key, label);

  const mapbgs = new Map<string, MapBgAsset>();
  const addMapBg = (key: string, label?: string) => {
    if (!key || mapbgs.has(key)) return;
    const dir = builtinDir();
    if (hasBgSlices(mapBgDir, key)) {
      mapbgs.set(key, {
        key,
        label,
        source: 'custom',
        urls: {
          topLeft: `/custom-assets/mapbg/${key}_5.png`,
          topRight: `/custom-assets/mapbg/${key}_6.png`,
          bottomLeft: `/custom-assets/mapbg/${key}_3.png`,
          bottomRight: `/custom-assets/mapbg/${key}_4.png`,
        },
        updatedAt: fileTime(path.join(mapBgDir, `${key}_5.png`)),
      });
    } else if (dir && hasBgSlices(dir, key)) {
      mapbgs.set(key, {
        key,
        label,
        source: 'builtin',
        urls: {
          topLeft: `/assets/hxsg/${key}_5.png`,
          topRight: `/assets/hxsg/${key}_6.png`,
          bottomLeft: `/assets/hxsg/${key}_3.png`,
          bottomRight: `/assets/hxsg/${key}_4.png`,
        },
        updatedAt: null,
      });
    } else {
      mapbgs.set(key, {
        key,
        label,
        source: 'content',
        urls: { topLeft: '', topRight: '', bottomLeft: '', bottomRight: '' },
        updatedAt: null,
      });
    }
  };
  for (const key of customMapBgKeys()) addMapBg(key);
  for (const key of builtinMapBgKeys()) addMapBg(key);
  for (const [key, label] of referenced.mapBgs) addMapBg(key, label);

  const sortByKey = <T extends { key: string }>(list: T[]) =>
    list.sort((a, b) => a.key.localeCompare(b.key));

  return {
    enemies: sortByKey([...enemies.values()]),
    npcs: sortByKey([...npcs.values()]),
    items: sortByKey([...items.values()]),
    maps: sortByKey([...maps.values()]),
    mapbgs: sortByKey([...mapbgs.values()]),
  };
}

/** 客户端资源覆盖表：把内置资源名映射到自定义素材 URL。 */
export function publicAssetManifest(): {
  enemies: Record<string, string>;
  npcs: Record<string, string>;
  items: Record<string, string>;
  maps: Record<string, string>;
  mapbgs: Record<string, string>;
} {
  const enemies: Record<string, string> = {};
  const npcs: Record<string, string> = {};
  const items: Record<string, string> = {};
  const maps: Record<string, string> = {};
  const mapbgs: Record<string, string> = {};
  for (const key of customEnemyKeys()) {
    for (const part of ['h', 'b', 'f'] as const) {
      enemies[`${key}_${part}.png`] = `/custom-assets/enemy/${key}_${part}.png`;
    }
  }
  for (const key of customNpcKeys()) {
    npcs[`${key}.png`] = `/custom-assets/npc/${key}.png`;
  }
  for (const key of customItemKeys()) {
    items[`${key}.png`] = `/custom-assets/item/${key}.png`;
  }
  for (const key of customMapKeys()) {
    maps[`${key}.png`] = `/custom-assets/map/${key}.png`;
  }
  for (const key of customMapBgKeys()) {
    for (const part of BG_PARTS) {
      mapbgs[`${key}_${part}.png`] = `/custom-assets/mapbg/${key}_${part}.png`;
    }
  }
  return { enemies, npcs, items, maps, mapbgs };
}

function decodePng(input: unknown, label: string): Buffer {
  const raw = String(input ?? '');
  const base64 = raw.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length < 8) throw assetError(`${label}不是有效的图片`);
  if (buffer.length > 2 * 1024 * 1024) throw assetError(`${label}不能超过 2MB`);
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  if (!isPng) throw assetError(`${label}只支持 PNG 格式`);
  return buffer;
}

function requireKey(raw: unknown): string {
  const key = String(raw ?? '').trim();
  if (!KEY_RE.test(key)) throw assetError('素材编号只能包含字母、数字、下划线和短横线（1~40 位）');
  return key;
}

export function saveEnemyAsset(payload: unknown): { ok: true; key: string } {
  const obj = (payload ?? {}) as Record<string, unknown>;
  const key = requireKey(obj.key);
  const head = decodePng(obj.head, '头部图');
  const body = decodePng(obj.body, '身体图');
  const legs = decodePng(obj.legs, '腿部图');
  fs.writeFileSync(path.join(enemyDir, `${key}_h.png`), head);
  fs.writeFileSync(path.join(enemyDir, `${key}_b.png`), body);
  fs.writeFileSync(path.join(enemyDir, `${key}_f.png`), legs);
  return { ok: true, key };
}

export function saveNpcAsset(payload: unknown): { ok: true; key: string } {
  const obj = (payload ?? {}) as Record<string, unknown>;
  const key = requireKey(obj.key);
  const image = decodePng(obj.image, 'NPC 形象图');
  fs.writeFileSync(path.join(npcDir, `${key}.png`), image);
  return { ok: true, key };
}

export function saveItemAsset(payload: unknown): { ok: true; key: string } {
  const obj = (payload ?? {}) as Record<string, unknown>;
  const key = requireKey(obj.key);
  const image = decodePng(obj.image, '道具图标');
  fs.writeFileSync(path.join(itemDir, `${key}.png`), image);
  return { ok: true, key };
}

function requireMapKey(raw: unknown): string {
  const key = String(raw ?? '').trim();
  if (!MAP_KEY_RE.test(key)) {
    throw assetError('地图缩略图文件名需为 1~90 位字母、数字、下划线或短横线，并以 .png 结尾');
  }
  return key;
}

function requireBgKey(raw: unknown): string {
  const key = String(raw ?? '').trim();
  if (!BG_KEY_RE.test(key)) {
    throw assetError('战斗背景编号只能包含字母、数字、下划线和短横线（1~60 位）');
  }
  return key;
}

export function saveMapAsset(payload: unknown): { ok: true; key: string } {
  const obj = (payload ?? {}) as Record<string, unknown>;
  const key = requireMapKey(obj.key);
  const image = decodePng(obj.image, '地图缩略图');
  fs.writeFileSync(path.join(mapDir, key), image);
  return { ok: true, key };
}

export function saveMapBgAsset(payload: unknown): { ok: true; key: string } {
  const obj = (payload ?? {}) as Record<string, unknown>;
  const key = requireBgKey(obj.key);
  const topLeft = decodePng(obj.topLeft, '背景左上图');
  const topRight = decodePng(obj.topRight, '背景右上图');
  const bottomLeft = decodePng(obj.bottomLeft, '背景左下图');
  const bottomRight = decodePng(obj.bottomRight, '背景右下图');
  fs.writeFileSync(path.join(mapBgDir, `${key}_5.png`), topLeft);
  fs.writeFileSync(path.join(mapBgDir, `${key}_6.png`), topRight);
  fs.writeFileSync(path.join(mapBgDir, `${key}_3.png`), bottomLeft);
  fs.writeFileSync(path.join(mapBgDir, `${key}_4.png`), bottomRight);
  return { ok: true, key };
}

export function removeAsset(kind: AssetKind, rawKey: string): { ok: true } {
  if (kind === 'map') {
    const key = requireMapKey(rawKey);
    fs.rmSync(path.join(mapDir, key), { force: true });
    return { ok: true };
  }
  if (kind === 'mapbg') {
    const key = requireBgKey(rawKey);
    for (const part of BG_PARTS) {
      fs.rmSync(path.join(mapBgDir, `${key}_${part}.png`), { force: true });
    }
    return { ok: true };
  }
  const key = requireKey(rawKey);
  if (kind === 'enemy') {
    for (const part of ['h', 'b', 'f'] as const) {
      fs.rmSync(path.join(enemyDir, `${key}_${part}.png`), { force: true });
    }
  } else if (kind === 'npc') {
    fs.rmSync(path.join(npcDir, `${key}.png`), { force: true });
  } else {
    fs.rmSync(path.join(itemDir, `${key}.png`), { force: true });
  }
  return { ok: true };
}

export function assetKind(raw: string): AssetKind {
  if (raw !== 'enemy' && raw !== 'npc' && raw !== 'item' && raw !== 'map' && raw !== 'mapbg') {
    throw assetError('素材类型只能是 enemy / npc / item / map / mapbg');
  }
  return raw;
}
