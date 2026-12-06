import { useEffect, useId, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Panel,
  useConfirm,
  useToast,
} from '../components/ui';
import { formatDateTime, formatNumber, roleLabel, statusLabel } from '../format';
import type { AdminSession, GmAccount } from '../types';

const GM_ROLES = ['super_admin', 'admin', 'operator', 'support'];

function errorMessage(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

export function SecurityPage() {
  const { has } = useAuth();
  const { push } = useToast();
  const confirm = useConfirm();
  const grantAccountId = useId();
  const grantRoleId = useId();

  const canManageGm = has('gm.manage');
  const canReadSessions = has('sessions.read');
  const canRevokeSessions = has('sessions.revoke');

  const [gmAccounts, setGmAccounts] = useState<GmAccount[] | null>(null);
  const [gmLoading, setGmLoading] = useState(canManageGm);
  const [gmError, setGmError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<AdminSession[] | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(canReadSessions);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [roleDrafts, setRoleDrafts] = useState<Record<number, string>>({});
  const [newAccountId, setNewAccountId] = useState('');
  const [newRole, setNewRole] = useState('operator');

  useEffect(() => {
    let active = true;
    if (canManageGm) {
      setGmLoading(true);
      setGmError(null);
      api
        .gmAccounts()
        .then((result) => {
          if (!active) return;
          setGmAccounts(result.items);
          const drafts: Record<number, string> = {};
          for (const account of result.items) drafts[account.accountId] = account.role;
          setRoleDrafts(drafts);
        })
        .catch((caught) => {
          if (!active) return;
          if (caught instanceof ApiError && caught.status === 401) return;
          setGmError(errorMessage(caught, 'GM 账号加载失败'));
        })
        .finally(() => {
          if (active) setGmLoading(false);
        });
    }
    if (canReadSessions) {
      setSessionsLoading(true);
      setSessionsError(null);
      api
        .sessions()
        .then((result) => {
          if (active) setSessions(result.items);
        })
        .catch((caught) => {
          if (!active) return;
          if (caught instanceof ApiError && caught.status === 401) return;
          setSessionsError(errorMessage(caught, '在线会话加载失败'));
        })
        .finally(() => {
          if (active) setSessionsLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [version, canManageGm, canReadSessions]);

  function refresh() {
    setVersion((value) => value + 1);
  }

  async function saveRole(account: GmAccount) {
    if (busy) return;
    const role = roleDrafts[account.accountId];
    if (!role || role === account.role) return;
    const confirmed = await confirm({
      title: '确认变更 GM 角色？',
      message: `账号「${account.username}」的角色将从「${roleLabel(account.role)}」变更为「${roleLabel(role)}」。`,
      confirmText: '变更角色',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy(`role-${account.accountId}`);
    try {
      await api.updateGmRole(account.accountId, role);
      setGmAccounts((prev) =>
        prev
          ? prev.map((item) =>
              item.accountId === account.accountId ? { ...item, role } : item,
            )
          : prev,
      );
      push('GM 角色已更新', 'success');
    } catch (caught) {
      push(errorMessage(caught, '角色更新失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function grantGm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const accountId = Number(newAccountId);
    if (!Number.isFinite(accountId) || accountId <= 0) {
      push('请输入有效的账号 ID', 'error');
      return;
    }
    const confirmed = await confirm({
      title: '确认授予 GM 权限？',
      message: `账号 ID ${accountId} 将被授予「${roleLabel(newRole)}」权限。`,
      confirmText: '授予权限',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy('grant');
    try {
      await api.grantGm({ accountId, role: newRole });
      setNewAccountId('');
      push('已授予 GM 权限', 'success');
      refresh();
    } catch (caught) {
      push(errorMessage(caught, '授权失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function revokeGm(account: GmAccount) {
    if (busy) return;
    const confirmed = await confirm({
      title: '确认撤销 GM 权限？',
      message: `账号「${account.username}」将失去所有后台权限，其活跃会话也会被撤销。`,
      confirmText: '撤销权限',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy(`revoke-${account.accountId}`);
    try {
      await api.revokeGm(account.accountId);
      push('已撤销 GM 权限', 'success');
      refresh();
    } catch (caught) {
      push(errorMessage(caught, '撤销失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function revokeSession(session: AdminSession) {
    if (busy) return;
    const confirmed = await confirm({
      title: '确认撤销会话？',
      message: `账号「${session.username}」的该登录会话将立即失效。`,
      confirmText: '撤销会话',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy(`session-${session.id}`);
    try {
      await api.revokeSession(session.id);
      setSessions((prev) =>
        prev
          ? prev.map((item) =>
              item.id === session.id
                ? { ...item, revokedAt: item.revokedAt ?? new Date().toISOString() }
                : item,
            )
          : prev,
      );
      push('会话已撤销', 'success');
    } catch (caught) {
      push(errorMessage(caught, '会话撤销失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        title="安全与权限"
        description="管理 GM 账号角色，监控并撤销在线会话"
        actions={
          <button type="button" className="btn btn--sm" onClick={refresh}>
            刷新
          </button>
        }
      />

      <div className="stack stack--lg">
        {canManageGm && (
          <Panel
            title="GM 账号"
            extra={<span className="muted small">共 {formatNumber(gmAccounts?.length ?? 0)} 个</span>}
          >
            <form className="filters filters--wrap" onSubmit={grantGm} aria-label="授予 GM 权限">
              <div className="filters__field">
                <label className="filters__label" htmlFor={grantAccountId}>
                  账号 ID
                </label>
                <input
                  id={grantAccountId}
                  className="input"
                  inputMode="numeric"
                  placeholder="要授权的账号 ID"
                  value={newAccountId}
                  onChange={(event) => setNewAccountId(event.target.value)}
                />
              </div>
              <div className="filters__field">
                <label className="filters__label" htmlFor={grantRoleId}>
                  角色
                </label>
                <select
                  id={grantRoleId}
                  className="select"
                  value={newRole}
                  onChange={(event) => setNewRole(event.target.value)}
                >
                  {GM_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {roleLabel(role)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="filters__field filters__field--actions">
                <button type="submit" className="btn btn--primary" disabled={busy !== null}>
                  授予权限
                </button>
              </div>
            </form>

            {gmLoading && !gmAccounts ? (
              <LoadingBlock label="正在加载 GM 账号…" />
            ) : gmError && !gmAccounts ? (
              <ErrorState message={gmError} onRetry={refresh} />
            ) : gmAccounts && gmAccounts.length === 0 ? (
              <EmptyState title="暂无 GM 账号" />
            ) : (
              <>
                {gmError && (
                  <div className="banner banner--warn" role="alert">
                    {gmError}
                  </div>
                )}
                <div className="table-wrap">
                  <table className="table table--wide">
                    <thead>
                      <tr>
                        <th scope="col">账号</th>
                        <th scope="col">当前角色</th>
                        <th scope="col">角色等级</th>
                        <th scope="col">状态</th>
                        <th scope="col" className="num">
                          活跃会话
                        </th>
                        <th scope="col">创建时间</th>
                        <th scope="col">调整角色</th>
                        <th scope="col">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gmAccounts?.map((account) => {
                        const draft = roleDrafts[account.accountId] ?? account.role;
                        const dirty = draft !== account.role;
                        return (
                          <tr key={account.accountId}>
                            <td>
                              <div>{account.username}</div>
                              <span className="cell-sub mono">ID {account.accountId}</span>
                            </td>
                            <td>
                              <Badge tone="gold">{roleLabel(account.role)}</Badge>
                            </td>
                            <td className="num">{account.roleLevel}</td>
                            <td>{statusLabel(account.status)}</td>
                            <td className="num">{formatNumber(account.activeSessions)}</td>
                            <td className="nowrap">{formatDateTime(account.createdAt)}</td>
                            <td>
                              <div className="row-actions">
                                <label className="sr-only" htmlFor={`gm-role-${account.accountId}`}>
                                  选择 {account.username} 的角色
                                </label>
                                <select
                                  id={`gm-role-${account.accountId}`}
                                  className="select select--sm"
                                  value={draft}
                                  onChange={(event) =>
                                    setRoleDrafts((prev) => ({
                                      ...prev,
                                      [account.accountId]: event.target.value,
                                    }))
                                  }
                                  disabled={busy !== null}
                                >
                                  {GM_ROLES.map((role) => (
                                    <option key={role} value={role}>
                                      {roleLabel(role)}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  className="btn btn--sm btn--primary"
                                  onClick={() => saveRole(account)}
                                  disabled={busy !== null || !dirty}
                                >
                                  {busy === `role-${account.accountId}` ? '保存中…' : '保存'}
                                </button>
                              </div>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn--sm btn--danger-ghost"
                                onClick={() => revokeGm(account)}
                                disabled={busy !== null}
                              >
                                撤销 GM
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>
        )}

        {canReadSessions && (
          <Panel
            title="在线会话"
            extra={<span className="muted small">共 {formatNumber(sessions?.length ?? 0)} 条</span>}
          >
            {sessionsLoading && !sessions ? (
              <LoadingBlock label="正在加载在线会话…" />
            ) : sessionsError && !sessions ? (
              <ErrorState message={sessionsError} onRetry={refresh} />
            ) : sessions && sessions.length === 0 ? (
              <EmptyState title="暂无活跃会话" />
            ) : (
              <>
                {sessionsError && (
                  <div className="banner banner--warn" role="alert">
                    {sessionsError}
                  </div>
                )}
                <div className="table-wrap">
                  <table className="table table--wide">
                    <thead>
                      <tr>
                        <th scope="col">账号</th>
                        <th scope="col">角色</th>
                        <th scope="col">登录时间</th>
                        <th scope="col">最后活跃</th>
                        <th scope="col">过期时间</th>
                        <th scope="col">IP</th>
                        <th scope="col">客户端</th>
                        <th scope="col">状态</th>
                        <th scope="col">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sessions?.map((session) => {
                        const revoked = Boolean(session.revokedAt);
                        return (
                          <tr key={session.id}>
                            <td>
                              <div>{session.username}</div>
                              <span className="cell-sub mono">ID {session.accountId}</span>
                            </td>
                            <td>{roleLabel(session.role)}</td>
                            <td className="nowrap">{formatDateTime(session.createdAt)}</td>
                            <td className="nowrap">{formatDateTime(session.lastSeenAt)}</td>
                            <td className="nowrap">{formatDateTime(session.expiresAt)}</td>
                            <td className="mono small">{session.ip || '—'}</td>
                            <td className="ua-cell" title={session.userAgent ?? ''}>
                              {session.userAgent || '—'}
                            </td>
                            <td>
                              <div className="badge-row">
                                {session.current && <Badge tone="blue">当前</Badge>}
                                {revoked ? (
                                  <Badge tone="muted">已撤销</Badge>
                                ) : (
                                  <Badge tone="green">有效</Badge>
                                )}
                              </div>
                            </td>
                            <td>
                              {canRevokeSessions && !revoked ? (
                                <button
                                  type="button"
                                  className="btn btn--sm btn--danger-ghost"
                                  onClick={() => revokeSession(session)}
                                  disabled={busy !== null}
                                >
                                  {busy === `session-${session.id}` ? '撤销中…' : '撤销'}
                                </button>
                              ) : (
                                <span className="muted">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
