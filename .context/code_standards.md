# Code Standards — PS5 Payload Hub

- **TypeScript estrito:** Zero `any` em código de produção; tipos derivados de `Doc<"tabela">`, `Id<"tabela">` e validadores `v.*` do Convex.
- **Convex (Object-form only):**
  - Toda função registrada (`query`, `mutation`, `action`, `internal*`) usa object-form com `args` e `returns` explícitos.
  - Imports de servidor sempre de `./_generated/server` e `./_generated/api`; env vars declaradas em `convex/convex.config.ts` e lidas via `env` de `./_generated/server`.
  - Zero `.collect()` sem limite; usar `.withIndex(...)` e `.take(n)` ou `.paginate(...)`.
  - `"use node";` somente em arquivos exclusivos de actions Node.
- **Next.js App Router & React 19:**
  - Server Components por padrão; `"use client"` apenas para interatividade, hooks ou APIs de browser.
  - Preferir `useSyncExternalStore` para snapshots de `localStorage` e evitar `setState` síncrono dentro de `useEffect`.
  - Manter lógica de filtro/curadoria/bridge centralizada em `src/lib/` e `convex/lib/`, nunca duplicada em componentes.
- **UI, PS5 WebKit & Microcopy (Regra 9):**
  - Rótulos curtos (1–3 palavras), botões `[Verbo] + [Objeto]`, `tabular-nums` em contadores/datas/versões, Zero Tech Leaks na UI.
  - Contemplar os 4 estados: loading skeleton, empty state com CTA, erro resolutivo e feedback via toast (`sonner`).
  - Overlays usam `bg-black/50` (nunca `backdrop-blur`); dropdowns `Select` usam `modal={false}` e `alignItemWithTrigger={false}` com alvos `>= 40px` (`min-h-10`); bandeiras sempre em `<svg>` inline (`CountryFlag`) com `useId()`.
- **Testes:** TDD obrigatório com Vitest + `convex-test` cobrindo normalização/categorias, seleção de ativo `-ps5`, ingestão/aliases, votação anti-flood, tradução em lote, bridge LAN e filtros Store.
