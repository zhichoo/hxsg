import { useAuth } from '../auth';
import { api } from '../api';
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Panel,
} from '../components/ui';
import { formatDateTime, formatNumber } from '../format';
import { useApi } from '../useApi';

export function DashboardPage() {
  const { has } = useAuth();
  const { data, loading, error, reload } = useApi(() => api.dashboard(), []);

  if (loading && !data) {
    return (
      <>
        <PageHeader title="概览" description="服务器运行概况与近期动态" />
        <LoadingBlock label="正在加载运行数据…" />
      </>
    );
  }

  if (error && !data) {
    return (
      <>
        <PageHeader title="概览" description="服务器运行概况与近期动态" />
        <ErrorState message={error} onRetry={reload} />
      </>
    );
  }

  if (!data) return null;

  const { stats, maintenance, activities, recentAudits } = data;
  const onlineTotal = stats.online.reduce((sum, realm) => sum + realm.count, 0);

  return (
    <>
      <PageHeader
        title="概览"
        description="服务器运行概况与近期动态"
        actions={
          <button type="button" className="btn btn--sm" onClick={reload} disabled={loading}>
            {loading ? '刷新中…' : '刷新数据'}
          </button>
        }
      />

      {error && (
        <div className="banner banner--warn" role="alert">
          数据刷新失败：{error}
        </div>
      )}

      {maintenance.enabled && (
        <div className="banner banner--warn" role="status">
          <Badge tone="gold">维护中</Badge>
          <span>{maintenance.message || '服务器处于维护模式，玩家无法登录。'}</span>
        </div>
      )}

      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-card__label">注册账号</span>
          <strong className="stat-card__value">{formatNumber(stats.accounts)}</strong>
          <span className="stat-card__hint">今日新增 {formatNumber(stats.newAccountsToday)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__label">封禁账号</span>
          <strong className="stat-card__value">{formatNumber(stats.bannedAccounts)}</strong>
          <span className="stat-card__hint">当前处于封禁状态</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__label">角色总数</span>
          <strong className="stat-card__value">{formatNumber(stats.characters)}</strong>
          <span className="stat-card__hint">全部区服合计</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__label">在线人数</span>
          <strong className="stat-card__value">{formatNumber(onlineTotal)}</strong>
          <span className="stat-card__hint">跨 {formatNumber(stats.online.length)} 个区服</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__label">银两总量</span>
          <strong className="stat-card__value">{formatNumber(stats.totalSilver)}</strong>
          <span className="stat-card__hint">全服流通银两</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__label">元宝总量</span>
          <strong className="stat-card__value">{formatNumber(stats.totalGold)}</strong>
          <span className="stat-card__hint">全服流通元宝</span>
        </div>
      </div>

      <div className="grid grid--two">
        <Panel title="在线分布">
          {stats.online.length === 0 ? (
            <EmptyState title="暂无在线数据" />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">区服</th>
                    <th scope="col">区服标识</th>
                    <th scope="col" className="num">
                      在线人数
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {stats.online.map((realm) => (
                    <tr key={realm.realmId}>
                      <td>{realm.realmName}</td>
                      <td className="mono muted">{realm.realmId}</td>
                      <td className="num">{formatNumber(realm.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="活动状态">
          {activities.length === 0 ? (
            <EmptyState title="暂无活动配置" />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">活动</th>
                    <th scope="col">状态</th>
                    <th scope="col">起止时间</th>
                  </tr>
                </thead>
                <tbody>
                  {activities.map((activity) => (
                    <tr key={activity.key}>
                      <td>{activity.name}</td>
                      <td>
                        <Badge tone={activity.enabled ? 'green' : 'muted'}>
                          {activity.enabled ? '开启' : '关闭'}
                        </Badge>
                      </td>
                      <td className="small">
                        {formatDateTime(activity.startsAt)} ~ {formatDateTime(activity.endsAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <Panel
        title="最近审计"
        extra={
          has('audit.read') ? <span className="muted small">完整记录请前往「审计日志」</span> : null
        }
      >
        {recentAudits.length === 0 ? (
          <EmptyState title="暂无审计记录" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">时间</th>
                  <th scope="col">操作人</th>
                  <th scope="col">动作</th>
                  <th scope="col">目标</th>
                  <th scope="col">结果</th>
                </tr>
              </thead>
              <tbody>
                {recentAudits.map((audit) => (
                  <tr key={audit.id}>
                    <td className="nowrap">{formatDateTime(audit.createdAt)}</td>
                    <td>{audit.operatorName}</td>
                    <td className="mono">{audit.action}</td>
                    <td>
                      <span className="mono muted">{audit.targetType}</span>
                      {audit.targetId ? ` / ${audit.targetId}` : ''}
                    </td>
                    <td>
                      <Badge tone={audit.result === 'success' ? 'green' : 'red'}>
                        {audit.result === 'success' ? '成功' : audit.result}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
