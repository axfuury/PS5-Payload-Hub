---
trigger: always_on
---

# SKILLS STACK — PS5-Hub

> Define **quando** cada skill da stack do projeto é ativada.
> Cobre: Next.js (App Router), React, Convex Backend, Vercel Labs e UI Anti-Slop.
>
> **Destino:** `.agents/rules/02-skills-stack.md` (Antigravity). No Claude Code o roteamento é nativo via `description`.

---

## 1. Convex Backend (`convex/agent-skills`)

Ponto de entrada: `convex`. Leia a especializada aplicável **antes de planejar**:

| Área | Skill | Acione quando |
|---|---|---|
| Geral & Roteador | `convex` | Qualquer alteração em `convex/`, dados, convenções ou arquitetura |
| Arquitetura & Schema | `convex-design` | Modelagem de tabelas, índices compostos, queries/mutations/actions e sync |
| Especialista Backend | `convex-expert` | Sintaxe object-form, validators, HTTP actions, crons e padrões Convex |
| Crons & Sync GitHub | `convex-crons` | Rotinas agendadas de sincronização de repositórios, estrelas e releases |
| Variáveis & Secrets | `convex-env` | Tokens de API (ex: GitHub PAT) e salts tipados e isolados do client |
| Componentes Prontos | `convex-suggest` | Avaliar componentes como `@convex-dev/rate-limiter` ou `@convex-dev/sharded-counter` |
| Review & Qualidade | `convex-reviewer` | Revisão de segurança, validators, determinismo (sem `Date.now()` em queries) e performance |
| Autorização & Anti-Spoof | `convex-authz` | Limites de acesso, endpoints administrativos/moderação e prevenção de impersonation |
| Testes & Verificação | `convex-test` / `convex-verify` | Testes determinísticos in-memory com `convex-test` + Vitest (ex: votos únicos e anti-flood) |
| Performance & OCC | `convex-advisor` | Contenção OCC (ex: contadores de voto), N+1, amplificação de leitura via insights 72h |
| Observabilidade | `convex-insights` | Diagnóstico de logs, falhas e latência em funções Convex |
| Docs Atualizadas | `convex-docs` | Conferir API exata da versão instalada antes de implementar |
| Deploy Guard | `convex-deploy-guard` | Classificação de target (`dev`/`preview`/`prod`) e consentimento explícito para prod (Regra 8) |
| Prontidão de Launch | `convex-launch-readiness` | Diagnóstico consolidado de backend antes de ir para produção |

---

## 2. Next.js, Vercel & React (Oficial Vercel Labs)

| Skill | Origem | Acione quando |
|---|---|---|
| `next-best-practices` | `.claude/skills` | App Router, Server Components (RSC) vs Client, async `params`/`cookies`/`headers`, route handlers, `next/image`, `next/font`, hydration |
| `vercel-react-best-practices` | `.claude/skills` | Eliminação de waterfalls (`Suspense`, `Promise.all`), bundle size, anti-barrel imports, `next/dynamic`, re-renders |
| `vercel-composition-patterns` | `.claude/skills` | Composição React limpa, evitar boolean props proliferadas, compound components, context providers |
| `web-design-guidelines` | `.claude/skills` | Revisão de UI, conformidade WCAG/acessibilidade, espaçamento, tipografia, contraste e usabilidade |

---

## 3. UI, Responsividade, Acabamento e Escopo

| Skill | Origem | Acione quando |
|---|---|---|
| `anti-ai-slop-ui` | `.claude/skills` + `koore-core` | Criar, estilizar ou refatorar qualquer UI, tabela, card ou modal (padrão Linear/Stripe, `tabular-nums`, sem clichês de IA) |
| `product-microcopy-ux` | `.claude/skills` | Redação de UI, rótulos, botões (`[Verbo] + [Objeto]`), badges (`Recomendado`) e mensagens de erro claras |
| `user-journey-prerequisites` | `.claude/skills` | Fluxos que exigem configuração prévia (ex: IP do PS5 / loader ativo antes de enviar payload) e empty states úteis |
| `modern-web-guidance` | Plugin Global | Padrões web modernos (dialogs nativos, popovers, container queries, validação de forms e Core Web Vitals) |
| `responsive-adaptive-design` | `.claude/skills` | Layouts adaptativos para desktop, mobile (375px) e navegadores limitados (ex: browser interno do PS5) |
| `avoid-feature-creep` | `.claude/skills` | Controlar escopo e evitar funcionalidades fora do objetivo aprovado |

---

## 4. Diretrizes de Frontend & Animação

- **Regra Inviolável 9:** Tailwind `transition-*` para hover/focus. `motion/react` (nunca `framer-motion`) para enter/exit, drawers e transições de layout.
- **Overlays:** Todo modal ou drawer usa `bg-black/50`, nunca `backdrop-blur`.
- **Valores Numéricos:** Sempre usar `tabular-nums` em estrelas, contadores de votos (👍/👎), versões e datas.
- **Protocolo de Inspeção Visual:** Testar com `/browser` ou `browser_eval` em viewport 375px (mobile) e 1280px (desktop) antes de declarar pronto.
- **Google Chrome Modern Web Standards:** Consultar `npx -y modern-web-guidance@latest search "<termo>"` antes de improvisar JS para interações padrão de DOM.
