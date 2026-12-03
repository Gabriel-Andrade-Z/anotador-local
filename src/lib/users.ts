/**
 * Os 3 anotadores.
 * - `id` e `column` precisam continuar iguais às colunas do banco (userA_vote, ...):
 *   assim os votos já gravados continuam valendo.
 * - `csvColumn` é o nome da coluna no labels.csv exportado.
 */
export const USERS = [
  { id: "A", label: "Gabriel", column: "userA_vote", csvColumn: "voto_gabriel" },
  { id: "B", label: "João Neto", column: "userB_vote", csvColumn: "voto_joao_neto" },
  { id: "C", label: "Thiago", column: "userC_vote", csvColumn: "voto_thiago" },
] as const;

export type UserId = (typeof USERS)[number]["id"];

export function isUserId(value: unknown): value is UserId {
  return USERS.some((u) => u.id === value);
}

export function userLabel(id: UserId): string {
  return USERS.find((u) => u.id === id)!.label;
}

export const STORAGE_KEY = "anotador:user";
