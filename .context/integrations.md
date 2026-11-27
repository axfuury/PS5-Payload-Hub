# Integrations — PS5 Payload Hub

## 1. GitHub REST API (`convex/lib/github.ts` & `convex/sync.ts`)
- **Autenticação:** `Bearer ${env.GITHUB_TOKEN}` opcional (recomendada para sair de 60 req/h para 5.000 req/h).
- **Endpoints consumidos:**
  - `GET https://api.github.com/repos/{owner}/{repo}` com header `If-None-Match: <etag>` (`304 Not Modified` evita escrita e economiza cota).
  - `GET https://api.github.com/repos/{owner}/{repo}/releases?per_page=5`
  - Probes `HEAD`/`GET` em `raw.githubusercontent.com` (`assets/icon0.png`, `logo.png`, `README.md`) para resolver logo real do projeto com fallback no avatar do owner.
- **Verificação de Checksum:** Prioridade `asset.digest` (`sha256:...` nativo do GitHub) → arquivos sidecar (`.sha256`, `sha256sums.txt`, máx `10 KB`, até `5` por repo) → regex 64-hex nas notas da release.
- **Tratamento de falhas:** HTTP `403`/`429` interrompe o lote atual e marca `rateLimited: true`; `404` e timeouts registram `syncStatus: "failed"` preservando os dados anteriores.

## 2. Manifest Comunitário (`itsPLK/ps5-payloads-mirror`)
- **Fonte:** `https://raw.githubusercontent.com/itsPLK/ps5-payloads-mirror/main/payloads.json`
- **Ingestão:** `parseManifestPayloadsJson` extrai slugs canônicos GitHub (desduplicados por `canonicalSlug`) e cria `syncSources` do tipo `github_repo`. Sincronizado via cron a cada `6` horas (`convex/crons.ts`).

## 3. Google Translate (`convex/translate.ts` & `convex/lib/translate.ts`)
- **Acionamento:** Sob demanda no cliente (`hub-client.tsx`) quando idioma != `"en"`, em lotes de até `50` textos (`<= 600` chars) com cache em `sessionStorage`.
- **Provedores:** Usa `https://translation.googleapis.com/language/translate/v2` se `GOOGLE_TRANSLATE_API_KEY` estiver definida; caso contrário usa endpoint público `translate.googleapis.com/translate_a/single?client=gtx` com timeout de `4500ms` e concorrência `8`. Nunca lança erro fatal — falha parcial devolve texto original (`translated: false`).

## 4. PS5 Payload Manager Local (`packages/ps5-app` & `src/app/api/payloads.json`)
- **Feed JSON de entrada para o Payload Manager:** `GET /api/payloads.json` retorna até 100 payloads ativos com `s-maxage=300, stale-while-revalidate=600`.
- **Store API local no PS5 (`127.0.0.1:9077`):**
  - `GET /api/local/status` — verifica saúde do daemon local.
  - `GET /api/local/installed` — lista slots instalados em `/data/pldmgr/payloads/local/`.
  - `POST /api/local/install` — baixa, valida SHA-256 / ELF e instala slot para o Payload Manager listar e iniciar.
