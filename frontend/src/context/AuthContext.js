'use client';

import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { authApi } from '@/lib/api';

const AuthContext = createContext({
  user: null,
  loading: true,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
  refreshUser: async () => {},
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const currentUser = await authApi.me();
      setUser(currentUser);
      return currentUser;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Any API call answering 401 means the session ended (expired, or signed out by a password change)
  const userRef = useRef(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    const onUnauthorized = () => {
      const hadSession = Boolean(userRef.current);
      setUser(null);
      const path = window.location.pathname;
      const publicPaths = ['/', '/login', '/register', '/verify-email', '/forgot-password'];
      if (hadSession && !publicPaths.includes(path)) {
        const here = path + window.location.search;
        window.location.assign(`/login?expired=1&redirect=${encodeURIComponent(here)}`);
      }
    };
    window.addEventListener('clashcode:unauthorized', onUnauthorized);
    return () => window.removeEventListener('clashcode:unauthorized', onUnauthorized);
  }, []);

  // Signs in with the emailed code (verification also starts the session)
  const verifyEmail = async (email, code) => {
    const verifiedUser = await authApi.verifyEmail(email, code);
    setUser(verifiedUser);
    return verifiedUser;
  };

  const login = async (identifier, password) => {
    const loggedInUser = await authApi.login({ identifier, password });
    setUser(loggedInUser);
    return loggedInUser;
  };

  const register = async (username, email, password, confirmPassword) => {
    const newUser = await authApi.register({
      username,
      email,
      password,
      confirmPassword,
    });
    return newUser;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch (err) {
      console.warn('Logout request warning:', err);
    } finally {
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        verifyEmail,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

