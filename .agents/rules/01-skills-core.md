---
trigger: always_on
---

# SKILLS CORE (MÉTODOS & GOVERNANÇA) — PS5-Hub

> Define **quando** cada skill de método é lida e governa o Depth Gate (sem repetir `CLAUDE.md`).

---

## Regras de integridade

- Skills upstream são **read-only**: nunca altere `SKILL.md` para adaptar comportamento.
- Processo, prioridade e gatilhos vivem aqui e no `CLAUDE.md` — nunca na skill.
- Confirme que pasta e `SKILL.md` existem antes do uso; se faltar skill obrigatória, alerte a lacuna.
- Toda skill nova deve ser registrada em `01-skills-core.md`, `02-skills-stack.md` ou `03-skills-project.md`.

---

## Ordem operacional por nível

### Nível 0 — Direto
1. Implementar → 2. Verificação objetiva → 3. Reportar em 1–2 frases (nenhuma skill de processo se aplica).

### Nível 1 — Padrão
1. Ler `.context/` (quando existir)
2. Ler `fable-method` e as skills aplicáveis em `02-skills-stack.md`
3. Declarar arquivos, escopo, Definition of Done e Contrato de Resiliência
4. Implementar → 5. Verificação pós-task (com auto-auditoria adversarial se tocar em backend/dados)

### Nível 2 — Profundo
1. Ler `.context/` (quando existir)
2. `brainstorming` — refinar requisito, alternativas e spec aprovado
3. Plan-Quality Gate → `plan-optimizer` (**o quê**) → `writing-plans` (**como**, tarefas de 2–5 min + Pré-Mortem)
4. Aguardar aprovação do plano
5. `subagent-driven-development` — execução por task
6. `requesting-code-review` — Review em 2 Estágios (*Spec Compliance* + *Code Quality & Safety*)
7. Verificação pós-task (com auto-auditoria adversarial de backend)

`fable-judge` nunca entra automaticamente — apenas com gatilho manual do usuário.

---

## Contrato de Resiliência Shift-Left (Pré-Mortem Obrigatório)

Todo plano de Nível 1 ou 2 deve responder às 5 Lentes Críticas **antes de codar**:

1. **Boundary & Spoofing (Regra 1):** Ações sensíveis e proteção anti-flood são validadas no servidor; nenhum identificador privilegiado vem confiável do client.
2. **Concorrência & Idempotência (Regras 2 e 7):** Proteção contra votos duplicados, cliques múltiplos, race conditions e conflito de OCC no Convex.
3. **Falhas Parciais & Timeouts:** Se a API do GitHub ou a ponte local falhar no meio, o catálogo permanece íntegro e recuperável.
4. **Orçamento de Leitura (Regra 6):** Consultas indexadas (`withIndex`), sem N+1 e sem scan completo em memória.
5. **Contrato de Borda de UI (Regra 9):** Estados de loading (skeleton), erro amigável e vazio (empty state) sem AI slop.

---

## Skills de método

| Skill | Status | Ler quando | Não usar para |
|---|---|---|---|
| `fable-method` | Nível 1 | Bug fix, refactor, análise, diagnóstico, auditoria | Trabalho criativo — use `brainstorming` |
| `brainstorming` | Nível 2 | Criar feature, componente ou comportamento novo | Correção de algo existente — use `fable-method` |
| `plan-optimizer` | Nível 2 | Sempre, antes de `writing-plans` | Nível 0 e 1 |
| `writing-plans` | Nível 2 | Após `plan-optimizer`, para detalhar execução | Substituir escolha de abordagem |
| `fable-loop` | Condicional | Trabalho multi-etapa longo com checkpoints | Task curta e atômica |
| `fable-domain` | Condicional | Criar ou revisar adapter de domínio recorrente | Feature local sem reuso |
| `fable-judge` | Manual | Pedido explícito de julgamento do que foi feito | Etapa automática pós-implementação |

### Divisão `fable-method` vs. `brainstorming`

- **Criar algo que não existe** → `brainstorming`
- **Consertar, melhorar ou entender algo que existe** → `fable-method`
- **Ordem obrigatória em Nível 2:** `plan-optimizer` → `writing-plans`

---

## Skills Superpowers (Plugin Global `~/.gemini/config/plugins/`)

| Skill | Nível | Acione quando |
|---|---|---|
| `brainstorming` | 2 | Trabalho criativo — antes de qualquer linha de código |
| `writing-plans` | 2 | Depois do `plan-optimizer`, para decompor execução |
| `subagent-driven-development` | 2 | Execução de tarefas independentes do plano aprovado |
| `executing-plans` | 2 | Apenas se subagentes não estiverem disponíveis |
| `dispatching-parallel-agents` | 1–2 | 3+ falhas independentes sem estado compartilhado |
| `systematic-debugging` | 1–2 | Qualquer bug, falha de teste ou comportamento inesperado |
| `test-driven-development` | 1–2 | Código novo ou bug fix (teste antes do código) |
| `requesting-code-review` | 2 | Após cada task (Review em 2 Estágios) |
| `receiving-code-review` | 1–2 | Ao processar retorno de review |
| `verification-before-completion` | 1–2 | Antes de qualquer afirmação de "pronto" |
| `using-git-worktrees` | 2 | Feature que exige isolamento em worktree limpo |
| `finishing-a-development-branch` | 2 | Fechar branch: verificar, merge ou pull request |
| `writing-skills` | — | Criar/revisar skills |

### Precedência sobre Superpowers

- **Regras invioláveis vencem sempre.**
- **Verificação pós-task do `CLAUDE.md` é canônica** (inclui `npx convex typecheck` e `.context/`).
- **Confidence Gate antes do plano:** incerteza para e pergunta; durante execução, decida e registre.
- **TDD obrigatório** em projeto novo, código novo e bug fix.
