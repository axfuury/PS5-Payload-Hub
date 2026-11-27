---
name: anti-ai-slop-ui
description: "Design taste de elite e eliminação de clichês visuais de IA (AI slop) em Next.js, React e Tailwind. Use sempre ao criar, estilizar ou refatorar componentes visuais, páginas, telas, modais, formulários, tabelas, dashboards, listas e fluxos de checkout ou onboarding."
---

# Anti-AI Slop UI — Design Taste de Elite

> Padrão estético e de engenharia visual para eliminar interfaces genéricas de IA ("AI Slop") e entregar software com acabamento de produtos de classe mundial (estilo **Linear, Vercel e Stripe**).

---

## 1. O que é Proibido (Os Clichês de IA)

Nunca implemente os seguintes padrões automáticos de IA:

* ❌ **Gradientes Roxos/Azuis Genéricos:** Proibido usar `bg-gradient-to-r from-purple-500 to-indigo-600` em botões, textos ou headers. Use cores sólidas refinadas ou micro-acentos sutis.
* ❌ **O Clichê "Warm Cream & Terracota" da IA:** Proibido usar fundo creme/bege (#F4F1EA) com acento terracota (#D97757) e fonte serifada padrão para qualquer coisa que não seja especificamente solicitado pelo cliente. É a assinatura de texto gerado por IA.
* ❌ **Dark Mode com Verde-Ácido Sem Contexto:** Proibido colocar fundo preto absoluto com botões verde-neon brilhante para fingir "visual tech". Cores de destaque devem nascer da identidade do produto.
* ❌ **Tipografia Preguiçosa Sem Briefing:** Proibido usar sempre Inter, Roboto, Arial ou Space Grotesk por inércia. Escolha fontes com intenção clara de marca (sans técnica para SaaS, serif refinada para editorial, mono para dados densos).
* ❌ **Cards Flutuantes no Vazio:** Proibido centralizar um `max-w-md` no meio de uma tela 100vw com fundo cinza sem contexto, sem padding inteligente e sem estrutura visual clara.
* ❌ **Sombras Cinzas Sujas:** Evite `shadow-lg` cinza genérica que parece blur sujo. Prefira bordas ultra-sutis (`border border-zinc-200 dark:border-zinc-800/80`) com sombras difusas de alta elevação (`shadow-[0_1px_3px_rgba(0,0,0,0.05)]`).
* ❌ **Backdrop-blur Pesado em Overlay:** Conforme a Regra Inviolável 9, overlays de modais e drawers usam `bg-black/50`, nunca `backdrop-blur` (evita lentidão em mobile e GPU thrashing).
* ❌ **Modais Desktop Forçados em Mobile:** Em telas pequenas, modais centrais cortam texto e brigam com o teclado virtual. No mobile, formulários e detalhes usam **Bottom Sheets táteis** (`vaul` Drawer) com gesto natural de arrastar para fechar.
* ❌ **Spinners Circulares Centralizados:** Nunca use um spinner genérico no meio de uma página branca. Use **Skeleton Loaders** que espelham exatamente a geometria do conteúdo final.
* ❌ **Micro-interações Caóticas Dispersas:** Fade-and-slide em cada card individual gera poluição visual de IA. Prefira **um único momento coreografado** na abertura da página ou transição de tela.

---

## 2. Princípios Estéticos de Elite

### A. Tipografia de Precisão
* **Números e Valores:** Sempre aplique `tabular-nums` em moedas, preços, contadores, datas e colunas numéricas para evitar que a interface trema ou desalinho ao atualizar dados.
* **Títulos e Headings:** Use `tracking-tight` em títulos H1 a H3 (`font-semibold tracking-tight text-zinc-900 dark:text-zinc-50`).
* **Hierarquia de Texto:**
  * Primário: `text-zinc-900 dark:text-zinc-100` (alto contraste).
  * Secundário: `text-zinc-600 dark:text-zinc-400`.
  * Terciário/Muted: `text-zinc-400 dark:text-zinc-500`.

### B. Paleta e Superfícies
* Adote **Zinc** ou **Slate** como base neutra.
* Fundo escuro premium: `bg-zinc-950` com superfícies de elevação em `bg-zinc-900/60` e bordas em `border-zinc-800`.
* Fundo claro premium: `bg-zinc-50` com superfícies em `bg-white` e bordas em `border-zinc-200/80`.
* Use uma **única cor de destaque funcional** (Accent Color) por tela (ex: Emerald para financeiro, Indigo ou Amber para ações primárias), mantendo o restante monocromático e silencioso.

### C. Micro-interações e Animações
* **Hover e Focus:** Use Tailwind puro (`transition-colors duration-150`, `hover:bg-zinc-100 dark:hover:bg-zinc-800`).
* **Enter / Exit e Transições de Layout:** Use `motion/react` com springs naturais (`type: "spring", stiffness: 350, damping: 25`). Nunca use animações lentas ou que atrasem o uso da ferramenta pelo usuário.

---

## 3. Os 4 Estados Obrigatórios de Toda Tela

Nenhum componente de dados é considerado pronto sem contemplar:

1. **Loading State:** Skeletons com proporções idênticas ao layout final (`animate-pulse bg-zinc-200 dark:bg-zinc-800 rounded-md`).
2. **Empty State (Vazio com Ação):**
   * Ícone neutro em badge sutil;
   * Título objetivo: *"Nenhum pedido registrado hoje"*;
   * Descrição curta em tom prestativo;
   * Botão de Ação Direta (CTA) para o usuário sair do estado vazio.
3. **Error State:** Feedback claro, sem códigos de erro crípticos, com botão de "Tentar Novamente".
4. **Success / Feedback:** Feedback flutuante instantâneo via toast (`sonner`) na borda inferior/superior, sem bloquear a navegação.

---

## 4. Integração com Registries MCP (Shadcn / 21st.dev)

Ao criar novos componentes:
1. Verifique se o **MCP do Shadcn** está disponível para puxar componentes base (`button`, `dialog`, `dropdown-menu`, `input`, `table`, `tabs`, `badge`).
2. Use componentes primitivos acessíveis (Radix UI / React Aria) e aplique os tokens e classes do design system do projeto.
3. Garanta que todo formulário possua rótulos (`<label>`), mensagens de validação acessíveis e foco visível (`focus-visible:ring-2 focus-visible:ring-zinc-950 dark:focus-visible:ring-zinc-300`).
