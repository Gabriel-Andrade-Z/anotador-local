import { handleError, jsonError, readBody } from "@/lib/api";
import { countUndoable, getStats, recordVote } from "@/lib/db";
import type { ActionResponse } from "@/lib/types";

export async function POST(req: Request) {
  const parsed = await readBody<{ vote?: unknown }>(req, { imageId: true });
  if (!parsed.ok) return parsed.res;
  const { user, imageId, body } = parsed;
  if (body.vote !== 0 && body.vote !== 1) return jsonError(400, "'vote' deve ser 0 ou 1.");

  try {
    const result = await recordVote(user, imageId, body.vote);
    if (result === "not_found") return jsonError(404, "Imagem não encontrada.");

    const stats = await getStats();
    const undoable = await countUndoable(user);

    const res: ActionResponse = { ok: true, stats, undoable };
    return Response.json(res);
  } catch (err) {
    return handleError(err);
  }
}