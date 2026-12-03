import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import JSZip from "jszip";
import { handleError } from "@/lib/api";
import type { NextRequest } from "next/server";
import { DATASET_DIR, listForExport } from "@/lib/db";
import { labelsCsv } from "@/lib/labels";

export const dynamic = "force-dynamic";

/**
 * Stream "preguiçoso": só abre o arquivo quando o JSZip chega nele.
 * (fs.createReadStream abre o arquivo na hora — com milhares de imagens
 * isso esgotaria o limite de arquivos abertos do sistema.)
 */
function lazyFileStream(file: string): Readable {
  let inner: fs.ReadStream | null = null;
  const out: Readable = new Readable({
    read() {
      if (inner) {
        inner.resume();
        return;
      }
      inner = fs.createReadStream(file);
      inner.on("data", (chunk) => {
        if (!out.push(chunk)) inner!.pause();
      });
      inner.on("end", () => out.push(null));
      inner.on("error", (err) => out.destroy(err));
    },
  });
  return out;
}

function timestamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

/**
 * GET /api/export → dataset_<data>.zip
 *   images/<arquivo>   cópia dos ORIGINAIS de public/dataset_raw/
 *   labels.csv         nome da imagem,voto1,voto2,voto3,classe
 *
 * Entram todas as imagens com PELO MENOS 1 voto. Quem não votou aparece como
 * NaN. A coluna `classe` segue a regra de finalClass()
 * em src/lib/labels.ts. Para gerar os tensores, rode scripts/export_tensors.py.
 *
 * GET /api/export?completas=1 → só as imagens com os 3 votos (comportamento antigo).
 *
 * O zip é gerado em streaming: os arquivos são lidos do disco aos poucos,
 * então funciona mesmo com milhares de imagens sem estourar a memória.
 */
export async function GET(req: NextRequest) {
  try {
    const onlyComplete = req.nextUrl.searchParams.get("completas") === "1";
    const rows = listForExport(!onlyComplete); // padrão: imagens com pelo menos 1 voto

    if (rows.length === 0) {
      return new Response(
        onlyComplete
          ? "Nenhuma imagem tem os 3 votos ainda — nada para exportar."
          : "Nenhuma imagem foi classificada ainda — nada para exportar.",
        { status: 409, headers: { "Content-Type": "text/plain; charset=utf-8" } },
      );
    }

    const zip = new JSZip();
    const present = rows.filter((r) => fs.existsSync(path.join(DATASET_DIR, r.filename)));
    const presentSet = new Set(present);
    const missing = rows.filter((r) => !presentSet.has(r));

    for (const r of present) {
      zip.file(`images/${r.filename}`, lazyFileStream(path.join(DATASET_DIR, r.filename)), { binary: true });
    }
    zip.file("labels.csv", labelsCsv(present));
    if (missing.length) {
      zip.file("arquivos_ausentes.txt", missing.map((r) => r.filename).join("\n") + "\n");
    }

    // Imagens já são comprimidas: STORE é bem mais rápido que DEFLATE e quase do mesmo tamanho.
    const nodeStream = zip.generateNodeStream({ type: "nodebuffer", streamFiles: true, compression: "STORE" });

    // Converte o stream do JSZip em stream Web, respeitando a velocidade do download
    // (pausa a geração quando o navegador/túnel ainda não consumiu o que foi enviado).
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        nodeStream.on("data", (chunk: Buffer) => {
          controller.enqueue(new Uint8Array(chunk));
          if ((controller.desiredSize ?? 1) <= 0) nodeStream.pause();
        });
        nodeStream.on("end", () => controller.close());
        nodeStream.on("error", (err: Error) => controller.error(err));
      },
      pull() {
        nodeStream.resume();
      },
      cancel() {
        nodeStream.pause();
      },
    });

    return new Response(body, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="dataset_${timestamp()}.zip"`,
        "Cache-Control": "no-store",
        "X-Exported-Images": String(present.length),
      },
    });
  } catch (err) {
    return handleError(err);
  }
}
