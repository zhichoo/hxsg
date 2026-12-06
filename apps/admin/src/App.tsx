import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, getAdminToken, setAdminToken, setUnauthorizedHandler } from './api';
import { AuthProvider } from './auth';
import { Layout } from './components/Layout';
import { Login } from './components/Login';
import { EmptyState, LoadingBlock, useToast } from './components/ui';
import { TABS, canAccessTab, findTab, readTabFromHash, type TabKey } from './navigation';
import { AccountsPage } from './pages/Accounts';
import { AssetsPage } from './pages/Assets';
import { AuditPage } from './pages/Audit';
import { CodexPage } from './pages/Codex';
import { CommandsPage } from './pages/Commands';
import { ConfigPage } from './pages/Config';
import { ContentPage } from './pages/Content';
import { DashboardPage } from './pages/Dashboard';
import { GuildsPage } from './pages/Guilds';
import { SecurityPage } from './pages/Security';
import { ShopPage } from './pages/Shop';
import type { LoginResponse, MeResponse, Permission } from './types';

function renderPage(tab: TabKey) {
  switch (tab) {
    case 'accounts':
      return <AccountsPage />;
    case 'content':
      return <ContentPage />;
    case 'guilds':
      return <GuildsPage />;
    case 'assets':
      return <AssetsPage />;
    case 'shop':
      return <ShopPage />;
    case 'codex':
      return <CodexPage />;
    case 'config':
      return <ConfigPage />;
    case 'commands':
      return <CommandsPage />;
    case 'audit':
      return <AuditPage />;
    case 'security':
      return <SecurityPage />;
    case 'overview':
    default:
      return <DashboardPage />;
  }
}

export default function App() {
  const { push } = useToast();
  const [profile, setProfile] = useState<MeResponse | null>(null);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootVersion, setBootVersion] = useState(0);
  const [tab, setTab] = useState<TabKey>(() => readTabFromHash());

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setProfile(null);
      push('登录已过期，请重新登录', 'error');
    });
    return () => setUnauthorizedHandler(null);
  }, [push]);

  useEffect(() => {
    const token = getAdminToken();
    if (!token) {
      setBooting(false);
      return;
    }
    let active = true;
    setBooting(true);
    setBootError(null);
    api
      .me()
      .then((me) => {
        if (active) setProfile(me);
      })
      .catch((caught) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) {
          setProfile(null);
          return;
        }
        if ((caught as Error).name === 'AbortError') return;
        setBootError(caught instanceof ApiError ? caught.message : '无法验证登录状态');
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    return () => {
      active = false;
    };
  }, [bootVersion]);

  useEffect(() => {
    const onHashChange = () => setTab(readTabFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const has = useCallback(
    (permission: Permission) => profile?.permissions.includes(permission) ?? false,
    [profile],
  );

  useEffect(() => {
    if (!profile) return;
    const current = findTab(tab);
    if (current && canAccessTab(current, has)) return;
    const first = TABS.find((item) => canAccessTab(item, has));
    if (first) {
      window.location.hash = `/${first.key}`;
      setTab(first.key);
    }
  }, [profile, tab, has]);

  function navigate(next: TabKey) {
    if (tab === next) return;
    window.location.hash = `/${next}`;
    setTab(next);
  }

  function handleAuthenticated(data: LoginResponse) {
    setAdminToken(data.token);
    const nextProfile: MeResponse = {
      expiresAt: data.expiresAt,
      role: data.role,
      roleLevel: data.roleLevel,
      permissions: data.permissions,
      account: data.account,
    };
    setProfile(nextProfile);
    setBootError(null);
    const isAllowed = (permission: Permission) => nextProfile.permissions.includes(permission);
    const current = findTab(readTabFromHash());
    if (!current || !canAccessTab(current, isAllowed)) {
      const first = TABS.find((item) => canAccessTab(item, isAllowed));
      if (first) {
        window.location.hash = `/${first.key}`;
        setTab(first.key);
      }
    }
  }

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // 无论服务端是否成功，都清除本地会话。
    }
    setAdminToken(null);
    setProfile(null);
    setBootError(null);
    push('已退出登录', 'info');
  }

  if (booting) {
    return (
      <div className="boot-screen">
        <LoadingBlock label="正在验证管理员身份…" />
      </div>
    );
  }

  if (!profile) {
    if (bootError) {
      return (
        <div className="boot-screen">
          <div className="boot-screen__card">
            <h1>无法连接后台服务</h1>
            <p>{bootError}</p>
            <div className="boot-screen__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setBootVersion((value) => value + 1)}
              >
                重试
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setAdminToken(null);
                  setBootError(null);
                }}
              >
                重新登录
              </button>
            </div>
          </div>
        </div>
      );
    }
    return <Login onAuthenticated={handleAuthenticated} />;
  }

  const accessibleTabs = TABS.filter((item) => canAccessTab(item, has));
  if (accessibleTabs.length === 0) {
    return (
      <div className="boot-screen">
        <div className="boot-screen__card">
          <h1>无可用权限</h1>
          <p>当前账号未获得任何后台功能权限，请联系超级管理员。</p>
          <button type="button" className="btn btn--primary" onClick={handleLogout}>
            退出登录
          </button>
        </div>
      </div>
    );
  }

  const currentMeta = findTab(tab);
  const currentAllowed = currentMeta ? canAccessTab(currentMeta, has) : false;

  return (
    <AuthProvider profile={profile} onLogout={handleLogout}>
      <Layout tab={tab} onNavigate={navigate}>
        {currentAllowed ? (
          renderPage(tab)
        ) : (
          <EmptyState title="正在切换页面…" />
        )}
      </Layout>
    </AuthProvider>
  );
}
