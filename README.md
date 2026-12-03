# Anotador de Defeitos — versão 100% local

Classificação binária estilo "Tinder" para 3 anotadores, rodando no seu notebook:
**Next.js + SQLite + imagens em disco**, sem nenhum serviço de nuvem. Os colegas acessam
de fora por um túnel do **ngrok** com endereço fixo.

- Swipe **← esquerda = Sem defeito (0)** · Swipe **→ direita = Com defeito (1)**
- Anotadores: **Gabriel**, **João Neto** e **Thiago**. Cada um vê só as imagens que **ele** ainda não votou
- **Pular**: deixa a imagem para depois, sem gravar nada. As puladas só voltam quando **todas** as outras pendentes acabarem, e ficam salvas no navegador mesmo se recarregar a página
- **Desfazer**: desfaz a última ação, seja voto ou pulo. A imagem volta para o topo; se era voto, ele volta a `NULL` no banco
- Uma imagem só conta como **concluída** quando os **3** votaram
- **Exportar Dataset (.zip)**: imagens concluídas + `labels.csv` com os **votos brutos** de cada pessoa

```
anotador-local/
├── scripts/ingest.py              ← cria e popula o database.sqlite (só biblioteca padrão)
├── public/dataset_raw/            ← COLOQUE AS IMAGENS AQUI
├── database.sqlite                ← criado pelo script
├── .env.local.example             ← código de acesso opcional (ACCESS_CODE)
└── src/
    ├── proxy.ts                   ← exige o código de acesso, se configurado
    ├── app/
    │   ├── page.tsx               ← seleção de usuário (Gabriel / João Neto / Thiago → localStorage)
    │   ├── acesso/page.tsx        ← tela do código de acesso
    │   ├── (app)/layout.tsx       ← abas + rodapé (progresso + exportar)
    │   ├── (app)/classificar/     ← pilha de swipe
    │   ├── (app)/guia/            ← gabarito estático
    │   └── api/
    │       ├── images/route.ts    ← GET  /api/images?user=A&after=0
    │       ├── vote/route.ts      ← POST /api/vote   {user, imageId, vote: 0|1}
    │       ├── undo/route.ts      ← POST /api/undo   {user, imageId} → voto volta a NULL
    │       ├── export/route.ts    ← GET  /api/export  (.zip em streaming; ?parciais=1)
    │       ├── stats/route.ts     ← GET  /api/stats   (barra de progresso)
    │       ├── img/[id]/route.ts  ← GET  /api/img/:id (miniatura 600px; ?original=1)
    │       └── access/route.ts    ← POST /api/access  (código de acesso)
    ├── components/                ← SwipeDeck, SwipeCard, Footer, TopNav, providers
    └── lib/
        ├── labels.ts              ← gera o labels.csv com votos brutos (+ testes)
        ├── db.ts                  ← better-sqlite3 (queries de pendentes, progresso, exportação)
        └── users.ts               ← Gabriel=A, João Neto=B, Thiago=C
```

## Banco de dados

```sql
CREATE TABLE images (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  filename   TEXT NOT NULL UNIQUE,
  userA_vote INTEGER CHECK (userA_vote IN (0,1)),  -- Gabriel   (NULL = ainda não votou)
  userB_vote INTEGER CHECK (userB_vote IN (0,1)),  -- João Neto
  userC_vote INTEGER CHECK (userC_vote IN (0,1))   -- Thiago
);
```

A pilha do Gabriel vem de `SELECT ... WHERE userA_vote IS NULL AND id > :cursor ORDER BY id`.

## Progresso e exportação

Uma imagem só está **concluída** quando as 3 colunas são diferentes de `NULL`:

```sql
SELECT SUM(CASE WHEN userA_vote IS NOT NULL AND userB_vote IS NOT NULL
                 AND userC_vote IS NOT NULL THEN 1 ELSE 0 END) FROM images;
```

A barra do rodapé mostra `concluídas / total`. O **Exportar Dataset (.zip)** leva só as concluídas:

```
dataset_2026-10-27_1530.zip
├── images/        ← cópia dos originais de public/dataset_raw/
└── labels.csv     ← votos brutos, sem consenso
```

```csv
filename,voto_gabriel,voto_joao_neto,voto_thiago
imagem01.png,0,1,1
```

Precisa também das imagens incompletas? Abra `http://localhost:3000/api/export?parciais=1`.
Elas entram com a célula vazia para quem ainda não votou.

---

# Tutorial 1 — Rodar agora no notebook

### O que você precisa instalado

| Programa | Versão | Como conferir |
|---|---|---|
| **Node.js** | 22 LTS ou 24 LTS (o `better-sqlite3` exige Node ≥ 22) | `node -v` |
| **Python** | 3.9 ou mais novo | `python --version` |

Se não tiver o Node: baixe o instalador **LTS** em <https://nodejs.org> e instale com as opções padrão.
Feche e reabra o terminal depois de instalar.

> Os comandos abaixo estão para **Windows (PowerShell)**. No Linux/macOS troque `python` por `python3`
> e `copy` por `cp`.

### Passo 1 — Instalar as dependências do projeto

Descompacte o projeto, abra o PowerShell **dentro da pasta** `anotador-local` e rode:

```powershell
npm install
```

Leva 1–2 minutos. Ele instala Next.js, React, Tailwind, Framer Motion, JSZip,
`better-sqlite3` (SQLite) e `sharp` (gera as miniaturas).

<details>
<summary>Quer criar o projeto do zero em vez de usar o zip? (opcional)</summary>

```powershell
npx create-next-app@latest anotador-local --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm
cd anotador-local
npm install framer-motion jszip better-sqlite3 sharp
npm install -D @types/better-sqlite3 vitest
```

Depois copie por cima: `src/`, `scripts/`, `public/guia/`, `next.config.ts` e `.env.local.example`.
Remova `cacheComponents` e `partialPrefetching` do `next.config.ts` gerado, se existirem
(o arquivo deste projeto já está pronto).
</details>

### Passo 2 — Colocar as imagens e criar o banco (script Python)

1. Copie todas as imagens para **`public\dataset_raw\`** (direto na pasta, sem subpastas).
   Formatos aceitos: jpg, jpeg, png, bmp, webp, tif, tiff, gif.
2. Rode o script (não precisa instalar nada no Python):

```powershell
python scripts\ingest.py
```

Saída esperada:

```
Pasta: C:\...\anotador-local\public\dataset_raw
  1250 imagens encontradas
  1250 novas inseridas | 0 já estavam no banco

Banco: C:\...\anotador-local\database.sqlite
  Imagens no banco ......... 1250
  Votos  A / B / C ......... 0 / 0 / 0
  Votadas pelos 3 .......... 0
```

Outros usos do script:

| Comando | O que faz |
|---|---|
| `python scripts\ingest.py` | De novo, depois de pôr **mais imagens** na pasta: insere só as novas e **mantém os votos** |
| `python scripts\ingest.py --status` | Mostra o progresso sem alterar nada |
| `python scripts\ingest.py --reset` | **Apaga o banco e todos os votos** (pede confirmação) e recria |

### Passo 3 — Iniciar o servidor

Use o **modo produção**. Ele é bem mais rápido que o modo de desenvolvimento e é o que vai rodar pelo túnel:

```powershell
npm run build
npm start
```

Abra <http://localhost:3000>, escolha **Gabriel** e faça uns swipes.

- Para parar o servidor: `Ctrl + C` no terminal.
- Adicionou imagens? Rode o `ingest.py` de novo. **Não** precisa refazer o build.
- Mudou algum código (nomes, textos do guia)? Rode `npm run build` e `npm start` de novo.
- Durante ajustes no código, `npm run dev` recarrega sozinho. É mais lento, mas funciona igual.

### Passo 4 — Teste rápido (2 minutos)

Abra 3 janelas: uma normal, uma anônima e outro navegador. Assim cada uma tem seu próprio localStorage.
Escolha **Gabriel**, **João Neto** e **Thiago**, uma em cada janela.

1. Na **1ª imagem**, cada um vota (← ou →). A barra do rodapé só anda depois do **3º** voto.
2. Clique em **Exportar Dataset (.zip)**. O `labels.csv` traz uma coluna por pessoa.
3. **Pular** (ou ↓): a imagem vai para o fim da pilha e o banco não muda.
4. **Desfazer** (ou `Ctrl+Z`): a imagem volta para o topo e o voto daquela pessoa vira `NULL`.
   Dá para desfazer vários em sequência (até 30), mesmo depois de recarregar a página.

Atalhos na aba Classificar: **←** sem defeito · **→** com defeito · **↓** pular · **Ctrl+Z** desfaz ·
link **"abrir original"** para ver a imagem em tamanho real.

Personalize:

- **Nomes dos usuários**: edite `src/lib/users.ts`. Troque `label` e `csvColumn`, e mantenha `id` e `column`.
- **Gabarito**: coloque fotos reais em `public/guia/` e edite `src/lib/guide.ts`.

---

# Tutorial 2 — Acesso externo com ngrok e domínio fixo gratuito

Toda conta grátis do ngrok ganha **1 domínio fixo** (*dev domain*), do tipo
`palavra-palavra-123.ngrok-free.dev`. Contas antigas podem ter `.ngrok-free.app`.
Ele é atribuído automaticamente e **não muda** quando você reinicia o ngrok ou o notebook.

### 1. Criar a conta e pegar o token

1. Crie a conta em <https://dashboard.ngrok.com/signup>. Pode entrar com o Google.
2. No painel, abra **Getting Started → Your Authtoken** e copie o token.
3. Abra **Universal Gateway → Domains** (às vezes aparece só como **Domains**) e anote o seu domínio.
   Exemplo: `anotador-feliz-123.ngrok-free.dev`.

### 2. Instalar o ngrok no Windows

Pela Microsoft Store via winget (recomendado: atualiza sozinho e não dispara alarme falso do Windows Defender):

```powershell
winget install ngrok -s msstore
```

Alternativas: `scoop install ngrok`, ou baixar o .zip em <https://ngrok.com/download> e extrair o `ngrok.exe`.

Feche e reabra o PowerShell e registre o token (só uma vez por computador):

```powershell
ngrok config add-authtoken SEU_TOKEN_AQUI
```

### 3. (Recomendado) Definir um código de acesso

O link do ngrok é público: qualquer pessoa com ele poderia votar ou baixar o dataset. Para exigir um código:

```powershell
copy .env.local.example .env.local
notepad .env.local
```

Descomente e troque a linha:

```env
ACCESS_CODE=defeitos2026
```

Reinicie o servidor (`Ctrl+C` e depois `npm start`). Cada colega digita o código **uma vez** por navegador.
O código fica salvo por 30 dias.

### 4. Subir o túnel (todo dia)

São **dois terminais** abertos ao mesmo tempo:

```powershell
# Terminal 1 — o app
npm start

# Terminal 2 — o túnel (troque pelo SEU domínio)
ngrok http 3000 --url=https://anotador-feliz-123.ngrok-free.dev
```

O ngrok mostra `Forwarding https://anotador-feliz-123.ngrok-free.dev -> http://localhost:3000`.
Mande esse link para os colegas. Ele será **sempre o mesmo**.

O que os colegas vão ver na primeira vez:

1. Uma página de aviso do ngrok ("You are about to visit…"). Clique em **Visit Site**.
   Isso acontece porque o plano é grátis, e o aviso volta só a cada 7 dias.
2. O código de acesso, se você configurou.
3. A tela de escolha **Gabriel / João Neto / Thiago**.

### 5. Cuidados importantes

- **O notebook precisa ficar ligado, acordado e na internet** com os dois terminais abertos.
  No Windows, ajuste *Configurações → Sistema → Energia → Suspender: Nunca* (pelo menos quando na tomada).
- **Limites do plano grátis do ngrok: 20.000 requisições e 1 GB de saída por mês.** O app já economiza:
  - o cartão usa uma miniatura de 600px (dezenas de KB) em vez do original;
  - o progresso só atualiza a cada 60 segundos.

  Na prática, cada voto custa cerca de 2 requisições (imagem + voto). Isso dá mais ou menos
  **9 mil votos/mês**, por exemplo 3.000 imagens × 3 pessoas. Acompanhe em *dashboard.ngrok.com → Usage*.
- **Exporte o .zip pelo próprio notebook** (<http://localhost:3000>) e não pelo link do ngrok.
  O zip leva as imagens originais e pode comer o 1 GB do mês de uma vez.
- Se fechar o ngrok, o link para de responder, mas **os dados ficam salvos** no `database.sqlite`.
  Faça backup copiando esse arquivo de vez em quando (com o servidor parado, ou copie também os
  arquivos `database.sqlite-wal` e `-shm`).

---

## Problemas comuns

| Sintoma | Solução |
|---|---|
| `npm install` falha no **better-sqlite3** | Use Node 22 ou 24 LTS (`node -v`). Se persistir, instale o *Visual Studio Build Tools* com "Desenvolvimento para desktop com C++" e repita. |
| App mostra "database.sqlite não encontrado" | Rode `python scripts\ingest.py` na raiz do projeto. |
| Carta com imagem quebrada | O arquivo saiu de `public\dataset_raw\` depois da ingestão (o script avisa quais). |
| Colega cai num loop no código de acesso | O `ACCESS_CODE` foi alterado. Ele digita o novo código. |
| `ngrok`: "endpoint is already online" | Já existe um ngrok rodando com esse domínio (outro terminal/PC). Feche-o. |
| `ngrok` não é reconhecido como comando | Feche e reabra o terminal após instalar (ou use o caminho do `ngrok.exe`). |
| Usou `npm run dev` pelo túnel e a página não carrega | Os domínios do ngrok já estão liberados no `next.config.ts`. Prefira `npm start`. |

## Testes

```powershell
npm test   # formato do labels.csv
```

## Exportação (versão atual)

- O **.zip** leva todas as imagens com **pelo menos 1 voto** e um `labels.csv`:

  ```csv
  nome da imagem,voto1,voto2,voto3,classe
  madeira_003.jpg,0,,1,1
  ```

  `voto1/2/3` = Gabriel, João Neto, Thiago (vazio = não votou). `classe`: 1 ou 3 votos → maioria;
  2 votos iguais → o valor; 2 votos diferentes → 1. Só as completas: `/api/export?completas=1`.
- **Tensores** para o treino: `python scripts/export_tensors.py` (lê o banco) ou
  `python scripts/export_tensors.py --zip dataset_XXXX.zip`. Gera `export/dataset.pt` (PyTorch),
  `export/dataset.npz` e `export/labels.csv`. Opções: `--tamanho 224`, `--modo letterbox|esticar`, `--completas`.

## Versão 7 (dezembro/2026)

- **Escala de cinza:** as imagens aparecem em preto e branco (convertidas no servidor e reforçadas por CSS).
  Os arquivos em `dataset_raw/` não são alterados e o `.zip` exportado leva os originais.
  Para tensores em 1 canal: `python scripts/export_tensors.py --cinza`.
- **Fila aleatória com prioridade:** cada anotador recebe primeiro as imagens com **menos votos**
  acumulados, em ordem aleatória. As puladas só voltam depois de todas as outras.
- **Pular e Desfazer no SQLite:** as tabelas `skips` e `actions` são criadas sozinhas no primeiro acesso
  (bancos antigos são migrados sem perder votos). Ctrl+Z desfaz a última ação, seja voto ou pulo,
  mesmo depois de recarregar a página ou em outro navegador.
- **Exportação:** imagens com pelo menos 1 voto; voto ausente = `NaN`; cabeçalho
  `nome da imagem,voto1,voto2,voto3,classe`.
- **Caminhos configuráveis:** `DATABASE_PATH` e `DATASET_DIR` no `.env.local` (valem para o app e os scripts).
