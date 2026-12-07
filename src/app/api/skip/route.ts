import { handleError, jsonError, readBody } from "@/lib/api";
import { countUndoable, getStats, recordSkip } from "@/lib/db";
import type { ActionResponse } from "@/lib/types";

export async function POST(req: Request) {
  const parsed = await readBody<{ silent?: unknown }>(req, { imageId: true });
  if (!parsed.ok) return parsed.res;
  const { user, imageId, body } = parsed;

  try {
    const result = await recordSkip(user, imageId, body.silent !== true);
    if (result === "not_found") return jsonError(404, "Imagem não encontrada.");
    if (result === "already_voted") return jsonError(409, "Você já votou nesta imagem.");

    const stats = await getStats();
    const undoable = await countUndoable(user);

    const res: ActionResponse = { ok: true, stats, undoable };
    return Response.json(res);
  } catch (err) {
    return handleError(err);
  }
}