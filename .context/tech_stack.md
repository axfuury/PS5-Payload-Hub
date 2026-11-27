# Tech Stack — PS5 Payload Hub

Versões reais verificadas em `package.json`, `packages/bridge/package.json`, `packages/ps5-app/VERSION` e `.github/workflows/release-elf.yml` em 2026-11-27.

## Runtime & Tooling
- **Node.js / npm:** `^24` (`@types/node` `^24.19.4`)
- **Linguagem:** TypeScript `^5` (`tsc --noEmit`), C (toolchain `ps5-payload-sdk` no GitHub Actions Ubuntu)
- **Lint & Testes:** `eslint` `^9` (`eslint-config-next` `16.4.6`), `vitest` `^5.1.2`, `convex-test` `^0.0.75`, `@edge-runtime/vm` `^5.0.0`

## Web & UI (`src/`)
- **Framework:** `next` `16.4.6` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`) · `react` `19.3.0` · `react-dom` `19.3.0`
- **Estilização & Primitivos:** `tailwindcss` `4.3.3` (`@tailwindcss/turbopack`), `tw-animate-css` `^1.4.0`, `shadcn` `^4.23.1`, `@base-ui/react` `^1.9.0`, `clsx` `^2.1.1`, `tailwind-merge` `^3.7.1`, `class-variance-authority` `^0.7.1`
- **Ícones & Feedback:** `lucide-react` `^1.82.0`, `sonner` `^2.0.8`, `vaul` `^1.1.2` (`motion` `^14.14.0` instalada; sem imports ativos nos componentes atuais)

## Backend & Dados (`convex/`)
- **Plataforma:** `convex` `^1.51.0`
- **Rate Limiting:** `@convex-dev/rate-limiter` `^0.4.3` (configurado em `convex/convex.config.ts`)
- **Cron:** `convex/crons.ts` (intervalo de `6` horas para `internal.sync.syncAllSources`)

## Console & Bridge Local (`packages/`)
- **`packages/ps5-app` (`1.3.0`):** C puro compilado com `PS5_PAYLOAD_SDK=/opt/ps5-payload-sdk` via `make` (sem dependências npm).
- **`packages/bridge`:** Node.js HTTP server (`127.0.0.1:47921`) + cliente TCP raw para `:9021` (TypeScript, zero dependências de runtime além do Node stdlib).

## Inventário de Variáveis de Ambiente
*(Não existe `.env.example` na raiz — débito técnico médio.)*

| Variável | Onde vive | Uso no código | Obrigatória |
|---|---|---|---|
| `CONVEX_DEPLOYMENT` | `.env.local` (dev CLI) | Seleção de deployment Convex CLI | Dev |
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` / Vercel | Client `ConvexReactClient` ([convex-client-provider.tsx](file:///c:/Users/Fuury/Desktop/PS5-Hub/src/components/convex-client-provider.tsx)) | Sim (pública) |
| `NEXT_PUBLIC_CONVEX_SITE_URL` | `.env.local` | URL de site HTTP do Convex | Opcional (pública) |
| `GITHUB_TOKEN` | Convex `env` (`convex.config.ts`) | Bearer token REST API GitHub em `convex/sync.ts` | Recomendada (evita 60 req/h) |
| `VOTER_HASH_SALT` | Convex `env` (`convex.config.ts`) | Salt de SHA-256 em `convex/votes.ts` (fallback dev `"ps5-hub-dev-salt"`) | Sim em prod |
| `GOOGLE_TRANSLATE_API_KEY` | `process.env` em `convex/translate.ts` | API v2 oficial; sem ela usa fallback público GTX | Não (opcional) |
| `TURNSTILE_SECRET_KEY` | `convex/convex.config.ts` | Declarada, sem consumidor ativo no código atual | Não (órfã) |
| `BRIDGE_PORT` | `process.env` (`packages/bridge/src/server.ts`) | Porta local do bridge Node (padrão `47921`) | Não |
| `HUB_ORIGIN` | `process.env` (`packages/bridge/src/server.ts`) | Override de origem CORS no bridge LAN | Não |
