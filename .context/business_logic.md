# Business Logic & Invariants — PS5 Payload Hub

## 1. Descoberta, Deduplicação e Curadoria (`convex/sync.ts` & `convex/lib/normalize.ts`)
- **Identidade canônica:** Toda URL ou `owner/repo` passa por `extractGitHubSlug` (lowercase). Redirecionamentos no GitHub (`by_github_repo_id`) acionam `mergeDuplicateRepoIntoCanonical`: migram votos únicos, limpam releases/ativos duplicados, gravam `repoAliases` e desativam a fonte antiga.
- **Classificação por categoria:**
  1. `resolveCuratedCategory(canonicalSlug)` aplica `CURATED_CATEGORY_OVERRIDES` (38 repositórios conhecidos) para impedir deriva de categoria entre syncs.
  2. Para repositórios da comunidade (`submittedBy === "community"`) com categoria diferente de `"other"`, `syncSingleRepoById` preserva a categoria escolhida.
  3. Demais casos usam `normalizeCategory` (evitando falsos positivos de `"game"`, `"manager"`, `"jailbreak"` e `"NTP servers"`).
- **Seleção de ativo principal (`selectPrimaryAsset`):** Prioridade `.elf` > `.bin` > `patch` > `archive` > `other`; dentro do mesmo tipo, binário explícito `-ps5` > neutro (ex.: `ps4mount.elf`) > `-ps4`,Payload direto > `-install`, e com `sha256` > sem `sha256`.

## 2. Cálculo de Recomendação (`convex/lib/scoring.ts`)
- Score determinístico `0..100`: `starsScore` (até `40`, escala `log10`) + `voteScore` (até `30`, Laplace `(up + 1)/(total + 2)`) + `freshnessScore` (até `15`, idade da última release) + `trustScore` (`8` se código aberto + `7` se possui SHA-256) + penalidade `-25` se `totalVotes >= 5 && down > up`.
- **`isRecommended = true`** exige: `recommendedScore >= 65`, sem rejeição comunitária (`!(totalVotes >= 5 && down > up)`) e sinal mínimo (`stars >= 15 || upVotes >= 5`).

## 3. Votação Anti-Flood (`convex/votes.ts`)
- **Idempotência:** Chave composta `(repoId, voterHash)`. Clicar na mesma direção remove o voto (`activeVote: null`); clicar na oposta inverte atomicamente na mesma transação Convex.
- **Rate Limits (`convex/lib/rateLimit.ts`):** `votePayload` (`token bucket`: 20/min, capacidade 6 por `voterHash`), `suggestRepo` (`fixed window`: 15/hora global), `triggerSync` (`fixed window`: 6/hora global).

## 4. Fluxo Console Store & Histórico de Releases (`src/lib/ps5-console-bridge.ts` & `packages/ps5-app`)
- **Histórico limpo:** `filterConsoleReleaseAssets` exibe na UI apenas `.elf` e `.bin`, ocultando instaladores PC/mobile (`.exe`, `.dmg`, `.apk`, `.zip`, etc.) e ocultando variantes `-ps4` quando existe equivalente `-ps5` na mesma release.
- **Store Mode PS5 (`127.0.0.1:9077`):** O botão principal da página inicial quando rodando no PS5 (`Bridge Online`) envia `{ slotSlug, downloadUrl, sha256, assetName, title }` para `POST /api/local/install`. O daemon C baixa o binário, valida SHA-256 (quando informado) e magic header ELF (`\x7fELF`), gravando `payload.elf` e `payload.json` em `/data/pldmgr/payloads/local/<slotSlug>/`.
