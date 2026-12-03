/** 0 = Sem defeito (swipe para a esquerda) · 1 = Com defeito (swipe para a direita) */
export type Vote = 0 | 1;

/** Imagem como sai do banco para a fila. `skipped` = o usuário já tinha pulado esta imagem. */
export interface QueueImage {
  id: number;
  filename: string;
  skipped: boolean;
}

/** Imagem como chega no navegador. */
export interface ImageItem extends QueueImage {
  url: string;
}

/** Progresso global. */
export interface Stats {
  totalImages: number;
  /** Imagens com os 3 votos (Gabriel, João Neto e Thiago). */
  completed: number;
  /** Votos dados por cada anotador (A/B/C). */
  votesByUser: Record<string, number>;
}

/** Ação revertida pelo Desfazer. */
export interface UndoneAction {
  kind: "vote" | "skip";
  vote: Vote | null;
  image: { id: number; filename: string };
}

// ----------------------------------------------------------------- respostas da API

/** POST /api/images */
export interface QueueResponse {
  images: ImageItem[];
  pending: number; // imagens ainda sem voto deste usuário (inclui as puladas)
  undoable: number; // ações que podem ser desfeitas
}

/** POST /api/vote e POST /api/skip */
export interface ActionResponse {
  ok: true;
  stats: Stats;
  undoable: number;
}

/** POST /api/undo */
export interface UndoResponse {
  undone: (UndoneAction & { image: ImageItem }) | null;
  stats: Stats;
  undoable: number;
}
