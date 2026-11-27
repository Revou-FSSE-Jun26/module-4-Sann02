'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { apiClient, setUnauthorizedHandler } from '@/lib/apiClient';
import { clearTokenCookie, writeTokenCookie } from '@/lib/session';
import type { LoginResponse, User } from '@/lib/types';

interface AuthState {
  user: User | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  clearSession: () => void;
  updateUser: (user: User) => void;
}

interface AuthProviderProps {
  initialUser: User | null;
  initialToken: string | null;
  children: ReactNode;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ initialUser, initialToken, children }: AuthProviderProps) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(initialUser);
  const [token, setToken] = useState<string | null>(initialToken);

  const clearSession = useCallback(() => {
    clearTokenCookie();
    setUser(null);
    setToken(null);
  }, []);

  const logout = useCallback(() => {
    clearSession();
    router.push('/login');
    router.refresh();
  }, [clearSession, router]);

  useEffect(() => {
    setUnauthorizedHandler(() => logout());
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const login = useCallback(async (email: string, password: string) => {
    const result = await apiClient<LoginResponse>('/api/auth/login', { method: 'POST', body: { email, password } });
    writeTokenCookie(result.token, result.expires_in);
    setToken(result.token);
    setUser(result.user);
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    await apiClient<User>('/api/auth/register', { method: 'POST', body: { name, email, password } });
  }, []);

  const value = useMemo<AuthState>(
    () => ({ user, token, login, register, logout, clearSession, updateUser: setUser }),
    [user, token, login, register, logout, clearSession],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
