# CONTEXT — PS5 Payload Hub

## O que é o projeto
**PS5 Payload Hub** (`https://github.com/axfuury/PS5-Payload-Hub`) é um hub gratuito e comunitário para descoberta, verificação e envio de payloads `.elf`, game patches e ferramentas homebrew para PlayStation 5 jailbroken.

## Diferenciais da v1
1. **Descoberta GitHub & Manifests:** Indexa repositórios individuais (`owner/repo`) e manifests `payloads.json` existentes (ex.: `itsPLK/ps5-payloads-mirror`) com deduplicação canônica por `canonicalSlug`.
2. **Curadoria & Selo `Recomendado`:** Combina estrelas do GitHub, proporção de votos da comunidade (`up`/`down`), atividade recente e disponibilidade de código aberto / checksum SHA-256.
3. **Votação Sem Login Anti-Flood:** Identificador anônimo derivado no servidor (`voterHash`), índice composto por `(repoId, voterHash)` e rate limiting via Convex.
4. **Compatibilidade Bidirecional (`/api/payloads.json`):** Expõe feed dinâmico compatível com `itsPLK/ps5-payload-manager` (`CUSTOM_REPOSITORIES.md`).
5. **Ponte Local (`packages/bridge`):** Agente CLI em `127.0.0.1` que valida SHA-256 e envia `.elf` para `<IP_DO_PS5>:9021` (`elfldr`), desbloqueando `Enviar para PS5` na web UI com Readiness Gate.

## Estado atual
v1 implementada e verificada localmente (Next.js 16 + Convex dev + Bridge `:9021` + feed `/api/payloads.json` com 34 payloads populados via manifest). Pendente apenas `GITHUB_TOKEN` em `convex env` para enriquecimento completo de estrelas/changelogs via GitHub REST API.
