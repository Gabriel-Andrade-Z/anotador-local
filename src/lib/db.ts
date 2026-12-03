import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import type { RawVotesRow } from "./labels";
import type { QueueImage, Stats, UndoneAction, Vote } from "./types";
import { USERS, type UserId } from "./users";

/**
 * Caminhos configuráveis por variável de ambiente (.env.local ou ambiente do sistema).
 * Relativos são resolvidos a partir da raiz do projeto (pasta onde roda o `npm start`).
 *   DATABASE_PATH=./database.sqlite        (padrão)
 *   DATASET_DIR=./public/dataset_raw       (padrão)
 */
// turbopackIgnore: caminhos decididos em tempo de execução (não embutir a pasta inteira no build)
export const DB_PATH = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATABASE_PATH || "database.sqlite");
export const DATASET_DIR = path.resolve(
  /*turbopackIgnore: true*/ process.cwd(),
  process.env.DATASET_DIR || path.join("public", "dataset_raw"),
);

export class DbMissingError extends Error {
  constructor() {
    super(`Banco não encontrado em ${DB_PATH}. Rode: python scripts/ingest.py (ou ajuste DATABASE_PATH).`);
  }
}

/**
 * Tabelas auxiliares, criadas automaticamente no primeiro acesso (bancos antigos são migrados
 * sem perder nada — a tabela `images` e os votos não são alterados).
 *
 *  skips   : imagens que cada usuário pulou. Ficam fora da fila até acabarem as demais.
 *  actions : histórico de VOTOS e PULOS por usuário, usado pelo Desfazer (Ctrl+Z).
 *            undone_at  → ação já desfeita
 *            superseded → ação anterior sobre a mesma imagem (ex.: pulou e depois votou);
 *                         o Desfazer ignora, pois revertê-la não teria efeito visível.
 */
const MIGRATIONS = `
CREATE TABLE IF NOT EXISTS skips (
  user       TEXT    NOT NULL,
  image_id   INTEGER NOT NULL,
  skipped_at INTEGER NOT NULL,
  PRIMARY KEY (user, image_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS actions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user       TEXT    NOT NULL,
  image_id   INTEGER NOT NULL,
  kind       TEXT    NOT NULL CHECK (kind IN ('vote', 'skip')),
  vote       INTEGER CHECK (vote IN (0, 1)),
  created_at INTEGER NOT NULL,
  undone_at  INTEGER,
  superseded INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_actions_active ON actions (user, id) WHERE undone_at IS NULL AND superseded = 0;
CREATE INDEX IF NOT EXISTS idx_actions_image  ON actions (user, image_id);
`;

// Conexão única por processo (no `npm run dev`, sobrevive ao hot-reload).
const g = globalThis as unknown as { __anotadorDb?: Database.Database };

export function getDb(): Database.Database {
  if (g.__anotadorDb) return g.__anotadorDb;
  if (!fs.existsSync(DB_PATH)) throw new DbMissingError();
  const db = new Database(DB_PATH, { fileMustExist: true });
  db.pragma("journal_mode = WAL"); // leitores não bloqueiam o escritor (3 anotadores ao mesmo tempo)
  db.pragma("busy_timeout = 5000"); // se outro processo (ex.: ingest.py) estiver gravando, espera até 5 s
  db.pragma("synchronous = NORMAL"); // seguro com WAL e bem mais rápido nas gravações
  db.exec(MIGRATIONS);
  g.__anotadorDb = db;
  return db;
}

/** Nome da coluna vem SEMPRE da lista fixa USERS (nunca da requisição) — sem risco de SQL injection. */
function voteColumn(user: UserId): string {
  return USERS.find((u) => u.id === user)!.column;
}

const ALL_VOTED = USERS.map((u) => `${u.column} IS NOT NULL`).join(" AND ");
const ANY_VOTED = USERS.map((u) => `${u.column} IS NOT NULL`).join(" OR ");
/** Quantos votos a imagem já tem (0 a 3). */
const VOTE_COUNT = USERS.map((u) => `(${u.column} IS NOT NULL)`).join(" + ");

// Statements preparados uma vez por usuário (better-sqlite3 reaproveita o plano de execução).
type Stmts = ReturnType<typeof prepareFor>;
const stmtCache = new Map<UserId, Stmts>();

function prepareFor(user: UserId) {
  const db = getDb();
  const col = voteColumn(user);
  return {
    /**
     * Fila principal: pendentes deste usuário que ele NÃO pulou, priorizando quem tem
     * MENOS votos acumulados e, dentro do mesmo nível, em ordem ALEATÓRIA.
     * `exclude` = ids que o navegador já tem na pilha (JSON), para não repetir.
     */
    nextFresh: db.prepare(`
      SELECT i.id, i.filename
        FROM images i
       WHERE i.${col} IS NULL
         AND NOT EXISTS (SELECT 1 FROM skips s WHERE s.user = @user AND s.image_id = i.id)
         AND i.id NOT IN (SELECT value FROM json_each(@exclude))
       ORDER BY (${VOTE_COUNT}) ASC, RANDOM()
       LIMIT @limit`),
    /** Puladas (ainda sem voto deste usuário), da mais antiga para a mais recente. */
    nextSkipped: db.prepare(`
      SELECT i.id, i.filename
        FROM skips s
        JOIN images i ON i.id = s.image_id
       WHERE s.user = @user
         AND i.${col} IS NULL
         AND i.id NOT IN (SELECT value FROM json_each(@exclude))
       ORDER BY s.skipped_at ASC, s.image_id ASC
       LIMIT @limit`),
    countPending: db.prepare(`SELECT COUNT(*) AS n FROM images WHERE ${col} IS NULL`),
    isPending: db.prepare(`SELECT ${col} IS NULL AS pending FROM images WHERE id = ?`),
    setVote: db.prepare(`UPDATE images SET ${col} = ? WHERE id = ?`),
    clearVote: db.prepare(`UPDATE images SET ${col} = NULL WHERE id = ?`),
  };
}

function stmts(user: UserId): Stmts {
  let s = stmtCache.get(user);
  if (!s) {
    s = prepareFor(user);
    stmtCache.set(user, s);
  }
  return s;
}

// Statements que não dependem do usuário.
const shared = () => {
  const db = getDb();
  return {
    imageById: db.prepare("SELECT id, filename FROM images WHERE id = ?"),
    upsertSkip: db.prepare(`
      INSERT INTO skips (user, image_id, skipped_at) VALUES (?, ?, ?)
      ON CONFLICT (user, image_id) DO UPDATE SET skipped_at = excluded.skipped_at`),
    deleteSkip: db.prepare("DELETE FROM skips WHERE user = ? AND image_id = ?"),
    supersede: db.prepare(`
      UPDATE actions SET superseded = 1
       WHERE user = ? AND image_id = ? AND undone_at IS NULL AND superseded = 0`),
    logAction: db.prepare(
      "INSERT INTO actions (user, image_id, kind, vote, created_at) VALUES (?, ?, ?, ?, ?)",
    ),
    lastAction: db.prepare(`
      SELECT id, image_id, kind, vote FROM actions
       WHERE user = ? AND undone_at IS NULL AND superseded = 0
       ORDER BY id DESC LIMIT 1`),
    markUndone: db.prepare("UPDATE actions SET undone_at = ? WHERE id = ?"),
    countUndoable: db.prepare(
      "SELECT COUNT(*) AS n FROM actions WHERE user = ? AND undone_at IS NULL AND superseded = 0",
    ),
  };
};
let sharedCache: ReturnType<typeof shared> | null = null;
const S = () => (sharedCache ??= shared());

// --------------------------------------------------------------------------- FILA

/**
 * Próximas imagens para o usuário: primeiro as não puladas (menos votos + aleatório);
 * se faltarem, completa com as puladas (mais antigas primeiro).
 */
export function nextImages(user: UserId, exclude: number[], limit: number): QueueImage[] {
  const s = stmts(user);
  const params = { user, exclude: JSON.stringify(exclude), limit };
  const fresh = s.nextFresh.all(params) as { id: number; filename: string }[];
  const out: QueueImage[] = fresh.map((r) => ({ ...r, skipped: false }));
  if (out.length < limit) {
    const skipped = s.nextSkipped.all({ ...params, limit: limit - out.length }) as { id: number; filename: string }[];
    out.push(...skipped.map((r) => ({ ...r, skipped: true })));
  }
  return out;
}

export function countPending(user: UserId): number {
  return (stmts(user).countPending.get() as { n: number }).n;
}

export function countUndoable(user: UserId): number {
  return (S().countUndoable.get(user) as { n: number }).n;
}

// --------------------------------------------------------------------------- AÇÕES
// Cada ação é uma transação: voto/pulo + histórico gravam juntos ou nada é gravado.

export type ActionResult = "ok" | "not_found" | "already_voted";

/** Grava o voto e registra no histórico. Um voto encerra qualquer pulo daquela imagem. */
export function recordVote(user: UserId, imageId: number, vote: Vote): ActionResult {
  return getDb().transaction((): ActionResult => {
    if (!S().imageById.get(imageId)) return "not_found";
    stmts(user).setVote.run(vote, imageId);
    S().deleteSkip.run(user, imageId);
    S().supersede.run(user, imageId);
    S().logAction.run(user, imageId, "vote", vote, Date.now());
    return "ok";
  })();
}

/**
 * Registra um PULO: a imagem sai da fila até acabarem as demais pendentes.
 * `log=false` é usado só na migração das puladas antigas (salvas no navegador).
 */
export function recordSkip(user: UserId, imageId: number, log = true): ActionResult {
  return getDb().transaction((): ActionResult => {
    const row = stmts(user).isPending.get(imageId) as { pending: number } | undefined;
    if (!row) return "not_found";
    if (!row.pending) return "already_voted";
    S().upsertSkip.run(user, imageId, Date.now());
    if (log) {
      S().supersede.run(user, imageId); // pulo repetido da mesma imagem: vale só o mais recente
      S().logAction.run(user, imageId, "skip", null, Date.now());
    }
    return "ok";
  })();
}

/**
 * Desfaz a ÚLTIMA ação ativa do usuário:
 *  - voto → coluna do usuário volta a NULL;
 *  - pulo → a imagem sai da tabela `skips` (volta à fila normal).
 * Em ambos os casos a ação é marcada como desfeita no histórico.
 * Retorna a imagem, para o navegador colocá-la no topo da pilha, ou null se não há o que desfazer.
 */
export function undoLast(user: UserId): UndoneAction | null {
  return getDb().transaction((): UndoneAction | null => {
    const last = S().lastAction.get(user) as
      | { id: number; image_id: number; kind: "vote" | "skip"; vote: Vote | null }
      | undefined;
    if (!last) return null;
    if (last.kind === "vote") stmts(user).clearVote.run(last.image_id);
    else S().deleteSkip.run(user, last.image_id);
    S().markUndone.run(Date.now(), last.id);
    const image = S().imageById.get(last.image_id) as { id: number; filename: string };
    return { kind: last.kind, vote: last.vote, image };
  })();
}

// --------------------------------------------------------------------------- CONSULTAS

export function getFilename(imageId: number): string | null {
  const row = S().imageById.get(imageId) as { filename: string } | undefined;
  return row?.filename ?? null;
}

/** Progresso. Uma imagem só conta como CONCLUÍDA quando os 3 anotadores votaram. */
export function getStats(): Stats {
  const perUser = USERS.map((u) => `COUNT(${u.column}) AS ${u.id}`).join(", ");
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN ${ALL_VOTED} THEN 1 ELSE 0 END), 0) AS completed,
              ${perUser}
         FROM images`,
    )
    .get() as Record<string, number>;
  return {
    totalImages: row.total,
    completed: row.completed,
    votesByUser: Object.fromEntries(USERS.map((u) => [u.id, row[u.id]])),
  };
}

/**
 * Imagens para a exportação.
 *  - padrão (partial=true): todas com PELO MENOS 1 voto
 *  - partial=false: só as com os 3 votos
 */
export function listForExport(partial = true): RawVotesRow[] {
  const where = partial ? ANY_VOTED : ALL_VOTED;
  return getDb()
    .prepare(`SELECT filename, userA_vote, userB_vote, userC_vote FROM images WHERE ${where} ORDER BY filename`)
    .all() as RawVotesRow[];
}
