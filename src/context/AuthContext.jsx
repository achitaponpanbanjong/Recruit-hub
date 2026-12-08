import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import { cacheClear } from '../services/dataCache';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('recruithub_token');
    if (!token) {
      setSessionLoading(false);
      return;
    }
    api('bootstrap', { token })
      .then((data) => {
        if (data.success) setUser(data.user);
        else localStorage.removeItem('recruithub_token');
      })
      .catch(() => localStorage.removeItem('recruithub_token'))
      .finally(() => setSessionLoading(false));
  }, []);

  const login = async (credentials) => {
    const data = await api('login', credentials);
    if (!data.success) throw new Error(data.message || 'เข้าสู่ระบบไม่สำเร็จ');
    localStorage.setItem('recruithub_token', data.token);
    setUser(data.user);
    return data;
  };

  const logout = async () => {
    const token = localStorage.getItem('recruithub_token');
    try {
      if (token) await api('logout', { token });
    } catch (_) {}
    localStorage.removeItem('recruithub_token');
    cacheClear();   // ล้างแคชข้อมูลทั้งหมดเมื่อออกจากระบบ
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, login, logout, sessionLoading }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}