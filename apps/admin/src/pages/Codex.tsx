import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Pagination,
  Panel,
} from '../components/ui';
import type { CodexRow, CodexType } from '../types';

const TABS: Array<{ key: CodexType; label: string }> = [
  { key: 'items', label: '道具' },
  { key: 'equipment', label: '装备' },
  { key: 'generals', label: '副将' },
  { key: 'enemies', label: '野怪' },
  { key: 'maps', label: '地图' },
];

const PAGE_SIZE = 20;

export function CodexPage() {
  const [type, setType] = useState<CodexType>('items');
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<CodexRow[]>([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const res = await api.codex(type, { query, page, pageSize: PAGE_SIZE });
      setRows(res.items);
      setTotal(res.total);
      setState('ready');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '加载图鉴失败');
      setState('error');
    }
  }, [type, query, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const switchType = (next: CodexType) => {
    setType(next);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="图鉴"
        description="道具、装备、副将、野怪与地图的全量资料速查。"
      />

      <Panel>
        <div className="tabbar" role="tablist" aria-label="图鉴分类">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={type === tab.key}
              className={`tab${type === tab.key ? ' tab--active' : ''}`}
              onClick={() => switchType(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form
          className="filters"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setQuery(input.trim());
          }}
        >
          <label className="field">
            <span className="field__label">搜索</span>
            <input
              className="input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="输入 ID / 名称关键字"
            />
          </label>
          <button type="submit" className="btn btn--primary">
            搜索
          </button>
        </form>

        {state === 'loading' && <LoadingBlock label="加载图鉴…" />}
        {state === 'error' && <ErrorState message={error} onRetry={() => void load()} />}
        {state === 'ready' && rows.length === 0 && (
          <EmptyState title="没有匹配条目" hint="换个关键字试试" />
        )}
        {state === 'ready' && rows.length > 0 && (
          <>
            <div className="table-wrap">
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th>编号</th>
                    <th>名称</th>
                    <th>分类</th>
                    <th>详情</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="mono">{row.id}</td>
                      <td>{row.name}</td>
                      <td>{row.subtitle}</td>
                      <td className="muted">{row.extra}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              onChange={setPage}
            />
          </>
        )}
      </Panel>
    </>
  );
}
