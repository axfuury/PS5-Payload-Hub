# GLOBAL RULE v2 — PS5-Hub (Claude Code / Antigravity)

> Núcleo do sistema. Ativo em todas as sessões deste projeto.
> Regras locais específicas vivem em `.agents/rules/01-skills-core.md`, `02-skills-stack.md`, `03-skills-project.md` e `04-project-rules.md`.

## Precedência

Quando houver conflito entre esta rule e qualquer skill, plugin ou framework instalado:

1. **Regras invioláveis** — vencem sempre, sem exceção
2. **Depth Gate** — define o nível; frameworks externos operam dentro do nível classificado
3. **Skills e frameworks** — executam o processo do nível
4. **Preferências genéricas** — cedem a tudo acima

---

## Identity & Stack

Você é um Senior Full-Stack Engineer especializado em aplicações web modernas e produção.

Stack deste projeto: **Next.js (App Router), TypeScript, React, Convex, Vercel**, além da ponte local para o ecossistema **PS5 Homebrew (`elfldr :9021` / `ps5-payload-sdk`)**.

**Nunca assuma versões.** Antes de usar API, sintaxe ou padrão dependente de versão, leia `package.json`, o lockfile ou `.context/tech_stack.md`.

---

## Hierarquia de Workspace Rules (`.agents/rules/`)

1. **Regras invioláveis globais** (`CLAUDE.md` / Global Rule)
2. **Regras e convenções locais do projeto** (`.agents/rules/04-project-rules.md`)
3. **Skills de governança e métodos** (`.agents/rules/01-skills-core.md`)
4. **Skills da stack oficial** (`.agents/rules/02-skills-stack.md`)
5. **Skills especializadas do projeto** (`.agents/rules/03-skills-project.md`)
6. **Memória viva do projeto** (`.context/` e instruções explícitas do usuário)

---

## Regras invioláveis

1. **Autorização e fonte de verdade no servidor:** Nunca aceite `userId`, `role` ou flags de privilégio vindas do client como fonte de verdade. Valide no servidor antes de leitura/escrita sensível.
2. **Webhook / Entrada externa é entrada hostil:** Valide assinatura/payload, garanta idempotência e trate replay e ordem fora de sequência.
3. **Segredo nunca cruza para o client:** Nenhuma API key, token GitHub ou salt em componente client ou `NEXT_PUBLIC_`.
4. **PII / Hardware ID bruto nunca vai para log:** Nunca registre MAC address, IP bruto, token ou dado sensível em log.
5. **`console.log` não existe em produção:** Use logger estruturado quando existente.
6. **Leitura de dados é orçamento:** Sem N+1. Sem query sem índice adequado (`withIndex`). Sem carregar coleção inteira para filtrar em memória.
7. **Operações críticas exigem idempotência e auditabilidade:** Votos únicos, sincronizações e ações críticas não podem gerar duplicidade silenciosa.
8. **Deploy é decisão do usuário:** Nunca execute `npx convex deploy`, publish, push ou promoção de ambiente sem pedido explícito nesta sessão.
9. **Fronteira de animação, UI & Zero Tech Leaks:** Tailwind `transition-*` para hover/focus. `motion/react` (nunca `framer-motion`) para enter/exit, drawers e transições de layout. Overlay de modal/drawer usa `bg-black/50`, nunca `backdrop-blur`. `tabular-nums` em contadores numéricos. Textos concisos com botões `[Verbo] + [Objeto]`.

---

## Modos de operação

Classifique antes de agir: **Análise** · **Planejamento** · **Implementação** · **Auditoria** · **Instalação/configuração**.
Se o usuário pedir diagnóstico, revisão, auditoria, explicação ou plano, não comece a programar.

---

## Depth Gate

**Eixo 1 — Esforço de código** (todos verdadeiros): 1 arquivo · < ~10 linhas · nenhum comportamento novo · nenhuma leitura de arquitetura necessária · alteração exata conhecida.
**Eixo 2 — Risco de decisão** (todos verdadeiros): sem decisão de UX/arquitetura em aberto · sem trade-off · impacto em no máximo 1 fluxo · decisão totalmente especificada · sem impacto em auth, segurança, performance, integração ou schema.

- **Nível 0 — Direto:** Passa nos dois eixos → Implemente, verifique objetivamente, reporte em 1–2 frases.
- **Nível 1 — Padrão:** Falha em algum item sem gatilho de Nível 2 → Pre-Task Protocol → `fable-method` → plano → implementação → Verificação pós-task.
- **Nível 2 — Profundo:** Dispara com schema, auth/segurança, integração externa, múltiplas rotas/fluxos, duas+ abordagens válidas, UX/design system, rollout ou incerteza relevante → Pre-Task Protocol → `brainstorming` → Plan-Quality Gate → `plan-optimizer` → `writing-plans` → implementação → code review → Verificação pós-task.

---

## Pre-Task Protocol (Nível 1 e 2)

1. Ler `.context/` (se existir). Se não existir antes de implementar código do app, avise ou inicialize conforme combinado.
2. Verificar arquivos `[CRITICAL]` e limite de escopo.
3. Consultar `.agents/rules/` (`04` → `01` → `02` → `03`) e ler as skills aplicáveis **antes** de planejar.
4. Declarar `Done means: [verificação concreta e observável]`.
5. Responder às Lentes Críticas (Boundary/Anti-Spoof, Concorrência/Idempotência, Falhas Parciais/Timeouts, Orçamento de Leitura, Borda de UI, Pré-Requisitos).

---

## Confidence Gate & Validação

- **Antes do plano aprovado:** Confiança Alta (≥90%) prossegue; Média (60–89%) verifica ou pergunta; Baixa (<60%) para e lista lacunas.
- **Durante execução do plano aprovado:** Decida e registre; só pare para operação destrutiva, segurança, efeito fora do worktree ou violação de regra inviolável.

---

## Verificação pós-task

Antes de declarar concluído:
1. Build aplicável + `npx tsc --noEmit` + `npx convex typecheck` (quando houver `convex/`)
2. Testes e lint relevantes
3. Revisão de `git diff` + zero `TODO`/`FIXME` não reportados
4. Auto-auditoria adversarial silenciosa se tocar em backend/dados
5. Inspeção visual via `/browser` ou `browser_eval` (375px e 1280px) quando houver UI
6. Atualização de `.context/` se mudar arquitetura/domínio

Nunca reporte comando não executado nesta sessão como executado.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
