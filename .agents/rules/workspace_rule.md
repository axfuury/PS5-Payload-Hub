# WORKSPACE RULE — PS5 Payload Hub

> Memória operacional compacta do repositório (`c:\Users\Fuury\Desktop\PS5-Hub`). Complementa a Global Rule e `.agents/rules/01-04`.

## Identidade & Modelo (TIPO G — Tech-Only)
- **Produto:** PS5 Payload Hub — catálogo gratuito e comunitário de payloads `.elf`/`.bin`, patches de jogos e ferramentas homebrew para PS5 jailbroken (`https://ps-5-payload-hub.vercel.app/`). Sem billing, assinaturas ou webhooks financeiros.
- **Stack Real:** Next.js `16.4.6` (App Router, `cacheComponents: true`) · React `19.3.0` · TypeScript `^5` · Tailwind `4.3.3` · `@base-ui/react` (`shadcn`) · Convex `1.51.0` + `@convex-dev/rate-limiter` · `packages/ps5-app` (`1.3.0`, C/`ps5-payload-sdk`, `127.0.0.1:9077`) · `packages/bridge` (Node `127.0.0.1:47921` → `:9021`) · Vitest + `convex-test`.

## Fronteiras Arquiteturais & Arquivos `[CRITICAL]`
- **Nuvem (`convex/`):** `schema.ts` `[CRITICAL]`, `votes.ts` `[CRITICAL]`, `sync.ts` `[CRITICAL]`, `repositories.ts` `[CRITICAL]`.
- **Console / LAN (`packages/`):** `packages/ps5-app/src/main.c` + `http_client.c` `[CRITICAL]` (Store Mode em `127.0.0.1:9077` gravando `/data/pldmgr/payloads/local/<slug>/`) e `packages/bridge/src/server.ts` + `core.ts` `[CRITICAL]`.
- **Separação rígida:** UI nunca consulta GitHub diretamente nem acessa IPs LAN via HTTPS; toda persistência/curadoria passa por Convex e escrita no PS5 passa por `127.0.0.1`.

## Invariantes Invioláveis do Projeto
1. **Privacidade do Console:** Jamais armazenar ou logar MAC, IP em texto puro ou hardware ID. Votos usam `voterHash = SHA-256(VOTER_HASH_SALT + ":" + clientToken)` derivado no servidor (`convex/votes.ts`).
2. **Idempotência & Rate Limit:** Máximo 1 voto por `(repoId, voterHash)` com `rateLimiter` (`votePayload`, `suggestRepo`, `triggerSync`).
3. **Curadoria & Ativos:**
   - Categorias oficiais: `tools`, `game_patches`, `loaders`, `servers`, `homebrew`, `other`. Sempre usar `resolveCuratedCategory` / `CURATED_CATEGORY_OVERRIDES` e preservar `submittedBy === "community"`.
   - `selectPrimaryAsset`: `.elf` > `.bin`, `-ps5` > neutro (`ps4mount.elf`) > `-ps4`, binário direto > `-install`, com `sha256` > sem `sha256`.
   - `getBySlug` busca ativos por release (`by_release`), nunca por `by_repo.take(100)`.
4. **Compatibilidade PS5 WebKit (UI):**
   - Nunca usar emojis Unicode de bandeira; usar `<CountryFlag />` SVG inline.
   - `Select` em `src/components/ui/select.tsx` deve manter `modal={false}`, `alignItemWithTrigger={false}` e `SelectItem` `min-h-10` (`data-[highlighted]`/`data-[selected]`).
   - Triggers alinhados à busca usam `h-11 data-[size=default]:h-11`.
   - Overlays de modais/drawers usam `bg-black/50` (nunca `backdrop-blur`); cards usam `.ps5-card` (`isolate` + `-z-10` sem quebrar `after:inset-0`).
5. **Deploy & Zero Tech Leaks:** Nunca executar `git push` ou `npx convex deploy` (`--prod`) sem pedido explícito nesta sessão. Nunca exibir nomes de infra/SDKs externos (`Convex`, `GTX`, `GitHub API`) em copy da UI.

## Comandos de Verificação Padrão
- `npx vitest run` (testes unitários + `convex-test`)
- `npx tsc --noEmit` + `npm run lint` + `npm run build`
- `npx -y convex dev --once --typecheck enable` (push apenas em `dev`)
