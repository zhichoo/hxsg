import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  useConfirm,
  useToast,
} from '../components/ui';
import { formatDateTime } from '../format';
import type {
  ContentDetailResponse,
  ContentListItem,
  ContentSummary,
  ContentType,
  EnemyAssetItem,
  ItemAssetItem,
  MapAssetItem,
  MapBgAssetItem,
  NpcAssetItem,
  Paged,
} from '../types';

const PAGE_SIZE = 20;
const ROLE_OPTIONS = [
  { value: 'wushi', label: '武士' },
  { value: 'wenren', label: '文人' },
  { value: 'yiren', label: '异人' },
];
const ITEM_TYPE_OPTIONS = [
  { value: 'consumable', label: '消耗品' },
  { value: 'material', label: '材料' },
  { value: 'treasure', label: '宝物' },
];
const NPC_ACTION_OPTIONS = [
  { value: 'talk', label: '对话' },
  { value: 'battle', label: '战斗' },
];
const QUEST_OBJECTIVE_OPTIONS = [
  { value: 'kill', label: '击杀野怪' },
  { value: 'visit_map', label: '前往地图' },
];
const FACILITY_KIND_OPTIONS = [
  { value: 'inn', label: '客栈' },
  { value: 'pharmacy', label: '药铺' },
  { value: 'blacksmith', label: '铁匠铺' },
  { value: 'tavern', label: '酒馆' },
  { value: 'tower', label: '试炼塔' },
  { value: 'casino', label: '赌坊' },
  { value: 'bank', label: '钱庄' },
  { value: 'market', label: '市场' },
  { value: 'arena', label: '竞技场' },
  { value: 'daily', label: '日常' },
];

const CONTENT_TABS: Array<{ type: ContentType; label: string }> = [
  { type: 'items', label: '道具' },
  { type: 'enemy-groups', label: '野怪' },
  { type: 'maps', label: '地图' },
  { type: 'npcs', label: 'NPC' },
  { type: 'quests', label: '任务' },
];

type ItemType = 'consumable' | 'material' | 'treasure';
type NpcAction = 'talk' | 'battle';

interface ItemDraft {
  itemId: string;
  name: string;
  desc: string;
  type: ItemType;
  icon: string;
  priceSilver: string;
  priceGold: string;
  hpRestore: string;
  mpRestore: string;
  loyaltyRestore: string;
  reviveHpPct: string;
}

interface EnemyDraft {
  name: string;
  level: string;
  roleClass: string;
  spriteKey: string;
  statMode: 'random' | 'fixed';
  hpMin: string;
  hpMax: string;
  mpMin: string;
  mpMax: string;
  atkMin: string;
  atkMax: string;
  spdMin: string;
  spdMax: string;
  hp: string;
  mp: string;
  atk: string;
  spd: string;
}

interface GroupDraft {
  id: string;
  name: string;
  mapId: string;
  minLevel: string;
  silverReward: string;
  expReward: string;
  capturableTemplateId: string;
  enemies: EnemyDraft[];
}

interface NpcDraft {
  id: string;
  name: string;
  action: NpcAction;
  dialogue: string;
  avatar: string;
  enemyGroupId: string;
}

interface FacilityDraft {
  id: string;
  name: string;
  desc: string;
  icon: string;
  kind: string;
}

interface MapDraft {
  id: string;
  name: string;
  region: string;
  desc: string;
  isSafe: boolean;
  recommendedLevel: string;
  thumb: string;
  battleBg: string;
  neighbors: string[];
  encounters: EncounterDraft[];
  npcs: NpcDraft[];
  facilities: FacilityDraft[];
}

interface EncounterDraft {
  groupId: string;
  level: string;
}

type QuestObjectiveKind = 'kill' | 'visit_map';

interface QuestDraft {
  questId: string;
  chapter: string;
  title: string;
  recLevel: string;
  npcName: string;
  dialogue: string;
  objectiveKind: QuestObjectiveKind;
  targetId: string;
  targetName: string;
  targetMapId: string;
  requiredCount: string;
  exp: string;
  silver: string;
  gold: string;
  itemId: string;
  itemQuantity: string;
  equipTemplateId: string;
  generalTemplateId: string;
}

function emptyItem(itemId = ''): ItemDraft {
  return {
    itemId,
    name: '',
    desc: '',
    type: 'consumable',
    icon: '',
    priceSilver: '0',
    priceGold: '',
    hpRestore: '',
    mpRestore: '',
    loyaltyRestore: '',
    reviveHpPct: '',
  };
}

function emptyEnemy(): EnemyDraft {
  return {
    name: '',
    level: '1',
    roleClass: 'wushi',
    spriteKey: '',
    statMode: 'random',
    hpMin: '35',
    hpMax: '60',
    mpMin: '10',
    mpMax: '25',
    atkMin: '7',
    atkMax: '10',
    spdMin: '9',
    spdMax: '13',
    hp: '100',
    mp: '0',
    atk: '10',
    spd: '10',
  };
}

function emptyGroup(id = ''): GroupDraft {
  return {
    id,
    name: '',
    mapId: '',
    minLevel: '1',
    silverReward: '0',
    expReward: '0',
    capturableTemplateId: '',
    enemies: [emptyEnemy()],
  };
}

function emptyNpc(id = ''): NpcDraft {
  return { id, name: '', action: 'talk', dialogue: '', avatar: '', enemyGroupId: '' };
}

function emptyFacility(): FacilityDraft {
  return { id: '', name: '', desc: '', icon: '', kind: 'inn' };
}

function emptyMap(id = ''): MapDraft {
  return {
    id,
    name: '',
    region: '',
    desc: '',
    isSafe: true,
    recommendedLevel: '',
    thumb: '',
    battleBg: '',
    neighbors: [],
    encounters: [],
    npcs: [],
    facilities: [],
  };
}

function emptyQuest(questId = ''): QuestDraft {
  return {
    questId,
    chapter: '1',
    title: '',
    recLevel: '1',
    npcName: '',
    dialogue: '',
    objectiveKind: 'kill',
    targetId: '',
    targetName: '',
    targetMapId: '',
    requiredCount: '1',
    exp: '0',
    silver: '0',
    gold: '',
    itemId: '',
    itemQuantity: '1',
    equipTemplateId: '',
    generalTemplateId: '',
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, fallback = ''): string {
  if (value === undefined || value === null) return fallback;
  return String(value);
}

function itemFromEntity(entity: unknown): ItemDraft {
  const raw = asRecord(entity);
  return {
    itemId: text(raw.itemId),
    name: text(raw.name),
    desc: text(raw.desc),
    type: (['consumable', 'material', 'treasure'].includes(text(raw.type))
      ? text(raw.type)
      : 'consumable') as ItemType,
    icon: text(raw.icon),
    priceSilver: text(raw.priceSilver, '0'),
    priceGold: text(raw.priceGold),
    hpRestore: text(raw.hpRestore),
    mpRestore: text(raw.mpRestore),
    loyaltyRestore: text(raw.loyaltyRestore),
    reviveHpPct: text(raw.reviveHpPct),
  };
}

function groupFromEntity(entity: unknown): GroupDraft {
  const raw = asRecord(entity);
  const enemies = Array.isArray(raw.enemies) ? raw.enemies : [];
  return {
    id: text(raw.id),
    name: text(raw.name),
    mapId: text(raw.mapId),
    minLevel: text(raw.minLevel, '1'),
    silverReward: text(raw.silverReward, '0'),
    expReward: text(raw.expReward, '0'),
    capturableTemplateId: text(raw.capturableTemplateId),
    enemies: enemies.length
      ? enemies.map((enemy) => {
          const row = asRecord(enemy);
          const random = asRecord(row.random);
          const range = (key: string): [string, string] => {
            const value = random[key];
            return Array.isArray(value) && value.length === 2
              ? [text(value[0]), text(value[1])]
              : ['35', '60'];
          };
          const [hpMin, hpMax] = range('hp');
          const [mpMin, mpMax] = range('mp');
          const [atkMin, atkMax] = range('atk');
          const [spdMin, spdMax] = range('spd');
          const hasRandom = Object.keys(random).length > 0;
          return {
            name: text(row.name),
            level: text(row.level, '1'),
            roleClass: text(row.roleClass, 'wushi'),
            spriteKey: text(row.spriteKey),
            statMode: hasRandom ? 'random' : 'fixed',
            hpMin,
            hpMax,
            mpMin,
            mpMax,
            atkMin,
            atkMax,
            spdMin,
            spdMax,
            hp: text(row.hp, '100'),
            mp: text(row.mp, '0'),
            atk: text(row.atk, '10'),
            spd: text(row.spd, '10'),
          } as EnemyDraft;
        })
      : [emptyEnemy()],
  };
}

function npcFromEntity(entity: unknown): NpcDraft {
  const raw = asRecord(entity);
  return {
    id: text(raw.id),
    name: text(raw.name),
    action: text(raw.action) === 'battle' ? 'battle' : 'talk',
    dialogue: text(raw.dialogue),
    avatar: text(raw.avatar),
    enemyGroupId: text(raw.enemyGroupId),
  };
}

function mapFromEntity(entity: unknown): MapDraft {
  const raw = asRecord(entity);
  const neighbors = Array.isArray(raw.neighbors) ? raw.neighbors.map((id) => text(id)) : [];
  const encounters = Array.isArray(raw.encounters)
    ? raw.encounters.map((encounter) => {
        const row = asRecord(encounter);
        return { groupId: text(row.groupId), level: text(row.level, '1') };
      })
    : [];
  const npcs = Array.isArray(raw.npcs) ? raw.npcs.map((npc) => npcFromEntity(npc)) : [];
  const facilities = Array.isArray(raw.facilities)
    ? raw.facilities.map((facility) => {
        const row = asRecord(facility);
        return {
          id: text(row.id),
          name: text(row.name),
          desc: text(row.desc),
          icon: text(row.icon),
          kind: text(row.kind, 'inn'),
        };
      })
    : [];
  return {
    id: text(raw.id),
    name: text(raw.name),
    region: text(raw.region),
    desc: text(raw.desc),
    isSafe: Boolean(raw.isSafe),
    recommendedLevel: text(raw.recommendedLevel),
    thumb: text(raw.thumb),
    battleBg: text(raw.battleBg),
    neighbors,
    encounters,
    npcs,
    facilities,
  };
}

function questFromEntity(entity: unknown): QuestDraft {
  const raw = asRecord(entity);
  const rewards = asRecord(raw.rewards);
  const item = asRecord(rewards.item);
  return {
    questId: text(raw.questId),
    chapter: text(raw.chapter, '1'),
    title: text(raw.title),
    recLevel: text(raw.recLevel, '1'),
    npcName: text(raw.npcName),
    dialogue: text(raw.dialogue),
    objectiveKind: text(raw.objectiveKind) === 'visit_map' ? 'visit_map' : 'kill',
    targetId: text(raw.targetId),
    targetName: text(raw.targetName),
    targetMapId: text(raw.targetMapId),
    requiredCount: text(raw.requiredCount, '1'),
    exp: text(rewards.exp, '0'),
    silver: text(rewards.silver, '0'),
    gold: text(rewards.gold),
    itemId: text(item.itemId),
    itemQuantity: text(item.quantity, '1'),
    equipTemplateId: text(rewards.equipTemplateId),
    generalTemplateId: text(rewards.generalTemplateId),
  };
}

function requireText(value: string, label: string, max?: number): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${label}不能为空`);
  if (max && trimmed.length > max) throw new Error(`${label}不能超过 ${max} 个字符`);
  return trimmed;
}

function requireId(value: string, label: string): string {
  const trimmed = requireText(value, label, 40);
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(trimmed)) {
    throw new Error(`${label}只能包含字母、数字、下划线和中划线`);
  }
  return trimmed;
}

function intValue(value: string, label: string, min: number, max: number): number {
  if (!value.trim()) throw new Error(`${label}不能为空`);
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) throw new Error(`${label}必须是整数`);
  if (parsed < min || parsed > max) throw new Error(`${label}需在 ${min} ~ ${max} 之间`);
  return parsed;
}

function optInt(value: string, label: string, min: number, max: number): number | undefined {
  if (!value.trim()) return undefined;
  return intValue(value, label, min, max);
}

function typeLabel(type: ContentType): string {
  return CONTENT_TABS.find((tab) => tab.type === type)?.label ?? type;
}

function errorMessage(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

function buildNpcFields(draft: NpcDraft): Record<string, unknown> {
  const id = requireId(draft.id, 'NPC ID');
  const name = requireText(draft.name, 'NPC 名称', 40);
  const avatar = draft.avatar.trim();
  const avatarFields = avatar ? { avatar } : {};
  if (draft.action === 'battle') {
    return {
      id,
      name,
      action: 'battle',
      ...avatarFields,
      enemyGroupId: requireText(draft.enemyGroupId, '关联野怪组', 40),
    };
  }
  const dialogue = draft.dialogue.trim();
  return { id, name, action: 'talk', ...avatarFields, ...(dialogue ? { dialogue } : {}) };
}

export function ContentPage() {
  const { has } = useAuth();
  const { push } = useToast();
  const confirm = useConfirm();
  const canWrite = has('content.write');

  const [type, setType] = useState<ContentType>('items');
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<Paged<ContentListItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ContentSummary | null>(null);
  const [editor, setEditor] = useState<
    { mode: 'create'; id: null } | { mode: 'edit'; id: string } | null
  >(null);
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .contentList(type, { query, page, pageSize: PAGE_SIZE })
      .then((result) => {
        if (active) setData(result);
      })
      .catch((caught) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) return;
        setError(errorMessage(caught, '内容列表加载失败'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [type, query, page, version]);

  useEffect(() => {
    let active = true;
    api
      .contentSummary()
      .then((result) => {
        if (active) setSummary(result);
      })
      .catch(() => {
        // 概览数字仅作辅助展示，失败时静默忽略。
      });
    return () => {
      active = false;
    };
  }, [version]);

  function switchType(next: ContentType) {
    if (next === type) return;
    setType(next);
    setQueryInput('');
    setQuery('');
    setPage(1);
    setData(null);
  }

  function applySearch(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setPage(1);
    setQuery(queryInput.trim());
  }

  function refresh() {
    setVersion((value) => value + 1);
  }

  async function handleReload() {
    setReloading(true);
    try {
      await api.reloadContent();
      push('内容已热重载', 'success');
      refresh();
    } catch (caught) {
      push(errorMessage(caught, '热重载失败'), 'error');
    } finally {
      setReloading(false);
    }
  }

  async function handleDelete(item: ContentListItem) {
    const confirmed = await confirm({
      title: '确认删除内容？',
      message: `将删除新增${typeLabel(type)}「${item.name || item.id}」（${item.id}），删除后不可恢复。`,
      confirmText: '删除',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      await api.deleteContent(type, item.id);
      push('已删除', 'success');
      if (data && data.items.length === 1 && page > 1) setPage(page - 1);
      else refresh();
    } catch (caught) {
      push(errorMessage(caught, '删除失败'), 'error');
    }
  }

  const counts: Record<ContentType, number | null> = {
    items: summary ? summary.items : null,
    'enemy-groups': summary ? summary.enemyGroups : null,
    maps: summary ? summary.maps : null,
    npcs: summary ? summary.npcs : null,
    quests: summary ? summary.quests : null,
  };

  return (
    <>
      <PageHeader
        title="内容管理"
        description="以可视化表单维护游戏内道具、野怪、地图、NPC 与主线任务，保存后即时热更新"
        actions={
          <div className="page-header__group">
            {canWrite && (
              <button
                type="button"
                className="btn btn--sm"
                onClick={handleReload}
                disabled={reloading}
              >
                {reloading ? '重载中…' : '热重载'}
              </button>
            )}
            {canWrite && (
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={() => setEditor({ mode: 'create', id: null })}
              >
                新增{typeLabel(type)}
              </button>
            )}
          </div>
        }
      />

      <div className="tabbar" role="tablist" aria-label="内容类型">
        {CONTENT_TABS.map((tab) => (
          <button
            key={tab.type}
            type="button"
            role="tab"
            aria-selected={type === tab.type}
            className={`tab${type === tab.type ? ' tab--active' : ''}`}
            onClick={() => switchType(tab.type)}
          >
            {tab.label}
            {counts[tab.type] !== null && (
              <span className="tab__count">{counts[tab.type]}</span>
            )}
          </button>
        ))}
      </div>

      <form className="filters" onSubmit={applySearch} role="search" aria-label="内容搜索">
        <div className="filters__field filters__field--grow">
          <label className="sr-only" htmlFor="content-query">
            搜索{typeLabel(type)}
          </label>
          <input
            id="content-query"
            className="input"
            placeholder={`搜索${typeLabel(type)} ID 或名称`}
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
          />
        </div>
        <button type="submit" className="btn btn--primary">
          查询
        </button>
      </form>

      {loading && !data ? (
        <LoadingBlock label="正在加载内容列表…" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <div className="card card--flush">
          {error && (
            <div className="banner banner--warn" role="alert">
              {error}
            </div>
          )}
          {data && data.items.length === 0 ? (
            <EmptyState title={`暂无${typeLabel(type)}数据`} hint="可调整搜索条件或新增内容" />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">ID</th>
                    <th scope="col">名称</th>
                    <th scope="col">来源</th>
                    <th scope="col">覆盖</th>
                    {type === 'npcs' && <th scope="col">地图</th>}
                    {canWrite && <th scope="col">操作</th>}
                  </tr>
                </thead>
                <tbody>
                  {data?.items.map((item) => (
                    <tr key={item.id}>
                      <td className="mono">{item.id}</td>
                      <td>{item.name || <span className="muted">—</span>}</td>
                      <td>
                        <Badge tone={item.source === 'inserted' ? 'gold' : 'blue'}>
                          {item.source === 'inserted' ? '新增' : '内置'}
                        </Badge>
                      </td>
                      <td>
                        {item.overridden ? (
                          <Badge tone="green">已覆盖</Badge>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      {type === 'npcs' && (
                        <td className="mono muted">{item.mapId || '—'}</td>
                      )}
                      {canWrite && (
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn--sm"
                              onClick={() => setEditor({ mode: 'edit', id: item.id })}
                              aria-label={`编辑 ${item.name || item.id}`}
                            >
                              编辑
                            </button>
                            {item.source === 'inserted' && (
                              <button
                                type="button"
                                className="btn btn--sm btn--danger-ghost"
                                onClick={() => handleDelete(item)}
                                aria-label={`删除 ${item.name || item.id}`}
                              >
                                删除
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data && (
            <Pagination
              page={data.page}
              pageSize={data.pageSize || PAGE_SIZE}
              total={data.total}
              onChange={setPage}
              disabled={loading}
            />
          )}
        </div>
      )}

      <ContentEditorModal
        open={editor !== null}
        type={type}
        mode={editor?.mode ?? 'create'}
        id={editor?.mode === 'edit' ? editor.id : null}
        onClose={() => setEditor(null)}
        onSaved={() => {
          setEditor(null);
          refresh();
        }}
      />
    </>
  );
}

function ContentEditorModal({
  open,
  type,
  mode,
  id,
  onClose,
  onSaved,
}: {
  open: boolean;
  type: ContentType;
  mode: 'create' | 'edit';
  id: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { push } = useToast();

  const [itemDraft, setItemDraft] = useState<ItemDraft>(() => emptyItem());
  const [groupDraft, setGroupDraft] = useState<GroupDraft>(() => emptyGroup());
  const [mapDraft, setMapDraft] = useState<MapDraft>(() => emptyMap());
  const [npcDraft, setNpcDraft] = useState<NpcDraft>(() => emptyNpc());
  const [questDraft, setQuestDraft] = useState<QuestDraft>(() => emptyQuest());
  const [npcMapId, setNpcMapId] = useState('');
  const [mapOptions, setMapOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [groupOptions, setGroupOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [itemOptions, setItemOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [equipOptions, setEquipOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [generalOptions, setGeneralOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [enemyAssets, setEnemyAssets] = useState<EnemyAssetItem[]>([]);
  const [npcAssets, setNpcAssets] = useState<NpcAssetItem[]>([]);
  const [itemAssets, setItemAssets] = useState<ItemAssetItem[]>([]);
  const [mapAssets, setMapAssets] = useState<MapAssetItem[]>([]);
  const [mapBgAssets, setMapBgAssets] = useState<MapBgAssetItem[]>([]);

  const [meta, setMeta] = useState<ContentDetailResponse['meta'] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setItemDraft(emptyItem());
    setGroupDraft(emptyGroup());
    setMapDraft(emptyMap());
    setNpcDraft(emptyNpc());
    setQuestDraft(emptyQuest());
    setNpcMapId('');
    setMeta(null);
    setFormError(null);
    setLoadError(null);

    if (mode === 'create' || !id) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    api
      .contentDetail(type, id)
      .then((result) => {
        if (!active) return;
        setMeta(result.meta);
        if (type === 'items') setItemDraft(itemFromEntity(result.entity));
        else if (type === 'enemy-groups') setGroupDraft(groupFromEntity(result.entity));
        else if (type === 'maps') setMapDraft(mapFromEntity(result.entity));
        else if (type === 'quests') setQuestDraft(questFromEntity(result.entity));
        else {
          const raw = asRecord(result.entity);
          setNpcMapId(text(raw.mapId));
          setNpcDraft(npcFromEntity(raw.npc));
        }
      })
      .catch((caught) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) return;
        setLoadError(errorMessage(caught, '内容详情加载失败'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, mode, id, type, tick]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.all([
      api.contentList('maps', { page: 1, pageSize: 100 }),
      api.contentList('enemy-groups', { page: 1, pageSize: 100 }),
      api.contentList('items', { page: 1, pageSize: 100 }),
      api.codex('equipment', { page: 1, pageSize: 100 }),
      api.codex('generals', { page: 1, pageSize: 100 }),
      api.assets(),
    ])
      .then(([maps, groups, items, equipment, generals, assets]) => {
        if (!active) return;
        setMapOptions(maps.items.map((row) => ({ id: row.id, name: row.name })));
        setGroupOptions(groups.items.map((row) => ({ id: row.id, name: row.name })));
        setItemOptions(items.items.map((row) => ({ id: row.id, name: row.name })));
        setEquipOptions(equipment.items.map((row) => ({ id: row.id, name: row.name })));
        setGeneralOptions(generals.items.map((row) => ({ id: row.id, name: row.name })));
        setEnemyAssets(assets.enemies);
        setNpcAssets(assets.npcs);
        setItemAssets(assets.items);
        setMapAssets(assets.maps);
        setMapBgAssets(assets.mapbgs);
      })
      .catch(() => {
        // 下拉选项仅作辅助，失败时仍可手动填写。
      });
    return () => {
      active = false;
    };
  }, [open]);

  const title =
    mode === 'create' ? `新增${typeLabel(type)}` : `编辑${typeLabel(type)} · ${id ?? ''}`;

  function buildPayload(): unknown {
    if (type === 'items') {
      const payload: Record<string, unknown> = {
        itemId: requireId(itemDraft.itemId, '道具ID'),
        name: requireText(itemDraft.name, '道具名称', 40),
        desc: itemDraft.desc.trim(),
        type: itemDraft.type,
        priceSilver: intValue(itemDraft.priceSilver, '银两价格', 0, 100_000_000),
      };
      const icon = itemDraft.icon.trim();
      if (icon) payload.icon = icon;
      const priceGold = optInt(itemDraft.priceGold, '金砖价格', 0, 1_000_000);
      if (priceGold !== undefined) payload.priceGold = priceGold;
      const hp = optInt(itemDraft.hpRestore, '恢复气血', 0, 1_000_000);
      if (hp !== undefined) payload.hpRestore = hp;
      const mp = optInt(itemDraft.mpRestore, '恢复精力', 0, 1_000_000);
      if (mp !== undefined) payload.mpRestore = mp;
      const loyalty = optInt(itemDraft.loyaltyRestore, '恢复忠诚', 0, 1_000_000);
      if (loyalty !== undefined) payload.loyaltyRestore = loyalty;
      const revive = optInt(itemDraft.reviveHpPct, '复活气血比例', 0, 100);
      if (revive !== undefined) payload.reviveHpPct = revive;
      return payload;
    }

    if (type === 'enemy-groups') {
      if (!groupDraft.mapId) throw new Error('请选择所在地图');
      if (groupDraft.enemies.length < 1 || groupDraft.enemies.length > 10) {
        throw new Error('野怪数量需在 1 ~ 10 之间');
      }
      const payload: Record<string, unknown> = {
        id: requireId(groupDraft.id, '野怪组ID'),
        name: requireText(groupDraft.name, '野怪组名称', 40),
        mapId: requireText(groupDraft.mapId, '所在地图', 40),
        minLevel: intValue(groupDraft.minLevel, '最低等级', 0, 200),
        silverReward: intValue(groupDraft.silverReward, '银两奖励', 0, 100_000_000),
        expReward: intValue(groupDraft.expReward, '经验奖励', 0, 100_000_000),
        enemies: groupDraft.enemies.map((enemy, index) => {
          const base = {
            name: requireText(enemy.name, `第 ${index + 1} 个野怪名称`, 40),
            level: intValue(enemy.level, `第 ${index + 1} 个野怪等级`, 1, 200),
            roleClass: enemy.roleClass,
            spriteKey: requireText(enemy.spriteKey, `第 ${index + 1} 个野怪造型`, 40),
          };
          if (enemy.statMode === 'random') {
            const range = (
              min: string,
              max: string,
              label: string,
              floor = 0,
              ceiling = 1_000_000,
            ): [number, number] => {
              const lower = intValue(min, `${label}最小值`, floor, ceiling);
              const upper = intValue(max, `${label}最大值`, floor, ceiling);
              if (lower > upper) throw new Error(`${label}最小值不能大于最大值`);
              return [lower, upper];
            };
            return {
              ...base,
              random: {
                hp: range(enemy.hpMin, enemy.hpMax, `第 ${index + 1} 个野怪气血初值`, 1, 10_000_000),
                mp: range(enemy.mpMin, enemy.mpMax, `第 ${index + 1} 个野怪精力初值`, 0, 10_000_000),
                atk: range(enemy.atkMin, enemy.atkMax, `第 ${index + 1} 个野怪攻击初值`),
                spd: range(enemy.spdMin, enemy.spdMax, `第 ${index + 1} 个野怪速度初值`),
              },
            };
          }
          return {
            ...base,
            hp: intValue(enemy.hp, `第 ${index + 1} 个野怪气血`, 1, 10_000_000),
            mp: intValue(enemy.mp, `第 ${index + 1} 个野怪精力`, 0, 10_000_000),
            atk: intValue(enemy.atk, `第 ${index + 1} 个野怪攻击`, 0, 1_000_000),
            spd: intValue(enemy.spd, `第 ${index + 1} 个野怪速度`, 0, 1_000_000),
          };
        }),
      };
      if (groupDraft.capturableTemplateId.trim()) {
        payload.capturableTemplateId = groupDraft.capturableTemplateId.trim();
      }
      return payload;
    }

    if (type === 'maps') {
      const selfId = requireId(mapDraft.id, '地图ID');
      return {
        id: selfId,
        name: requireText(mapDraft.name, '地图名称', 40),
        region: requireText(mapDraft.region, '所属区域', 40),
        desc: mapDraft.desc.trim(),
        isSafe: mapDraft.isSafe,
        recommendedLevel: mapDraft.recommendedLevel.trim().slice(0, 40),
        thumb: mapDraft.thumb.trim().slice(0, 100) || `map_${selfId}.png`,
        battleBg: mapDraft.battleBg.trim().slice(0, 100) || 'f_bg2',
        neighbors: mapDraft.neighbors.filter((neighbor) => neighbor && neighbor !== selfId),
        encounters: mapDraft.encounters.map((encounter, index) => ({
          groupId: requireText(encounter.groupId, `第 ${index + 1} 个地图野怪组`),
          level: intValue(encounter.level, `第 ${index + 1} 个地图野怪等级`, 1, 200),
        })),
        npcs: mapDraft.npcs.map((npc) => buildNpcFields(npc)),
        facilities: mapDraft.facilities.map((facility, index) => ({
          id: requireId(facility.id, `第 ${index + 1} 个设施ID`),
          name: requireText(facility.name, `第 ${index + 1} 个设施名称`, 40),
          desc: facility.desc.trim().slice(0, 200),
          icon: facility.icon.trim().slice(0, 100),
          kind: facility.kind,
        })),
      };
    }

    if (type === 'quests') {
      const rewards: Record<string, unknown> = {
        exp: intValue(questDraft.exp, '经验奖励', 0, 100_000_000),
        silver: intValue(questDraft.silver, '银两奖励', 0, 100_000_000),
      };
      const gold = optInt(questDraft.gold, '金砖奖励', 0, 1_000_000);
      if (gold !== undefined) rewards.gold = gold;
      const itemId = questDraft.itemId.trim();
      if (itemId) {
        rewards.item = {
          itemId,
          quantity: intValue(questDraft.itemQuantity, '奖励道具数量', 1, 999),
        };
      }
      const equipTemplateId = questDraft.equipTemplateId.trim();
      if (equipTemplateId) rewards.equipTemplateId = equipTemplateId;
      const generalTemplateId = questDraft.generalTemplateId.trim();
      if (generalTemplateId) rewards.generalTemplateId = generalTemplateId;

      return {
        questId: requireId(questDraft.questId, '任务ID'),
        chapter: intValue(questDraft.chapter, '章节', 1, 999),
        title: requireText(questDraft.title, '任务标题', 40),
        recLevel: intValue(questDraft.recLevel, '推荐等级', 0, 200),
        npcName: requireText(questDraft.npcName, '发布 NPC', 40),
        dialogue: questDraft.dialogue.trim(),
        objectiveKind: questDraft.objectiveKind,
        targetId: requireText(questDraft.targetId, '任务目标ID', 40),
        targetName: requireText(questDraft.targetName, '任务目标名称', 40),
        targetMapId: requireText(questDraft.targetMapId, '任务目标地图', 40),
        requiredCount: intValue(questDraft.requiredCount, '任务需求数量', 1, 999),
        rewards,
      };
    }

    if (!npcMapId) throw new Error('请选择所在地图');
    return {
      mapId: requireText(npcMapId, '所在地图', 40),
      npc: buildNpcFields(npcDraft),
    };
  }

  async function handleSave() {
    if (saving) return;
    setFormError(null);
    let payload: unknown;
    try {
      payload = buildPayload();
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : '表单校验失败');
      return;
    }
    setSaving(true);
    try {
      if (mode === 'create') {
        await api.createContent(type, payload);
        push('内容已创建', 'success');
      } else if (id) {
        await api.updateContent(type, id, payload);
        push('内容已保存', 'success');
      }
      onSaved();
    } catch (caught) {
      if (caught instanceof ApiError) setFormError(caught.message);
      else push(errorMessage(caught, '保存失败'), 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    if (mode === 'create') {
      setItemDraft(emptyItem());
      setGroupDraft(emptyGroup());
      setMapDraft(emptyMap());
      setNpcDraft(emptyNpc());
      setQuestDraft(emptyQuest());
      setNpcMapId('');
      setFormError(null);
      return;
    }
    setTick((value) => value + 1);
  }

  function renderItemForm() {
    const iconAsset = itemAssets.find((asset) => `${asset.key}.png` === itemDraft.icon);
    return (
      <div className="field-grid">
        <TextField
          label="道具ID"
          required
          value={itemDraft.itemId}
          onChange={(value) => setItemDraft((prev) => ({ ...prev, itemId: value }))}
          disabled={mode === 'edit'}
          hint="字母、数字、下划线或中划线，保存后不可修改"
        />
        <TextField
          label="道具名称"
          required
          maxLength={40}
          value={itemDraft.name}
          onChange={(value) => setItemDraft((prev) => ({ ...prev, name: value }))}
        />
        <SelectField
          label="道具类型"
          required
          value={itemDraft.type}
          options={ITEM_TYPE_OPTIONS}
          onChange={(value) =>
            setItemDraft((prev) => ({ ...prev, type: value as ItemType }))
          }
        />
        <SelectField
          label="图标素材"
          value={itemDraft.icon}
          options={itemAssets.map((asset) => ({
            value: `${asset.key}.png`,
            label: `${asset.key}（${asset.source === 'custom' ? '自定义' : '内置'}）`,
          }))}
          placeholder="使用默认图标"
          onChange={(value) => setItemDraft((prev) => ({ ...prev, icon: value }))}
        />
        <div className="field">
          <span className="field__label">图标预览</span>
          {iconAsset ? (
            <img
              src={iconAsset.url}
              alt=""
              style={{ width: 40, height: 40, objectFit: 'contain', imageRendering: 'pixelated' }}
            />
          ) : (
            <p className="muted small">未选择图标素材</p>
          )}
        </div>
        <NumberField
          label="银两价格"
          required
          min={0}
          max={100_000_000}
          value={itemDraft.priceSilver}
          onChange={(value) => setItemDraft((prev) => ({ ...prev, priceSilver: value }))}
        />
        <NumberField
          label="金砖价格"
          min={0}
          max={1_000_000}
          value={itemDraft.priceGold}
          onChange={(value) => setItemDraft((prev) => ({ ...prev, priceGold: value }))}
          hint="留空表示不出售"
        />
        <NumberField
          label="恢复气血"
          min={0}
          max={1_000_000}
          value={itemDraft.hpRestore}
          onChange={(value) => setItemDraft((prev) => ({ ...prev, hpRestore: value }))}
          hint="留空表示无此效果"
        />
        <NumberField
          label="恢复精力"
          min={0}
          max={1_000_000}
          value={itemDraft.mpRestore}
          onChange={(value) => setItemDraft((prev) => ({ ...prev, mpRestore: value }))}
        />
        <NumberField
          label="恢复忠诚"
          min={0}
          max={1_000_000}
          value={itemDraft.loyaltyRestore}
          onChange={(value) => setItemDraft((prev) => ({ ...prev, loyaltyRestore: value }))}
        />
        <NumberField
          label="复活气血比例（%）"
          min={0}
          max={100}
          value={itemDraft.reviveHpPct}
          onChange={(value) => setItemDraft((prev) => ({ ...prev, reviveHpPct: value }))}
        />
        <div className="field field--full">
          <TextAreaField
            label="道具描述"
            value={itemDraft.desc}
            onChange={(value) => setItemDraft((prev) => ({ ...prev, desc: value }))}
            maxLength={500}
            rows={3}
          />
        </div>
      </div>
    );
  }

  function renderGroupForm() {
    return (
      <div className="editor-form">
        <div className="field-grid">
          <TextField
            label="野怪组ID"
            required
            value={groupDraft.id}
            onChange={(value) => setGroupDraft((prev) => ({ ...prev, id: value }))}
            disabled={mode === 'edit'}
            hint="保存后不可修改"
          />
          <TextField
            label="野怪组名称"
            required
            maxLength={40}
            value={groupDraft.name}
            onChange={(value) => setGroupDraft((prev) => ({ ...prev, name: value }))}
          />
          <SelectField
            label="所在地图"
            required
            value={groupDraft.mapId}
            options={mapOptions.map((option) => ({ value: option.id, label: `${option.name}（${option.id}）` }))}
            placeholder="请选择地图"
            onChange={(value) => setGroupDraft((prev) => ({ ...prev, mapId: value }))}
          />
          <NumberField
            label="最低触发等级"
            min={0}
            max={200}
            value={groupDraft.minLevel}
            onChange={(value) => setGroupDraft((prev) => ({ ...prev, minLevel: value }))}
          />
          <NumberField
            label="银两奖励"
            min={0}
            max={100_000_000}
            value={groupDraft.silverReward}
            onChange={(value) => setGroupDraft((prev) => ({ ...prev, silverReward: value }))}
          />
          <NumberField
            label="经验奖励"
            min={0}
            max={100_000_000}
            value={groupDraft.expReward}
            onChange={(value) => setGroupDraft((prev) => ({ ...prev, expReward: value }))}
          />
          <TextField
            label="可招募副将模板ID"
            maxLength={40}
            value={groupDraft.capturableTemplateId}
            onChange={(value) =>
              setGroupDraft((prev) => ({ ...prev, capturableTemplateId: value }))
            }
            hint="留空表示不可招募"
          />
        </div>

        <div className="editor-section">
          <div className="editor-section__head">
            <span className="editor-section__title">野怪阵容（1 ~ 10 个）</span>
            <button
              type="button"
              className="btn btn--sm"
              disabled={groupDraft.enemies.length >= 10}
              onClick={() =>
                setGroupDraft((prev) => ({ ...prev, enemies: [...prev.enemies, emptyEnemy()] }))
              }
            >
              添加野怪
            </button>
          </div>
          {groupDraft.enemies.map((enemy, index) => (
            <div className="editor-row" key={index}>
              <div className="editor-row__head">
                <span className="editor-row__label">第 {index + 1} 个野怪</span>
                <button
                  type="button"
                  className="btn btn--sm btn--danger-ghost"
                  disabled={groupDraft.enemies.length <= 1}
                  onClick={() =>
                    setGroupDraft((prev) => ({
                      ...prev,
                      enemies: prev.enemies.filter((_, itemIndex) => itemIndex !== index),
                    }))
                  }
                >
                  移除
                </button>
              </div>
              <div className="field-grid">
                <TextField
                  label="名称"
                  required
                  maxLength={40}
                  value={enemy.name}
                  onChange={(value) => patchEnemy(index, { name: value })}
                />
                <NumberField
                  label="等级"
                  required
                  min={1}
                  max={200}
                  value={enemy.level}
                  onChange={(value) => patchEnemy(index, { level: value })}
                />
                <SelectField
                  label="职业"
                  required
                  value={enemy.roleClass}
                  options={ROLE_OPTIONS}
                  onChange={(value) => patchEnemy(index, { roleClass: value })}
                />
                <SelectField
                  label="造型"
                  required
                  value={enemy.spriteKey}
                  options={enemyAssets.map((asset) => ({
                    value: asset.key,
                    label: `${asset.key}（${asset.source === 'custom' ? '自定义' : '内置'}）`,
                  }))}
                  placeholder="请选择造型素材"
                  onChange={(value) => patchEnemy(index, { spriteKey: value })}
                />
                <div className="field field--full">
                  <span className="field__label">造型预览</span>
                  {(() => {
                    const sprite = enemyAssets.find((asset) => asset.key === enemy.spriteKey);
                    if (!sprite) return <p className="muted small">未选择造型素材</p>;
                    return (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <img
                          src={sprite.urls.head}
                          alt=""
                          style={{ width: 48, height: 48, objectFit: 'contain', imageRendering: 'pixelated' }}
                        />
                        <img
                          src={sprite.urls.body}
                          alt=""
                          style={{ width: 48, height: 48, objectFit: 'contain', imageRendering: 'pixelated' }}
                        />
                        <img
                          src={sprite.urls.legs}
                          alt=""
                          style={{ width: 48, height: 48, objectFit: 'contain', imageRendering: 'pixelated' }}
                        />
                      </div>
                    );
                  })()}
                </div>
                <SelectField
                  label="属性模式"
                  required
                  value={enemy.statMode}
                  options={[
                    { value: 'random', label: '随机成长（普通野怪）' },
                    { value: 'fixed', label: '固定数值（特殊 NPC / BOSS）' },
                  ]}
                  onChange={(value) =>
                    patchEnemy(index, { statMode: value as EnemyDraft['statMode'] })
                  }
                />
                {enemy.statMode === 'random' ? (
                  <>
                    <NumberField
                      label="气血初值最小"
                      required
                      min={1}
                      max={10_000_000}
                      value={enemy.hpMin}
                      onChange={(value) => patchEnemy(index, { hpMin: value })}
                    />
                    <NumberField
                      label="气血初值最大"
                      required
                      min={1}
                      max={10_000_000}
                      value={enemy.hpMax}
                      onChange={(value) => patchEnemy(index, { hpMax: value })}
                    />
                    <NumberField
                      label="精力初值最小"
                      min={0}
                      max={10_000_000}
                      value={enemy.mpMin}
                      onChange={(value) => patchEnemy(index, { mpMin: value })}
                    />
                    <NumberField
                      label="精力初值最大"
                      min={0}
                      max={10_000_000}
                      value={enemy.mpMax}
                      onChange={(value) => patchEnemy(index, { mpMax: value })}
                    />
                    <NumberField
                      label="攻击初值最小"
                      min={0}
                      max={1_000_000}
                      value={enemy.atkMin}
                      onChange={(value) => patchEnemy(index, { atkMin: value })}
                    />
                    <NumberField
                      label="攻击初值最大"
                      min={0}
                      max={1_000_000}
                      value={enemy.atkMax}
                      onChange={(value) => patchEnemy(index, { atkMax: value })}
                    />
                    <NumberField
                      label="速度初值最小"
                      min={0}
                      max={1_000_000}
                      value={enemy.spdMin}
                      onChange={(value) => patchEnemy(index, { spdMin: value })}
                    />
                    <NumberField
                      label="速度初值最大"
                      min={0}
                      max={1_000_000}
                      value={enemy.spdMax}
                      onChange={(value) => patchEnemy(index, { spdMax: value })}
                    />
                    <p className="field__hint field--full">
                      普通野怪每场战斗会按初值区间随机，并根据野怪等级随机加点生成属性；特殊
                      NPC 使用固定数值。
                    </p>
                  </>
                ) : (
                  <>
                    <NumberField
                      label="气血"
                      required
                      min={1}
                      max={10_000_000}
                      value={enemy.hp}
                      onChange={(value) => patchEnemy(index, { hp: value })}
                    />
                    <NumberField
                      label="精力"
                      min={0}
                      max={10_000_000}
                      value={enemy.mp}
                      onChange={(value) => patchEnemy(index, { mp: value })}
                    />
                    <NumberField
                      label="攻击"
                      min={0}
                      max={1_000_000}
                      value={enemy.atk}
                      onChange={(value) => patchEnemy(index, { atk: value })}
                    />
                    <NumberField
                      label="速度"
                      min={0}
                      max={1_000_000}
                      value={enemy.spd}
                      onChange={(value) => patchEnemy(index, { spd: value })}
                    />
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  function renderMapForm() {
    return (
      <div className="editor-form">
        <div className="field-grid">
          <TextField
            label="地图ID"
            required
            value={mapDraft.id}
            onChange={(value) => setMapDraft((prev) => ({ ...prev, id: value }))}
            disabled={mode === 'edit'}
            hint="保存后不可修改"
          />
          <TextField
            label="地图名称"
            required
            maxLength={40}
            value={mapDraft.name}
            onChange={(value) => setMapDraft((prev) => ({ ...prev, name: value }))}
          />
          <TextField
            label="所属区域"
            required
            maxLength={40}
            value={mapDraft.region}
            onChange={(value) => setMapDraft((prev) => ({ ...prev, region: value }))}
          />
          <TextField
            label="推荐等级"
            maxLength={40}
            value={mapDraft.recommendedLevel}
            onChange={(value) => setMapDraft((prev) => ({ ...prev, recommendedLevel: value }))}
            hint="例如 Lv.1 ~ Lv.10"
          />
          <SelectField
            label="缩略图素材"
            value={mapDraft.thumb}
            options={mapAssets.map((asset) => ({
              value: asset.key,
              label: `${asset.key}（${asset.source === 'custom' ? '自定义' : asset.source === 'content' ? '待生成' : '内置'}）`,
            }))}
            placeholder="默认生成 map_地图ID.png"
            onChange={(value) => setMapDraft((prev) => ({ ...prev, thumb: value }))}
          />
          <SelectField
            label="战斗背景"
            value={mapDraft.battleBg}
            options={mapBgAssets.map((asset) => ({
              value: asset.key,
              label: `${asset.key}（${asset.source === 'custom' ? '自定义' : asset.source === 'content' ? '待生成' : '内置'}）`,
            }))}
            placeholder="默认使用 f_bg2"
            onChange={(value) => setMapDraft((prev) => ({ ...prev, battleBg: value }))}
          />
          <label className="field">
            <span className="field__label">安全区</span>
            <span className="switch">
              <input
                type="checkbox"
                checked={mapDraft.isSafe}
                onChange={(event) =>
                  setMapDraft((prev) => ({ ...prev, isSafe: event.target.checked }))
                }
              />
              <span className="switch__track" aria-hidden="true" />
              <span className="switch__text">{mapDraft.isSafe ? '是' : '否'}</span>
            </span>
          </label>
          <div className="field field--full">
            <TextAreaField
              label="地图描述"
              value={mapDraft.desc}
              onChange={(value) => setMapDraft((prev) => ({ ...prev, desc: value }))}
              maxLength={500}
              rows={3}
            />
          </div>
        </div>

        <div className="editor-section">
          <div className="editor-section__head">
            <span className="editor-section__title">相邻地图</span>
            <span className="muted small">
              勾选的相邻地图保存后会自动双向连通（对方地图也会补上进入本地图的出口）
            </span>
          </div>
          {mapOptions.length === 0 ? (
            <p className="muted small">暂无可选地图</p>
          ) : (
            <div className="check-grid">
              {mapOptions
                .filter((option) => option.id !== mapDraft.id)
                .map((option) => (
                  <label className="check-item" key={option.id}>
                    <input
                      type="checkbox"
                      checked={mapDraft.neighbors.includes(option.id)}
                      onChange={(event) => toggleNeighbor(option.id, event.target.checked)}
                    />
                    <span>
                      {option.name} <span className="muted small">（{option.id}）</span>
                    </span>
                  </label>
                ))}
            </div>
          )}
        </div>

        <div className="editor-section">
          <div className="editor-section__head">
            <span className="editor-section__title">地图野怪（挂载野怪组与等级）</span>
            <button
              type="button"
              className="btn btn--sm"
              disabled={mapDraft.encounters.length >= 30}
              onClick={() =>
                setMapDraft((prev) => ({
                  ...prev,
                  encounters: [...prev.encounters, { groupId: '', level: '1' }],
                }))
              }
            >
              添加野怪
            </button>
          </div>
          {mapDraft.encounters.length === 0 && <p className="muted small">暂无野怪</p>}
          {mapDraft.encounters.map((encounter, index) => (
            <div className="editor-row" key={index}>
              <div className="editor-row__head">
                <span className="editor-row__label">第 {index + 1} 组野怪</span>
                <button
                  type="button"
                  className="btn btn--sm btn--danger-ghost"
                  onClick={() =>
                    setMapDraft((prev) => ({
                      ...prev,
                      encounters: prev.encounters.filter((_, itemIndex) => itemIndex !== index),
                    }))
                  }
                >
                  移除
                </button>
              </div>
              <div className="field-grid">
                <SelectField
                  label="野怪组"
                  required
                  value={encounter.groupId}
                  options={groupOptions.map((option) => ({
                    value: option.id,
                    label: `${option.name}（${option.id}）`,
                  }))}
                  placeholder="请选择野怪组"
                  onChange={(value) => patchEncounter(index, { groupId: value })}
                />
                <NumberField
                  label="野怪等级"
                  required
                  min={1}
                  max={200}
                  value={encounter.level}
                  onChange={(value) => patchEncounter(index, { level: value })}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="editor-section">
          <div className="editor-section__head">
            <span className="editor-section__title">地图 NPC</span>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() =>
                setMapDraft((prev) => ({ ...prev, npcs: [...prev.npcs, emptyNpc()] }))
              }
            >
              添加 NPC
            </button>
          </div>
          {mapDraft.npcs.length === 0 && <p className="muted small">暂无 NPC</p>}
          {mapDraft.npcs.map((npc, index) => (
            <div className="editor-row" key={index}>
              <div className="editor-row__head">
                <span className="editor-row__label">第 {index + 1} 个 NPC</span>
                <button
                  type="button"
                  className="btn btn--sm btn--danger-ghost"
                  onClick={() =>
                    setMapDraft((prev) => ({
                      ...prev,
                      npcs: prev.npcs.filter((_, itemIndex) => itemIndex !== index),
                    }))
                  }
                >
                  移除
                </button>
              </div>
              <NpcFieldGrid
                draft={npc}
                groupOptions={groupOptions}
                npcAssets={npcAssets}
                onChange={(patch) => patchMapNpc(index, patch)}
              />
            </div>
          ))}
        </div>

        <div className="editor-section">
          <div className="editor-section__head">
            <span className="editor-section__title">地图设施</span>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() =>
                setMapDraft((prev) => ({
                  ...prev,
                  facilities: [...prev.facilities, emptyFacility()],
                }))
              }
            >
              添加设施
            </button>
          </div>
          {mapDraft.facilities.length === 0 && <p className="muted small">暂无设施</p>}
          {mapDraft.facilities.map((facility, index) => (
            <div className="editor-row" key={index}>
              <div className="editor-row__head">
                <span className="editor-row__label">第 {index + 1} 个设施</span>
                <button
                  type="button"
                  className="btn btn--sm btn--danger-ghost"
                  onClick={() =>
                    setMapDraft((prev) => ({
                      ...prev,
                      facilities: prev.facilities.filter((_, itemIndex) => itemIndex !== index),
                    }))
                  }
                >
                  移除
                </button>
              </div>
              <div className="field-grid">
                <TextField
                  label="设施ID"
                  required
                  value={facility.id}
                  onChange={(value) => patchFacility(index, { id: value })}
                />
                <TextField
                  label="设施名称"
                  required
                  maxLength={40}
                  value={facility.name}
                  onChange={(value) => patchFacility(index, { name: value })}
                />
                <SelectField
                  label="设施类型"
                  required
                  value={facility.kind}
                  options={FACILITY_KIND_OPTIONS}
                  onChange={(value) => patchFacility(index, { kind: value })}
                />
                <TextField
                  label="图标"
                  maxLength={100}
                  value={facility.icon}
                  onChange={(value) => patchFacility(index, { icon: value })}
                />
                <div className="field field--full">
                  <TextField
                    label="设施描述"
                    maxLength={200}
                    value={facility.desc}
                    onChange={(value) => patchFacility(index, { desc: value })}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  function renderNpcForm() {
    return (
      <div className="field-grid">
        <SelectField
          label="所在地图"
          required
          value={npcMapId}
          options={mapOptions.map((option) => ({ value: option.id, label: `${option.name}（${option.id}）` }))}
          placeholder="请选择地图"
          disabled={mode === 'edit'}
          onChange={setNpcMapId}
        />
        <NpcFieldGrid
          draft={npcDraft}
          groupOptions={groupOptions}
          npcAssets={npcAssets}
          idDisabled={mode === 'edit'}
          onChange={(patch) => setNpcDraft((prev) => ({ ...prev, ...patch }))}
        />
      </div>
    );
  }

  function renderQuestForm() {
    const targetOptions =
      questDraft.objectiveKind === 'kill'
        ? groupOptions.map((option) => ({
            value: option.id,
            label: `${option.name}（${option.id}）`,
          }))
        : mapOptions.map((option) => ({
            value: option.id,
            label: `${option.name}（${option.id}）`,
          }));
    return (
      <>
        <div className="field-grid">
          <TextField
            label="任务ID"
            required
            value={questDraft.questId}
            onChange={(value) => setQuestDraft((prev) => ({ ...prev, questId: value }))}
            disabled={mode === 'edit'}
            hint="字母、数字、下划线或中划线，保存后不可修改"
          />
          <NumberField
            label="章节"
            required
            min={1}
            max={999}
            value={questDraft.chapter}
            onChange={(value) => setQuestDraft((prev) => ({ ...prev, chapter: value }))}
            hint="任务链按章节从小到大推进"
          />
          <TextField
            label="任务标题"
            required
            maxLength={40}
            value={questDraft.title}
            onChange={(value) => setQuestDraft((prev) => ({ ...prev, title: value }))}
          />
          <NumberField
            label="推荐等级"
            min={0}
            max={200}
            value={questDraft.recLevel}
            onChange={(value) => setQuestDraft((prev) => ({ ...prev, recLevel: value }))}
          />
          <TextField
            label="发布 NPC"
            required
            maxLength={40}
            value={questDraft.npcName}
            onChange={(value) => setQuestDraft((prev) => ({ ...prev, npcName: value }))}
            hint="任务面板中显示的 NPC 名称"
          />
          <SelectField
            label="目标类型"
            required
            value={questDraft.objectiveKind}
            options={QUEST_OBJECTIVE_OPTIONS}
            onChange={(value) =>
              setQuestDraft((prev) => ({
                ...prev,
                objectiveKind: value as QuestObjectiveKind,
                targetId: '',
              }))
            }
          />
          <SelectField
            label={questDraft.objectiveKind === 'kill' ? '目标野怪组' : '目标地图'}
            required
            value={questDraft.targetId}
            options={targetOptions}
            placeholder="请选择目标"
            onChange={(value) => setQuestDraft((prev) => ({ ...prev, targetId: value }))}
          />
          <TextField
            label="目标名称"
            required
            maxLength={40}
            value={questDraft.targetName}
            onChange={(value) => setQuestDraft((prev) => ({ ...prev, targetName: value }))}
            hint="显示在任务目标中的名称"
          />
          <SelectField
            label="目标地图"
            required
            value={questDraft.targetMapId}
            options={mapOptions.map((option) => ({
              value: option.id,
              label: `${option.name}（${option.id}）`,
            }))}
            placeholder="请选择地图"
            onChange={(value) => setQuestDraft((prev) => ({ ...prev, targetMapId: value }))}
          />
          <NumberField
            label="需求数量"
            required
            min={1}
            max={999}
            value={questDraft.requiredCount}
            onChange={(value) => setQuestDraft((prev) => ({ ...prev, requiredCount: value }))}
            hint="击杀数量或前往次数"
          />
          <div className="field field--full">
            <TextAreaField
              label="任务对话"
              maxLength={1000}
              rows={3}
              value={questDraft.dialogue}
              onChange={(value) => setQuestDraft((prev) => ({ ...prev, dialogue: value }))}
            />
          </div>
        </div>

        <div className="editor-section">
          <div className="editor-section__head">
            <span className="editor-section__title">任务奖励</span>
            <span className="muted small">道具、装备、副将需选择内容库已有条目，留空表示不发放</span>
          </div>
          <div className="field-grid">
            <NumberField
              label="经验奖励"
              min={0}
              max={100000000}
              value={questDraft.exp}
              onChange={(value) => setQuestDraft((prev) => ({ ...prev, exp: value }))}
            />
            <NumberField
              label="银两奖励"
              min={0}
              max={100000000}
              value={questDraft.silver}
              onChange={(value) => setQuestDraft((prev) => ({ ...prev, silver: value }))}
            />
            <NumberField
              label="金砖奖励"
              min={0}
              max={1000000}
              value={questDraft.gold}
              onChange={(value) => setQuestDraft((prev) => ({ ...prev, gold: value }))}
              hint="留空表示不发放"
            />
            <SelectField
              label="奖励道具"
              value={questDraft.itemId}
              options={itemOptions.map((option) => ({
                value: option.id,
                label: `${option.name}（${option.id}）`,
              }))}
              placeholder="无道具奖励"
              onChange={(value) => setQuestDraft((prev) => ({ ...prev, itemId: value }))}
            />
            <NumberField
              label="道具数量"
              min={1}
              max={999}
              value={questDraft.itemQuantity}
              onChange={(value) => setQuestDraft((prev) => ({ ...prev, itemQuantity: value }))}
            />
            <SelectField
              label="奖励装备"
              value={questDraft.equipTemplateId}
              options={equipOptions.map((option) => ({
                value: option.id,
                label: `${option.name}（${option.id}）`,
              }))}
              placeholder="无装备奖励"
              onChange={(value) =>
                setQuestDraft((prev) => ({ ...prev, equipTemplateId: value }))
              }
            />
            <SelectField
              label="奖励副将"
              value={questDraft.generalTemplateId}
              options={generalOptions.map((option) => ({
                value: option.id,
                label: `${option.name}（${option.id}）`,
              }))}
              placeholder="无副将奖励"
              onChange={(value) =>
                setQuestDraft((prev) => ({ ...prev, generalTemplateId: value }))
              }
            />
          </div>
        </div>
      </>
    );
  }

  function patchEnemy(index: number, patch: Partial<EnemyDraft>) {
    setGroupDraft((prev) => ({
      ...prev,
      enemies: prev.enemies.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    }));
  }

  function patchMapNpc(index: number, patch: Partial<NpcDraft>) {
    setMapDraft((prev) => ({
      ...prev,
      npcs: prev.npcs.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    }));
  }

  function patchFacility(index: number, patch: Partial<FacilityDraft>) {
    setMapDraft((prev) => ({
      ...prev,
      facilities: prev.facilities.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    }));
  }

  function patchEncounter(index: number, patch: Partial<EncounterDraft>) {
    setMapDraft((prev) => ({
      ...prev,
      encounters: prev.encounters.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    }));
  }

  function toggleNeighbor(id: string, checked: boolean) {
    setMapDraft((prev) => ({
      ...prev,
      neighbors: checked
        ? Array.from(new Set([...prev.neighbors, id]))
        : prev.neighbors.filter((neighbor) => neighbor !== id),
    }));
  }

  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      wide
      footer={
        <>
          <div className="modal__foot-left">
            <button
              type="button"
              className="btn btn--sm"
              onClick={handleReset}
              disabled={loading || saving}
            >
              重置
            </button>
            {meta && (
              <span className="muted small">
                来源 {meta.source || '内置'} · 更新于 {formatDateTime(meta.updatedAt)}
                {meta.updatedBy ? ` · ${meta.updatedBy}` : ''}
              </span>
            )}
          </div>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleSave}
            disabled={saving || loading}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      {loading ? (
        <LoadingBlock label="正在加载内容详情…" />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={() => setTick((value) => value + 1)} />
      ) : (
        <div className="editor-form">
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          {type === 'items' && renderItemForm()}
          {type === 'enemy-groups' && renderGroupForm()}
          {type === 'maps' && renderMapForm()}
          {type === 'npcs' && renderNpcForm()}
          {type === 'quests' && renderQuestForm()}
          <p className="field__hint">
            保存后立即写入游戏服务端缓存；客户端会在下次进入游戏时同步最新内容。
          </p>
        </div>
      )}
    </Modal>
  );
}

function NpcFieldGrid({
  draft,
  groupOptions,
  npcAssets,
  idDisabled,
  onChange,
}: {
  draft: NpcDraft;
  groupOptions: Array<{ id: string; name: string }>;
  npcAssets: NpcAssetItem[];
  idDisabled?: boolean;
  onChange: (patch: Partial<NpcDraft>) => void;
}) {
  const avatarAsset = npcAssets.find((asset) => asset.key === draft.avatar);
  return (
    <div className="field-grid">
      <TextField
        label="NPC ID"
        required
        value={draft.id}
        disabled={idDisabled}
        onChange={(value) => onChange({ id: value })}
        hint={idDisabled ? '保存后不可修改' : '字母、数字、下划线或中划线'}
      />
      <TextField
        label="NPC 名称"
        required
        maxLength={40}
        value={draft.name}
        onChange={(value) => onChange({ name: value })}
      />
      <SelectField
        label="形象素材"
        value={draft.avatar}
        options={npcAssets.map((asset) => ({
          value: asset.key,
          label: `${asset.key}（${asset.source === 'custom' ? '自定义' : '内置'}）`,
        }))}
        placeholder="不显示形象"
        onChange={(value) => onChange({ avatar: value })}
      />
      {avatarAsset && (
        <div className="field">
          <span className="field__label">形象预览</span>
          <img
            src={avatarAsset.url}
            alt=""
            style={{ width: 48, height: 48, objectFit: 'contain', imageRendering: 'pixelated' }}
          />
        </div>
      )}
      <SelectField
        label="NPC 行为"
        required
        value={draft.action}
        options={NPC_ACTION_OPTIONS}
        onChange={(value) => onChange({ action: value as NpcAction })}
      />
      {draft.action === 'battle' ? (
        <SelectField
          label="关联野怪组"
          required
          value={draft.enemyGroupId}
          options={groupOptions.map((option) => ({
            value: option.id,
            label: `${option.name}（${option.id}）`,
          }))}
          placeholder="请选择野怪组"
          onChange={(value) => onChange({ enemyGroupId: value })}
        />
      ) : (
        <TextField
          label="对话内容"
          maxLength={500}
          value={draft.dialogue}
          onChange={(value) => onChange({ dialogue: value })}
          hint="点击 NPC 后显示的文本"
        />
      )}
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  required,
  disabled,
  maxLength,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  maxLength?: number;
  hint?: string;
}) {
  return (
    <label className="field">
      <span className="field__label">
        {label}
        {required && <span className="field__required"> *</span>}
      </span>
      <input
        className="input"
        value={value}
        maxLength={maxLength}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && <span className="field__hint">{hint}</span>}
    </label>
  );
}

function NumberField({
  label,
  value,
  onChange,
  required,
  min,
  max,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  min?: number;
  max?: number;
  hint?: string;
}) {
  return (
    <label className="field">
      <span className="field__label">
        {label}
        {required && <span className="field__required"> *</span>}
      </span>
      <input
        className="input"
        type="number"
        step={1}
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && <span className="field__hint">{hint}</span>}
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
  required,
  disabled,
  placeholder,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="field">
      <span className="field__label">
        {label}
        {required && <span className="field__required"> *</span>}
      </span>
      <select
        className="select"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
  maxLength,
  rows = 3,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  rows?: number;
}) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <textarea
        className="textarea"
        rows={rows}
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
