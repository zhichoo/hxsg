import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import {
  Badge,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Pagination,
  Panel,
  useConfirm,
  useToast,
} from '../components/ui';
import { formatDateTime, formatNumber } from '../format';
import type { AdminGuildItem, Paged } from '../types';

const PAGE_SIZE = 20;

export function GuildsPage() {
  const { has } = useAuth();
  const { push } = useToast();
  const confirm = useConfirm();
  const canManage = has('guild.manage');

  const [data, setData] = useState<Paged<AdminGuildItem> | null>(null);
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .guilds({ page, pageSize: PAGE_SIZE, query: query || undefined })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((caught) => {
        if (cancelled) return;
        setError(caught instanceof ApiError ? caught.message : '加载帮派列表失败');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, query, version]);

  const applyFilters = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(queryInput.trim());
  };

  const disband = async (guild: AdminGuildItem) => {
    const ok = await confirm({
      title: '解散帮派',
      message: `确定解散帮派「${guild.name}」？成员关系与入帮申请将一并清除，此操作不可恢复。`,
      confirmText: '解散',
      tone: 'danger',
    });
    if (!ok) return;
    setBusyId(guild.id);
    try {
      await api.disbandGuild(guild.id);
      push(`已解散帮派「${guild.name}」`, 'success');
      setVersion((value) => value + 1);
    } catch (caught) {
      push(caught instanceof ApiError ? caught.message : '解散帮派失败', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="帮派管理"
        description="查看各区服帮派规模、资金与帮主信息，可强制解散违规帮派。"
      />

      <form className="filters" onSubmit={applyFilters} role="search" aria-label="帮派筛选">
        <div className="filters__field filters__field--grow">
          <label className="sr-only" htmlFor="guild-query">
            搜索帮派
          </label>
          <input
            id="guild-query"
            className="input"
            placeholder="搜索帮派名 / 帮主名 / 帮派 ID"
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
          />
        </div>
        <button type="submit" className="btn btn--primary">
          查询
        </button>
      </form>

      <Panel>
        {loading && !data ? (
          <LoadingBlock label="正在加载帮派列表…" />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={() => setVersion((value) => value + 1)} />
        ) : (
          <>
            {error && (
              <div className="banner banner--warn" role="alert">
                {error}
              </div>
            )}
            <div className="table-wrap">
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>帮派名称</th>
                    <th>区服</th>
                    <th>帮主</th>
                    <th className="num">成员数</th>
                    <th className="num">帮派资金</th>
                    <th>公告</th>
                    <th>创建时间</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.items.map((guild) => (
                    <tr key={guild.id}>
                      <td className="mono">{guild.id}</td>
                      <td>{guild.name}</td>
                      <td className="mono">{guild.realmId}</td>
                      <td>{guild.leaderName}</td>
                      <td className="num">{formatNumber(guild.memberCount)}</td>
                      <td className="num">{formatNumber(guild.funds)}</td>
                      <td className="note-cell">{guild.notice || <span className="muted">—</span>}</td>
                      <td className="nowrap">{formatDateTime(guild.createdAt)}</td>
                      <td>
                        {canManage ? (
                          <button
                            type="button"
                            className="btn btn--sm btn--danger"
                            disabled={busyId === guild.id}
                            onClick={() => void disband(guild)}
                          >
                            {busyId === guild.id ? '解散中…' : '解散'}
                          </button>
                        ) : (
                          <Badge tone="muted">只读</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                  {data && data.items.length === 0 && (
                    <tr>
                      <td colSpan={9} className="muted">
                        没有匹配的帮派
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {data && (
              <Pagination
                page={data.page}
                pageSize={data.pageSize || PAGE_SIZE}
                total={data.total}
                onChange={setPage}
                disabled={loading}
              />
            )}
          </>
        )}
      </Panel>
    </>
  );
}
