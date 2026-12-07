import { handleError, imageUrl, readBody } from "@/lib/api";
import { countPending, countUndoable, nextImages } from "@/lib/db";
import type { QueueResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_EXCLUDE = 5000;

export async function POST(req: Request) {
  const parsed = await readBody<{ limit?: unknown; exclude?: unknown }>(req);
  if (!parsed.ok) return parsed.res;
  const { user, body } = parsed;

  const limit = Math.min(Math.max(Number(body.limit) || 40, 1), 200);
  const exclude = Array.isArray(body.exclude)
    ? body.exclude.filter((v): v is number => Number.isInteger(v)).slice(0, MAX_EXCLUDE)
    : [];

  try {
    const rawImages = await nextImages(user, exclude, limit);
    const pending = await countPending(user);
    const undoable = await countUndoable(user);

    const res: QueueResponse = {
      images: rawImages.map((img) => ({ ...img, url: imageUrl(img.id) })),
      pending,
      undoable,
    };
    return Response.json(res);
  } catch (err) {
    return handleError(err);
  }
}