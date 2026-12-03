"use client";

import { motion, useMotionValue, useTransform, type PanInfo } from "framer-motion";
import type { ImageItem } from "@/lib/types";

export type SwipeDir = "left" | "right";
/** Como a carta do topo sai da pilha: voto para um lado, ou "skip" (Pular). */
export type ExitKind = SwipeDir | "skip";

const DIST_THRESHOLD = 110; // px arrastados para confirmar o voto
const VELOCITY_THRESHOLD = 600; // px/s — um "flick" rápido também conta

// A saída depende do tipo, recebido via `custom` do <AnimatePresence>.
const variants = {
  exit: (kind: ExitKind) => {
    if (kind === "skip") {
      return { y: -40, scale: 0.94, opacity: 0, transition: { duration: 0.2 } };
    }
    const dist = typeof window === "undefined" ? 900 : window.innerWidth;
    return {
      x: kind === "right" ? dist : -dist,
      rotate: kind === "right" ? 18 : -18,
      opacity: 0,
      transition: { duration: 0.28, ease: "easeOut" as const },
    };
  },
};

interface Props {
  image: ImageItem;
  depth: number; // 0 = carta do topo
  onSwipe: (dir: SwipeDir) => void;
}

/**
 * Carta 100% quadrada (sem border-radius, sombra, gradiente ou texto sobre a imagem).
 * A imagem usa object-contain no maior espaço disponível: aparece inteira, sem cortes.
 * O nome do arquivo fica numa faixa separada, ABAIXO da imagem.
 * Durante o arraste, o retorno visual aparece na moldura (fora da imagem) e na faixa do nome.
 */
export function SwipeCard({ image, depth, onSwipe }: Props) {
  const isTop = depth === 0;
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-300, 300], [-8, 8]);
  // Moldura de 4px em volta da imagem: verde ← / transparente / vermelha →
  const frameColor = useTransform(
    x,
    [-DIST_THRESHOLD, 0, DIST_THRESHOLD],
    ["rgba(52,211,153,1)", "rgba(63,63,70,1)", "rgba(244,63,94,1)"],
  );
  const okOpacity = useTransform(x, [-DIST_THRESHOLD, -15], [1, 0]);
  const defectOpacity = useTransform(x, [15, DIST_THRESHOLD], [0, 1]);

  function handleDragEnd(_: unknown, info: PanInfo) {
    const { offset, velocity } = info;
    if (offset.x > DIST_THRESHOLD || velocity.x > VELOCITY_THRESHOLD) onSwipe("right");
    else if (offset.x < -DIST_THRESHOLD || velocity.x < -VELOCITY_THRESHOLD) onSwipe("left");
  }

  return (
    <motion.div
      className={`absolute inset-0 flex touch-none select-none flex-col ${isTop ? "cursor-grab" : "pointer-events-none"}`}
      style={{ x, rotate, zIndex: 10 - depth }}
      drag={isTop ? "x" : false}
      dragSnapToOrigin
      dragElastic={0.9}
      onDragEnd={handleDragEnd}
      initial={{ scale: 0.97, opacity: 0 }}
      animate={{ scale: 1 - depth * 0.03, y: depth * 8, opacity: 1 }}
      exit="exit"
      variants={variants}
      transition={{ type: "spring", stiffness: 340, damping: 30 }}
      whileDrag={{ cursor: "grabbing" }}
    >
      {/* Área da imagem: moldura colorida de 4px + imagem inteira (object-contain) */}
      <motion.div className="min-h-0 flex-1 p-1" style={{ backgroundColor: frameColor }}>
        <div className="h-full w-full bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem servida pela API local */}
          <img
            src={image.url}
            alt={image.filename}
            draggable={false}
            className="pointer-events-none h-full w-full object-contain grayscale" /* cinza também via CSS, por garantia */
          />
        </div>
      </motion.div>

      {/* Nome do arquivo: faixa separada, texto escuro em fundo claro */}
      <div className="relative flex h-9 shrink-0 items-center justify-center bg-zinc-100 px-3 font-mono text-sm text-zinc-900">
        <span className="truncate">{image.filename}</span>
        {isTop && (
          <>
            <motion.span
              style={{ opacity: okOpacity }}
              className="absolute left-3 bg-zinc-100 text-xs font-bold text-emerald-700"
            >
              ← SEM DEFEITO
            </motion.span>
            <motion.span
              style={{ opacity: defectOpacity }}
              className="absolute right-3 bg-zinc-100 text-xs font-bold text-rose-700"
            >
              COM DEFEITO →
            </motion.span>
          </>
        )}
      </div>
    </motion.div>
  );
}
