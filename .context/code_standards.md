# Code Standards — PS5 Payload Hub

- **TypeScript estrito:** Zero `any`; tipos derivados dos schemas e validadores Convex (`v.*`).
- **Convex (Object-form only):**
  - Toda função registrada (`query`, `mutation`, `action`, `internal*`) usa sintaxe object-form com `args` e `returns` explícitos.
  - Imports de servidor sempre de `./_generated/server` e `./_generated/api` (nunca `convex/server`).
  - Zero `.collect()` sem limite em tabelas crescentes; usar `.withIndex(...)` e `.paginate(...)` ou `.take(n)`.
  - `"use node";` somente em arquivos exclusivos de actions Node.
- **Next.js App Router:** Server Components por padrão; `"use client"` apenas para interatividade, hooks ou browser APIs.
- **Microcopy & UI:** Rótulos de 1–3 palavras, botões `[Verbo] + [Objeto]`, `tabular-nums` em todos os números/estrelas/votos/datas, 4 estados obrigatórios (loading skeleton, empty com CTA, error resolutivo, success toast).
- **Testes:** TDD obrigatório com Vitest + `convex-test` para helpers puros, ingestão/sync, votação anti-flood e checksum do Bridge.
