import { useEffect, useId, useState, type FormEvent } from 'react';
import { api, ApiError, downloadCsv } from '../api';
import { useAuth } from '../auth';
import {
  Badge,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  LoadingBlock,
  PageHeader,
  Pagination,
  useConfirm,
  useToast,
} from '../components/ui';
import { formatDateTime, formatNumber, roleLabel, statusLabel } from '../format';
import type { AccountDetailResponse, AccountListItem, Paged } from '../types';

const PAGE_SIZE = 20;

const DURATION_OPTIONS = [
  { value: '', label: '永久封禁' },
  { value: '1', label: '1 小时' },
  { value: '24', label: '24 小时' },
  { value: '72', label: '72 小时' },
  { value: '168', label: '7 天' },
];

function errorMessage(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

function fileStamp(): string {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

export function AccountsPage() {
  const { has } = useAuth();
  const { push } = useToast();
  const confirm = useConfirm();

  const [queryInput, setQueryInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [filters, setFilters] = useState({ query: '', status: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<AccountListItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .accounts({
        query: filters.query,
        status: filters.status,
        page,
        pageSize: PAGE_SIZE,
      })
      .then((result) => {
        if (active) setData(result);
      })
      .catch((caught) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) return;
        setError(errorMessage(caught, '账号列表加载失败'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, page, version]);

  function applyFilters(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setPage(1);
    setFilters({ query: queryInput.trim(), status: statusInput });
  }

  async function handleExport() {
    setExporting(true);
    try {
      await downloadCsv(
        '/accounts/export',
        { query: filters.query, status: filters.status },
        `accounts-${fileStamp()}.csv`,
      );
      push('账号数据已导出', 'success');
    } catch (caught) {
      push(errorMessage(caught, '导出失败'), 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="玩家账号"
        description="检索账号、查看角色、封禁与资料维护"
        actions={
          has('accounts.export') ? (
            <button
              type="button"
              className="btn btn--sm"
              onClick={handleExport}
              disabled={exporting || loading}
            >
              {exporting ? '导出中…' : '导出 CSV'}
            </button>
          ) : null
        }
      />

      <form className="filters" onSubmit={applyFilters} role="search" aria-label="账号筛选">
        <div className="filters__field filters__field--grow">
          <label className="sr-only" htmlFor="account-query">
            搜索账号
          </label>
          <input
            id="account-query"
            className="input"
            placeholder="搜索账号名"
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
          />
        </div>
        <div className="filters__field">
          <label className="sr-only" htmlFor="account-status">
            账号状态
          </label>
          <select
            id="account-status"
            className="select"
            value={statusInput}
            onChange={(event) => setStatusInput(event.target.value)}
          >
            <option value="">全部状态</option>
            <option value="active">正常</option>
            <option value="banned">封禁</option>
          </select>
        </div>
        <button type="submit" className="btn btn--primary">
          查询
        </button>
      </form>

      {loading && !data ? (
        <LoadingBlock label="正在加载账号列表…" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={() => setVersion((value) => value + 1)} />
      ) : (
        <div className="card card--flush">
          {error && (
            <div className="banner banner--warn" role="alert">
              {error}
            </div>
          )}
          {data && data.items.length === 0 ? (
            <EmptyState
              title="没有匹配的账号"
              hint="尝试调整搜索关键词或状态筛选"
            />
          ) : (
            <div className="table-wrap">
              <table className="table table--accounts">
                <thead>
                  <tr>
                    <th scope="col">ID</th>
                    <th scope="col">账号</th>
                    <th scope="col">状态</th>
                    <th scope="col">身份</th>
                    <th scope="col" className="num">
                      角色数
                    </th>
                    <th scope="col">注册时间</th>
                    <th scope="col">管理员备注</th>
                    <th scope="col">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.items.map((account) => (
                    <tr key={account.id}>
                      <td className="mono">{account.id}</td>
                      <td>
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => setDetailId(account.id)}
                          aria-label={`查看账号 ${account.username}`}
                        >
                          {account.username}
                        </button>
                      </td>
                      <td>
                        <Badge tone={account.status === 'banned' ? 'red' : 'green'}>
                          {statusLabel(account.status)}
                        </Badge>
                        {account.bannedUntil && (
                          <span className="cell-sub">至 {formatDateTime(account.bannedUntil)}</span>
                        )}
                      </td>
                      <td>
                        {account.isGm ? (
                          <Badge tone="gold">{roleLabel(account.gmRole || 'GM')}</Badge>
                        ) : (
                          <span className="muted">玩家</span>
                        )}
                      </td>
                      <td className="num">{formatNumber(account.characterCount)}</td>
                      <td className="nowrap">{formatDateTime(account.createdAt)}</td>
                      <td className="note-cell">{account.adminNote || <span className="muted">—</span>}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn--sm"
                          onClick={() => setDetailId(account.id)}
                          aria-label={`查看账号 ${account.username} 详情`}
                        >
                          详情
                        </button>
                      </td>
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

      <AccountDetailDrawer
        accountId={detailId}
        onClose={() => setDetailId(null)}
        onChanged={() => setVersion((value) => value + 1)}
      />
    </>
  );
}

function AccountDetailDrawer({
  accountId,
  onClose,
  onChanged,
}: {
  accountId: number | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { has } = useAuth();
  const { push } = useToast();
  const confirm = useConfirm();
  const noteId = useId();
  const passwordId = useId();
  const reasonId = useId();
  const durationId = useId();

  const [detail, setDetail] = useState<AccountDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const [note, setNote] = useState('');
  const [password, setPassword] = useState('');
  const [banReason, setBanReason] = useState('');
  const [duration, setDuration] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (accountId === null) return;
    let active = true;
    setLoading(true);
    setError(null);
    setDetail(null);
    setPassword('');
    setBanReason('');
    setDuration('');
    api
      .account(accountId)
      .then((result) => {
        if (!active) return;
        setDetail(result);
        setNote(result.account.adminNote ?? '');
      })
      .catch((caught) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) return;
        setError(errorMessage(caught, '账号详情加载失败'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accountId, tick]);

  function refresh() {
    setTick((value) => value + 1);
    onChanged();
  }

  async function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (accountId === null || busy) return;
    setBusy('note');
    try {
      await api.updateAccount(accountId, { adminNote: note });
      push('管理员备注已保存', 'success');
      refresh();
    } catch (caught) {
      push(errorMessage(caught, '保存备注失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (accountId === null || busy) return;
    if (password.length < 6) {
      push('新密码至少 6 位', 'error');
      return;
    }
    const confirmed = await confirm({
      title: '确认重置密码？',
      message: '重置后该玩家需要使用新密码重新登录，请确认已通过安全渠道告知玩家。',
      confirmText: '重置密码',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy('password');
    try {
      await api.updateAccount(accountId, { password });
      setPassword('');
      push('密码已重置', 'success');
      refresh();
    } catch (caught) {
      push(errorMessage(caught, '重置密码失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function banAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (accountId === null || busy || !detail) return;
    if (!banReason.trim()) {
      push('请填写封禁原因', 'error');
      return;
    }
    const durationHours = duration ? Number(duration) : undefined;
    const durationText = duration
      ? DURATION_OPTIONS.find((option) => option.value === duration)?.label
      : '永久';
    const confirmed = await confirm({
      title: '确认封禁账号？',
      message: `账号「${detail.account.username}」将被封禁（${durationText}）。原因：${banReason.trim()}`,
      confirmText: '确认封禁',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy('ban');
    try {
      await api.banAccount(accountId, {
        reason: banReason.trim(),
        ...(durationHours ? { durationHours } : {}),
      });
      setBanReason('');
      setDuration('');
      push('账号已封禁', 'success');
      refresh();
    } catch (caught) {
      push(errorMessage(caught, '封禁失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function unbanAccount() {
    if (accountId === null || busy || !detail) return;
    const confirmed = await confirm({
      title: '确认解除封禁？',
      message: `账号「${detail.account.username}」将恢复正常登录。`,
      confirmText: '解除封禁',
    });
    if (!confirmed) return;
    setBusy('unban');
    try {
      await api.unbanAccount(accountId);
      push('已解除封禁', 'success');
      refresh();
    } catch (caught) {
      push(errorMessage(caught, '解除封禁失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  const account = detail?.account;

  return (
    <Drawer
      open={accountId !== null}
      title={account ? `账号 · ${account.username}` : '账号详情'}
      onClose={onClose}
    >
      {loading && !detail ? (
        <LoadingBlock label="正在加载账号详情…" />
      ) : error && !detail ? (
        <ErrorState message={error} onRetry={() => setTick((value) => value + 1)} />
      ) : detail && account ? (
        <div className="drawer__sections">
          <section className="detail-block">
            <h3>基本信息</h3>
            <dl className="detail-list">
              <dt>账号 ID</dt>
              <dd className="mono">{account.id}</dd>
              <dt>账号名</dt>
              <dd>{account.username}</dd>
              <dt>状态</dt>
              <dd>
                <Badge tone={account.status === 'banned' ? 'red' : 'green'}>
                  {statusLabel(account.status)}
                </Badge>
              </dd>
              <dt>身份</dt>
              <dd>
                {account.isGm ? (
                  <Badge tone="gold">{roleLabel(account.gmRole || detail.gmRole || 'GM')}</Badge>
                ) : (
                  '普通玩家'
                )}
              </dd>
              <dt>注册时间</dt>
              <dd>{formatDateTime(account.createdAt)}</dd>
              {account.status === 'banned' && (
                <>
                  <dt>封禁原因</dt>
                  <dd>{account.banReason || '—'}</dd>
                  <dt>封禁截止</dt>
                  <dd>{account.bannedUntil ? formatDateTime(account.bannedUntil) : '永久'}</dd>
                </>
              )}
            </dl>
            {account.status === 'banned' && has('accounts.ban') && (
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={unbanAccount}
                disabled={busy !== null}
              >
                {busy === 'unban' ? '处理中…' : '解除封禁'}
              </button>
            )}
          </section>

          <section className="detail-block">
            <h3>角色（{formatNumber(detail.characters.length)}）</h3>
            {detail.characters.length === 0 ? (
              <EmptyState title="该账号暂无角色" />
            ) : (
              <div className="table-wrap">
                <table className="table table--compact">
                  <thead>
                    <tr>
                      <th scope="col">角色</th>
                      <th scope="col">区服</th>
                      <th scope="col" className="num">
                        等级
                      </th>
                      <th scope="col" className="num">
                        银两
                      </th>
                      <th scope="col" className="num">
                        元宝
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.characters.map((character) => (
                      <tr key={character.id}>
                        <td>{character.name}</td>
                        <td className="mono muted">{character.realmId}</td>
                        <td className="num">{character.level}</td>
                        <td className="num">{formatNumber(character.silver)}</td>
                        <td className="num">{formatNumber(character.gold)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {has('accounts.write') && (
            <section className="detail-block">
              <h3>资料维护</h3>
              <form onSubmit={saveNote} className="stack">
                <Field label="管理员备注" htmlFor={noteId} hint="仅后台可见，不会展示给玩家。">
                  <textarea
                    id={noteId}
                    className="textarea"
                    rows={3}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="记录处理情况、工单编号等"
                  />
                </Field>
                <div>
                  <button
                    type="submit"
                    className="btn btn--sm btn--primary"
                    disabled={busy !== null}
                  >
                    {busy === 'note' ? '保存中…' : '保存备注'}
                  </button>
                </div>
              </form>

              <form onSubmit={resetPassword} className="stack">
                <Field label="重置密码" htmlFor={passwordId} hint="至少 6 位；重置后需通知玩家。">
                  <input
                    id={passwordId}
                    className="input"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="输入新密码"
                  />
                </Field>
                <div>
                  <button
                    type="submit"
                    className="btn btn--sm"
                    disabled={busy !== null || password.length < 6}
                  >
                    {busy === 'password' ? '重置中…' : '重置密码'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {has('accounts.ban') && account.status !== 'banned' && (
            <section className="detail-block">
              <h3>封禁账号</h3>
              <form onSubmit={banAccount} className="stack">
                <Field label="封禁原因" htmlFor={reasonId} required>
                  <textarea
                    id={reasonId}
                    className="textarea"
                    rows={2}
                    value={banReason}
                    onChange={(event) => setBanReason(event.target.value)}
                    placeholder="填写违规行为或处理依据"
                  />
                </Field>
                <Field label="封禁时长" htmlFor={durationId}>
                  <select
                    id={durationId}
                    className="select"
                    value={duration}
                    onChange={(event) => setDuration(event.target.value)}
                  >
                    {DURATION_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <div>
                  <button
                    type="submit"
                    className="btn btn--sm btn--danger"
                    disabled={busy !== null || !banReason.trim()}
                  >
                    {busy === 'ban' ? '封禁中…' : '确认封禁'}
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>
      ) : null}
    </Drawer>
  );
}
