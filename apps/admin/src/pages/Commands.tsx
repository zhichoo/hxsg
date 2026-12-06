import { useEffect, useId, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import {
  Badge,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  useConfirm,
  useToast,
} from '../components/ui';
import type { CharacterListItem, ContentListItem, OnlineRealm } from '../types';

function errorMessage(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

function numberOrUndefined(value: string): number | undefined {
  if (value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function CommandsPage() {
  const { has } = useAuth();
  const { push } = useToast();
  const confirm = useConfirm();

  const [realms, setRealms] = useState<OnlineRealm[]>([]);
  const [realmHint, setRealmHint] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .dashboard()
      .then((data) => {
        if (!active) return;
        setRealms(data.stats.online);
      })
      .catch((caught) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) return;
        setRealmHint('无法加载区服列表，目前仅支持向全服发送。');
      });
    return () => {
      active = false;
    };
  }, []);

  const canAnnounce = has('commands.announce');
  const canGrant = has('commands.grant');
  const canAdjust = has('commands.adjust');
  const canMaintenance = has('commands.maintenance');

  if (!canAnnounce && !canGrant && !canAdjust && !canMaintenance) {
    return (
      <>
        <PageHeader title="GM 指令" description="公告、发放、改属性与停机维护" />
        <EmptyState title="当前账号没有可用的 GM 指令权限" />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="GM 指令"
        description="所有指令都会记录审计日志，请谨慎操作"
      />

      <div className="stack stack--lg">
        {realmHint && (
          <div className="banner banner--warn" role="status">
            {realmHint}
          </div>
        )}

        <div className="grid grid--two">
          {canAnnounce && (
            <AnnouncementPanel realms={realms} busy={busy === 'announce'} setBusy={setBusy} />
          )}
          {canGrant && <GrantPanel realms={realms} busy={busy === 'grant'} setBusy={setBusy} />}
        </div>

        <div className="grid grid--two">
          {canAdjust && <AdjustPanel busy={busy === 'adjust'} setBusy={setBusy} />}
          <div className="stack stack--lg">
            {canMaintenance && <KickPanel busy={busy === 'kick'} setBusy={setBusy} />}
            {canMaintenance && (
              <MaintenancePanel busy={busy === 'maintenance'} setBusy={setBusy} />
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function AnnouncementPanel({
  realms,
  busy,
  setBusy,
}: {
  realms: OnlineRealm[];
  busy: boolean;
  setBusy: (key: string | null) => void;
}) {
  const { push } = useToast();
  const realmId = useId();
  const channelId = useId();
  const messageId = useId();
  const [realm, setRealm] = useState('all');
  const [channel, setChannel] = useState('shi');
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!message.trim()) {
      push('请填写公告内容', 'error');
      return;
    }
    setBusy('announce');
    try {
      await api.announce({
        realmId: realm === 'all' ? undefined : realm,
        channel,
        message: message.trim(),
      });
      setMessage('');
      push('公告已发送', 'success');
    } catch (caught) {
      push(errorMessage(caught, '公告发送失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel title="全服公告">
      <form className="stack" onSubmit={submit}>
        <Field label="目标区服" htmlFor={realmId}>
          <select
            id={realmId}
            className="select"
            value={realm}
            onChange={(event) => setRealm(event.target.value)}
          >
            <option value="all">全服</option>
            {realms.map((item) => (
              <option key={item.realmId} value={item.realmId}>
                {item.realmName}（{item.realmId}）
              </option>
            ))}
          </select>
        </Field>
        <Field label="频道" htmlFor={channelId}>
          <select
            id={channelId}
            className="select"
            value={channel}
            onChange={(event) => setChannel(event.target.value)}
          >
            <option value="shi">世界</option>
            <option value="pai">帮派</option>
            <option value="qu">区域</option>
          </select>
        </Field>
        <Field label="公告内容" htmlFor={messageId} required>
          <textarea
            id={messageId}
            className="textarea"
            rows={4}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="输入要发送给玩家的公告"
          />
        </Field>
        <div>
          <button type="submit" className="btn btn--primary" disabled={busy || !message.trim()}>
            {busy ? '发送中…' : '发送公告'}
          </button>
        </div>
      </form>
    </Panel>
  );
}

function GrantPanel({
  realms,
  busy,
  setBusy,
}: {
  realms: OnlineRealm[];
  busy: boolean;
  setBusy: (key: string | null) => void;
}) {
  const { push } = useToast();
  const confirm = useConfirm();
  const characterId = useId();
  const accountId = useId();
  const realmId = useId();
  const itemIdInput = useId();
  const quantityId = useId();
  const itemOptionsId = useId();

  const [targetCharacter, setTargetCharacter] = useState('');
  const [targetAccount, setTargetAccount] = useState('');
  const [targetRealm, setTargetRealm] = useState('');
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [items, setItems] = useState<ContentListItem[]>([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [itemQuery, setItemQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [itemSearchTick, setItemSearchTick] = useState(0);

  useEffect(() => {
    let active = true;
    setItemsLoading(true);
    setItemsError(null);
    api
      .contentList('items', { query: appliedQuery, page: 1, pageSize: 50 })
      .then((result) => {
        if (active) setItems(result.items);
      })
      .catch((caught) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) return;
        setItemsError('道具列表加载失败，可直接手动输入道具 ID。');
      })
      .finally(() => {
        if (active) setItemsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [appliedQuery, itemSearchTick]);

  function runItemSearch() {
    setAppliedQuery(itemQuery.trim());
    setItemSearchTick((value) => value + 1);
  }

  const selectedItem = items.find((item) => item.id === itemId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const character = numberOrUndefined(targetCharacter);
    const account = numberOrUndefined(targetAccount);
    const amount = numberOrUndefined(quantity);
    if (!itemId.trim()) {
      push('请选择或输入道具 ID', 'error');
      return;
    }
    if (!amount || amount <= 0) {
      push('数量必须大于 0', 'error');
      return;
    }
    if (!character && !account && !targetRealm) {
      push('请至少指定角色、账号或区服之一', 'error');
      return;
    }
    const confirmed = await confirm({
      title: '确认发放道具？',
      message: `道具「${itemId.trim()}」× ${amount}，目标：${
        character
          ? `角色 ${character}`
          : account
            ? `账号 ${account}`
            : `区服 ${targetRealm}`
      }。`,
      confirmText: '确认发放',
    });
    if (!confirmed) return;

    setBusy('grant');
    try {
      await api.grantItem({
        itemId: itemId.trim(),
        quantity: amount,
        ...(character ? { characterId: character } : {}),
        ...(account ? { accountId: account } : {}),
        ...(targetRealm ? { realmId: targetRealm } : {}),
      });
      push('道具已发放', 'success');
    } catch (caught) {
      push(errorMessage(caught, '道具发放失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel title="发放道具">
      <form className="stack" onSubmit={submit}>
        <div className="field-grid">
          <Field label="角色 ID" htmlFor={characterId} hint="可选">
            <input
              id={characterId}
              className="input"
              inputMode="numeric"
              value={targetCharacter}
              onChange={(event) => setTargetCharacter(event.target.value)}
            />
          </Field>
          <Field label="账号 ID" htmlFor={accountId} hint="可选">
            <input
              id={accountId}
              className="input"
              inputMode="numeric"
              value={targetAccount}
              onChange={(event) => setTargetAccount(event.target.value)}
            />
          </Field>
        </div>

        <Field label="目标区服" htmlFor={realmId} hint="不选则按角色/账号定位">
          <select
            id={realmId}
            className="select"
            value={targetRealm}
            onChange={(event) => setTargetRealm(event.target.value)}
          >
            <option value="">不指定</option>
            {realms.map((realm) => (
              <option key={realm.realmId} value={realm.realmId}>
                {realm.realmName}（{realm.realmId}）
              </option>
            ))}
          </select>
        </Field>

        <div className="inline-form">
          <label className="sr-only" htmlFor="grant-item-search">
            搜索道具
          </label>
          <input
            id="grant-item-search"
            className="input"
            placeholder="搜索道具名称，刷新候选列表"
            value={itemQuery}
            onChange={(event) => setItemQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                runItemSearch();
              }
            }}
          />
          <button type="button" className="btn btn--sm" onClick={runItemSearch}>
            {itemsLoading ? '加载中…' : '搜索'}
          </button>
        </div>

        <Field
          label="道具"
          htmlFor={itemIdInput}
          required
          hint={
            itemsError ??
            (selectedItem
              ? `已选：${selectedItem.name || selectedItem.id}`
              : '输入道具 ID，或从候选列表中选择')
          }
        >
          <input
            id={itemIdInput}
            className="input"
            list={itemOptionsId}
            value={itemId}
            onChange={(event) => setItemId(event.target.value)}
            placeholder="道具 ID"
            autoComplete="off"
          />
          <datalist id={itemOptionsId}>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </datalist>
        </Field>

        <Field label="数量" htmlFor={quantityId} required>
          <input
            id={quantityId}
            className="input"
            type="number"
            min={1}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </Field>

        <div>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? '发放中…' : '发放道具'}
          </button>
        </div>
      </form>
    </Panel>
  );
}

function CharacterSearch({
  selectedId,
  onSelect,
}: {
  selectedId: string;
  onSelect: (character: CharacterListItem) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CharacterListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  async function search() {
    if (!query.trim() || loading) return;
    setLoading(true);
    setError(null);
    setSearched(true);
    try {
      const result = await api.characters({ query: query.trim(), page: 1, pageSize: 10 });
      setResults(result.items);
    } catch (caught) {
      setResults([]);
      setError(errorMessage(caught, '角色搜索失败'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="stack stack--sm">
      <div className="inline-form">
        <label className="sr-only" htmlFor="character-search">
          搜索角色
        </label>
        <input
          id="character-search"
          className="input"
          placeholder="按角色名搜索"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void search();
            }
          }}
        />
        <button
          type="button"
          className="btn btn--sm"
          onClick={() => void search()}
          disabled={loading || !query.trim()}
        >
          {loading ? '搜索中…' : '搜索'}
        </button>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {searched && !loading && !error && results.length === 0 && (
        <p className="muted small">没有找到匹配的角色</p>
      )}

      {results.length > 0 && (
        <ul className="result-list">
          {results.map((character) => (
            <li key={character.id}>
              <button
                type="button"
                className={`result-item${String(character.id) === selectedId ? ' result-item--active' : ''}`}
                onClick={() => onSelect(character)}
              >
                <span>{character.name}</span>
                <span className="muted small">
                  ID {character.id} · {character.realmId} · Lv.{character.level}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const ATTRIBUTE_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'silver', label: '银两' },
  { key: 'gold', label: '元宝' },
  { key: 'level', label: '等级' },
  { key: 'exp', label: '经验' },
  { key: 'hp', label: '生命' },
  { key: 'mp', label: '法力' },
  { key: 'atk', label: '攻击' },
  { key: 'def', label: '防御' },
  { key: 'spd', label: '速度' },
];

function AdjustPanel({
  busy,
  setBusy,
}: {
  busy: boolean;
  setBusy: (key: string | null) => void;
}) {
  const { push } = useToast();
  const confirm = useConfirm();
  const characterIdField = useId();
  const [characterId, setCharacterId] = useState('');
  const [selected, setSelected] = useState<CharacterListItem | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const id = numberOrUndefined(characterId);
    if (!id) {
      push('请填写或选择角色 ID', 'error');
      return;
    }
    const payload: Record<string, number> = {};
    for (const field of ATTRIBUTE_FIELDS) {
      const raw = values[field.key] ?? '';
      if (raw.trim() === '') continue;
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) {
        push(`${field.label} 需要填写有效数字`, 'error');
        return;
      }
      payload[field.key] = parsed;
    }
    if (Object.keys(payload).length === 0) {
      push('请至少填写一项属性', 'error');
      return;
    }
    const summary = Object.entries(payload)
      .map(([key, value]) => {
        const label = ATTRIBUTE_FIELDS.find((field) => field.key === key)?.label ?? key;
        return `${label} ${value}`;
      })
      .join('、');
    const confirmed = await confirm({
      title: '确认调整角色属性？',
      message: `角色 ${selected ? `${selected.name}（${id}）` : id}：${summary}。该操作会直接覆盖对应数值。`,
      confirmText: '确认调整',
      tone: 'danger',
    });
    if (!confirmed) return;

    setBusy('adjust');
    try {
      await api.adjustAttributes({ characterId: id, ...payload });
      push('角色属性已调整', 'success');
      setValues({});
    } catch (caught) {
      push(errorMessage(caught, '属性调整失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel title="调整角色属性">
      <form className="stack" onSubmit={submit}>
        <Field
          label="角色 ID"
          htmlFor={characterIdField}
          required
          hint={selected ? `已选：${selected.name}（Lv.${selected.level}）` : '可直接输入 ID 或使用下方搜索'}
        >
          <input
            id={characterIdField}
            className="input"
            inputMode="numeric"
            value={characterId}
            onChange={(event) => {
              setCharacterId(event.target.value);
              if (selected && String(selected.id) !== event.target.value) setSelected(null);
            }}
          />
        </Field>

        <CharacterSearch
          selectedId={characterId}
          onSelect={(character) => {
            setSelected(character);
            setCharacterId(String(character.id));
          }}
        />

        <div className="attribute-grid">
          {ATTRIBUTE_FIELDS.map((field) => (
            <div className="field" key={field.key}>
              <label className="field__label" htmlFor={`attr-${field.key}`}>
                {field.label}
              </label>
              <input
                id={`attr-${field.key}`}
                className="input"
                type="number"
                step="any"
                placeholder="不修改"
                value={values[field.key] ?? ''}
                onChange={(event) =>
                  setValues((prev) => ({ ...prev, [field.key]: event.target.value }))
                }
              />
            </div>
          ))}
        </div>

        <p className="field__hint">留空的属性不会修改。</p>

        <div>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? '提交中…' : '调整属性'}
          </button>
        </div>
      </form>
    </Panel>
  );
}

function KickPanel({
  busy,
  setBusy,
}: {
  busy: boolean;
  setBusy: (key: string | null) => void;
}) {
  const { push } = useToast();
  const confirm = useConfirm();
  const characterField = useId();
  const accountField = useId();
  const [characterId, setCharacterId] = useState('');
  const [accountId, setAccountId] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const character = numberOrUndefined(characterId);
    const account = numberOrUndefined(accountId);
    if (!character && !account) {
      push('请填写角色 ID 或账号 ID', 'error');
      return;
    }
    const confirmed = await confirm({
      title: '确认踢下线？',
      message: character ? `角色 ${character} 将被强制下线。` : `账号 ${account} 的所有角色将被强制下线。`,
      confirmText: '踢下线',
      tone: 'danger',
    });
    if (!confirmed) return;

    setBusy('kick');
    try {
      await api.kick({
        ...(character ? { characterId: character } : {}),
        ...(account ? { accountId: account } : {}),
      });
      push('已执行踢下线', 'success');
    } catch (caught) {
      push(errorMessage(caught, '踢下线失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel title="踢下线">
      <form className="stack" onSubmit={submit}>
        <div className="field-grid">
          <Field label="角色 ID" htmlFor={characterField} hint="与账号 ID 二选一">
            <input
              id={characterField}
              className="input"
              inputMode="numeric"
              value={characterId}
              onChange={(event) => setCharacterId(event.target.value)}
            />
          </Field>
          <Field label="账号 ID" htmlFor={accountField} hint="会踢出该账号所有角色">
            <input
              id={accountField}
              className="input"
              inputMode="numeric"
              value={accountId}
              onChange={(event) => setAccountId(event.target.value)}
            />
          </Field>
        </div>
        <div>
          <button type="submit" className="btn btn--danger" disabled={busy}>
            {busy ? '处理中…' : '踢下线'}
          </button>
        </div>
      </form>
    </Panel>
  );
}

function MaintenancePanel({
  busy,
  setBusy,
}: {
  busy: boolean;
  setBusy: (key: string | null) => void;
}) {
  const { push } = useToast();
  const confirm = useConfirm();
  const messageId = useId();
  const switchId = useId();
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .dashboard()
      .then((data) => {
        if (!active) return;
        setEnabled(data.maintenance.enabled);
        setMessage(data.maintenance.message ?? '');
        setLoaded(true);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const confirmed = await confirm({
      title: enabled ? '确认开启维护模式？' : '确认关闭维护模式？',
      message: enabled
        ? '开启后玩家将被阻止登录游戏，请先发布停机公告。'
        : '关闭后玩家可以正常登录游戏。',
      confirmText: enabled ? '开启维护' : '关闭维护',
      tone: enabled ? 'danger' : 'primary',
    });
    if (!confirmed) return;

    setBusy('maintenance');
    try {
      await api.maintenance({
        enabled,
        ...(message.trim() ? { message: message.trim() } : {}),
      });
      push(enabled ? '维护模式已开启' : '维护模式已关闭', 'success');
    } catch (caught) {
      push(errorMessage(caught, '维护模式设置失败'), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel
      title="维护模式"
      extra={
        loaded ? (
          <Badge tone={enabled ? 'red' : 'green'}>{enabled ? '维护中' : '正常'}</Badge>
        ) : (
          <span className="muted small">{loadFailed ? '状态未知' : '读取中…'}</span>
        )
      }
    >
      <form className="stack" onSubmit={submit}>
        <label className="switch" htmlFor={switchId}>
          <input
            id={switchId}
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          <span className="switch__track" aria-hidden="true" />
          <span className="switch__text">{enabled ? '开启维护模式' : '关闭维护模式'}</span>
        </label>

        <Field label="维护提示" htmlFor={messageId} hint="将展示给尝试登录的玩家">
          <textarea
            id={messageId}
            className="textarea"
            rows={3}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="例如：服务器维护中，预计 20:00 恢复"
          />
        </Field>

        <div>
          <button
            type="submit"
            className={enabled ? 'btn btn--danger' : 'btn btn--primary'}
            disabled={busy}
          >
            {busy ? '提交中…' : '保存维护设置'}
          </button>
        </div>
      </form>
    </Panel>
  );
}
