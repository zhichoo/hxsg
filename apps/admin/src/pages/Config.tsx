import { useEffect, useId, useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Panel,
  useToast,
} from '../components/ui';
import { formatDateTime, fromDateTimeLocal, toDateTimeLocal } from '../format';
import type { AdminConfig, ConfigActivity, ConfigParam } from '../types';

interface ActivityDraft {
  enabled: boolean;
  startsAt: string;
  endsAt: string;
}

function errorMessage(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

function isNumericType(type: string): boolean {
  return type === 'number' || type === 'int' || type === 'float';
}

function paramDraftValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

export function ConfigPage() {
  const { has } = useAuth();
  const { push } = useToast();
  const canWrite = has('config.write');

  const [config, setConfig] = useState<AdminConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [paramDrafts, setParamDrafts] = useState<Record<string, string>>({});
  const [activityDrafts, setActivityDrafts] = useState<Record<string, ActivityDraft>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .config()
      .then((result) => {
        if (!active) return;
        setConfig(result);
        const nextParams: Record<string, string> = {};
        for (const param of result.params) {
          nextParams[param.key] = paramDraftValue(param.value);
        }
        setParamDrafts(nextParams);
        const nextActivities: Record<string, ActivityDraft> = {};
        for (const activity of result.activities) {
          nextActivities[activity.key] = {
            enabled: activity.enabled,
            startsAt: toDateTimeLocal(activity.startsAt),
            endsAt: toDateTimeLocal(activity.endsAt),
          };
        }
        setActivityDrafts(nextActivities);
      })
      .catch((caught) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) return;
        setError(errorMessage(caught, '配置加载失败'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);

  async function saveParam(param: ConfigParam) {
    if (!canWrite || savingKey) return;
    const draft = paramDrafts[param.key] ?? '';
    let value: unknown = draft;
    if (isNumericType(param.type)) {
      if (draft.trim() === '' || !Number.isFinite(Number(draft))) {
        push(`${param.key} 需要填写有效数字`, 'error');
        return;
      }
      value = Number(draft);
      if (typeof param.min === 'number' && (value as number) < param.min) {
        push(`${param.key} 不能小于 ${param.min}`, 'error');
        return;
      }
      if (typeof param.max === 'number' && (value as number) > param.max) {
        push(`${param.key} 不能大于 ${param.max}`, 'error');
        return;
      }
    } else if (param.type === 'boolean') {
      value = draft === 'true';
    }

    setSavingKey(param.key);
    try {
      await api.updateParam(param.key, value);
      setConfig((prev) =>
        prev
          ? {
              ...prev,
              params: prev.params.map((item) =>
                item.key === param.key ? { ...item, value } : item,
              ),
            }
          : prev,
      );
      push(`参数 ${param.key} 已保存`, 'success');
    } catch (caught) {
      push(errorMessage(caught, '参数保存失败'), 'error');
    } finally {
      setSavingKey(null);
    }
  }

  async function saveActivity(activity: ConfigActivity) {
    if (!canWrite || savingKey) return;
    const draft = activityDrafts[activity.key];
    if (!draft) return;
    if (draft.startsAt && draft.endsAt) {
      const start = new Date(draft.startsAt).getTime();
      const end = new Date(draft.endsAt).getTime();
      if (start > end) {
        push('开始时间不能晚于结束时间', 'error');
        return;
      }
    }
    setSavingKey(activity.key);
    try {
      const startsAt = fromDateTimeLocal(draft.startsAt);
      const endsAt = fromDateTimeLocal(draft.endsAt);
      await api.updateActivity(activity.key, {
        enabled: draft.enabled,
        startsAt,
        endsAt,
      });
      setConfig((prev) =>
        prev
          ? {
              ...prev,
              activities: prev.activities.map((item) =>
                item.key === activity.key
                  ? { ...item, enabled: draft.enabled, startsAt, endsAt }
                  : item,
              ),
            }
          : prev,
      );
      push(`活动「${activity.name}」已保存`, 'success');
    } catch (caught) {
      push(errorMessage(caught, '活动保存失败'), 'error');
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <>
      <PageHeader
        title="配置中心"
        description="调整玩法数值参数与活动开放状态"
        actions={
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => setVersion((value) => value + 1)}
            disabled={loading}
          >
            {loading ? '刷新中…' : '刷新配置'}
          </button>
        }
      />

      {loading && !config ? (
        <LoadingBlock label="正在加载配置…" />
      ) : error && !config ? (
        <ErrorState message={error} onRetry={() => setVersion((value) => value + 1)} />
      ) : config ? (
        <div className="stack stack--lg">
          {error && (
            <div className="banner banner--warn" role="alert">
              {error}
            </div>
          )}

          <Panel
            title="参数配置"
            extra={<span className="muted small">共 {config.params.length} 项</span>}
          >
            {config.params.length === 0 ? (
              <EmptyState title="暂无可配置参数" />
            ) : (
              <div className="config-list">
                {config.params.map((param) => (
                  <ParamRow
                    key={param.key}
                    param={param}
                    draft={paramDrafts[param.key] ?? ''}
                    disabled={!canWrite || savingKey !== null}
                    saving={savingKey === param.key}
                    onDraftChange={(value) =>
                      setParamDrafts((prev) => ({ ...prev, [param.key]: value }))
                    }
                    onSave={() => saveParam(param)}
                  />
                ))}
              </div>
            )}
          </Panel>

          <Panel title="活动开关">
            {config.activities.length === 0 ? (
              <EmptyState title="暂无活动配置" />
            ) : (
              <div className="config-list">
                {config.activities.map((activity) => (
                  <ActivityRow
                    key={activity.key}
                    activity={activity}
                    draft={
                      activityDrafts[activity.key] ?? {
                        enabled: activity.enabled,
                        startsAt: '',
                        endsAt: '',
                      }
                    }
                    disabled={!canWrite || savingKey !== null}
                    saving={savingKey === activity.key}
                    onDraftChange={(patch) =>
                      setActivityDrafts((prev) => ({
                        ...prev,
                        [activity.key]: { ...prev[activity.key], ...patch },
                      }))
                    }
                    onSave={() => saveActivity(activity)}
                  />
                ))}
              </div>
            )}
          </Panel>
        </div>
      ) : null}
    </>
  );
}

function ParamRow({
  param,
  draft,
  disabled,
  saving,
  onDraftChange,
  onSave,
}: {
  param: ConfigParam;
  draft: string;
  disabled: boolean;
  saving: boolean;
  onDraftChange: (value: string) => void;
  onSave: () => void;
}) {
  const inputId = useId();
  const numeric = isNumericType(param.type);
  const booleanParam = param.type === 'boolean';
  const original = paramDraftValue(param.value);
  const dirty = draft !== original;

  return (
    <div className="config-row">
      <div className="config-row__info">
        <div className="config-row__title">
          <strong>{param.key}</strong>
          <Badge tone={booleanParam ? 'blue' : numeric ? 'gold' : 'muted'}>
            {param.type || 'string'}
          </Badge>
        </div>
        {param.description && <p className="config-row__desc">{param.description}</p>}
        {(typeof param.min === 'number' || typeof param.max === 'number') && (
          <p className="muted small">
            范围：{param.min ?? '−∞'} ~ {param.max ?? '+∞'}
          </p>
        )}
      </div>

      <div className="config-row__control">
        {booleanParam ? (
          <label className="switch" htmlFor={inputId}>
            <input
              id={inputId}
              type="checkbox"
              checked={draft === 'true'}
              disabled={disabled}
              onChange={(event) => onDraftChange(event.target.checked ? 'true' : 'false')}
            />
            <span className="switch__track" aria-hidden="true" />
            <span className="switch__text">{draft === 'true' ? '开启' : '关闭'}</span>
          </label>
        ) : (
          <input
            id={inputId}
            className="input config-row__input"
            type={numeric ? 'number' : 'text'}
            step={numeric ? 'any' : undefined}
            min={param.min}
            max={param.max}
            value={draft}
            disabled={disabled}
            onChange={(event) => onDraftChange(event.target.value)}
          />
        )}
        <button
          type="button"
          className="btn btn--sm btn--primary"
          onClick={onSave}
          disabled={disabled || !dirty}
        >
          {saving ? '保存中…' : '保存'}
        </button>
      </div>
    </div>
  );
}

function ActivityRow({
  activity,
  draft,
  disabled,
  saving,
  onDraftChange,
  onSave,
}: {
  activity: ConfigActivity;
  draft: ActivityDraft;
  disabled: boolean;
  saving: boolean;
  onDraftChange: (patch: Partial<ActivityDraft>) => void;
  onSave: () => void;
}) {
  const switchId = useId();
  const startId = useId();
  const endId = useId();
  const original = {
    enabled: activity.enabled,
    startsAt: toDateTimeLocal(activity.startsAt),
    endsAt: toDateTimeLocal(activity.endsAt),
  };
  const dirty =
    draft.enabled !== original.enabled ||
    draft.startsAt !== original.startsAt ||
    draft.endsAt !== original.endsAt;

  return (
    <div className="config-row config-row--activity">
      <div className="config-row__info">
        <div className="config-row__title">
          <strong>{activity.name}</strong>
          <Badge tone={draft.enabled ? 'green' : 'muted'}>
            {draft.enabled ? '开启' : '关闭'}
          </Badge>
        </div>
        <p className="config-row__desc">{activity.description}</p>
        <p className="muted small">
          {activity.key} · 更新于 {formatDateTime(activity.updatedAt)}
        </p>
      </div>

      <div className="config-row__control config-row__control--activity">
        <label className="switch" htmlFor={switchId}>
          <input
            id={switchId}
            type="checkbox"
            checked={draft.enabled}
            disabled={disabled}
            onChange={(event) => onDraftChange({ enabled: event.target.checked })}
          />
          <span className="switch__track" aria-hidden="true" />
          <span className="switch__text">启用</span>
        </label>
        <div className="datetime-field">
          <label className="small" htmlFor={startId}>
            开始
          </label>
          <input
            id={startId}
            className="input"
            type="datetime-local"
            value={draft.startsAt}
            disabled={disabled}
            onChange={(event) => onDraftChange({ startsAt: event.target.value })}
          />
        </div>
        <div className="datetime-field">
          <label className="small" htmlFor={endId}>
            结束
          </label>
          <input
            id={endId}
            className="input"
            type="datetime-local"
            value={draft.endsAt}
            disabled={disabled}
            onChange={(event) => onDraftChange({ endsAt: event.target.value })}
          />
        </div>
        <button
          type="button"
          className="btn btn--sm btn--primary"
          onClick={onSave}
          disabled={disabled || !dirty}
        >
          {saving ? '保存中…' : '保存'}
        </button>
      </div>
    </div>
  );
}
