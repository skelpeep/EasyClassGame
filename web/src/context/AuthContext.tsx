import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { TeacherSubject, UserInfo } from '@teacher-gen/shared';
import { apiJson } from '../lib/api';

interface AuthContextValue {
  user: UserInfo | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<UserInfo | null>>;
  updateCredits: (credits: number) => void;
  updateProfile: (displayName: string, subject: TeacherSubject) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiJson<{ user: UserInfo }>('/api/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const updateCredits = useCallback((credits: number) => {
    setUser((prev) => (prev ? { ...prev, credits } : prev));
  }, []);

  const updateProfile = useCallback(async (displayName: string, subject: TeacherSubject) => {
    const res = await apiJson<{ user: UserInfo }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ displayName, subject }),
    });
    setUser(res.user);
  }, []);

  const logout = useCallback(async () => {
    await apiJson('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, refreshUser, setUser, updateCredits, updateProfile, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
