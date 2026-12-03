import { handleError, jsonError, readBody } from "@/lib/api";
import { countUndoable, getStats, recordVote } from "@/lib/db";
import type { ActionResponse } from "@/lib/types";

/**
 * POST /api/vote
 * Body: { "user": "A", "imageId": 12, "vote": 0 | 1 }
 *   0 = sem defeito · 1 = com defeito
 * Grava o voto e registra a ação no histórico (para o Desfazer).
 */
export async function POST(req: Request) {
  const parsed = await readBody<{ vote?: unknown }>(req, { imageId: true });
  if (!parsed.ok) return parsed.res;
  const { user, imageId, body } = parsed;
  if (body.vote !== 0 && body.vote !== 1) return jsonError(400, "'vote' deve ser 0 ou 1.");

  try {
    if (recordVote(user, imageId, body.vote) === "not_found") return jsonError(404, "Imagem não encontrada.");
    const res: ActionResponse = { ok: true, stats: getStats(), undoable: countUndoable(user) };
    return Response.json(res);
  } catch (err) {
    return handleError(err);
  }
}
