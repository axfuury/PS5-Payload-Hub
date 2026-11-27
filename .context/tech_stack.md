# Tech Stack — PS5 Payload Hub

Versões verificadas no `package.json` em 2026-11-27:

- **Runtime:** Node.js `v24.22.3` · npm `11.19.1`
- **Framework Web:** `next` `16.4.6` (App Router, `src/`) · `react` `19.3.0` · `react-dom` `19.3.0`
- **Linguagem:** `typescript` `^5` (`@types/node` `^24.19.4`)
- **Estilização & UI:** `tailwindcss` `4.3.3` (`@tailwindcss/turbopack`) · `clsx` `^2.1.1` · `tailwind-merge` `^3.7.1` · `lucide-react` `^1.82.0` · `motion` `^14.14.0` (`motion/react`) · `sonner` `^2.0.8` · `vaul` `^1.1.2` · shadcn/ui
- **Backend & Banco em Tempo Real:** `convex` `^1.51.0` · `@convex-dev/rate-limiter` `^0.4.3`
- **Testes:** `vitest` `^5.1.2` · `convex-test` `^0.0.75` · `@edge-runtime/vm` `^5.0.0`
