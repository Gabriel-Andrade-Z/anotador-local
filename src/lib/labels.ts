import { USERS } from "./users";

/** Linha do banco: filename + votos brutos de A, B e C (0, 1 ou null). */
export interface RawVotesRow {
  filename: string;
  userA_vote: number | null;
  userB_vote: number | null;
  userC_vote: number | null;
}

/**
 * Classe final de uma imagem a partir dos votos que ela recebeu (null = não votou).
 *
 *  - total de votos ÍMPAR (1 ou 3): maioria simples → maioria 0 = classe 0; senão, 1.
 *  - total de votos PAR (2):   empate exato entre 0 e 1 → 1 (prioridade ao defeito);
 *                              sem empate → a classe predominante.
 *  - 0 votos: null (a imagem não entra na exportação).
 *
 * ATENÇÃO: a mesma regra existe em scripts/export_tensors.py (função `classe_final`).
 * Se mudar aqui, mude lá também.
 */
export function finalClass(votes: ReadonlyArray<number | null | undefined>): 0 | 1 | null {
  const valid = votes.filter((v): v is 0 | 1 => v === 0 || v === 1);
  const n = valid.length;
  if (n === 0) return null;
  const ones = valid.filter((v) => v === 1).length;
  const zeros = n - ones;

  if (n % 2 === 1) return zeros > ones ? 0 : 1; // ímpar: maioria simples
  if (ones === zeros) return 1; // par com empate: prioridade ao defeito
  return ones > zeros ? 1 : 0; // par sem empate: classe predominante
}

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "NaN"; // voto ausente (pandas/numpy leem como NaN)
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Cabeçalho do labels.csv. voto1/voto2/voto3 seguem a ordem de USERS (Gabriel, João Neto, Thiago). */
export const CSV_HEADER = "nome da imagem,voto1,voto2,voto3,classe";

/**
 * labels.csv com os votos brutos + a classe final:
 *   nome da imagem,voto1,voto2,voto3,classe
 *   imagem01.png,0,1,NaN,1     ← Thiago não votou; 2 votos empatados → 1
 */
export function labelsCsv(rows: readonly RawVotesRow[]): string {
  const lines = rows.flatMap((r) => {
    const votes = USERS.map((u) => r[u.column]);
    const cls = finalClass(votes);
    if (cls === null) return []; // sem nenhum voto: fora do dataset
    return [[csvCell(r.filename), ...votes.map(csvCell), cls].join(",")];
  });
  return [CSV_HEADER, ...lines].join("\n") + "\n";
}
