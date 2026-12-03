import { handleError, imageUrl, readBody } from "@/lib/api";
import { countUndoable, getStats, undoLast } from "@/lib/db";
import type { UndoResponse } from "@/lib/types";

/**
 * POST /api/undo
 * Body: { "user": "A" }
 * Desfaz a ÚLTIMA ação deste usuário registrada no SQLite (voto OU pulo):
 *   voto → a coluna do usuário volta a NULL;
 *   pulo → a imagem sai da tabela de puladas.
 * Devolve a imagem para o navegador colocá-la no TOPO da pilha.
 * Os votos dos outros anotadores nunca são tocados.
 */
export async function POST(req: Request) {
  const parsed = await readBody(req);
  if (!parsed.ok) return parsed.res;
  const { user } = parsed;

  try {
    const undone = undoLast(user);
    const res: UndoResponse = {
      undone: undone && {
        ...undone,
        image: { ...undone.image, skipped: false, url: imageUrl(undone.image.id) },
      },
      stats: getStats(),
      undoable: countUndoable(user),
    };
    return Response.json(res);
  } catch (err) {
    return handleError(err);
  }
}
