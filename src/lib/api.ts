import { DbMissingError } from "./db";
import { isUserId, type UserId } from "./users";

/** Resposta JSON padronizada para erros das rotas. */
export function jsonError(status: number, message: string) {
  return Response.json({ error: message }, { status });
}

/** Converte exceções conhecidas em respostas amigáveis. */
export function handleError(err: unknown) {
  if (err instanceof DbMissingError) return jsonError(503, err.message);
  console.error(err);
  return jsonError(500, "Erro interno no servidor. Veja o terminal do npm.");
}

/**
 * URL da imagem servida pela API (miniatura em escala de cinza).
 * O `?v=gray` muda a URL em relação às versões coloridas antigas, para o navegador
 * não reaproveitar miniaturas coloridas que ficaram no cache dele.
 */
export const imageUrl = (id: number) => `/api/img/${id}?v=gray`;

/**
 * Lê o corpo JSON e valida `user` (e `imageId`, se pedido).
 * Retorna os dados ou uma Response de erro pronta para devolver.
 */
export async function readBody<T extends Record<string, unknown>>(
  req: Request,
  opts: { imageId?: boolean } = {},
): Promise<{ ok: true; user: UserId; imageId: number; body: T } | { ok: false; res: Response }> {
  let body: T;
  try {
    body = (await req.json()) as T;
  } catch {
    return { ok: false, res: jsonError(400, "JSON inválido.") };
  }
  if (!isUserId(body.user)) return { ok: false, res: jsonError(400, "'user' deve ser A, B ou C.") };
  if (opts.imageId && !Number.isInteger(body.imageId)) {
    return { ok: false, res: jsonError(400, "'imageId' deve ser um número inteiro.") };
  }
  return { ok: true, user: body.user, imageId: body.imageId as number, body };
}
