"use client";

import { AnimatePresence } from "framer-motion";
import { useAnnotationQueue } from "@/hooks/useAnnotationQueue";
import { useShortcuts } from "@/hooks/useShortcuts";
import type { UserId } from "@/lib/users";
import { SwipeCard } from "./SwipeCard";

const VISIBLE = 2; // cartas renderizadas (topo + a de trás)

/** Tela de classificação: só interface. Regras de fila/votos/desfazer em useAnnotationQueue. */
export function SwipeDeck({ user }: { user: UserId }) {
  const deck = useAnnotationQueue(user);
  const { queue, top, loading, empty, pending, canUndo, reviewingSkipped, exitKind, error, notice } = deck;

  useShortcuts({
    onLeft: () => deck.vote("left"),
    onRight: () => deck.vote("right"),
    onSkip: deck.skip,
    onUndo: deck.undo,
  });

  const showLoading = !error && queue.length === 0 && !empty && loading;

  return (
    <div className="flex h-full flex-col items-center gap-3">
      {(error || notice) && (
        <div
          className={`w-full max-w-xl border px-3 py-2 text-sm ${
            error ? "border-rose-800 bg-rose-950/60 text-rose-200" : "border-amber-800 bg-amber-950/50 text-amber-200"
          }`}
        >
          {error ?? notice}
          {error && (
            <button onClick={deck.reload} className="ml-2 underline">
              tentar de novo
            </button>
          )}
        </div>
      )}

      {/* Palco: ocupa todo o espaço livre; a imagem é ajustada dentro dele sem cortes */}
      <div className="relative min-h-[260px] w-full max-w-6xl flex-1">
        {showLoading && <DeckMessage>Carregando imagens…</DeckMessage>}
        {empty && (
          <DeckMessage>
            <span className="text-3xl">🎉</span>
            <span className="font-medium text-zinc-200">Você classificou todas as imagens!</span>
            <button
              onClick={deck.reload}
              className="mt-2 border border-zinc-600 px-3 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              Verificar novamente
            </button>
          </DeckMessage>
        )}
        <AnimatePresence custom={exitKind} initial={false}>
          {queue
            .slice(0, VISIBLE)
            .map((e, depth) => <SwipeCard key={e.key} image={e.image} depth={depth} onSwipe={deck.vote} />)
            .reverse()}
        </AnimatePresence>
      </div>

      {/* Controles */}
      <div className="flex w-full max-w-xl items-stretch justify-center gap-2 sm:gap-3">
        <button
          onClick={() => deck.vote("left")}
          disabled={!top}
          className="flex flex-1 flex-col items-center justify-center rounded-full border-2 border-emerald-500 py-2 text-emerald-400 transition hover:bg-emerald-500/10 disabled:opacity-30"
        >
          <span className="whitespace-nowrap text-xs font-bold sm:text-sm">← Sem defeito</span>
          <span className="text-[10px] text-emerald-500/80">salva 0</span>
        </button>
        <button
          onClick={deck.undo}
          disabled={!canUndo}
          title="Desfazer o último voto ou pulo (Ctrl+Z)"
          className="flex w-16 shrink-0 flex-col items-center justify-center rounded-full border border-zinc-600 py-2 text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-30 sm:w-20"
        >
          <span className="text-base leading-none">↺</span>
          <span className="text-[11px]">Desfazer</span>
        </button>
        <button
          onClick={deck.skip}
          disabled={!top}
          title="Pular: decidir depois (↓). Não grava voto."
          className="flex w-16 shrink-0 flex-col items-center justify-center rounded-full border border-zinc-600 py-2 text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-30 sm:w-20"
        >
          <span className="text-base leading-none">⤼</span>
          <span className="text-[11px]">Pular</span>
        </button>
        <button
          onClick={() => deck.vote("right")}
          disabled={!top}
          className="flex flex-1 flex-col items-center justify-center rounded-full border-2 border-rose-500 py-2 text-rose-400 transition hover:bg-rose-500/10 disabled:opacity-30"
        >
          <span className="whitespace-nowrap text-xs font-bold sm:text-sm">Com defeito →</span>
          <span className="text-[10px] text-rose-500/80">salva 1</span>
        </button>
      </div>

      <p className="flex flex-wrap justify-center gap-x-2 text-center text-xs text-zinc-500">
        {pending !== null && <span className="tabular-nums">{pending.toLocaleString("pt-BR")} pendentes para você</span>}
        {reviewingSkipped && <span className="font-medium text-amber-400">· revendo imagens puladas</span>}
        <span className="hidden sm:inline">· Teclado: ← → votar · ↓ pular · Ctrl+Z desfazer</span>
        {top && (
          <a href={`${top.image.url}&original=1`} target="_blank" rel="noreferrer" className="text-zinc-300 underline">
            abrir original
          </a>
        )}
      </p>
    </div>
  );
}

function DeckMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 border border-dashed border-zinc-700 text-center text-sm text-zinc-400">
      {children}
    </div>
  );
}
