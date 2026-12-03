"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { Stats } from "@/lib/types";

interface ProgressState {
  stats: Stats | null;
  /** Usado pelo SwipeDeck: cada voto já devolve o progresso atualizado. */
  setStats: (s: Stats) => void;
  refresh: () => void;
}

const ProgressContext = createContext<ProgressState | null>(null);

export function useProgress() {
  const ctx = useContext(ProgressContext);
  if (!ctx) throw new Error("useProgress precisa estar dentro de <ProgressProvider>");
  return ctx;
}

// Atualização periódica para ver o avanço dos colegas. Espaçada de propósito:
// o plano grátis do ngrok tem limite mensal de requisições.
const POLL_MS = 60_000;

export function ProgressProvider({ children }: { children: React.ReactNode }) {
  const [stats, setStats] = useState<Stats | null>(null);

  const refresh = useCallback(() => {
    api<Stats>("/api/stats").then(setStats).catch(console.error);
  }, []);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const id = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [refresh]);

  return <ProgressContext.Provider value={{ stats, setStats, refresh }}>{children}</ProgressContext.Provider>;
}
