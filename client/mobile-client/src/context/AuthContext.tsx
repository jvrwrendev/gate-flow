import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import type { ReactNode } from 'react';
import * as authService from '@/src/services/auth';
import type { AuthSession, LoginPayload, RegisterPayload, RegisterResult, User } from '@/src/types';

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  updateUser: (updates: Partial<Pick<User, 'name' | 'phone' | 'unit' | 'notificationPrefs'>>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    authService
      .restoreSession()
      .catch(() => null)
      .then((restored) => {
        if (!active) return;
        setSession(restored);
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (payload: LoginPayload) => {
    setIsLoading(true);
    try {
      const next = await authService.login(payload);
      setSession(next);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const register = useCallback(async (payload: RegisterPayload): Promise<RegisterResult> => {
    setIsLoading(true);
    try {
      return await authService.register(payload);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setIsLoading(true);
    try {
      await authService.logout();
      setSession(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const updateUser = useCallback(
    async (updates: Partial<Pick<User, 'name' | 'phone' | 'unit' | 'notificationPrefs'>>) => {
      if (!session) return;
      const updated = await authService.updateUser(session.user.id, updates);
      setSession({ ...session, user: updated });
    },
    [session]
  );

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        isLoading,
        isAuthenticated: !!session,
        login,
        register,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
