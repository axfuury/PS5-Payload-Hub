# Architecture — PS5 Payload Hub

## Visão Híbrida: Cloud Hub + Bridge Local (LAN)

1. **Cloud Hub (Next.js App Router + Convex):**
   - `convex/` [CRITICAL]: Schema, funções reativas, sync periódico via cron com GitHub API, cálculo do selo `Recomendado`, votação idempotente e rate limiting.
   - `src/app/` & `src/components/`: Interface web estilo Linear (Zinc), busca/filtros por categoria e firmware, Drawer/Bottom Sheet de detalhes, Watchlist local e Readiness Gate para envio ao PS5.
   - `src/app/api/payloads.json/route.ts`: Feed JSON compatível com `itsPLK/ps5-payload-manager`.

2. **Bridge Local (`packages/bridge`):**
   - CLI Node.js escutando exclusivamente em `127.0.0.1:47921` (evita Mixed Content em browsers HTTPS e isola acesso apenas à máquina local).
   - Faz download da release oficial do GitHub, valida `sha256` (quando disponível) e transmite o binário via socket TCP para `<IP_DO_PS5>:9021` (`elfldr`).

## Arquivos Críticos (`[CRITICAL]`)
- `convex/schema.ts` [CRITICAL] — Modelo relacional e índices obrigatórios (`withIndex`).
- `convex/votes.ts` [CRITICAL] — Idempotência de voto único e proteção anti-flood / OCC.
- `convex/sync.ts` [CRITICAL] — Deduplicação por `canonicalSlug` e resiliência a falhas parciais da GitHub API.
- `packages/bridge/src/server.ts` [CRITICAL] — Validação de host/IP local, SHA-256 e envio TCP `:9021`.
