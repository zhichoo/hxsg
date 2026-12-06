import {
  ENEMY_GROUPS,
  ITEMS,
  MAPS,
  type EnemyGroupDef,
  type ItemTemplate,
  type MapNode,
  type MapNpc,
} from '@hxsg/shared';
import { platformHttpRequest, setCustomAssetUrls } from './platform/host';

type ContentEntityType = 'items' | 'enemy-groups' | 'maps' | 'npcs';

interface ContentOverride {
  entityType: ContentEntityType;
  entityId: string;
  payload: unknown;
}

interface OverridesResponse {
  revision: number;
  overrides: ContentOverride[];
}

// 应用顺序与服务端 reloadContent 保持一致：先道具/野怪，再地图，最后 NPC。
const TYPE_ORDER: Record<ContentEntityType, number> = {
  items: 0,
  'enemy-groups': 1,
  maps: 2,
  npcs: 3,
};

function applyNpcOverride(payload: unknown): void {
  const data = payload as { mapId?: string; npc?: MapNpc } | null;
  if (!data?.mapId || !data.npc) return;
  const map = (MAPS as Record<string, MapNode | undefined>)[data.mapId];
  if (!map) return;
  const npc = data.npc;
  const list = Array.isArray(map.npcs) ? map.npcs : [];
  const index = list.findIndex((entry) => entry.id === npc.id);
  if (index >= 0) list[index] = npc;
  else list.push(npc);
  map.npcs = list;
}

function applyOverride(override: ContentOverride): void {
  const payload = override.payload;
  if (!payload) return;
  switch (override.entityType) {
    case 'items':
      (ITEMS as Record<string, ItemTemplate>)[override.entityId] = payload as ItemTemplate;
      break;
    case 'enemy-groups':
      (ENEMY_GROUPS as Record<string, EnemyGroupDef>)[override.entityId] = payload as EnemyGroupDef;
      break;
    case 'maps':
      (MAPS as Record<string, MapNode>)[override.entityId] = payload as MapNode;
      break;
    case 'npcs':
      applyNpcOverride(payload);
      break;
  }
}

let loaded: Promise<void> | null = null;

/**
 * 拉取 GM 后台维护的内容覆盖层并写入客户端静态数据对象。
 * 必须在首次渲染地图/背包等界面之前完成，否则新增内容不可见。
 */
export function loadGameContentOverrides(): Promise<void> {
  if (loaded) return loaded;
  loaded = (async () => {
    let data: OverridesResponse;
    try {
      data = await platformHttpRequest<OverridesResponse>(
        'contentOverrides',
        '/api/content/overrides',
      );
    } catch (err) {
      console.warn('[gameContent] 内容覆盖层加载失败，继续使用内置数据', err);
      return;
    }
    if (!data || !Array.isArray(data.overrides)) return;
    const ordered = [...data.overrides].sort(
      (a, b) => (TYPE_ORDER[a.entityType] ?? 99) - (TYPE_ORDER[b.entityType] ?? 99),
    );
    for (const override of ordered) {
      try {
        applyOverride(override);
      } catch (err) {
        console.warn(`[gameContent] 应用覆盖失败 ${override.entityType}:${override.entityId}`, err);
      }
    }
  })();
  return loaded;
}

interface AssetManifestResponse {
  enemies?: Record<string, string>;
  npcs?: Record<string, string>;
  items?: Record<string, string>;
  maps?: Record<string, string>;
  mapbgs?: Record<string, string>;
}

let assetsLoaded: Promise<void> | null = null;

/**
 * 拉取 GM 后台上传的野怪/NPC/道具素材覆盖表。
 * 命中覆盖表的内置资源名会改用后台自定义图片，未命中的继续使用打包内置素材。
 */
export function loadCustomAssets(): Promise<void> {
  if (assetsLoaded) return assetsLoaded;
  assetsLoaded = (async () => {
    try {
      const data = await platformHttpRequest<AssetManifestResponse>(
        'contentAssets',
        '/api/content/assets',
      );
      setCustomAssetUrls({
        enemies: data?.enemies ?? {},
        npcs: data?.npcs ?? {},
        items: data?.items ?? {},
        maps: data?.maps ?? {},
        mapbgs: data?.mapbgs ?? {},
      });
    } catch (err) {
      console.warn('[gameContent] 自定义素材清单加载失败，继续使用内置素材', err);
    }
  })();
  return assetsLoaded;
}
