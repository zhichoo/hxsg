import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import {
  Badge,
  ErrorState,
  LoadingBlock,
  Modal,
  PageHeader,
  Panel,
  useToast,
} from '../components/ui';
import type { ShopItem } from '../types';

const TYPE_LABELS: Record<string, string> = {
  consumable: '消耗品',
  material: '材料',
  treasure: '宝物',
};

export function ShopPage() {
  const { has } = useAuth();
  const { push } = useToast();
  const canWrite = has('content.write');

  const [items, setItems] = useState<ShopItem[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [editing, setEditing] = useState<ShopItem | null>(null);
  const [silver, setSilver] = useState('');
  const [gold, setGold] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const res = await api.shopItems();
      setItems(res.items);
      setState('ready');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '加载商城数据失败');
      setState('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const text = keyword.trim().toLowerCase();
    if (!text) return items;
    return items.filter(
      (item) =>
        item.itemId.toLowerCase().includes(text) ||
        item.name.toLowerCase().includes(text) ||
        (TYPE_LABELS[item.type] ?? item.type).includes(text),
    );
  }, [items, keyword]);

  const toggle = async (item: ShopItem) => {
    if (!canWrite || busyId) return;
    setBusyId(item.itemId);
    try {
      await api.updateShopItem(item.itemId, { shopAvailable: !item.shopAvailable });
      push(`已${item.shopAvailable ? '下架' : '上架'}「${item.name}」`, 'success');
      await load();
    } catch (caught) {
      push(caught instanceof ApiError ? caught.message : '操作失败', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openEdit = (item: ShopItem) => {
    setEditing(item);
    setSilver(String(item.priceSilver));
    setGold(item.priceGold === null ? '' : String(item.priceGold));
  };

  const savePrice = async () => {
    if (!editing) return;
    const silverValue = Number(silver);
    const goldValue = gold.trim() === '' ? null : Number(gold);
    if (!Number.isInteger(silverValue) || silverValue < 0) {
      push('银两价格必须是非负整数', 'error');
      return;
    }
    if (goldValue !== null && (!Number.isInteger(goldValue) || goldValue < 0)) {
      push('金砖价格必须是非负整数', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.updateShopItem(editing.itemId, {
        priceSilver: silverValue,
        priceGold: goldValue,
      });
      push(`「${editing.name}」价格已更新`, 'success');
      setEditing(null);
      await load();
    } catch (caught) {
      push(caught instanceof ApiError ? caught.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="商城"
        description="管理商城中道具的上架状态与售价，改动会即时同步到游戏内商城。"
      />

      <Panel>
        <div className="filters" role="search">
          <label className="field">
            <span className="field__label">搜索商品</span>
            <input
              className="input"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="道具 ID / 名称 / 类型"
            />
          </label>
          <span className="muted small">
            共 {filtered.length} 件商品，其中 {filtered.filter((item) => item.shopAvailable).length} 件在售
          </span>
        </div>

        {state === 'loading' && <LoadingBlock label="加载商城商品…" />}
        {state === 'error' && <ErrorState message={error} onRetry={() => void load()} />}
        {state === 'ready' && (
          <div className="table-wrap">
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>道具 ID</th>
                  <th>名称</th>
                  <th>类型</th>
                  <th className="num">银两价格</th>
                  <th className="num">金砖价格</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.itemId}>
                    <td className="mono">{item.itemId}</td>
                    <td>{item.name}</td>
                    <td>{TYPE_LABELS[item.type] ?? item.type}</td>
                    <td className="num">{item.priceSilver}</td>
                    <td className="num">{item.priceGold ?? '—'}</td>
                    <td>
                      <Badge tone={item.shopAvailable ? 'green' : 'muted'}>
                        {item.shopAvailable ? '在售' : '已下架'}
                      </Badge>
                    </td>
                    <td>
                      {canWrite ? (
                        <div className="inline-form">
                          <button
                            type="button"
                            className="btn btn--sm"
                            disabled={busyId === item.itemId}
                            onClick={() => void toggle(item)}
                          >
                            {item.shopAvailable ? '下架' : '上架'}
                          </button>
                          <button
                            type="button"
                            className="btn btn--sm"
                            onClick={() => openEdit(item)}
                          >
                            改价
                          </button>
                        </div>
                      ) : (
                        <span className="muted small">只读</span>
                      )}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="muted">
                      没有匹配的商品
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Modal
        open={editing !== null}
        title={`调整价格 · ${editing?.name ?? ''}`}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setEditing(null)}>
              取消
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={saving}
              onClick={() => void savePrice()}
            >
              {saving ? '保存中…' : '保存'}
            </button>
          </>
        }
      >
        <div className="field-grid">
          <label className="field">
            <span className="field__label">银两价格</span>
            <input
              className="input"
              type="number"
              min={0}
              value={silver}
              onChange={(event) => setSilver(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field__label">金砖价格（留空表示不可用金砖购买）</span>
            <input
              className="input"
              type="number"
              min={0}
              value={gold}
              onChange={(event) => setGold(event.target.value)}
            />
          </label>
        </div>
      </Modal>
    </>
  );
}
