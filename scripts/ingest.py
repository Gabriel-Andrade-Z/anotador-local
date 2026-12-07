#!/usr/bin/env python3
"""
Popula a tabela 'images' no PostgreSQL (Supabase) com as imagens da pasta public/dataset_raw/.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
import psycopg2
from psycopg2.extras import execute_values

ROOT = Path(__file__).resolve().parent.parent

# Tenta carregar .env.local para pegar DATABASE_URL se existir
def carregar_env() -> str:
    env_url = os.environ.get("DATABASE_URL")
    if env_url:
        return env_url
    
    arq = ROOT / ".env.local"
    if arq.exists():
        for linha in arq.read_text(encoding="utf-8").splitlines():
            linha = linha.strip()
            if linha and not linha.startswith("#") and "DATABASE_URL=" in linha:
                return linha.split("DATABASE_URL=", 1)[1].strip().strip('"').strip("'")
    
    # Fallback para a URL do Supabase
    return "postgresql://postgres:PDCmo2627ABC@db.ecyixzvetujggxroqayl.supabase.co:5432/postgres"

DATABASE_URL = carregar_env()
DATASET_DIR = ROOT / "public" / "dataset_raw"
EXTENSOES = {".jpg", ".jpeg", ".png", ".bmp", ".webp", ".tif", ".tiff", ".gif"}

def main():
    if not DATASET_DIR.is_dir():
        sys.exit(f"[ERRO] Pasta não encontrada: {DATASET_DIR}")

    arquivos = sorted([
        p.name for p in DATASET_DIR.iterdir()
        if p.is_file() and p.suffix.lower() in EXTENSOES and not p.name.startswith(".")
    ])

    if not arquivos:
        sys.exit(f"[ERRO] Nenhuma imagem encontrada em {DATASET_DIR}")

    print(f"Lendo pasta local: {DATASET_DIR}")
    print(f"Encontradas {len(arquivos)} imagens. Conectando ao Supabase...")

    try:
        conn = psycopg2.connect(DATABASE_URL)
        cur = conn.cursor()

        # Inserção em massa mantendo os votos que já existirem (ON CONFLICT DO NOTHING)
        query = """
            INSERT INTO images (filename)
            VALUES %s
            ON CONFLICT (filename) DO NOTHING;
        """
        data = [(f,) for f in arquivos]
        execute_values(cur, query, data)
        conn.commit()

        cur.execute("SELECT COUNT(*) FROM images;")
        total = cur.fetchone()[0]

        print(f"\n[SUCESSO] Ingestão concluída!")
        print(f"Total de imagens salvas no Supabase: {total}")

        cur.close()
        conn.close()

    except Exception as e:
        sys.exit(f"[ERRO ao conectar/gravar no Supabase]: {e}")

if __name__ == "__main__":
    main()