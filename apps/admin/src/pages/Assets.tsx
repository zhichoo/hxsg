import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import {
  Badge,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Panel,
  useConfirm,
  useToast,
} from '../components/ui';
import { formatDateTime } from '../format';
import type {
  AssetBundle,
  AssetSource,
  EnemyAssetItem,
  MapBgAssetItem,
} from '../types';

type AssetKind = 'enemy' | 'npc' | 'item' | 'map' | 'mapbg';

interface AssetRef {
  key: string;
  label?: string;
  source: AssetSource;
}

const PIXEL_IMG: CSSProperties = {
  width: 48,
  height: 48,
  objectFit: 'contain',
  imageRendering: 'pixelated',
};

const KIND_TITLE: Record<AssetKind, string> = {
  enemy: '野怪形象',
  npc: 'NPC 形象',
  item: '道具图标',
  map: '地图缩略图',
  mapbg: '战斗背景',
};

const KIND_PLACEHOLDER: Record<AssetKind, string> = {
  enemy: '例如 n1',
  npc: '例如 npc_hgln',
  item: '例如 sg4b_item16',
  map: '例如 site_m5.png',
  mapbg: '例如 f_bg2',
};

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });
}

function sourceBadge(source: AssetSource) {
  if (source === 'custom') return <Badge tone="green">自定义</Badge>;
  if (source === 'content') return <Badge tone="blue">待生成</Badge>;
  return <Badge tone="muted">内置</Badge>;
}

function hashSeed(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(hash);
}

function labelText(asset: AssetRef): string {
  const text = (asset.label || asset.key).replace(/\.png$/i, '').replace(/^npc_/, '');
  return text.slice(0, 2);
}

interface PlaceholderOptions {
  width: number;
  height: number;
  transparent?: boolean;
  character?: boolean;
}

/** 根据内容名称生成像素风占位素材，避免新增内容出现空图。 */
function drawPlaceholder(asset: AssetRef, options: PlaceholderOptions): string {
  const { width, height, transparent = false, character = true } = options;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const seed = hashSeed(asset.key);
  const hue = seed % 360;
  const dark = `hsl(${hue} 45% 26%)`;
  const mid = `hsl(${(hue + 24) % 360} 52% 42%)`;
  const light = `hsl(${(hue + 48) % 360} 60% 62%)`;

  ctx.clearRect(0, 0, width, height);
  if (transparent) {
    // 站立剪影，作为野怪/角色的整身图层。
    ctx.fillStyle = dark;
    ctx.fillRect(width * 0.36, height * 0.34, width * 0.28, height * 0.46);
    ctx.fillStyle = mid;
    ctx.fillRect(width * 0.3, height * 0.44, width * 0.4, height * 0.3);
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(width * 0.5, height * 0.26, width * 0.15, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, light);
    gradient.addColorStop(1, dark);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = mid;
    ctx.lineWidth = Math.max(1, Math.round(width / 48));
    ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  }

  if (character) {
    const text = labelText(asset);
    ctx.font = `bold ${Math.round(height * 0.46)}px "Microsoft YaHei", "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2, Math.round(height * 0.04));
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.strokeText(text, width / 2, height / 2);
    ctx.fillStyle = '#fff6dc';
    ctx.fillText(text, width / 2, height / 2);
  }
  return canvas.toDataURL('image/png');
}

function transparentPixel(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  return canvas.toDataURL('image/png');
}

function drawBattleBgSlice(asset: AssetRef, position: 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight'): string {
  const width = 120;
  const height = 35;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const seed = hashSeed(asset.key);
  const hue = seed % 360;
  ctx.clearRect(0, 0, width, height);
  if (position === 'topLeft' || position === 'topRight') {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, `hsl(${(hue + 190) % 360} 45% 72%)`);
    sky.addColorStop(1, `hsl(${(hue + 150) % 360} 32% 48%)`);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = `hsl(${(hue + 160) % 360} 35% 30%)`;
    ctx.beginPath();
    ctx.moveTo(0, height);
    ctx.lineTo(width * 0.24, height * 0.35);
    ctx.lineTo(width * 0.5, height);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `hsl(${(hue + 140) % 360} 32% 36%)`;
    ctx.beginPath();
    ctx.moveTo(width * 0.4, height);
    ctx.lineTo(width * 0.68, height * 0.46);
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
  } else {
    const ground = ctx.createLinearGradient(0, 0, 0, height);
    ground.addColorStop(0, `hsl(${(hue + 96) % 360} 28% 34%)`);
    ground.addColorStop(1, `hsl(${(hue + 96) % 360} 24% 20%)`);
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = `hsl(${(hue + 96) % 360} 22% 26%)`;
    for (let x = 0; x < width; x += 8) {
      ctx.fillRect(x, height * 0.35, 4, height * 0.4);
    }
  }
  if (position === 'topLeft') {
    const text = labelText(asset);
    ctx.font = 'bold 14px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeText(text, width / 2, height / 2);
    ctx.fillStyle = '#fff6dc';
    ctx.fillText(text, width / 2, height / 2);
  }
  return canvas.toDataURL('image/png');
}

export function AssetsPage() {
  const { has } = useAuth();
  const { push } = useToast();
  const confirm = useConfirm();
  const canWrite = has('content.write');

  const [bundle, setBundle] = useState<AssetBundle | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [kind, setKind] = useState<AssetKind>('enemy');
  const [keyword, setKeyword] = useState('');

  const [keyInput, setKeyInput] = useState('');
  const [headFile, setHeadFile] = useState<File | null>(null);
  const [bodyFile, setBodyFile] = useState<File | null>(null);
  const [legsFile, setLegsFile] = useState<File | null>(null);
  const [npcFile, setNpcFile] = useState<File | null>(null);
  const [itemFile, setItemFile] = useState<File | null>(null);
  const [mapFile, setMapFile] = useState<File | null>(null);
  const [bgTopLeft, setBgTopLeft] = useState<File | null>(null);
  const [bgTopRight, setBgTopRight] = useState<File | null>(null);
  const [bgBottomLeft, setBgBottomLeft] = useState<File | null>(null);
  const [bgBottomRight, setBgBottomRight] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const data = await api.assets();
      setBundle(data);
      setState('ready');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '加载素材列表失败');
      setState('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const matches = (key: string) => {
    const text = keyword.trim().toLowerCase();
    return text ? key.toLowerCase().includes(text) : true;
  };
  const filteredEnemies = useMemo(
    () => (bundle?.enemies ?? []).filter((item) => matches(item.key)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bundle, keyword],
  );
  const filteredNpcs = useMemo(
    () => (bundle?.npcs ?? []).filter((item) => matches(item.key)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bundle, keyword],
  );
  const filteredItems = useMemo(
    () => (bundle?.items ?? []).filter((item) => matches(item.key)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bundle, keyword],
  );
  const filteredMaps = useMemo(
    () => (bundle?.maps ?? []).filter((item) => matches(item.key)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bundle, keyword],
  );
  const filteredMapBgs = useMemo(
    () => (bundle?.mapbgs ?? []).filter((item) => matches(item.key)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bundle, keyword],
  );

  const singleAssets =
    kind === 'npc'
      ? filteredNpcs
      : kind === 'item'
        ? filteredItems
        : kind === 'map'
          ? filteredMaps
          : [];

  const currentList: AssetRef[] =
    kind === 'enemy'
      ? filteredEnemies
      : kind === 'mapbg'
        ? filteredMapBgs
        : singleAssets;
  const missingCount = currentList.filter((item) => item.source === 'content').length;

  const pickKey = (next: string) => {
    setKeyInput(next);
  };

  const resetFiles = () => {
    setHeadFile(null);
    setBodyFile(null);
    setLegsFile(null);
    setNpcFile(null);
    setItemFile(null);
    setMapFile(null);
    setBgTopLeft(null);
    setBgTopRight(null);
    setBgBottomLeft(null);
    setBgBottomRight(null);
  };

  const keyPattern = kind === 'map' ? /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,88}\.png$/ : /^[a-zA-Z0-9_-]{1,60}$/;

  const upload = async () => {
    if (!canWrite || saving) return;
    const key = keyInput.trim();
    if (!keyPattern.test(key)) {
      push(
        kind === 'map'
          ? '地图缩略图文件名需以 .png 结尾（1~90 位字母、数字、下划线或短横线）'
          : '素材编号只能包含字母、数字、下划线和短横线（1~60 位）',
        'error',
      );
      return;
    }
    setSaving(true);
    try {
      if (kind === 'enemy') {
        if (!headFile || !bodyFile || !legsFile) throw new Error('请同时选择头部、身体、腿部三张 PNG 图片');
        const [head, body, legs] = await Promise.all([
          fileToDataUrl(headFile),
          fileToDataUrl(bodyFile),
          fileToDataUrl(legsFile),
        ]);
        await api.uploadEnemyAsset({ key, head, body, legs });
      } else if (kind === 'npc' || kind === 'item') {
        const file = kind === 'npc' ? npcFile : itemFile;
        if (!file) throw new Error('请选择一张 PNG 图片');
        const image = await fileToDataUrl(file);
        if (kind === 'npc') await api.uploadNpcAsset({ key, image });
        else await api.uploadItemAsset({ key, image });
      } else if (kind === 'map') {
        if (!mapFile) throw new Error('请选择一张 PNG 缩略图');
        const image = await fileToDataUrl(mapFile);
        await api.uploadMapAsset({ key, image });
      } else {
        if (!bgTopLeft || !bgTopRight || !bgBottomLeft || !bgBottomRight) {
          throw new Error('请同时选择战斗背景的左上、右上、左下、右下四张 PNG');
        }
        const [topLeft, topRight, bottomLeft, bottomRight] = await Promise.all([
          fileToDataUrl(bgTopLeft),
          fileToDataUrl(bgTopRight),
          fileToDataUrl(bgBottomLeft),
          fileToDataUrl(bgBottomRight),
        ]);
        await api.uploadMapBgAsset({ key, topLeft, topRight, bottomLeft, bottomRight });
      }
      push(`${KIND_TITLE[kind]}「${key}」已保存`, 'success');
      resetFiles();
      await load();
    } catch (caught) {
      push(caught instanceof ApiError ? caught.message : caught instanceof Error ? caught.message : '上传失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const generateAsset = async (target: AssetKind, asset: AssetRef) => {
    if (target === 'enemy') {
      const empty = transparentPixel();
      await api.uploadEnemyAsset({
        key: asset.key,
        head: empty,
        body: empty,
        legs: drawPlaceholder(asset, { width: 64, height: 64, transparent: true }),
      });
      return;
    }
    if (target === 'npc') {
      await api.uploadNpcAsset({
        key: asset.key,
        image: drawPlaceholder(asset, { width: 160, height: 160 }),
      });
      return;
    }
    if (target === 'item') {
      await api.uploadItemAsset({
        key: asset.key,
        image: drawPlaceholder(asset, { width: 96, height: 96, transparent: true }),
      });
      return;
    }
    if (target === 'map') {
      await api.uploadMapAsset({
        key: asset.key,
        image: drawPlaceholder(asset, { width: 48, height: 40 }),
      });
      return;
    }
    await api.uploadMapBgAsset({
      key: asset.key,
      topLeft: drawBattleBgSlice(asset, 'topLeft'),
      topRight: drawBattleBgSlice(asset, 'topRight'),
      bottomLeft: drawBattleBgSlice(asset, 'bottomLeft'),
      bottomRight: drawBattleBgSlice(asset, 'bottomRight'),
    });
  };

  const generateOne = async (target: AssetKind, asset: AssetRef) => {
    if (!canWrite || busyKey) return;
    setBusyKey(asset.key);
    try {
      await generateAsset(target, asset);
      push(`已生成「${asset.label || asset.key}」素材`, 'success');
      await load();
    } catch (caught) {
      push(caught instanceof ApiError ? caught.message : '生成素材失败', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const generateMissing = async () => {
    if (!canWrite || busyKey) return;
    const list = currentList.filter((item) => item.source === 'content');
    if (list.length === 0) {
      push('当前列表没有待生成的素材', 'info');
      return;
    }
    setBusyKey('__bulk__');
    try {
      for (const asset of list) {
        await generateAsset(kind, asset);
      }
      push(`已自动生成 ${list.length} 项${KIND_TITLE[kind]}`, 'success');
      await load();
    } catch (caught) {
      push(caught instanceof ApiError ? caught.message : '批量生成失败', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const remove = async (target: AssetKind, key: string) => {
    if (!canWrite || busyKey) return;
    const ok = await confirm({
      title: '删除自定义素材',
      message: `确认删除「${key}」的自定义素材？删除后将恢复显示内置素材（如有）。`,
      tone: 'danger',
      confirmText: '删除',
    });
    if (!ok) return;
    setBusyKey(key);
    try {
      await api.deleteAsset(target, key);
      push(`已删除「${key}」`, 'success');
      await load();
    } catch (caught) {
      push(caught instanceof ApiError ? caught.message : '删除失败', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const renderRowActions = (target: AssetKind, item: AssetRef) => {
    if (!canWrite) return <span className="muted small">只读</span>;
    return (
      <div className="inline-form">
        {item.source === 'content' && (
          <button
            type="button"
            className="btn btn--sm btn--primary"
            disabled={busyKey !== null}
            onClick={() => void generateOne(target, item)}
          >
            {busyKey === item.key ? '生成中…' : '生成'}
          </button>
        )}
        <button type="button" className="btn btn--sm" onClick={() => pickKey(item.key)}>
          {item.source === 'custom' ? '替换' : item.source === 'content' ? '上传' : '覆盖'}
        </button>
        {item.source === 'custom' && (
          <button
            type="button"
            className="btn btn--sm btn--danger-ghost"
            disabled={busyKey === item.key}
            onClick={() => void remove(target, item.key)}
          >
            删除
          </button>
        )}
      </div>
    );
  };

  const panelExtra =
    kind === 'enemy' ? (
      <span className="muted small">野怪形象由头部、身体、腿部三张 PNG 组成</span>
    ) : kind === 'map' ? (
      <span className="muted small">地图缩略图为单张 PNG，文件名需与地图配置中的缩略图一致</span>
    ) : kind === 'mapbg' ? (
      <span className="muted small">战斗背景由左上/右上/左下/右下四张 PNG 组成</span>
    ) : (
      <span className="muted small">{kind === 'npc' ? 'NPC 形象为单张 PNG' : '道具与装备图标为单张 PNG'}</span>
    );

  return (
    <>
      <PageHeader
        title="形象素材"
        description="管理野怪、NPC、道具与地图资源素材。内容库里新增但尚未配置图片的素材会自动列入列表，可直接一键生成占位素材后上传替换。"
      />

      <div className="filters" role="tablist">
        {(['enemy', 'npc', 'item', 'map', 'mapbg'] as AssetKind[]).map((next) => (
          <button
            key={next}
            type="button"
            className={kind === next ? 'btn btn--primary btn--sm' : 'btn btn--sm'}
            onClick={() => {
              setKind(next);
              resetFiles();
            }}
          >
            {KIND_TITLE[next]}
          </button>
        ))}
        <label className="field">
          <span className="field__label">搜索编号</span>
          <input
            className="input"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="素材编号"
          />
        </label>
      </div>

      {canWrite && (
        <Panel
          title={`上传 / 替换${KIND_TITLE[kind]}`}
          extra={panelExtra}
        >
          <div className="field-grid">
            <label className="field">
              <span className="field__label">{kind === 'map' ? '缩略图文件名' : '素材编号'}</span>
              <input
                className="input"
                value={keyInput}
                maxLength={90}
                onChange={(event) => pickKey(event.target.value)}
                placeholder={KIND_PLACEHOLDER[kind]}
              />
              <p className="field__hint">
                与已有编号相同会覆盖内置素材；内容库新增的素材可先点列表中的「生成」再上传替换。
              </p>
            </label>
            {kind === 'enemy' ? (
              <>
                <label className="field">
                  <span className="field__label">头部图（_h.png）</span>
                  <input className="input" type="file" accept="image/png" onChange={(event) => setHeadFile(event.target.files?.[0] ?? null)} />
                </label>
                <label className="field">
                  <span className="field__label">身体图（_b.png）</span>
                  <input className="input" type="file" accept="image/png" onChange={(event) => setBodyFile(event.target.files?.[0] ?? null)} />
                </label>
                <label className="field">
                  <span className="field__label">腿部图（_f.png）</span>
                  <input className="input" type="file" accept="image/png" onChange={(event) => setLegsFile(event.target.files?.[0] ?? null)} />
                </label>
              </>
            ) : kind === 'npc' || kind === 'item' ? (
              <label className="field">
                <span className="field__label">图片（.png）</span>
                <input
                  className="input"
                  type="file"
                  accept="image/png"
                  onChange={(event) =>
                    kind === 'npc'
                      ? setNpcFile(event.target.files?.[0] ?? null)
                      : setItemFile(event.target.files?.[0] ?? null)
                  }
                />
              </label>
            ) : kind === 'map' ? (
              <label className="field">
                <span className="field__label">缩略图（.png）</span>
                <input className="input" type="file" accept="image/png" onChange={(event) => setMapFile(event.target.files?.[0] ?? null)} />
              </label>
            ) : (
              <>
                <label className="field">
                  <span className="field__label">左上图（_5.png）</span>
                  <input className="input" type="file" accept="image/png" onChange={(event) => setBgTopLeft(event.target.files?.[0] ?? null)} />
                </label>
                <label className="field">
                  <span className="field__label">右上图（_6.png）</span>
                  <input className="input" type="file" accept="image/png" onChange={(event) => setBgTopRight(event.target.files?.[0] ?? null)} />
                </label>
                <label className="field">
                  <span className="field__label">左下图（_3.png）</span>
                  <input className="input" type="file" accept="image/png" onChange={(event) => setBgBottomLeft(event.target.files?.[0] ?? null)} />
                </label>
                <label className="field">
                  <span className="field__label">右下图（_4.png）</span>
                  <input className="input" type="file" accept="image/png" onChange={(event) => setBgBottomRight(event.target.files?.[0] ?? null)} />
                </label>
              </>
            )}
          </div>
          <div className="inline-form" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn--primary" disabled={saving} onClick={() => void upload()}>
              {saving ? '上传中…' : '保存素材'}
            </button>
            <button type="button" className="btn" disabled={saving} onClick={resetFiles}>
              清空选择
            </button>
            <span className="muted small">仅支持 PNG，单张不超过 2MB</span>
          </div>
        </Panel>
      )}

      <Panel
        title={`${KIND_TITLE[kind]}列表`}
        extra={
          <div className="inline-form">
            <span className="muted small">
              共 {currentList.length} 项
              {missingCount > 0 ? `，待生成 ${missingCount} 项` : ''}
            </span>
            {canWrite && missingCount > 0 && (
              <button
                type="button"
                className="btn btn--sm btn--primary"
                disabled={busyKey !== null}
                onClick={() => void generateMissing()}
              >
                {busyKey === '__bulk__' ? '生成中…' : '一键生成缺失素材'}
              </button>
            )}
          </div>
        }
      >
        {state === 'loading' && <LoadingBlock label="加载素材列表…" />}
        {state === 'error' && <ErrorState message={error} onRetry={() => void load()} />}
        {state === 'ready' && kind === 'enemy' && (
          <div className="table-wrap">
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>编号</th>
                  <th>关联内容</th>
                  <th>预览（头 / 身 / 腿）</th>
                  <th>来源</th>
                  <th>更新时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredEnemies.map((item: EnemyAssetItem) => (
                  <tr key={item.key}>
                    <td className="mono">{item.key}</td>
                    <td className="small">{item.label ?? '—'}</td>
                    <td>
                      {item.source === 'content' ? (
                        <span className="muted small">待生成</span>
                      ) : (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <img src={item.urls.head} alt="" style={PIXEL_IMG} />
                          <img src={item.urls.body} alt="" style={PIXEL_IMG} />
                          <img src={item.urls.legs} alt="" style={PIXEL_IMG} />
                        </div>
                      )}
                    </td>
                    <td>{sourceBadge(item.source)}</td>
                    <td className="muted small">{item.updatedAt ? formatDateTime(item.updatedAt) : '—'}</td>
                    <td>{renderRowActions('enemy', item)}</td>
                  </tr>
                ))}
                {filteredEnemies.length === 0 && (
                  <tr>
                    <td colSpan={6} className="muted">没有匹配的野怪形象</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {state === 'ready' && kind === 'mapbg' && (
          <div className="table-wrap">
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>编号</th>
                  <th>关联地图</th>
                  <th>预览（左上 / 右上 / 左下 / 右下）</th>
                  <th>来源</th>
                  <th>更新时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredMapBgs.map((item: MapBgAssetItem) => (
                  <tr key={item.key}>
                    <td className="mono">{item.key}</td>
                    <td className="small">{item.label ?? '—'}</td>
                    <td>
                      {item.source === 'content' ? (
                        <span className="muted small">待生成</span>
                      ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, auto)', gap: 4, width: 'fit-content' }}>
                          <img src={item.urls.topLeft} alt="" style={{ ...PIXEL_IMG, width: 60, height: 24 }} />
                          <img src={item.urls.topRight} alt="" style={{ ...PIXEL_IMG, width: 60, height: 24 }} />
                          <img src={item.urls.bottomLeft} alt="" style={{ ...PIXEL_IMG, width: 60, height: 24 }} />
                          <img src={item.urls.bottomRight} alt="" style={{ ...PIXEL_IMG, width: 60, height: 24 }} />
                        </div>
                      )}
                    </td>
                    <td>{sourceBadge(item.source)}</td>
                    <td className="muted small">{item.updatedAt ? formatDateTime(item.updatedAt) : '—'}</td>
                    <td>{renderRowActions('mapbg', item)}</td>
                  </tr>
                ))}
                {filteredMapBgs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="muted">没有匹配的战斗背景</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {state === 'ready' && kind !== 'enemy' && kind !== 'mapbg' && (
          <div className="table-wrap">
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>{kind === 'map' ? '文件名' : '编号'}</th>
                  <th>关联内容</th>
                  <th>预览</th>
                  <th>来源</th>
                  <th>更新时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {singleAssets.map((item) => (
                  <tr key={item.key}>
                    <td className="mono">{item.key}</td>
                    <td className="small">{item.label ?? '—'}</td>
                    <td>
                      {item.source === 'content' ? (
                        <span className="muted small">待生成</span>
                      ) : (
                        <img src={item.url} alt="" style={kind === 'map' ? { ...PIXEL_IMG, width: 64, height: 48 } : PIXEL_IMG} />
                      )}
                    </td>
                    <td>{sourceBadge(item.source)}</td>
                    <td className="muted small">{item.updatedAt ? formatDateTime(item.updatedAt) : '—'}</td>
                    <td>{renderRowActions(kind, item)}</td>
                  </tr>
                ))}
                {singleAssets.length === 0 && (
                  <tr>
                    <td colSpan={6} className="muted">没有匹配的{KIND_TITLE[kind]}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
