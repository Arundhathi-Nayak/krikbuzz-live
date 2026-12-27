import { useEffect, useState } from 'react';
import { apiFetch, getToken, setToken } from '../api/client.js';

export function useAuth() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    apiFetch('/api/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => {
        setToken('');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const d = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setToken(d.token);
    setUser(d.user);
    return d.user;
  }

  async function signup(name, email, password) {
    const d = await apiFetch('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    setToken(d.token);
    setUser(d.user);
    return d.user;
  }

  function logout() {
    setToken('');
    setUser(null);
  }

  return { user, loading, login, signup, logout };
}