import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { get, post, setUnauthorizedHandler } from '@/api/client';
import { queryClient } from '@/lib/queryClient';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true until we know whether a session cookie exists
  // True after the person pressed Log out (as opposed to the session timing out): the next login then starts at the
  // home page instead of going back to the page the previous person was on.
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    get('/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
    setUnauthorizedHandler(() => setUser(null));
  }, []);

  // Whenever nobody is logged in (logout, a session that ended with a 401, or no session at all), forget everything that
  // was loaded. This runs after the screen has switched to the login page, so no screen is left mounted that would
  // immediately fetch again, and requests still in flight are cancelled so their answers cannot refill the cache.
  useEffect(() => {
    if (loading || user) return;
    queryClient.cancelQueries().then(() => queryClient.clear());
  }, [user, loading]);

  const login = useCallback(async (username, password) => {
    const data = await post('/auth/login', { username, password });
    queryClient.clear(); // nobody is logged in here, so no screen is using the cache; start the new session empty
    setSignedOut(false);
    setUser(data.user);
  }, []);

  const logout = useCallback(async () => {
    await post('/auth/logout').catch(() => {});
    setSignedOut(true);
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, loading, signedOut, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
