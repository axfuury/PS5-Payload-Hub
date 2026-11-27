# Security & Privacy Audit — PS5 Payload Hub

Data da auditoria: 2026-11-27 (varredura estática completa do codebase).

## Resumo por Regra Inviolável

| Regra | Status | Evidência Verificada |
|---|---|---|
| **1. Autorização no Servidor** | Conforme | Sem contas/tenants; `votes.ts` deriva `voterHash` no servidor a partir de `VOTER_HASH_SALT + clientToken` (`8..128` chars) e `repositories:suggestRepository` / `sync` não aceitam privilégios do client. |
| **2. Webhooks Hostis** | N/A | Não há rotas receptoras de webhooks na aplicação. |
| **3. Segredos fora do Client** | Conforme | Apenas `NEXT_PUBLIC_CONVEX_URL` e `NEXT_PUBLIC_CONVEX_SITE_URL` estão no bundle client; `GITHUB_TOKEN`, `VOTER_HASH_SALT` e `GOOGLE_TRANSLATE_API_KEY` ficam no servidor. |
| **4. PII fora de Logs** | Conforme | Nenhum MAC, IP de console, email, CPF ou hardware ID é armazenado ou logado. |
| **5. Zero `console.log` em Produção** | Conforme | Varredura em `src/`, `convex/` e `packages/` retornou **0** chamadas `console.log`/`warn`/`error`. |
| **6. Orçamento de Leituras** | Conforme com ressalva | Consultas indexadas (`withIndex`) e limitadas (`.take`); `listPublic` carrega até `250..300` docs para filtro em memória de `firmwares` (array) — aceitável para catálogo pequeno (< 200 itens). |
| **7. Fluxo Financeiro / Idempotência** | N/A (TIPO G) | Projeto gratuito sem cobranças, créditos ou split. |

## Achados de Segurança & Proteção de Binários
- **Risco Baixo / Resiliente — Integridade de Payloads:** Tanto o bridge Node (`packages/bridge/src/core.ts`) quanto o daemon PS5 (`packages/ps5-app/src/main.c`) validam digest `SHA-256` quando disponível e o cabeçalho ELF antes de gravar ou transmitir binários, restringindo escrita local ao diretório `/data/pldmgr/payloads/local/`.
- **⚠️ HIGH — Rate Limit & Tipagem de Env em `translateDescriptions`:** [translate.ts](file:///c:/Users/Fuury/Desktop/PS5-Hub/convex/translate.ts) expõe `action` pública sem rate limit (`rateLimiter` já existe no projeto e pode ser acoplado com `internalMutation`) e lê `process.env.GOOGLE_TRANSLATE_API_KEY` fora de `convex.config.ts`.
- **⚠️ MEDIUM — Secret órfão e fallback de salt:** `TURNSTILE_SECRET_KEY` declarada em `convex/convex.config.ts` não é validada no fluxo de sugestão de repositório; `VOTER_HASH_SALT` possui fallback literal `"ps5-hub-dev-salt"` quando ausente em desenvolvimento (garantir variável setada em `dev` e `prod`).
