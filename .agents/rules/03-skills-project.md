---
trigger: always_on
---

# SKILLS DO PROJETO (NICHO & CUSTOM) — PS5-Hub

> Registra e governa skills especializadas que pertencem **exclusivamente ao PS5-Hub** (ex: comunicação com `elfldr` na porta `9021`, geração/validação de payloads `.elf` com `ps5-payload-sdk`, regras específicas de indexação GitHub).
>
> **Destino:** `.agents/rules/03-skills-project.md` (Antigravity).

---

## 1. Tabela de Skills Especializadas deste Repositório

| Skill | Localização | Acione quando | Regras e Cuidados Críticos |
|---|---|---|---|
| *(nenhuma instalada no momento)* | `.claude/skills/<nome>/` | *(adicionar quando criarmos skills específicas do ecossistema PS5/GitHub)* | *(verificação de SHA-256, compatibilidade de firmware, sem execução automática não confirmada)* |

---

## 2. Protocolo de Inclusão de Nova Skill

Ao adicionar uma skill específica do PS5-Hub (ex: bridge `elfldr :9021` ou `ps5-payload-sdk`):
1. Crie o diretório em `.claude/skills/<nome>/` contendo `SKILL.md` (com frontmatter `name` e `description` claros).
2. Mantenha `.agents/skills.json` apontando para `.claude/skills` (Zero-Drift).
3. Registre a skill imediatamente na tabela acima declarando a condição de disparo e cuidados críticos.
