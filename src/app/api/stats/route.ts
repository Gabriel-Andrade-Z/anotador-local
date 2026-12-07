import { handleError } from "@/lib/api";
import { getStats } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const stats = await getStats();
    return Response.json(stats);
  } catch (err) {
    return handleError(err);
  }
}