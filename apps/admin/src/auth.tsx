import { createContext, useContext, type ReactNode } from 'react';
import type { MeResponse, Permission } from './types';

interface AuthValue {
  profile: MeResponse;
  has: (permission: Permission) => boolean;
  logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({
  profile,
  onLogout,
  children,
}: {
  profile: MeResponse;
  onLogout: () => void;
  children: ReactNode;
}) {
  const value: AuthValue = {
    profile,
    has: (permission) => profile.permissions.includes(permission),
    logout: onLogout,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return value;
}
