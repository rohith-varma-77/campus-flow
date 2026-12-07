import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getStoredToken, setStoredToken } from '../lib/api';
import type { Role, User } from '../lib/types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: { name: string; email: string; password: string; collegeId: string }) => Promise<User>;
  demoLogin: (role: Role) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const DEMO_ACCOUNTS: { role: Role; label: string; name: string; email: string; password: string; description: string }[] = [
  {
    role: 'student',
    label: 'Student',
    name: 'Aarav Sharma',
    email: 'student@campusflow.app',
    password: 'Student@123',
    description: 'Order food & prints, track pickup',
  },
  {
    role: 'merchant',
    label: 'Canteen merchant',
    name: 'Kabir Rao',
    email: 'canteen@campusflow.app',
    password: 'Merchant@123',
    description: 'The Rustic Table live queue',
  },
  {
    role: 'merchant',
    label: 'Print merchant',
    name: 'Meera Iyer',
    email: 'print@campusflow.app',
    password: 'Merchant@123',
    description: 'InkWell print & stationery',
  },
  {
    role: 'admin',
    label: 'Administrator',
    name: 'Dev Malhotra',
    email: 'admin@campusflow.app',
    password: 'Admin@123',
    description: 'Campus-wide analytics & control',
  },
];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [loading, setLoading] = useState(true);

  const applySession = useCallback((nextToken: string, nextUser: User) => {
    setStoredToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const data = await api.get<{ user: User }>('/auth/me');
    setUser(data.user);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get<{ user: User }>('/auth/me')
      .then((data) => {
        if (!cancelled) setUser(data.user);
      })
      .catch(() => {
        if (!cancelled) {
          setStoredToken(null);
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    const handler = () => logout();
    window.addEventListener('campusflow:unauthorised', handler);
    return () => window.removeEventListener('campusflow:unauthorised', handler);
  }, [logout]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await api.post<{ token: string; user: User }>('/auth/login', { email, password });
      applySession(data.token, data.user);
      return data.user;
    },
    [applySession],
  );

  const register = useCallback(
    async (input: { name: string; email: string; password: string; collegeId: string }) => {
      const data = await api.post<{ token: string; user: User }>('/auth/register', input);
      applySession(data.token, data.user);
      return data.user;
    },
    [applySession],
  );

  const demoLogin = useCallback(
    async (role: Role) => {
      const account = DEMO_ACCOUNTS.find((entry) => entry.role === role);
      if (!account) throw new Error('No demo account configured for this role.');
      return login(account.email, account.password);
    },
    [login],
  );

  const value = useMemo(
    () => ({ user, token, loading, login, register, demoLogin, logout, refreshUser }),
    [user, token, loading, login, register, demoLogin, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export function roleHome(role: Role): string {
  if (role === 'merchant') return '/merchant';
  if (role === 'admin') return '/admin';
  return '/app';
}
