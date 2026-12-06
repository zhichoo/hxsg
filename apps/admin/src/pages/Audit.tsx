import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, downloadCsv } from '../api';
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  useToast,
} from '../components/ui';
import {
  formatDateTime,
  fromDateTimeLocal,
  parseJsonValue,
  prettyJson,
  roleLabel,
  statusLabel,
} from '../format';
import type { AuditItem, Paged } from '../types';

const PAGE_SIZE = 20;

interface AuditFilters {
  operatorId: string;
  action: string;
  targetType: string;
  targetId: string;
  result: string;
  from: string;
  to: string;
}

const EMPTY_FILTERS: AuditFilters = {
  operatorId: '',
  action: '',
  targetType: '',
  targetId: '',
  result: '',
  from: '',
  to: '',
};

function errorMessage(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

function fileStamp(): string {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

function toQuery(filters: AuditFilters) {
  return {
    operatorId: filters.operatorId,
    action: filters.action,
    targetType: filters.targetType,
    targetId: filters.targetId,
    result: filters.result,
    from: fromDateTimeLocal(filters.from),
    to: fromDateTimeLocal(filters.to),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function buildDiff(beforeValue: unknown, afterValue: unknown): Array<{
  key: string;
  before: string;
  after: string;
}> {
  const before = parseJsonValue(beforeValue);
  const after = parseJsonValue(afterValue);
  if (!isRecord(before) || !isRecord(after)) {
    if (JSON.stringify(before) === JSON.stringify(after)) return [];
    return [
      {
        key: '（根节点）',
        before: prettyJson(before) || '—',
        after: prettyJson(after) || '—',
      },
    ];
  }
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const rows: Array<{ key: string; before: string; after: string }> = [];
  for (const key of Array.from(keys).sort()) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    rows.push({
      key,
      before: prettyJson(before[key]) || '—',
      after: prettyJson(after[key]) || '—',
    });
  }
  return rows;
}

export function AuditPage() {
  const { push } = useToast();
  const [inputs, setInputs] = useState<AuditFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<AuditFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<Paged<AuditItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<AuditItem | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .audits({ ...toQuery(applied), page, pageSize: PAGE_SIZE })
      .then((result) => {
        if (active) setData(result);
      })
      .catch((caught) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) return;
        setError(errorMessage(caught, '审计日志加载失败'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applied, page, version]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setApplied({ ...inputs });
  }

  function clearFilters() {
    setInputs(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(1);
  }

  async function handleExport() {
    setExporting(true);
    try {
      await downloadCsv(
        '/audit/export',
        toQuery(applied),
        `audit-${fileStamp()}.csv`,
      );
      push('审计日志已导出', 'success');
    } catch (caught) {
      push(errorMessage(caught, '导出失败'), 'error');
    } finally {
      setExporting(false);
    }
  }

  function updateInput(key: keyof AuditFilters, value: string) {
    setInputs((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <>
      <PageHeader
        title="审计日志"
        description="追踪后台操作记录，比对数据变更"
        actions={
          <button
            type="button"
            className="btn btn--sm"
            onClick={handleExport}
            disabled={exporting || loading}
          >
            {exporting ? '导出中…' : '导出 CSV'}
          </button>
        }
      />

      <form className="filters filters--wrap" onSubmit={applyFilters} aria-label="审计筛选">
        <div className="filters__field">
          <label className="sr-only" htmlFor="audit-operator">
            操作人 ID
          </label>
          <input
            id="audit-operator"
            className="input"
            placeholder="操作人 ID"
            inputMode="numeric"
            value={inputs.operatorId}
            onChange={(event) => updateInput('operatorId', event.target.value)}
          />
        </div>
        <div className="filters__field">
          <label className="sr-only" htmlFor="audit-action">
            动作
          </label>
          <input
            id="audit-action"
            className="input"
            placeholder="动作，如 account.ban"
            value={inputs.action}
            onChange={(event) => updateInput('action', event.target.value)}
          />
        </div>
        <div className="filters__field">
          <label className="sr-only" htmlFor="audit-target-type">
            目标类型
          </label>
          <input
            id="audit-target-type"
            className="input"
            placeholder="目标类型"
            value={inputs.targetType}
            onChange={(event) => updateInput('targetType', event.target.value)}
          />
        </div>
        <div className="filters__field">
          <label className="sr-only" htmlFor="audit-target-id">
            目标 ID
          </label>
          <input
            id="audit-target-id"
            className="input"
            placeholder="目标 ID"
            value={inputs.targetId}
            onChange={(event) => updateInput('targetId', event.target.value)}
          />
        </div>
        <div className="filters__field">
          <label className="sr-only" htmlFor="audit-result">
            结果
          </label>
          <select
            id="audit-result"
            className="select"
            value={inputs.result}
            onChange={(event) => updateInput('result', event.target.value)}
          >
            <option value="">全部结果</option>
            <option value="success">成功</option>
            <option value="failure">失败</option>
          </select>
        </div>
        <div className="filters__field">
          <label className="filters__label" htmlFor="audit-from">
            开始时间
          </label>
          <input
            id="audit-from"
            className="input"
            type="datetime-local"
            value={inputs.from}
            onChange={(event) => updateInput('from', event.target.value)}
          />
        </div>
        <div className="filters__field">
          <label className="filters__label" htmlFor="audit-to">
            结束时间
          </label>
          <input
            id="audit-to"
            className="input"
            type="datetime-local"
            value={inputs.to}
            onChange={(event) => updateInput('to', event.target.value)}
          />
        </div>
        <div className="filters__field filters__field--actions">
          <button type="submit" className="btn btn--primary">
            查询
          </button>
          <button type="button" className="btn" onClick={clearFilters}>
            清空
          </button>
        </div>
      </form>

      {loading && !data ? (
        <LoadingBlock label="正在加载审计日志…" />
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
            <EmptyState title="没有匹配的审计记录" hint="尝试放宽筛选条件" />
          ) : (
            <div className="table-wrap">
              <table className="table table--audit">
                <thead>
                  <tr>
                    <th scope="col">时间</th>
                    <th scope="col">操作人</th>
                    <th scope="col">动作</th>
                    <th scope="col">目标</th>
                    <th scope="col">结果</th>
                    <th scope="col">IP</th>
                    <th scope="col">详情</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.items.map((entry) => (
                    <tr key={entry.id}>
                      <td className="nowrap">{formatDateTime(entry.createdAt)}</td>
                      <td>
                        <div>{entry.operatorName}</div>
                        <span className="cell-sub">{roleLabel(entry.operatorRole)}</span>
                      </td>
                      <td className="mono">{entry.action}</td>
                      <td>
                        <div className="mono muted">{entry.targetType}</div>
                        <span className="cell-sub">{entry.targetId}</span>
                      </td>
                      <td>
                        <Badge tone={entry.result === 'success' ? 'green' : 'red'}>
                          {statusLabel(entry.result)}
                        </Badge>
                      </td>
                      <td className="mono small">{entry.ip || '—'}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn--sm"
                          onClick={() => setDetail(entry)}
                        >
                          查看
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

      <AuditDetailModal entry={detail} onClose={() => setDetail(null)} />
    </>
  );
}

function AuditDetailModal({
  entry,
  onClose,
}: {
  entry: AuditItem | null;
  onClose: () => void;
}) {
  if (!entry) return null;
  const diff = buildDiff(entry.beforeJson, entry.afterJson);

  return (
    <Modal open={entry !== null} title={`审计详情 #${entry.id}`} onClose={onClose} wide>
      <div className="stack">
        <dl className="detail-list detail-list--grid">
          <dt>操作时间</dt>
          <dd>{formatDateTime(entry.createdAt)}</dd>
          <dt>操作人</dt>
          <dd>
            {entry.operatorName}（{roleLabel(entry.operatorRole)} · ID {entry.operatorId}）
          </dd>
          <dt>动作</dt>
          <dd className="mono">{entry.action}</dd>
          <dt>目标</dt>
          <dd className="mono">
            {entry.targetType} / {entry.targetId}
          </dd>
          <dt>结果</dt>
          <dd>
            <Badge tone={entry.result === 'success' ? 'green' : 'red'}>
              {statusLabel(entry.result)}
            </Badge>
          </dd>
          <dt>IP</dt>
          <dd className="mono">{entry.ip || '—'}</dd>
        </dl>

        {entry.error && (
          <div className="banner banner--warn" role="alert">
            错误信息：{entry.error}
          </div>
        )}

        <section>
          <h3 className="section-title">变更字段</h3>
          {diff.length === 0 ? (
            <EmptyState title="无字段变更" hint="该操作未记录前后数据差异" />
          ) : (
            <div className="table-wrap">
              <table className="table table--diff">
                <thead>
                  <tr>
                    <th scope="col">字段</th>
                    <th scope="col">变更前</th>
                    <th scope="col">变更后</th>
                  </tr>
                </thead>
                <tbody>
                  {diff.map((row) => (
                    <tr key={row.key}>
                      <td className="mono">{row.key}</td>
                      <td>
                        <pre className="json-diff json-diff--before">{row.before}</pre>
                      </td>
                      <td>
                        <pre className="json-diff json-diff--after">{row.after}</pre>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="grid grid--two">
          <section>
            <h3 className="section-title">变更前 JSON</h3>
            <pre className="json-block">{prettyJson(entry.beforeJson) || '（空）'}</pre>
          </section>
          <section>
            <h3 className="section-title">变更后 JSON</h3>
            <pre className="json-block">{prettyJson(entry.afterJson) || '（空）'}</pre>
          </section>
        </div>
      </div>
    </Modal>
  );
}
