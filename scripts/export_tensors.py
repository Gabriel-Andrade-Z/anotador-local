#!/usr/bin/env python3
"""
Gera os TENSORES do dataset (imagens + rótulos finais) para treinar a IA do Módulo 3.

Fontes de dados (escolha uma):
  python scripts/export_tensors.py                          # lê database.sqlite + public/dataset_raw/
  python scripts/export_tensors.py --zip dataset_XXXX.zip   # lê o .zip baixado pelo botão Exportar

Saídas (pasta --saida, padrão: export/):
  labels.csv        nome da imagem,voto1,voto2,voto3,classe   (mesmo formato do .zip; ausente = NaN)
  dataset.pt        dicionário PyTorch (se o torch estiver instalado):
                      images    uint8   [N, 3, H, W]   (padrão 224x224, RGB; com --cinza: [N, 1, H, W])
                      labels    int64   [N]            classe final (0 = sem defeito, 1 = com defeito)
                      votes     float32 [N, 3]         votos brutos (NaN = não votou)
                      filenames list[str]            na mesma ordem
  dataset.npz       mesmo conteúdo em NumPy (sempre gerado; não exige torch)

Uso no treino:
  d = torch.load("export/dataset.pt")
  x = d["images"].float() / 255.0          # normalize como o seu modelo exigir
  y = d["labels"]

Regra da classe final (igual a src/lib/labels.ts → finalClass):
  - total de votos ímpar: maioria simples (maioria 0 → 0; senão 1)
  - total de votos par: empate 0×1 → 1 (prioridade ao defeito); sem empate → predominante
  - 0 votos: a imagem não entra

Dependências: numpy e pillow (obrigatórias); torch (opcional, para o .pt).
  pip install numpy pillow torch
"""

from __future__ import annotations

import argparse
import os
import csv
import io
import math
import sqlite3
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent

def _carregar_env_local() -> dict[str, str]:
    """Lê DATABASE_PATH / DATASET_DIR do .env.local (o mesmo arquivo que o Next.js usa)."""
    env: dict[str, str] = {}
    arq = ROOT / ".env.local"
    if arq.exists():
        for linha in arq.read_text(encoding="utf-8").splitlines():
            linha = linha.strip()
            if linha and not linha.startswith("#") and "=" in linha:
                k, v = linha.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def _caminho(var: str, padrao: str) -> Path:
    """Variável de ambiente > .env.local > padrão. Relativo = a partir da raiz do projeto."""
    valor = os.environ.get(var) or _carregar_env_local().get(var) or padrao
    p = Path(valor)
    return p if p.is_absolute() else (ROOT / p).resolve()

DB_PATH = _caminho("DATABASE_PATH", "database.sqlite")
DATASET_DIR = _caminho("DATASET_DIR", "public/dataset_raw")
CSV_HEADER = ["nome da imagem", "voto1", "voto2", "voto3", "classe"]  # voto1..3 = Gabriel, João Neto, Thiago


def classe_final(votos: list[int | None]) -> int | None:
    """Mesma regra de finalClass() no app web (src/lib/labels.ts)."""
    validos = [v for v in votos if v in (0, 1)]
    n = len(validos)
    if n == 0:
        return None
    uns = sum(validos)
    zeros = n - uns
    if n % 2 == 1:        # ímpar: maioria simples
        return 0 if zeros > uns else 1
    if uns == zeros:      # par com empate: prioridade ao defeito
        return 1
    return 1 if uns > zeros else 0  # par sem empate: predominante


# --------------------------------------------------------------------------- #
# Leitura dos votos
# --------------------------------------------------------------------------- #
def ler_do_banco() -> tuple[list[tuple[str, list[int | None]]], callable]:
    if not DB_PATH.exists():
        sys.exit(f"[ERRO] {DB_PATH} não encontrado. Rode na raiz do projeto ou use --zip.")
    con = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)  # somente leitura: seguro com o servidor rodando
    linhas = con.execute(
        """SELECT filename, userA_vote, userB_vote, userC_vote FROM images
            WHERE userA_vote IS NOT NULL OR userB_vote IS NOT NULL OR userC_vote IS NOT NULL
            ORDER BY filename"""
    ).fetchall()
    con.close()
    registros = [(f, [a, b, c]) for f, a, b, c in linhas]

    def abrir(nome: str) -> Image.Image:
        return Image.open(DATASET_DIR / nome)

    return registros, abrir


def ler_do_zip(caminho: Path) -> tuple[list[tuple[str, list[int | None]]], callable]:
    zf = zipfile.ZipFile(caminho)
    with zf.open("labels.csv") as f:
        leitor = csv.reader(io.TextIOWrapper(f, encoding="utf-8"))
        cab = [c.strip() for c in next(leitor)]
        if cab[:4] != CSV_HEADER[:4]:
            sys.exit(f"[ERRO] labels.csv com cabeçalho inesperado: {cab}. Exporte de novo com a versão atual do app.")
        conv = lambda s: int(s) if s.strip() in ("0", "1") else None  # noqa: E731
        registros = [(l[0], [conv(l[1]), conv(l[2]), conv(l[3])]) for l in leitor if l]

    def abrir(nome: str) -> Image.Image:
        return Image.open(io.BytesIO(zf.read(f"images/{nome}")))

    return registros, abrir


# --------------------------------------------------------------------------- #
def carregar_imagem(img: Image.Image, tamanho: int, modo: str, cinza: bool = False) -> np.ndarray:
    img = ImageOps.exif_transpose(img).convert("L" if cinza else "RGB")
    if modo == "letterbox":
        # Mantém a proporção e completa com preto: não deforma nem corta o defeito.
        img = ImageOps.pad(img, (tamanho, tamanho), color=0 if cinza else (0, 0, 0))
    else:
        img = img.resize((tamanho, tamanho), Image.BILINEAR)
    arr = np.asarray(img, dtype=np.uint8)
    return arr[None, :, :] if cinza else arr.transpose(2, 0, 1)  # → CHW (C = 1 ou 3)


def main() -> None:
    ap = argparse.ArgumentParser(description="Gera tensores (imagens + classe final) do dataset anotado.")
    ap.add_argument("--zip", type=Path, help="usar o .zip exportado pelo app em vez do banco local")
    ap.add_argument("--saida", type=Path, default=ROOT / "export", help="pasta de saída (padrão: export/)")
    ap.add_argument("--tamanho", type=int, default=224, help="lado da imagem quadrada (padrão: 224)")
    ap.add_argument("--modo", choices=["letterbox", "esticar"], default="letterbox",
                    help="letterbox (padrão) mantém a proporção; esticar deforma para o quadrado")
    ap.add_argument("--completas", action="store_true", help="só imagens com os 3 votos")
    ap.add_argument("--cinza", action="store_true",
                    help="escala de cinza, 1 canal: images [N, 1, H, W] (igual ao que os anotadores veem)")
    args = ap.parse_args()

    registros, abrir = ler_do_zip(args.zip) if args.zip else ler_do_banco()
    if args.completas:
        registros = [r for r in registros if all(v is not None for v in r[1])]

    nomes, votos, classes, imagens, falhas = [], [], [], [], []
    for nome, vs in registros:
        cls = classe_final(vs)
        if cls is None:
            continue
        try:
            imagens.append(carregar_imagem(abrir(nome), args.tamanho, args.modo, args.cinza))
        except Exception as exc:  # noqa: BLE001 — arquivo ausente/corrompido: registra e segue
            falhas.append(f"{nome}: {exc}")
            continue
        nomes.append(nome)
        votos.append([math.nan if v is None else float(v) for v in vs])
        classes.append(cls)

    if not nomes:
        sys.exit("[ERRO] Nenhuma imagem com voto para exportar.")

    args.saida.mkdir(parents=True, exist_ok=True)
    x = np.stack(imagens)                         # [N, 3, H, W] uint8
    y = np.asarray(classes, dtype=np.int64)       # [N]
    v = np.asarray(votos, dtype=np.float32)       # [N, 3] com NaN

    # CSV (mesmo formato do .zip)
    with open(args.saida / "labels.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(CSV_HEADER)
        for nome, vs, cls in zip(nomes, votos, classes):
            w.writerow([nome, *("NaN" if math.isnan(a) else int(a) for a in vs), cls])

    np.savez_compressed(args.saida / "dataset.npz", images=x, labels=y, votes=v, filenames=np.asarray(nomes))

    try:
        import torch
        torch.save(
            {
                "images": torch.from_numpy(x),
                "labels": torch.from_numpy(y),
                "votes": torch.from_numpy(v),
                "filenames": nomes,
                "classes": {0: "sem_defeito", 1: "com_defeito"},
            },
            args.saida / "dataset.pt",
        )
        pt = "dataset.pt + "
    except ImportError:
        pt = ""
        print("[AVISO] torch não instalado: gerado só o dataset.npz (pip install torch para o .pt).")

    n1 = int(y.sum())
    print(f"Exportadas {len(nomes)} imagens → {args.saida}/ ({pt}dataset.npz + labels.csv)")
    print(f"  images {tuple(x.shape)} uint8 | labels {tuple(y.shape)} | classe 1: {n1} | classe 0: {len(y) - n1}")
    n_votos = (~np.isnan(v)).sum(axis=1)
    print(f"  com 1 voto: {int((n_votos == 1).sum())} | 2 votos: {int((n_votos == 2).sum())} | 3 votos: {int((n_votos == 3).sum())}")
    if falhas:
        print(f"[AVISO] {len(falhas)} imagens não puderam ser lidas (ex.: {falhas[0]})")


if __name__ == "__main__":
    main()
