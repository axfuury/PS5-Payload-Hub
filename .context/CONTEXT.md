# CONTEXT — PS5 Payload Hub

## Visão Geral
**PS5 Payload Hub** (`axfuury/PS5-Payload-Hub`, web em `https://ps-5-payload-hub.vercel.app/`) é uma plataforma gratuita e comunitária (Classificação **TIPO G — Tech-Only**) para descoberta, verificação de checksum, avaliação comunitária e instalação local de payloads `.elf`/`.bin`, patches de jogos e ferramentas homebrew para PlayStation 5 jailbroken.

## Estado Atual (2026-11-27)
- **Web & Cloud:** Next.js `16.4.6` (App Router + Turbopack + `cacheComponents`) conectado ao Convex `1.51.0`, com `38` repositórios sincronizados em `dev` (`GITHUB_TOKEN` e `VOTER_HASH_SALT` configurados), feed `/api/payloads.json` compatível com `ps5-payload-manager`, tradução sob demanda (`en`/`pt`/`es`/`fr`) e polimentos específicos para navegador WebKit do PS5.
- **Console App Nativo (`packages/ps5-app` v1.3.0):** Binário C (`PS5-Payload-Hub-v1.3.0.elf`) compilado via `ps5-payload-sdk` e GitHub Actions (`release-elf.yml`), que cria o atalho `PSHB00001` na aba Mídia (`applicationCategoryType: 66048`), sobe um proxy/API local em `127.0.0.1:9077` apontando para a UI Vercel e grava binários validados como slots nativos em `/data/pldmgr/payloads/local/<slug>/` (**Store Mode**).
- **Bridge Desktop (`packages/bridge`):** CLI Node.js opcional em `127.0.0.1:47921` para validação SHA-256 e envio TCP direto para `<IP_DO_PS5>:9021` (`elfldr`).

## Mapa de Módulos
| Pasta | Papel | Observações |
|---|---|---|
| `src/app/` | `[ROUTES/API]` `[UI]` | `page.tsx`, `layout.tsx`, `globals.css` (efeito especular PS5), `api/payloads.json/route.ts` |
| `src/components/` | `[UI]` | `hub-client.tsx`, `hub-header.tsx`, `filter-bar.tsx`, `payload-grid.tsx`, `payload-detail-sheet.tsx`, `country-flag.tsx`, `ui/*` (2 dialogs legados órfãos) |
| `src/lib/` | `[LOGIC]` | `ps5-console-bridge.ts`, `format.ts`, `translation-cache.ts`, `device-token.ts` (`bridge-client.ts` e `watchlist.ts` órfãos) |
| `convex/` | `[DATABASE]` `[LOGIC]` | `schema.ts`, `repositories.ts`, `sync.ts`, `votes.ts`, `translate.ts`, `crons.ts`, `lib/*` |
| `packages/ps5-app/` | `[INFRA]` `[LOGIC]` | App/daemon PS5 em C (`main.c`, `http_client.c`, `sha256.c`, `assets/param.json`) |
| `packages/bridge/` | `[INFRA]` `[LOGIC]` | Bridge LAN Node.js (`core.ts`, `server.ts`, `cli.ts`) |
| `.github/workflows/` | `[CONFIG]` | `build-elf.yml` e `release-elf.yml` |

## Changelog Recente
- `v1.3.0` (`db0c338`): Transição para Store Mode no PS5 (`127.0.0.1:9077`) gravando slots nativos no Payload Manager e remoção do botão de execução direta na UI.
- Atualizações locais pós-`db0c338` (pendentes de commit/deploy prod): filtro de histórico exibindo apenas `.elf`/`.bin`, correção de paginação por `by_release` em `getBySlug`, inclusão de `HSgod/ps5-fpsunlocker-gta6`, auditoria e fixação de categorias em `38` repositórios (`CURATED_CATEGORY_OVERRIDES`), reflexo especular PS5 nos cards, header com bandeiras SVG em `44px` e refatoração dos menus `Select` (`modal={false}`, `alignItemWithTrigger={false}`, alvos `40px`).
