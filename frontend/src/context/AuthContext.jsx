import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [alertCount, setAlertCount] = useState(0);

  const refreshAlertCount = useCallback(async () => {
    const token = localStorage.getItem('taskflow_token');
    if (!token) {
      setAlertCount(0);
      return;
    }
    try {
      const res = await api.get('/alerts/count');
      setAlertCount(res.data.count || 0);
    } catch {
      // Ignore badge fetch errors
    }
  }, []);

  const loadUser = useCallback(async () => {
    const token = localStorage.getItem('taskflow_token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.user);
      await refreshAlertCount();
    } catch {
      localStorage.removeItem('taskflow_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [refreshAlertCount]);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem('taskflow_token', res.data.token);
    setUser(res.data.user);
    await refreshAlertCount();
    return res.data.user;
  };

  const register = async (payload) => {
    const res = await api.post('/auth/register', payload);
    localStorage.setItem('taskflow_token', res.data.token);
    setUser(res.data.user);
    await refreshAlertCount();
    return res.data.user;
  };

  const logout = () => {
    localStorage.removeItem('taskflow_token');
    setUser(null);
    setAlertCount(0);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        alertCount,
        refreshAlertCount,
        refreshUser: loadUser,
        login,
        register,
        logout,
      }}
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
