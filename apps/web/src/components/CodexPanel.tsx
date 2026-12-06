import { useMemo, useState } from 'react';
import {
  ENEMY_GROUPS,
  EQUIPMENT_SLOT_LABELS,
  EQUIPMENT_TEMPLATES,
  GENERAL_TEMPLATES,
  ITEMS,
} from '@hxsg/shared';

type CodexTab = 'items' | 'equipment' | 'generals' | 'enemies';

const TABS: Array<{ key: CodexTab; label: string }> = [
  { key: 'items', label: '道具' },
  { key: 'equipment', label: '装备' },
  { key: 'generals', label: '副将' },
  { key: 'enemies', label: '野怪' },
];

interface CodexEntry {
  id: string;
  name: string;
  subtitle: string;
  detail: string;
}

const QUALITY_LABEL: Record<string, string> = {
  common: '普通',
  fine: '精良',
  rare: '稀有',
  legend: '传说',
};

const ITEM_TYPE_LABEL: Record<string, string> = {
  consumable: '消耗品',
  material: '材料',
  treasure: '宝物',
};

export function CodexPanel() {
  const [tab, setTab] = useState<CodexTab>('items');
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');

  const entries = useMemo<CodexEntry[]>(() => {
    let rows: CodexEntry[] = [];
    if (tab === 'items') {
      rows = Object.values(ITEMS).map((item) => ({
        id: item.itemId,
        name: item.name,
        subtitle: ITEM_TYPE_LABEL[item.type] ?? item.type,
        detail: `${item.desc}（银两 ${item.priceSilver}${item.priceGold ? ` / 金砖 ${item.priceGold}` : ''}）`,
      }));
    } else if (tab === 'equipment') {
      rows = Object.values(EQUIPMENT_TEMPLATES).map((item) => ({
        id: item.templateId,
        name: item.name,
        subtitle: `${EQUIPMENT_SLOT_LABELS[item.slot] ?? item.slot} · ${QUALITY_LABEL[item.quality] ?? item.quality}`,
        detail: `需求 ${item.levelReq} 级 · 攻 ${item.atkBonus ?? 0} 防 ${item.defBonus ?? 0} 血 ${item.hpBonus ?? 0} 速 ${item.spdBonus ?? 0}`,
      }));
    } else if (tab === 'generals') {
      rows = Object.values(GENERAL_TEMPLATES).map((item) => ({
        id: item.templateId,
        name: item.name,
        subtitle: `成长 ${item.growthMin} ~ ${item.growthMax}`,
        detail: `血 ${item.baseHp} 精 ${item.baseMp} 攻 ${item.baseAtk} 速 ${item.baseSpd}`,
      }));
    } else {
      rows = Object.values(ENEMY_GROUPS).map((group) => ({
        id: group.id,
        name: group.name,
        subtitle: `地图 ${group.mapId} · 最低 ${group.minLevel} 级`,
        detail: `${group.enemies.length} 只 · 经验 ${group.expReward} · 银两 ${group.silverReward}`,
      }));
    }
    const keyword = query.trim().toLowerCase();
    if (!keyword) return rows;
    return rows.filter(
      (row) =>
        row.id.toLowerCase().includes(keyword) ||
        row.name.toLowerCase().includes(keyword) ||
        row.subtitle.toLowerCase().includes(keyword),
    );
  }, [tab, query]);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1 flex-wrap">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={
              tab === item.key
                ? 'hx-btn-gold px-2 py-0.5 text-[11px]'
                : 'hx-btn-red px-2 py-0.5 text-[11px]'
            }
          >
            {item.label}
          </button>
        ))}
        <form
          className="flex-1 min-w-[120px] flex items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(input);
          }}
        >
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="搜索名称或编号"
            className="w-full px-2 py-1 text-[12px] bg-[#1b0c0c] border border-[#8e6299] text-[#f7ebfa]"
          />
          <button type="submit" className="hx-btn-gold px-2 py-1 text-[11px]">
            搜索
          </button>
        </form>
      </div>

      <div className="text-[11px] text-[#e6c9ef]">共 {entries.length} 条记录</div>

      <div className="space-y-1 hx-scroll max-h-[380px] overflow-y-auto pr-0.5">
        {entries.map((entry) => (
          <div
            key={entry.id}
            className="p-2 bg-[#27082e]/90 border border-[#8e6299] text-[12px] leading-snug"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#ffe678]">{entry.name}</span>
              <span className="text-[10.5px] text-[#c9a6d6] shrink-0">{entry.subtitle}</span>
            </div>
            <div className="text-[11px] text-[#e6d5ee] mt-0.5">{entry.detail}</div>
            <div className="text-[10px] text-[#8f7799] mono mt-0.5">{entry.id}</div>
          </div>
        ))}
        {entries.length === 0 && (
          <div className="text-xs text-[#e0c4a0] py-4 text-center">没有匹配的记录</div>
        )}
      </div>
    </div>
  );
}
