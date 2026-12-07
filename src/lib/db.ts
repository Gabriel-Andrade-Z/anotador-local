import postgres from "postgres";
import path from "node:path";
import dns from "node:dns";
import type { RawVotesRow } from "./labels";
import type { QueueImage, Stats, UndoneAction, Vote } from "./types";
import { USERS, type UserId } from "./users";

// Força o Node.js a resolver hostnames em IPv4
dns.setDefaultResultOrder("ipv4first");

export const DATASET_DIR = path.resolve(
  /*turbopackIgnore: true*/ process.cwd(),
  process.env.DATASET_DIR || path.join("public", "dataset_raw"),
);

export class DbMissingError extends Error {
  constructor() {
    super(`Erro de conexão com o banco de dados. Verifique a variável DATABASE_URL.`);
  }
}

const connectionString =
  process.env.DATABASE_URL ||
  "postgresql://postgres.ecyixzvetujggxroqayl:PDCmov2627ABC@aws-0-us-west-2.pooler.supabase.com:6543/postgres";

const g = globalThis as unknown as { __anotadorSql?: postgres.Sql };

export function getSql(): postgres.Sql {
  if (g.__anotadorSql) return g.__anotadorSql;

  const sql = postgres(connectionString, {
    ssl: "require",
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
    fetch_types: false,
    prepare: false, // OBRIGATÓRIO para funcionar com o Transaction Pooler (porta 6543)
  });

  g.__anotadorSql = sql;
  return sql;
}

function voteColumn(user: UserId): string {
  return USERS.find((u) => u.id === user)!.column;
}

// --------------------------------------------------------------------------- FILA

export async function nextImages(user: UserId, exclude: number[], limit: number): Promise<QueueImage[]> {
  const sql = getSql();
  const col = voteColumn(user);

  const fresh = await sql<{ id: number; filename: string }[]>`
    SELECT i.id, i.filename
      FROM images i
     WHERE i.${sql(col)} IS NULL
       AND NOT EXISTS (SELECT 1 FROM skips s WHERE s.user_id = ${user} AND s.image_id = i.id)
       AND i.id NOT IN ${sql(exclude.length > 0 ? exclude : [-1])}
     ORDER BY (
       (CASE WHEN i."userA_vote" IS NOT NULL THEN 1 ELSE 0 END) +
       (CASE WHEN i."userB_vote" IS NOT NULL THEN 1 ELSE 0 END) +
       (CASE WHEN i."userC_vote" IS NOT NULL THEN 1 ELSE 0 END)
     ) ASC, RANDOM()
     LIMIT ${limit}
  `;

  const out: QueueImage[] = fresh.map((r) => ({ ...r, skipped: false }));

  if (out.length < limit) {
    const remaining = limit - out.length;
    const skipped = await sql<{ id: number; filename: string }[]>`
      SELECT i.id, i.filename
        FROM skips s
        JOIN images i ON i.id = s.image_id
       WHERE s.user_id = ${user}
         AND i.${sql(col)} IS NULL
         AND i.id NOT IN ${sql(exclude.length > 0 ? exclude : [-1])}
       ORDER BY s.skipped_at ASC, s.image_id ASC
       LIMIT ${remaining}
    `;
    out.push(...skipped.map((r) => ({ ...r, skipped: true })));
  }

  return out;
}

export async function countPending(user: UserId): Promise<number> {
  const sql = getSql();
  const col = voteColumn(user);
  const [row] = await sql`SELECT COUNT(*)::int AS n FROM images WHERE ${sql(col)} IS NULL`;
  return row.n;
}

export async function countUndoable(user: UserId): Promise<number> {
  const sql = getSql();
  const [row] = await sql`
    SELECT COUNT(*)::int AS n FROM actions 
     WHERE user_id = ${user} AND undone_at IS NULL AND superseded = 0
  `;
  return row.n;
}

// --------------------------------------------------------------------------- AÇÕES

export type ActionResult = "ok" | "not_found" | "already_voted";

export async function recordVote(user: UserId, imageId: number, vote: Vote): Promise<ActionResult> {
  const sql = getSql();
  const col = voteColumn(user);

  return await sql.begin(async (tx) => {
    const [img] = await tx`SELECT id FROM images WHERE id = ${imageId}`;
    if (!img) return "not_found";

    await tx`UPDATE images SET ${tx(col)} = ${vote} WHERE id = ${imageId}`;
    await tx`DELETE FROM skips WHERE user_id = ${user} AND image_id = ${imageId}`;
    await tx`
      UPDATE actions SET superseded = 1
       WHERE user_id = ${user} AND image_id = ${imageId} AND undone_at IS NULL AND superseded = 0
    `;
    await tx`
      INSERT INTO actions (user_id, image_id, kind, vote, created_at)
      VALUES (${user}, ${imageId}, 'vote', ${vote}, ${Date.now()})
    `;
    return "ok";
  });
}

export async function recordSkip(user: UserId, imageId: number, log = true): Promise<ActionResult> {
  const sql = getSql();
  const col = voteColumn(user);

  return await sql.begin(async (tx) => {
    const [row] = await tx`SELECT ${tx(col)} IS NULL AS pending FROM images WHERE id = ${imageId}`;
    if (!row) return "not_found";
    if (!row.pending) return "already_voted";

    await tx`
      INSERT INTO skips (user_id, image_id, skipped_at)
      VALUES (${user}, ${imageId}, ${Date.now()})
      ON CONFLICT (user_id, image_id) DO UPDATE SET skipped_at = EXCLUDED.skipped_at
    `;

    if (log) {
      await tx`
        UPDATE actions SET superseded = 1
         WHERE user_id = ${user} AND image_id = ${imageId} AND undone_at IS NULL AND superseded = 0
      `;
      await tx`
        INSERT INTO actions (user_id, image_id, kind, vote, created_at)
        VALUES (${user}, ${imageId}, 'skip', NULL, ${Date.now()})
      `;
    }
    return "ok";
  });
}

export async function undoLast(user: UserId): Promise<UndoneAction | null> {
  const sql = getSql();
  const col = voteColumn(user);

  return await sql.begin(async (tx) => {
    const [last] = await tx<{ id: number; image_id: number; kind: "vote" | "skip"; vote: Vote | null }[]>`
      SELECT id, image_id, kind, vote FROM actions
       WHERE user_id = ${user} AND undone_at IS NULL AND superseded = 0
       ORDER BY id DESC LIMIT 1
    `;
    if (!last) return null;

    if (last.kind === "vote") {
      await tx`UPDATE images SET ${tx(col)} = NULL WHERE id = ${last.image_id}`;
    } else {
      await tx`DELETE FROM skips WHERE user_id = ${user} AND image_id = ${last.image_id}`;
    }

    await tx`UPDATE actions SET undone_at = ${Date.now()} WHERE id = ${last.id}`;
    const [image] = await tx<{ id: number; filename: string }[]>`
      SELECT id, filename FROM images WHERE id = ${last.image_id}
    `;

    return { kind: last.kind, vote: last.vote, image };
  });
}

// --------------------------------------------------------------------------- CONSULTAS

export async function getFilename(imageId: number): Promise<string | null> {
  const sql = getSql();
  const [row] = await sql<{ filename: string }[]>`SELECT filename FROM images WHERE id = ${imageId}`;
  return row?.filename ?? null;
}

export async function getStats(): Promise<Stats> {
  const sql = getSql();
  const [row] = await sql`
    SELECT COUNT(*)::int AS total,
           COALESCE(SUM(CASE WHEN "userA_vote" IS NOT NULL OR "userB_vote" IS NOT NULL OR "userC_vote" IS NOT NULL THEN 1 ELSE 0 END), 0)::int AS completed,
           COUNT("userA_vote")::int AS user_a_count,
           COUNT("userB_vote")::int AS user_b_count,
           COUNT("userC_vote")::int AS user_c_count
      FROM images
  `;

  return {
    totalImages: row.total,
    completed: row.completed,
    votesByUser: {
      A: row.user_a_count,
      B: row.user_b_count,
      C: row.user_c_count,
      userA: row.user_a_count,
      userB: row.user_b_count,
      userC: row.user_c_count,
      userA_vote: row.user_a_count,
      userB_vote: row.user_b_count,
      userC_vote: row.user_c_count,
    } as unknown as Record<UserId, number>,
  };
}

export async function listForExport(partial = true): Promise<RawVotesRow[]> {
  const sql = getSql();
  if (partial) {
    return await sql<RawVotesRow[]>`
      SELECT filename, "userA_vote", "userB_vote", "userC_vote"
        FROM images
       WHERE "userA_vote" IS NOT NULL OR "userB_vote" IS NOT NULL OR "userC_vote" IS NOT NULL
       ORDER BY filename
    `;
  }
  return await sql<RawVotesRow[]>`
    SELECT filename, "userA_vote", "userB_vote", "userC_vote"
      FROM images
     WHERE "userA_vote" IS NOT NULL AND "userB_vote" IS NOT NULL AND "userC_vote" IS NOT NULL
     ORDER BY filename
  `;
}