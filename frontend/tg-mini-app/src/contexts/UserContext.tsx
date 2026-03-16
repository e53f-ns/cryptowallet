import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { api } from '../api/client';

interface User {
  id: string;
  telegramId: string;
  firstName: string;
  lastName?: string;
  username?: string;
  photoUrl?: string;
  kycLevel: 'NONE' | 'BASIC' | 'FULL';
  pinSet: boolean;
  referralCode?: string;
}

interface UserContextValue {
  user: User | null;
  loading: boolean;
  error: string | null;
  pinVerified: boolean;
  setPinVerified: (v: boolean) => void;
  refresh: () => Promise<void>;
}

const UserContext = createContext<UserContextValue>({
  user: null,
  loading: true,
  error: null,
  pinVerified: false,
  setPinVerified: () => {},
  refresh: async () => {},
});

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pinVerified, setPinVerified] = useState(false);

  const refresh = async () => {
    try {
      setLoading(true);
      const data = await api.get('/auth/me');
      setUser(data);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load user');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Only fetch profile after auth token is available
    if (api.getToken()) {
      refresh();
    } else {
      setLoading(false);
    }
  }, []);

  return (
    <UserContext.Provider value={{ user, loading, error, pinVerified, setPinVerified, refresh }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  return useContext(UserContext);
}
