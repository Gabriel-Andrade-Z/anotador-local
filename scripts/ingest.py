#!/usr/bin/env python3
"""
Cria/atualiza o banco SQLite do Anotador de Defeitos.

  1. Lê as imagens de  public/dataset_raw/
  2. Cria            database.sqlite  na raiz do projeto
  3. Cria a tabela   images (id, filename, userA_vote, userB_vote, userC_vote)
  4. Insere cada imagem com os 3 votos = NULL

Uso (a partir da raiz do projeto):
  python scripts/ingest.py            # cria o banco ou adiciona imagens novas (mantém os votos)
  python scripts/ingest.py --status   # só mostra o progresso atual
  python scripts/ingest.py --reset    # APAGA o banco e recomeça do zero (pede confirmação)

Só usa a biblioteca padrão do Python (nada para instalar).
"""

from __future__ import annotations

import argparse
import os
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # raiz do projeto Next.js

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
EXTENSOES = {".jpg", ".jpeg", ".png", ".bmp", ".webp", ".tif", ".tiff", ".gif"}

SCHEMA = """
CREATE TABLE IF NOT EXISTS images (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    filename    TEXT    NOT NULL UNIQUE,
    userA_vote  INTEGER CHECK (userA_vote IN (0, 1)),   -- Gabriel   (NULL = ainda não votou)
    userB_vote  INTEGER CHECK (userB_vote IN (0, 1)),   -- João Neto
    userC_vote  INTEGER CHECK (userC_vote IN (0, 1))    -- Thiago
);
CREATE INDEX IF NOT EXISTS idx_images_userA ON images (userA_vote);
CREATE INDEX IF NOT EXISTS idx_images_userB ON images (userB_vote);
CREATE INDEX IF NOT EXISTS idx_images_userC ON images (userC_vote);

-- Tabelas usadas pelo app (Pular e Desfazer). O app também as cria sozinho ao abrir o banco.
CREATE TABLE IF NOT EXISTS skips (
    user       TEXT    NOT NULL,
    image_id   INTEGER NOT NULL,
    skipped_at INTEGER NOT NULL,
    PRIMARY KEY (user, image_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS actions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user       TEXT    NOT NULL,
    image_id   INTEGER NOT NULL,
    kind       TEXT    NOT NULL CHECK (kind IN ('vote', 'skip')),
    vote       INTEGER CHECK (vote IN (0, 1)),
    created_at INTEGER NOT NULL,
    undone_at  INTEGER,
    superseded INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_actions_active ON actions (user, id) WHERE undone_at IS NULL AND superseded = 0;
CREATE INDEX IF NOT EXISTS idx_actions_image  ON actions (user, image_id);
"""


def conectar() -> sqlite3.Connection:
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.execute("PRAGMA journal_mode=WAL")  # deixa o Next.js ler enquanto o script grava
    con.executescript(SCHEMA)
    return con


def listar_imagens() -> list[str]:
    if not DATASET_DIR.is_dir():
        sys.exit(f"[ERRO] Pasta não encontrada: {DATASET_DIR}\n       Crie-a e coloque as imagens dentro.")
    subpastas = [p.name for p in DATASET_DIR.iterdir() if p.is_dir()]
    if subpastas:
        print(f"[AVISO] Subpastas ignoradas (coloque as imagens direto em dataset_raw/): {', '.join(subpastas)}")
    return sorted(
        p.name for p in DATASET_DIR.iterdir()
        if p.is_file() and p.suffix.lower() in EXTENSOES and not p.name.startswith(".")
    )


def mostrar_status(con: sqlite3.Connection) -> None:
    total, a, b, c, completas = con.execute(
        """SELECT COUNT(*), COUNT(userA_vote), COUNT(userB_vote), COUNT(userC_vote),
                  SUM(userA_vote IS NOT NULL AND userB_vote IS NOT NULL AND userC_vote IS NOT NULL)
             FROM images"""
    ).fetchone()
    print(f"\nBanco: {DB_PATH}")
    print(f"  Imagens no banco ..................... {total}")
    print(f"  Votos Gabriel / João Neto / Thiago ... {a} / {b} / {c}")
    print(f"  Concluídas (3 votos) ................. {completas or 0} de {total}")


def cmd_reset() -> None:
    if not DB_PATH.exists():
        return
    con = sqlite3.connect(DB_PATH)
    try:
        votos = con.execute(
            "SELECT COUNT(userA_vote) + COUNT(userB_vote) + COUNT(userC_vote) FROM images"
        ).fetchone()[0]
    except sqlite3.OperationalError:
        votos = 0
    con.close()
    if votos:
        resp = input(f"O banco tem {votos} votos. Apagar TUDO? Digite 'sim' para confirmar: ")
        if resp.strip().lower() != "sim":
            sys.exit("Cancelado.")
    for sufixo in ("", "-wal", "-shm"):
        Path(str(DB_PATH) + sufixo).unlink(missing_ok=True)
    print("Banco apagado.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Popula o database.sqlite com as imagens de public/dataset_raw/")
    parser.add_argument("--reset", action="store_true", help="apaga o banco (e os votos) antes de popular")
    parser.add_argument("--status", action="store_true", help="só mostra o progresso, sem alterar nada")
    args = parser.parse_args()

    if args.status:
        if not DB_PATH.exists():
            sys.exit("Banco ainda não existe. Rode sem --status para criá-lo.")
        mostrar_status(sqlite3.connect(DB_PATH))
        return

    if args.reset:
        cmd_reset()

    arquivos = listar_imagens()
    if not arquivos:
        sys.exit(f"[ERRO] Nenhuma imagem ({', '.join(sorted(EXTENSOES))}) em {DATASET_DIR}")

    con = conectar()
    with con:  # uma transação só: rápido mesmo com dezenas de milhares de arquivos
        antes = con.execute("SELECT COUNT(*) FROM images").fetchone()[0]
        # INSERT OR IGNORE: imagens que já estão no banco (e seus votos) ficam intactas.
        con.executemany("INSERT OR IGNORE INTO images (filename) VALUES (?)", ((f,) for f in arquivos))
        depois = con.execute("SELECT COUNT(*) FROM images").fetchone()[0]

    no_disco = set(arquivos)
    ausentes = [f for (f,) in con.execute("SELECT filename FROM images") if f not in no_disco]

    print(f"Pasta: {DATASET_DIR}")
    print(f"  {len(arquivos)} imagens encontradas")
    print(f"  {depois - antes} novas inseridas | {len(arquivos) - (depois - antes)} já estavam no banco")
    if ausentes:
        print(f"[AVISO] {len(ausentes)} imagens do banco não estão mais na pasta (ex.: {ausentes[0]}).")
        print("        Elas continuam no banco, mas ficarão fora do .zip exportado.")
    mostrar_status(con)
    con.close()


if __name__ == "__main__":
    main()
