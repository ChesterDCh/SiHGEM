import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from '../lib/api';
import type { AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  firstAccess: (idNumber: string, confirmIdNumber: string) => Promise<void>;
  logout: () => void;
  can: (permission?: string | null) => boolean;
  canAny: (permissions: string[]) => boolean;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      return;
    }
    try {
      setUser(await api.get<AuthUser>('/auth/me'));
    } catch {
      setToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const boot = async () => {
      const token = getToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const current = await api.get<AuthUser>('/auth/me');
        if (active) setUser(current);
      } catch {
        setToken(null);
      } finally {
        if (active) setLoading(false);
      }
    };
    void boot();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handler = () => setUser(null);
    window.addEventListener('sihgem:unauthorized', handler);
    return () => window.removeEventListener('sihgem:unauthorized', handler);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const result = await api.post<{ token: string; user: AuthUser }>('/auth/login', {
      username,
      password,
    });
    setToken(result.token);
    setUser(result.user);
  }, []);

  const firstAccess = useCallback(async (idNumber: string, confirmIdNumber: string) => {
    const result = await api.post<{ token: string; user: AuthUser }>('/auth/first-access', {
      idNumber,
      confirmIdNumber,
    });
    setToken(result.token);
    setUser(result.user);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const can = useCallback(
    (permission?: string | null) => {
      if (!user) return false;
      if (!permission) return true;
      if (user.role.code === 'ADMIN' || user.permissions.includes('*')) return true;
      return user.permissions.includes(permission);
    },
    [user],
  );

  const canAny = useCallback(
    (permissions: string[]) => permissions.some((permission) => can(permission)),
    [can],
  );

  const value = useMemo(
    () => ({ user, loading, login, firstAccess, logout, can, canAny, refresh }),
    [user, loading, login, firstAccess, logout, can, canAny, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return context;
}
