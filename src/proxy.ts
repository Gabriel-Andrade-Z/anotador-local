import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE } from "@/lib/access";

/**
 * Proteção opcional para quando o app estiver exposto pelo ngrok.
 * Defina ACCESS_CODE no .env.local para exigir um código (uma vez por navegador).
 * Sem ACCESS_CODE, tudo fica liberado.
 */
export function proxy(req: NextRequest) {
  const expected = process.env.ACCESS_CODE;
  if (!expected) return NextResponse.next();

  const { pathname } = req.nextUrl;
  if (pathname === "/acesso" || pathname === "/api/access") return NextResponse.next();
  if (req.cookies.get(ACCESS_COOKIE)?.value === expected) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Código de acesso necessário." }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/acesso";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  // Tudo, exceto os arquivos internos do Next (JS/CSS) e o favicon.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
