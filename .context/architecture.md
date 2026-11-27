# Architecture — PS5 Payload Hub

## Visão Geral e Fluxo de Dados

```text
[PS5 Browser / Web Desktop] (src/components/hub-client.tsx)
   │
   ├──► Queries/Mutations/Actions Convex (https://<deploy>.convex.cloud)
   │       ├── repositories:listPublic / getBySlug / getCatalogStats
   │       ├── votes:votePayload / getMyVotes (voterHash SHA-256)
   │       └── translate:translateDescriptions (Google v2 / GTX)
   │
   ├──► Next.js Route Handler (/api/payloads.json) ──► Convex listForFeed (s-maxage=300)
   │
   └──► Store Daemon PS5 (http://127.0.0.1:9077 — packages/ps5-app/src/main.c)
           ├── Proxy da UI Vercel em 127.0.0.1:9077 (Mixed-Content safe no PS5)
           ├── /api/local/status · /api/local/installed · /api/local/install
           └── Download HTTPS + SHA-256 + ELF magic -> /data/pldmgr/payloads/local/<slug>/
```

*(Fluxo alternativo/desktop legado em `packages/bridge/src/server.ts`: HTTP `127.0.0.1:47921` → TCP raw `<PS5_IP>:9021` `elfldr`, hoje desconectado da UI ativa após adoção do Store Mode.)*

## Fronteiras de Autorização e Confiança (Regras 1–6)
- **Sem multitenancy/login:** Catálogo público único; nenhuma identidade privilegiada é aceita do client.
- **Votos anônimos (`convex/votes.ts`):** O client envia apenas um `clientToken` opaco (UUID em `localStorage`), validado em comprimento (`8..128`) e convertido no servidor em `voterHash = SHA-256(VOTER_HASH_SALT + ":" + clientToken)`.
- **Sincronização (`convex/sync.ts`):** `syncAllSources` e `upsertSyncedRepo` são `internalAction`/`internalMutation`. A ação pública `triggerSyncNow` tem rate limit global (`6/hora`) e nunca recebe payloads arbitrários do client — busca apenas fontes habilitadas (`syncSources`) e repositórios GitHub reais.
- **Fronteira LAN vs Cloud (`packages/ps5-app` e `packages/bridge`):** O backend Convex nunca toca a rede local do usuário; leitura/gravação no PS5 acontece exclusivamente em `127.0.0.1`.

## Arquivos Críticos (`[CRITICAL]`)
- `convex/schema.ts` `[CRITICAL]` — Contrato das 7 tabelas, índices compostos e índice de busca full-text.
- `convex/votes.ts` `[CRITICAL]` — Idempotência por `(repoId, voterHash)`, proteção OCC e recálculo de `recommendedScore`.
- `convex/sync.ts` `[CRITICAL]` — Seeding (`CURATED_GITHUB_REPOS`), merge de aliases (`repoAliases`), sincronização GitHub e preservação de categorias.
- `convex/repositories.ts` `[CRITICAL]` — Queries públicas paginadas/indexadas (`getBySlug` via `by_release`), `suggestRepository` e feed `/api/payloads.json`.
- `packages/ps5-app/src/main.c` & `http_client.c` `[CRITICAL]` — Proxy HTTP do PS5, instalação atômica em `/data/pldmgr/payloads/local/` e atalho `PSHB00001`.
- `packages/bridge/src/server.ts` & `core.ts` `[CRITICAL]` — Validação CORS, IP LAN privado, SHA-256 e streaming TCP `:9021`.
