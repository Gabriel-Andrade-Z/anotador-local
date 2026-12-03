"use client";

import { useEffect, useRef } from "react";

export interface ShortcutHandlers {
  onLeft?: () => void; // ← Sem defeito
  onRight?: () => void; // → Com defeito
  onSkip?: () => void; // ↓ Pular
  onUndo?: () => void; // Ctrl/⌘+Z ou Backspace
}

/**
 * Atalhos de teclado da tela de classificação.
 *  ←  sem defeito · →  com defeito · ↓  pular · Ctrl+Z / ⌘+Z / Backspace  desfazer
 *
 * - Ignora teclas digitadas em campos de texto.
 * - Ignora a repetição automática de tecla segurada (um voto por pressionamento).
 * - Os handlers ficam num ref: o listener é registrado uma única vez e sempre chama
 *   a versão mais recente das funções.
 */
export function useShortcuts(handlers: ShortcutHandlers, enabled = true) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    if (!enabled) return;
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.repeat) return;

      const h = ref.current;
      const isUndo = e.key === "Backspace" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z");

      if (isUndo) {
        e.preventDefault();
        h.onUndo?.();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        h.onLeft?.();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        h.onRight?.();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        h.onSkip?.();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
