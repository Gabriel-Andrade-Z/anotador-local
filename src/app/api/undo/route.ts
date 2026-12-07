import { handleError, imageUrl, readBody } from "@/lib/api";
import { countUndoable, getStats, undoLast } from "@/lib/db";
import type { UndoResponse } from "@/lib/types";

export async function POST(req: Request) {
  const parsed = await readBody(req);
  if (!parsed.ok) return parsed.res;
  const { user } = parsed;

  try {
    const undone = await undoLast(user);
    const stats = await getStats();
    const undoable = await countUndoable(user);

    const res: UndoResponse = {
      undone: undone
        ? {
            ...undone,
            image: { ...undone.image, skipped: false, url: imageUrl(undone.image.id) },
          }
        : null,
      stats,
      undoable,
    };
    return Response.json(res);
  } catch (err) {
    return handleError(err);
  }
}