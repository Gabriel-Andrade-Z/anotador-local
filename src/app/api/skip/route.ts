import { handleError, jsonError, readBody } from "@/lib/api";
import { countUndoable, getStats, recordSkip } from "@/lib/db";
import type { ActionResponse } from "@/lib/types";

/**
 * POST /api/skip
 * Body: { "user": "A", "imageId": 12, "silent"?: true }
 * Pula a imagem: nenhum voto é gravado; ela só volta à fila depois de todas as
 * outras pendentes. A ação entra no histórico (o Desfazer pode revertê-la).
 * `silent: true` (uso interno) migra puladas antigas sem entrar no histórico.
 */
export async function POST(req: Request) {
  const parsed = await readBody<{ silent?: unknown }>(req, { imageId: true });
  if (!parsed.ok) return parsed.res;
  const { user, imageId, body } = parsed;

  try {
    const result = recordSkip(user, imageId, body.silent !== true);
    if (result === "not_found") return jsonError(404, "Imagem não encontrada.");
    if (result === "already_voted") return jsonError(409, "Você já votou nesta imagem.");
    const res: ActionResponse = { ok: true, stats: getStats(), undoable: countUndoable(user) };
    return Response.json(res);
  } catch (err) {
    return handleError(err);
  }
}
