"use client";

import { USERS } from "@/lib/users";
import { useProgress } from "./ProgressProvider";

/**
 * Barra de progresso GLOBAL = imagens CONCLUÍDAS (os 3 votaram) / total.
 * Os números por pessoa ficam ao lado, só como referência.
 */
export function Footer() {
  const { stats } = useProgress();
  const pct = stats?.totalImages ? Math.min(100, (stats.completed / stats.totalImages) * 100) : 0;
  const nf = (n: number) => n.toLocaleString("pt-BR");

  return (
    <footer className="shrink-0 border-t border-zinc-800 bg-zinc-950">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap justify-between gap-x-4 text-xs text-zinc-400">
            <span>
              Concluídas (3 votos){" "}
              {stats && (
                <span className="tabular-nums text-zinc-100">
                  {nf(stats.completed)}/{nf(stats.totalImages)} · {pct.toFixed(1)}%
                </span>
              )}
            </span>
            {stats && (
              <span className="tabular-nums">
                {USERS.map((u) => `${u.label}: ${nf(stats.votesByUser[u.id] ?? 0)}`).join(" · ")}
              </span>
            )}
          </div>
          <div className="h-2 overflow-hidden bg-zinc-800">
            <div className="h-full bg-amber-400 transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {/* Download direto do servidor: o navegador mostra o progresso do arquivo. */}
        <a
          href="/api/export"
          download
          title="Baixa as imagens com pelo menos 1 voto + labels.csv (voto1, voto2, voto3, classe)"
          className="shrink-0 bg-zinc-100 px-4 py-2 text-center text-sm font-semibold text-zinc-900 transition hover:bg-white"
        >
          Exportar Dataset (.zip)
        </a>
      </div>
    </footer>
  );
}
