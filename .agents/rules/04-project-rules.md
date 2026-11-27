---
trigger: always_on
---

# REGRAS DO PROJETO (CONVENÇÕES LOCAIS & LEIS DO REPOSITÓRIO) — PS5-Hub

> Regras de arquitetura, segurança e invariantes de domínio **específicas do PS5-Hub**.
> Estas regras prevalecem sobre preferências genéricas e orientam toda implementação neste repositório.
>
> **Destino:** `.agents/rules/04-project-rules.md` (Antigravity).

---

## 1. Leis de Arquitetura e Anti-Duplicação

- **Módulo Centralizado:** Toda lógica de comunicação com a GitHub API, cálculo de score/badge `Recomendado` e envio para o PS5 deve viver em módulos compartilhados (`lib/` ou `convex/`), nunca duplicada entre componentes.
- **Camada de Abstração:** Componentes de UI não consultam a API do GitHub diretamente; toda indexação, cache e agregação passa pelo backend Convex.
- **Separação Nuvem vs. Rede Local (LAN):** O backend na nuvem gerencia catálogo, releases, checksums e votos; o envio de binários `.elf` para o console (`<IP_DO_PS5>:9021`) ocorre exclusivamente pela ponte local do usuário.

---

## 2. Padrões de Domínio e Nomenclatura Locais

| Conceito do Projeto | Nomenclatura Oficial | Evitar / Proibido |
|---|---|---|
| Repositório indexado | `repository` / `repoId` | `plugin`, `modItem` |
| Artefato executável / patch | `payload` / `releaseAsset` | `fileBlob`, `rom` |
| Identificador anônimo do votante | `voterHash` | `macAddress`, `rawConsoleId`, `psid` |
| Status de sincronização GitHub | `queued` -> `syncing` -> `synced` -> `failed` | `pending`, `done` |

---

## 3. Invariantes de Segurança, Votos e Catálogo

1. **Privacidade do Console (Regra 4):** Nunca armazene ou registre em log endereço MAC, IP em texto puro ou hardware ID bruto do console. Use apenas hash irreversível (`SHA-256` com salt) para `voterHash`.
2. **Idempotência de Votos (Anti-Flood):** Cada `(payloadId, voterHash)` pode manter no máximo 1 voto ativo (`up` | `down`), com rate limiting no servidor e proteção anti-bot na borda web.
3. **Integridade de Artefatos:** Payloads indexados de repositórios externos devem exibir origem, data da release, firmware alvo (quando informado) e hash SHA-256 (quando disponível) antes do download/envio.
4. **Sem Secrets no Client (Regra 3):** Tokens do GitHub (`GITHUB_TOKEN`) e salts de hash vivem estritamente nas variáveis de ambiente do servidor (`convex-env`), nunca no client.

---

## 4. Preferências do Desenvolvedor

- Projeto gratuito e comunitário (sem fluxos de checkout, planos pagos ou billing).
- Manter apenas skills e rules efetivamente utilizadas pelo projeto.
