/**
 * fetch para as rotas /api do próprio app.
 * O cabeçalho `ngrok-skip-browser-warning` evita que o aviso do plano grátis
 * do ngrok seja devolvido no lugar do JSON.
 */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "1", ...init?.headers },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Erro HTTP ${res.status}`);
  return data as T;
}

/** POST com corpo JSON. */
export const post = <T>(path: string, body: unknown) => api<T>(path, { method: "POST", body: JSON.stringify(body) });

/**
 * Fila serial: executa as funções UMA POR VEZ, na ordem em que foram chamadas.
 *
 * Todas as chamadas que mudam o banco (votar, pular, desfazer) e as buscas da fila passam
 * por aqui. Assim o servidor sempre recebe "votei → desfazer" nessa ordem, mesmo com
 * cliques muito rápidos ou rede lenta (ngrok) — o Desfazer nunca chega antes do voto.
 * A tela continua instantânea porque a pilha é atualizada antes da resposta.
 */
export function createSerialQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = tail.then(fn, fn);
    tail = run.catch(() => undefined);
    return run;
  };
}
