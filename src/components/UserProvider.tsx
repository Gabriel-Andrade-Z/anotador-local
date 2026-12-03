"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { isUserId, STORAGE_KEY, type UserId } from "@/lib/users";

interface UserState {
  user: UserId | null;
  /** false até ler o localStorage (evita "piscar" a tela de seleção). */
  ready: boolean;
  selectUser: (id: UserId) => void;
  clearUser: () => void;
}

const UserContext = createContext<UserState | null>(null);

export function useUser() {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useUser precisa estar dentro de <UserProvider>");
  return ctx;
}

function readStored(): UserId | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return isUserId(v) ? v : null;
  } catch {
    return null;
  }
}

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserId | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setUser(readStored());
      setReady(true);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const selectUser = useCallback((id: UserId) => {
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {}
    setUser(id);
  }, []);

  const clearUser = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
    setUser(null);
  }, []);

  return <UserContext.Provider value={{ user, ready, selectUser, clearUser }}>{children}</UserContext.Provider>;
}
