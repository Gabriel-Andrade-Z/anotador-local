import { handleError } from "@/lib/api";
import { getStats } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/stats — progresso global e por usuário. */
export async function GET() {
  try {
    return Response.json(getStats());
  } catch (err) {
    return handleError(err);
  }
}
