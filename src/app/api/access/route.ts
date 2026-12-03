import { cookies } from "next/headers";
import { jsonError } from "@/lib/api";
import { ACCESS_COOKIE } from "@/lib/access";

/**
 * POST /api/access  { "code": "..." }
 * Só é usado quando ACCESS_CODE está definido no .env.local.
 * Código certo → grava um cookie por 30 dias e o proxy libera o app.
 */
export async function POST(req: Request) {
  const expected = process.env.ACCESS_CODE;
  if (!expected) return Response.json({ ok: true, required: false });

  const { code } = (await req.json().catch(() => ({}))) as { code?: string };
  if (typeof code !== "string" || code.trim() !== expected) return jsonError(401, "Código de acesso incorreto.");

  (await cookies()).set(ACCESS_COOKIE, expected, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.url.startsWith("https"),
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });
  return Response.json({ ok: true });
}
