"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ExitKind, SwipeDir } from "@/components/SwipeCard";
import { useProgress } from "@/components/ProgressProvider";
import { createSerialQueue, post } from "@/lib/client";
import type { ActionResponse, ImageItem, QueueResponse, UndoResponse, Vote } from "@/lib/types";
import type { UserId } from "@/lib/users";

const PAGE_SIZE = 40; // imagens buscadas por vez
const REFILL_AT = 6; // busca mais quando a pilha local tiver menos que isso
const PRELOAD = 6; // imagens pré-carregadas à frente

/**
 * Entrada da pilha local. A `key` é ÚNICA a cada vez que a imagem entra na pilha
 * (busca ou Desfazer): o <AnimatePresence> sempre monta a carta do zero, centralizada,
 * mesmo que a versão anterior ainda esteja animando a saída.
 */
export interface Entry {
  key: string;
  image: ImageItem;
}

/**
 * Estado e ações da tela de classificação.
 *
 * Fonte da verdade = SQLite. O navegador só guarda a pilha que está exibindo.
 *  - Fila: POST /api/images (não puladas → menos votos primeiro → aleatório; depois as puladas).
 *  - Votar: POST /api/vote · Pular: POST /api/skip · Desfazer: POST /api/undo
 *    (o servidor sabe qual foi a última ação — voto ou pulo — e a reverte).
 *  - Tudo passa por uma fila serial, então o servidor recebe as ações na ordem exata.
 *  - Votar e pular atualizam a tela na hora (otimista); se o servidor recusar, a imagem volta.
 */
export function useAnnotationQueue(user: UserId) {
  const { setStats } = useProgress();

  const [queue, setQueueState] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [exhausted, setExhaustedState] = useState(false);
  const [pending, setPending] = useState<number | null>(null);
  const [undoable, setUndoable] = useState(0);
  const [queuedActions, setQueuedActions] = useState(0); // votos/pulos ainda a caminho do servidor
  const [exitKind, setExitKind] = useState<ExitKind>("right");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Refs = valores síncronos (teclas muito rápidas não leem estado desatualizado).
  const queueRef = useRef<Entry[]>([]);
  const exhaustedRef = useRef(false);
  /**
   * Imagens com VOTO ainda não confirmado: ficam fora das buscas para não voltarem à pilha.
   * (Pulos não entram aqui: a busca seguinte já roda depois do pulo gravado, pela fila
   * serial, e o servidor devolve a pulada no fim — é assim que ela reaparece na vez dela.)
   */
  const votesInFlight = useRef(new Set<number>());
  const fetching = useRef(false);
  const keySeq = useRef(0);
  const [enqueue] = useState(createSerialQueue); // uma fila serial por pilha (por usuário)

  const setQueue = useCallback((fn: (q: Entry[]) => Entry[]) => {
    queueRef.current = fn(queueRef.current);
    setQueueState(queueRef.current);
  }, []);

  const setExhausted = useCallback((v: boolean) => {
    exhaustedRef.current = v;
    setExhaustedState(v);
  }, []);

  const makeEntry = useCallback((image: ImageItem): Entry => {
    keySeq.current += 1;
    return { key: `${image.id}-${keySeq.current}`, image };
  }, []);

  const trackAction = useCallback(<T,>(p: Promise<T>) => {
    setQueuedActions((n) => n + 1);
    return p.finally(() => setQueuedActions((n) => n - 1));
  }, []);

  // ------------------------------------------------------------------ BUSCAR
  const loadMore = useCallback(() => {
    if (fetching.current) return;
    fetching.current = true;
    enqueue(() =>
      post<QueueResponse>("/api/images", {
        user,
        limit: PAGE_SIZE,
        // calculado na hora do envio: inclui o que entrou na pilha enquanto esperava na fila
        exclude: [...queueRef.current.map((e) => e.image.id), ...votesInFlight.current],
      }),
    )
      .then((data) => {
        const known = new Set(queueRef.current.map((e) => e.image.id));
        const fresh = data.images.filter((img) => !known.has(img.id) && !votesInFlight.current.has(img.id));
        setQueue((q) => [...q, ...fresh.map(makeEntry)]);
        setPending(data.pending);
        setUndoable(data.undoable);
        setExhausted(data.images.length < PAGE_SIZE);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Falha ao carregar imagens."))
      .finally(() => {
        fetching.current = false;
        setLoading(false);
      });
  }, [user, enqueue, setQueue, setExhausted, makeEntry]);

  // Início: migra as puladas antigas (que ficavam só no navegador) para o SQLite e busca a fila.
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const oldSkips = JSON.parse(localStorage.getItem(`anotador:pulados:${user}`) || "[]") as { id: number }[];
        for (const { id } of oldSkips) {
          enqueue(() => post("/api/skip", { user, imageId: id, silent: true })).catch(() => {});
        }
        localStorage.removeItem(`anotador:pulados:${user}`);
        localStorage.removeItem(`anotador:historico:${user}`); // histórico agora fica no banco
      } catch {}
      loadMore();
    }, 0);
    return () => clearTimeout(t);
  }, [user, enqueue, loadMore]);

  // Reabastece quando a pilha estiver acabando.
  useEffect(() => {
    if (!loading && !exhausted && queue.length < REFILL_AT) {
      const t = setTimeout(loadMore, 0);
      return () => clearTimeout(t);
    }
  }, [queue.length, loading, exhausted, loadMore]);

  // Pré-carrega as próximas imagens: a troca de carta fica instantânea.
  useEffect(() => {
    queue.slice(0, PRELOAD).forEach((e) => {
      const el = new Image();
      el.src = e.image.url;
    });
  }, [queue]);

  /** Devolve uma imagem ao TOPO da pilha (carta nova). */
  const putOnTop = useCallback(
    (image: ImageItem) => setQueue((q) => [makeEntry(image), ...q.filter((e) => e.image.id !== image.id)]),
    [setQueue, makeEntry],
  );

  // ------------------------------------------------------------------ VOTAR
  const vote = useCallback(
    (dir: SwipeDir) => {
      const top = queueRef.current[0];
      if (!top) return;
      const { image } = top;
      const value: Vote = dir === "right" ? 1 : 0;

      setNotice(null);
      setExitKind(dir);
      setQueue((q) => q.slice(1));
      setPending((p) => (p === null ? p : Math.max(0, p - 1)));
      votesInFlight.current.add(image.id);

      trackAction(enqueue(() => post<ActionResponse>("/api/vote", { user, imageId: image.id, vote: value })))
        .then((r) => {
          setStats(r.stats);
          setUndoable(r.undoable);
        })
        .catch((err) => {
          putOnTop(image);
          setPending((p) => (p === null ? p : p + 1));
          setError(`O voto em ${image.filename} não foi salvo (${err instanceof Error ? err.message : "erro"}). A imagem voltou.`);
        })
        .finally(() => votesInFlight.current.delete(image.id));
    },
    [user, enqueue, setQueue, putOnTop, setStats, trackAction],
  );

  // ------------------------------------------------------------------ PULAR
  /** Nada é votado. A imagem só volta depois de todas as outras pendentes (controle no SQLite). */
  const skip = useCallback(() => {
    const q = queueRef.current;
    const top = q[0];
    if (!top) return;
    if (q.length === 1 && exhaustedRef.current) {
      setNotice("Esta é a única imagem que falta para você — não há outra para mostrar antes dela.");
      return;
    }
    const { image } = top;

    setNotice(null);
    setExitKind("skip");
    setQueue((cur) => cur.slice(1));
    setExhausted(false); // garante que a pulada seja buscada de novo quando a vez dela chegar

    trackAction(enqueue(() => post<ActionResponse>("/api/skip", { user, imageId: image.id })))
      .then((r) => setUndoable(r.undoable))
      .catch((err) => {
        putOnTop(image);
        setError(`Não foi possível pular ${image.filename} (${err instanceof Error ? err.message : "erro"}).`);
      });
  }, [user, enqueue, setQueue, setExhausted, putOnTop, trackAction]);

  // ------------------------------------------------------------------ DESFAZER
  /**
   * Desfaz a ÚLTIMA ação (voto ou pulo) registrada no SQLite e devolve a imagem ao topo.
   * Entra na fila serial: se ainda houver um voto/pulo a caminho, ele é gravado primeiro.
   */
  const undo = useCallback(() => {
    setNotice(null);
    setError(null);
    enqueue(() => post<UndoResponse>("/api/undo", { user }))
      .then((r) => {
        setStats(r.stats);
        setUndoable(r.undoable);
        if (!r.undone) {
          setNotice("Não há nada para desfazer.");
          return;
        }
        putOnTop(r.undone.image);
        if (r.undone.kind === "vote") setPending((p) => (p === null ? p : p + 1));
      })
      .catch((err) => setError(`Não foi possível desfazer (${err instanceof Error ? err.message : "erro"}).`));
  }, [user, enqueue, putOnTop, setStats]);

  const reload = useCallback(() => {
    setError(null);
    setExhausted(false);
    loadMore();
  }, [setExhausted, loadMore]);

  const top = queue[0];
  return {
    queue,
    top,
    loading,
    empty: !loading && queue.length === 0 && exhausted,
    pending,
    canUndo: undoable > 0 || queuedActions > 0,
    reviewingSkipped: Boolean(top?.image.skipped),
    exitKind,
    error,
    notice,
    vote,
    skip,
    undo,
    reload,
  };
}
