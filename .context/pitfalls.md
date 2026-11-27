# Pitfalls — PS5 Payload Hub

1. **Skills Zero-Drift:** Todas as skills locais vivem em `.claude/skills/` e são apontadas por `.agents/skills.json`. Nunca duplique pastas em `.agents/skills/`.
2. **Mixed Content no Browser:** Páginas HTTPS (Vercel) não podem conectar em `http://192.168.x.x`. O Bridge Local deve rodar em `127.0.0.1:47921` (origem confiável) com validação rigorosa de CORS e IP alvo LAN/privado ou informado pelo usuário.
3. **Contenção de OCC no Convex:** Nunca dispare múltiplas mutações concorrentes escrevendo no mesmo documento sem necessidade; use `@convex-dev/rate-limiter` e atualizações atômicas/determinísticas.
4. **Rate Limit da GitHub API:** Sem `GITHUB_TOKEN` em `convex env`, a API pública do GitHub limita a 60 req/h por IP. Use GraphQL batching, ETag/cache e tratamento gracioso de 403/429.
5. **Segurança de Binários:** Nunca execute ou envie `.elf` para o PS5 sem exibir origem, versão e SHA-256 (quando disponível), e valide o checksum no Bridge antes do envio TCP `:9021`.
6. **Zero Tech Leaks na UI:** Nunca exponha nomes de infra (`Convex`, `Turnstile`, `GraphQL`) em textos visíveis ao usuário final.
7. **Overlays & Animações:** Use `bg-black/50` (nunca `backdrop-blur`), `motion/react` (nunca `framer-motion`) para enter/exit/drawers, e `transition-*` do Tailwind para hover/focus.
