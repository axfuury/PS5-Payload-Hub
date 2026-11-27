# Domain Map — PS5 Payload Hub

## Entidades Principais

| Entidade | Tabela Convex | Campos Chave |
|---|---|---|
| Repositório indexado | `repositories` | `canonicalSlug` (`owner/repo`), `name`, `owner`, `description`, `category`, `stars`, `latestTag`, `latestReleaseAt`, `recommendedScore`, `isRecommended`, `upVotes`, `downVotes`, `firmwares`, `sourceOpen`, `syncStatus` |
| Versão / Release | `releases` | `repoId`, `tagName`, `title`, `notes`, `publishedAt`, `htmlUrl` |
| Artefato executável | `releaseAssets` | `repoId`, `releaseId`, `name`, `downloadUrl`, `sizeBytes`, `sha256`, `kind` (`elf` \| `bin` \| `patch` \| `archive`) |
| Voto comunitário | `votes` | `repoId`, `voterHash`, `direction` (`up` \| `down`), `updatedAt` |
| Fonte de ingestão | `syncSources` | `kind` (`manifest_json` \| `github_repo`), `urlOrSlug`, `enabled`, `lastSyncedAt`, `lastStatus` |
| Histórico de sync | `syncRuns` | `sourceId`, `status` (`queued` \| `syncing` \| `synced` \| `failed`), `processedCount`, `errorMessage` |

## Taxonomia Oficial
- Categorias: `tools`, `game_patches`, `loaders`, `servers`, `homebrew`, `other`
- Status de sync: `queued` -> `syncing` -> `synced` -> `failed`
- Identificador de votante: `voterHash` (jamais MAC/IP bruto)
