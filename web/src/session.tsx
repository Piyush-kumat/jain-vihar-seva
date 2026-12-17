import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Snapshot, User } from './api/schemas';

export type Session = {
  token: string;
  user: User;
};

type SessionValue = {
  session: Session | null;
  start: (token: string, snapshot: Snapshot) => void;
  clear: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

// The token lives only in this React state. There is deliberately no
// localStorage/sessionStorage persistence: a reload starts signed out.
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);

  const start = useCallback((token: string, snapshot: Snapshot) => {
    const user = snapshot.state.users.find(candidate => candidate.id === snapshot.currentUserId);
    if (user) setSession({ token, user });
  }, []);

  const clear = useCallback(() => setSession(null), []);
  const value = useMemo(() => ({ session, start, clear }), [session, start, clear]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider.');
  return value;
}
