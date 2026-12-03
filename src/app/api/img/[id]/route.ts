import fs from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import sharp from "sharp";
import { handleError, jsonError } from "@/lib/api";
import { DATASET_DIR, getFilename } from "@/lib/db";

export const dynamic = "force-dynamic";

const THUMB_SIZE = 600; // lado máximo da miniatura do cartão
const THUMB_DIR = path.join(process.cwd(), ".cache", "thumbs");
const CACHE_HEADERS = { "Cache-Control": "private, max-age=604800, immutable" };

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".gif": "image/gif",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
};

/**
 * GET /api/img/:id?v=gray             → miniatura 600 px em ESCALA DE CINZA (WebP)
 * GET /api/img/:id?v=gray&original=1  → imagem em tamanho real, em ESCALA DE CINZA (PNG, sem perdas)
 *
 * Os anotadores enxergam a peça como o modelo vai enxergar (1 canal de luminância).
 * A conversão é feita no servidor (sharp) — menos bytes pelo túnel — e o cartão ainda
 * aplica `grayscale` via CSS como garantia. Os arquivos em dataset_raw/ NÃO são alterados,
 * e a exportação (.zip) continua levando os originais.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/img/[id]">) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return jsonError(400, "id inválido.");

  try {
    const filename = getFilename(id);
    if (!filename) return jsonError(404, "Imagem não encontrada no banco.");

    const src = path.resolve(DATASET_DIR, filename);
    if (!src.startsWith(DATASET_DIR + path.sep)) return jsonError(400, "Nome de arquivo inválido.");

    let stat;
    try {
      stat = await fs.stat(src);
    } catch {
      return jsonError(404, `Arquivo ausente em ${DATASET_DIR}: ${filename}`);
    }

    // Formato que o sharp não lê: entrega o arquivo como está (o CSS do cartão aplica o cinza).
    const sendRaw = async () =>
      new Response(new Uint8Array(await fs.readFile(src)), {
        headers: { "Content-Type": MIME[path.extname(src).toLowerCase()] ?? "application/octet-stream", ...CACHE_HEADERS },
      });

    if (req.nextUrl.searchParams.get("original")) {
      try {
        const png = await sharp(src).rotate().grayscale().toColourspace("b-w").png({ compressionLevel: 6 }).toBuffer();
        return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", ...CACHE_HEADERS } });
      } catch {
        return sendRaw();
      }
    }

    // Miniatura em cache no disco (sufixo _g = versão em cinza; as antigas coloridas são ignoradas).
    const thumb = path.join(THUMB_DIR, `${id}_${Math.round(stat.mtimeMs)}_g.webp`);
    let data: Buffer;
    try {
      data = await fs.readFile(thumb);
    } catch {
      try {
        data = await sharp(src)
          .rotate() // respeita a orientação EXIF
          .resize(THUMB_SIZE, THUMB_SIZE, { fit: "inside", withoutEnlargement: true })
          .grayscale()
          .webp({ quality: 82 })
          .toBuffer();
        await fs.mkdir(THUMB_DIR, { recursive: true });
        await fs.writeFile(thumb, data);
      } catch {
        return sendRaw();
      }
    }

    return new Response(new Uint8Array(data), { headers: { "Content-Type": "image/webp", ...CACHE_HEADERS } });
  } catch (err) {
    return handleError(err);
  }
}
