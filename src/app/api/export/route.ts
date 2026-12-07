import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import JSZip from "jszip";
import { handleError } from "@/lib/api";
import type { NextRequest } from "next/server";
import { DATASET_DIR, listForExport } from "@/lib/db";
import { labelsCsv, type RawVotesRow } from "@/lib/labels";

export const dynamic = "force-dynamic";

/**
 * Stream "preguiçoso": só abre o arquivo quando o JSZip chega nele.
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

export async function GET(req: NextRequest) {
  try {
    const onlyComplete = req.nextUrl.searchParams.get("completas") === "1";
    // partial = true significa incluir imagens com pelo menos 1 voto.
    // Se onlyComplete for true, partial será false (exige os 3 votos).
    const partial = !onlyComplete;

    const rows: RawVotesRow[] = await listForExport(partial);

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

    const nodeStream = zip.generateNodeStream({ type: "nodebuffer", streamFiles: true, compression: "STORE" });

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