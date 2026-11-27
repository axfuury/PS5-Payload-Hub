# Pitfalls & Débitos Técnicos — PS5 Payload Hub

## Armadilhas Conhecidas (Console PS5, Convex & Web)
1. **Navegador WebKit do PS5 — Dropdowns `@base-ui/react/select`:**
   - `modal={true}` trava o scroll do documento causando deslocamento horizontal e exigindo 2 cliques para alternar filtros; `alignItemWithTrigger={true}` abre menus cobrindo o botão. Mantenha `modal={false}` e `alignItemWithTrigger={false}` em [select.tsx](file:///c:/Users/Fuury/Desktop/PS5-Hub/src/components/ui/select.tsx), com itens `min-h-10` e destaque via `data-[highlighted]`/`data-[selected]`.
2. **Altura de `SelectTrigger` sobrescrita por `data-[size=default]`:**
   - O atributo `data-[size=default]:h-10` em `select.tsx` tem maior especificidade que `h-11` ou `h-10` isolado. Sempre passe `h-11 data-[size=default]:h-11` quando precisar alinhar com inputs `h-11`.
3. **Bandeiras Unicode quebram no WebKit do PS5:**
   - Emojis regionais (`🇧🇷`, `🇺🇸`) falham ou viram caixas/siglas no console. Use `<CountryFlag />` em [country-flag.tsx](file:///c:/Users/Fuury/Desktop/PS5-Hub/src/components/country-flag.tsx) com SVG inline e `<clipPath>` com `useId()`.
4. **Truncamento em `releaseAssets` por índice `by_repo`:**
   - Não consulte `releaseAssets` via `.withIndex("by_repo").take(100)` quando quiser exibir releases recentes; repositórios antigos com dezenas de releases consomem os 100 registros antes da release mais nova (`ps5upload v12.6.43`). Busque por release via `by_release` em `getBySlug`.
5. **Heurística ampla em `normalizeCategory` e sobrescrita no sync:**
   - Termos como `game`, `manager`, `jailbreak` e `NTP servers` classificam ferramentas em categorias erradas. Use `CURATED_CATEGORY_OVERRIDES` e preserve `submittedBy === "community"` em [normalize.ts](file:///c:/Users/Fuury/Desktop/PS5-Hub/convex/lib/normalize.ts) e [sync.ts](file:///c:/Users/Fuury/Desktop/PS5-Hub/convex/sync.ts).
6. **Ordem de ativos `-ps5` vs `-ps4` e filtro Store:**
   - `selectPrimaryAsset` deve preferir `-ps5` > neutro > `-ps4` sem suprimir payloads neutros legítimos (`ps4mount.elf`), e o drawer deve filtrar via `filterConsoleReleaseAssets` (apenas `.elf`/`.bin`).
7. **Card overlay `after:inset-0` vs stacking context:**
   - Em [payload-grid.tsx](file:///c:/Users/Fuury/Desktop/PS5-Hub/src/components/payload-grid.tsx), nunca coloque `relative` nos containers internos dos textos, ou `after:inset-0` do `<button>` deixa de cobrir o card inteiro; use `isolate` no `<article>` com `-z-10` na camada `.ps5-card-sheen`.
8. **Skills Zero-Drift, Overlays & Zero Tech Leaks:**
   - Skills locais vivem em `.claude/skills/` via `.agents/skills.json`; overlays de modal/drawer usam `bg-black/50` (sem `backdrop-blur`); nunca expor nomes de infra (`Convex`, `GTX`, SDKs) na UI.

## Débitos Técnicos Abertos
| Gravidade | Item | Localização | Impacto |
|---|---|---|---|
| **HIGH** | `translateDescriptions` lê `process.env.GOOGLE_TRANSLATE_API_KEY` direto e não possui rate limiting dedicado | [translate.ts](file:///c:/Users/Fuury/Desktop/PS5-Hub/convex/translate.ts) | Abuso de cota externa se houver spam na action pública |
| **HIGH** | `itsplk/ps5-payloads-mirror` entra como item no catálogo porque `garlic-savemgr` no manifest aponta para `git.etawen.dev` e cai no fallback `item.url` | [github.ts](file:///c:/Users/Fuury/Desktop/PS5-Hub/convex/lib/github.ts) | Exibe entrada espelho redundante em *Ferramentas* |
| **HIGH** | Arquivos acima de 300–600 linhas aguardando futura modularização | `sync.ts`, `main.c`, `github.ts`, `payload-detail-sheet.tsx`, `repositories.ts` | Manutenibilidade reduzida |
| **MEDIUM** | 4 módulos órfãos não importados em rotas ativas | `console-setup-dialog.tsx`, `suggest-repo-dialog.tsx`, `bridge-client.ts`, `watchlist.ts` | Peso morto no repositório e confusão de onboarding |
| **MEDIUM** | Variável `TURNSTILE_SECRET_KEY` declarada sem consumidor e ausência de `.env.example` | [convex.config.ts](file:///c:/Users/Fuury/Desktop/PS5-Hub/convex/convex.config.ts) | Drift de configuração |
| **MEDIUM** | `README.md` ainda foca apenas a ponte Node `:47921` sem documentar `ps5-app` (`127.0.0.1:9077` Store Mode) | [README.md](file:///c:/Users/Fuury/Desktop/PS5-Hub/README.md) | Documentação pública desatualizada |
