import { handleError, imageUrl, readBody } from "@/lib/api";
import { countPending, countUndoable, nextImages } from "@/lib/db";
import type { QueueResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_EXCLUDE = 5000;

/**
 * POST /api/images
 * Body: { "user": "A", "limit": 40, "exclude": [12, 57, ...] }
 *
 * Próximas imagens que o usuário AINDA NÃO votou:
 *   1. não puladas, priorizando as com MENOS votos acumulados, em ordem ALEATÓRIA;
 *   2. se acabarem, as puladas (da mais antiga para a mais recente).
 * `exclude` = ids que o navegador já tem na pilha (evita repetir).
 * Se vierem menos que `limit`, não há mais nada além do que o navegador já tem.
 */
export async function POST(req: Request) {
  const parsed = await readBody<{ limit?: unknown; exclude?: unknown }>(req);
  if (!parsed.ok) return parsed.res;
  const { user, body } = parsed;

  const limit = Math.min(Math.max(Number(body.limit) || 40, 1), 200);
  const exclude = Array.isArray(body.exclude)
    ? body.exclude.filter((v): v is number => Number.isInteger(v)).slice(0, MAX_EXCLUDE)
    : [];

  try {
    const res: QueueResponse = {
      images: nextImages(user, exclude, limit).map((img) => ({ ...img, url: imageUrl(img.id) })),
      pending: countPending(user),
      undoable: countUndoable(user),
    };
    return Response.json(res);
  } catch (err) {
    return handleError(err);
  }
}
