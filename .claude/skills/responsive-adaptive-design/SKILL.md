---
name: responsive-adaptive-design
description: "Engenharia de responsividade universal e layouts adaptativos em múltiplos dispositivos (Mobile, Tablet e Desktop). Use SEMPRE ao criar, ajustar ou auditar páginas, telas, tabelas de dados, formulários, drawers, modais e componentes de navegação em Next.js e Tailwind."
---

# Responsive & Adaptive Design — Engenharia Multi-Dispositivo

> Padrão técnico e diretrizes de engenharia para garantir interfaces que se adaptam com fluidez natural em **Mobile (smartphones), Tablet (iPads/balcão) e Desktop**, eliminando quebras de layout, bugs de zoom e problemas de usabilidade tátil.

---

## 1. Os 3 Níveis Canônicos de Viewport

Nunca desenvolva pensando apenas em monitores desktop de 1080p. Todo componente visual deve ser desenhado para se comportar com excelência nos três níveis:

| Nível | Breakpoint Tailwind | Faixa de Largura | Comportamento Obrigatório |
|---|---|---|---|
| **Mobile** | Base (`< 768px`) | 320px – 767px | Mobile-first, foco na zona do polegar (*Thumb Zone*), bottom bars, drawers táteis, alvos de toque grandes. |
| **Tablet** | `md:` (`768px – 1023px`) | 768px – 1023px | Sidebar colapsada em rail de ícones ou gaveta lateral deslizante, grids de 2 colunas, densidade intermediária. |
| **Desktop** | `lg:` (`1024px+`) / `xl:` | ≥ 1024px | Sidebar fixa (256px), grids de 3 a 4 colunas, tabelas densas completas, hover states avançados habilitados. |

---

## 2. A Lei das Tabelas Responsivas

**Nunca permita que uma `<table>` quebre a largura da viewport ou force uma rolagem horizontal desajeitada no celular.**

### O Padrão Adaptativo (Cards no Mobile ↔ Tabela no Desktop)
Para qualquer visualização de dados tabulares (pedidos, clientes, faturas, produtos):

1. **Em telas Mobile (`block md:hidden`):**
   * Renderize uma lista de **Cards Verticais** compactos;
   * Destaque o identificador principal, status badge e o valor numérico em destaque (`tabular-nums`);
   * Ao tocar no card, abra um **Bottom Sheet** (`vaul` Drawer) com os detalhes completos da linha.
2. **Em telas Desktop/Tablet (`hidden md:block`):**
   * Renderize a `<table className="w-full">` completa, com cabeçalhos ordenáveis, colunas alinhadas e paginação.

```tsx
{/* Exemplo de Estrutura Adaptativa */}
<div className="block md:hidden space-y-3">
  {items.map((item) => (
    <div key={item.id} className="p-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
      {/* Resumo compacto para polegar */}
    </div>
  ))}
</div>
<div className="hidden md:block overflow-x-auto">
  <table className="w-full text-left">
    {/* Tabela densa de desktop */}
  </table>
</div>
```

---

## 3. Touch Targets & Ergonomia de Polegar

Em telas de toque (Mobile e Tablet), o polegar humano não tem a precisão de um cursor de mouse:

* **Tamanho Mínimo de Alvo de Toque:** Qualquer botão, ícone clicável, tab ou checkbox deve ter no mínimo **44x44px** de área clicável (`min-h-[44px] min-w-[44px] flex items-center justify-center`). Se o ícone visual tiver 18px, envolva-o em um container/padding com alvo de 44px.
* **Thumb Zone (Zona do Polegar):**
  * As ações primárias de conversão (ex: botão "Finalizar Pedido", "Adicionar à Sacola") devem ficar fixadas na parte inferior da tela (`fixed bottom-0 left-0 right-0`), onde o polegar alcança sem esforço;
  * Ações secundárias ou destrutivas podem ficar no topo.

---

## 4. Prevenção do Auto-Zoom no iOS Safari

O Safari no iPhone possui um comportamento agressivo: **se o usuário focar em um input com tamanho de fonte menor que 16px, o navegador dá um zoom involuntário que desalinha a interface inteira**.

* **Regra Obrigatória:** Todo `<input>`, `<select>` e `<textarea>` DEVE utilizar classe base `text-base` (16px) no mobile:
  ```tsx
  <input className="text-base md:text-sm rounded-md border border-zinc-200 ..." />
  ```
  *No desktop (`md:text-sm`), a tipografia pode reduzir para 14px com elegância, mas no mobile permanece rigorosamente em 16px.*

---

## 5. Suporte a Safe Area Insets (iPhone com FaceID)

Dispositivos modernos possuem cantos arredondados, câmeras no topo (*Dynamic Island* / Notch) e a barra preta de navegação do sistema no rodapé.

* **Barras e Ações Fixadas no Rodapé:**
  Sempre aplique padding-bottom que respeite a área segura:
  ```tsx
  <div className="fixed bottom-0 left-0 right-0 pb-[env(safe-area-inset-bottom,0px)] bg-white dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-800">
    <div className="p-4">
      {/* Botão de ação CTA */}
    </div>
  </div>
  ```
* **Barras Fixadas no Topo:**
  Sempre aplique `pt-[env(safe-area-inset-top,0px)]` para que o cabeçalho não fique oculto atrás do notch ou status bar.

---

## 6. Hover Seguro em Dispositivos Touch

No celular e tablet, o estado `:hover` não existe fisicamente. Ao tocar em um botão com `:hover`, o estilo muitas vezes fica "preso" como se ainda estivesse sob o cursor até que o usuário toque em outro lugar.

* **Regra:** Nunca use estados de hover para revelar informações críticas (ex: botões de ação que só aparecem ao passar o mouse). Em mobile, os botões devem estar visíveis ou acessíveis por menu de 3 pontos.
* Para estilização sutil, prefira:
  ```css
  @media (hover: hover) {
    .btn:hover { background-color: var(--hover-bg); }
  }
  ```
  ou classes Tailwind como `hover:bg-zinc-100 active:bg-zinc-200`.

---

## 7. A Tríade de Navegação Adaptativa

Para sistemas com painel administrativo ou dashboards:

1. **Desktop (≥ 1024px):**
   * Sidebar fixa de 256px (`w-64`) à esquerda, com navegação estruturada.
2. **Tablet (768px a 1023px):**
   * Sidebar em formato de trilho (*Rail*) com largura de 64px a 80px exibindo apenas ícones com tooltips, OU gaveta lateral deslizante (*Slide-over Drawer*).
3. **Mobile (< 768px):**
   * Barra de navegação inferior (*Bottom Navigation Bar*) para as 4 a 5 rotas principais;
   * Menu hambúrguer no topo abrindo um drawer deslizante com overlay `bg-black/50` para rotas secundárias e configurações.
