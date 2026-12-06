import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../auth';
import { roleLabel } from '../format';
import { TABS, canAccessTab, findTab, type TabKey } from '../navigation';

export function Layout({
  tab,
  onNavigate,
  children,
}: {
  tab: TabKey;
  onNavigate: (tab: TabKey) => void;
  children: ReactNode;
}) {
  const { profile, has, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const current = findTab(tab) ?? TABS[0];
  const items = TABS.filter((item) => canAccessTab(item, has));

  useEffect(() => {
    setDrawerOpen(false);
  }, [tab]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const navigate = (key: TabKey) => {
    setDrawerOpen(false);
    onNavigate(key);
  };

  return (
    <div className="admin-shell">
      <a className="skip-link" href="#main-content">
        跳转到主内容
      </a>

      <aside
        className={`sidebar${drawerOpen ? ' sidebar--open' : ''}`}
        aria-label="后台导航"
      >
        <div className="sidebar__brand">
          <span className="brand-mark" aria-hidden="true">
            GM
          </span>
          <div className="sidebar__brand-text">
            <strong>幻想三国</strong>
            <small>运营控制台</small>
          </div>
          <button
            type="button"
            className="icon-btn sidebar__close"
            onClick={() => setDrawerOpen(false)}
            aria-label="关闭导航菜单"
          >
            ×
          </button>
        </div>

        <nav className="sidebar__nav" aria-label="功能导航">
          {items.map((item) => {
            const active = item.key === tab;
            return (
              <button
                type="button"
                key={item.key}
                className={`nav-item${active ? ' nav-item--active' : ''}`}
                onClick={() => navigate(item.key)}
                aria-current={active ? 'page' : undefined}
              >
                <span className="nav-item__icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="nav-item__label">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar__foot">
          <div className="sidebar__user">
            <span className="avatar" aria-hidden="true">
              {profile.account.username.slice(0, 1).toUpperCase()}
            </span>
            <div className="sidebar__user-text">
              <strong>{profile.account.username}</strong>
              <small>{roleLabel(profile.role)}</small>
            </div>
          </div>
          <button type="button" className="btn btn--sm btn--block" onClick={logout}>
            退出登录
          </button>
        </div>
      </aside>

      {drawerOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="icon-btn topbar__menu"
            aria-label="打开导航菜单"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((open) => !open)}
          >
            ☰
          </button>
          <div className="topbar__title">
            <span>{current.label}</span>
            <small>{current.description}</small>
          </div>
          <div className="topbar__meta">
            <span className="topbar__role">{roleLabel(profile.role)}</span>
            <span className="topbar__user">{profile.account.username}</span>
          </div>
        </header>

        <main className="content" id="main-content">
          {children}
        </main>
      </div>
    </div>
  );
}
