# Domain Map — PS5 Payload Hub

Schema completo definido em [schema.ts](file:///c:/Users/Fuury/Desktop/PS5-Hub/convex/schema.ts).

## Entidades Convex (7 Tabelas)

| Tabela | Papel | Campos Principais | Índices |
|---|---|---|---|
| `repositories` | Catálogo de repositórios PS5 | `canonicalSlug` (`owner/repo`), `githubRepoId`, `displayName`, `description`, `searchText`, `category`, `stars`, `firmwares`, `tags`, `latestTag`, `latestAssetName`, `latestAssetUrl`, `latestAssetSha256`, `upVotes`, `downVotes`, `recommendedScore`, `isRecommended`, `syncStatus`, `etag`, `submittedBy` | `by_canonical_slug`, `by_github_repo_id`, `by_recommended_score`, `by_category_score`, `by_stars`, `by_latest_release`, `by_sync_status`, `search_repositories` (searchIndex) |
| `releases` | Releases do GitHub (até 5 por repo) | `repoId`, `tagName`, `title`, `notes`, `htmlUrl`, `publishedAt`, `isPrerelease` | `by_repo_published`, `by_repo_tag` |
| `releaseAssets` | Binários/arquivos de cada release | `repoId`, `releaseId`, `name`, `downloadUrl`, `sizeBytes`, `sha256`, `kind`, `firmwareHint` | `by_release`, `by_repo` |
| `votes` | Voto único anônimo por repo/dispositivo | `repoId`, `voterHash`, `direction` (`up` \| `down`), `updatedAt` | `by_repo_voter`, `by_repo`, `by_voter` |
| `repoAliases` | Slugs antigos/redirecionados no GitHub | `aliasSlug`, `canonicalRepoId`, `canonicalSlug` | `by_alias_slug`, `by_canonical_repo` |
| `syncSources` | Fontes rastreadas pelo sync | `kind` (`manifest_json` \| `github_repo`), `urlOrSlug`, `label`, `enabled`, `defaultCategory`, `lastSyncedAt`, `lastStatus`, `lastError` | `by_url_or_slug`, `by_enabled` |
| `syncRuns` | Histórico/auditoria de execuções de sync | `sourceId`, `trigger` (`cron` \| `manual` \| `suggestion`), `status`, `startedAt`, `finishedAt`, `processedCount`, `errorMessage` | `by_started_at` |

## Taxonomia & Enums Oficiais
- **Categorias (`categoryValidator`):** `tools` (*Ferramentas*), `game_patches` (*Patches de Jogos*), `loaders` (*Loaders*), `servers` (*Servidores*), `homebrew` (*Homebrew*), `other` (*Outros* — não exibida nos filtros de pílulas).
- **Status de Sincronização (`syncStatusValidator`):** `queued` → `syncing` → `synced` | `failed`.
- **Tipos de Asset (`assetKindValidator`):** `elf` | `bin` | `patch` | `archive` | `other`.
- **Dados Pessoais (LGPD):** Nenhum campo armazena email, nome real, CPF, endereço, MAC ou IP do console; `voterHash` é digest SHA-256 irreversível com salt de servidor.
