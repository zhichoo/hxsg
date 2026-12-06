import { useState, type FormEvent } from 'react';
import { api, ApiError, setAdminToken } from '../api';
import type { LoginResponse } from '../types';

export function Login({
  onAuthenticated,
}: {
  onAuthenticated: (data: LoginResponse) => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const data = await api.login({ username: username.trim(), password });
      setAdminToken(data.token);
      onAuthenticated(data);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '登录失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <div className="login__glow" aria-hidden="true" />
      <section className="login__card" aria-labelledby="login-title">
        <div className="login__brand">
          <span className="login__mark" aria-hidden="true">
            GM
          </span>
          <div>
            <h1 id="login-title">幻想三国 · GM 控制台</h1>
            <p>请使用管理员账号登录</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="login__form" noValidate>
          <div className="field">
            <label className="field__label" htmlFor="login-username">
              管理员账号
            </label>
            <input
              id="login-username"
              className="input"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoFocus
              required
              disabled={busy}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="login-password">
              密码
            </label>
            <input
              id="login-password"
              className="input"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              disabled={busy}
            />
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="btn btn--primary btn--block"
            disabled={busy || !username.trim() || !password}
          >
            {busy ? '登录中…' : '登录'}
          </button>
        </form>

        <p className="login__foot">仅限授权运营人员使用 · 所有操作将被审计</p>
      </section>
    </main>
  );
}
