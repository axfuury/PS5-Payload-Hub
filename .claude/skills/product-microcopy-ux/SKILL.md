---
name: product-microcopy-ux
description: "Concisão brutal, tom de voz Linear/Stripe e Lei do Zero Tech Leaks: proíbe expressamente exibir nomes de fornecedores de infraestrutura, SDKs ou microsserviços na UI. Use sempre ao escrever, revisar ou refatorar qualquer texto de interface, rótulos de formulários, botões, modais, títulos, empty states, toasts e mensagens de erro."
---

# Product Microcopy & UX Writing (Zero Tech Leaks & Concisão Brutal)

> Padrão editorial e de redação de produto para eliminar **prolixidade de IA, explicações redundantes e vazamento de termos técnicos internos na interface**. Entrega texto enxuto, direto e polido no padrão de produtos de referência (**Linear, Stripe e Vercel**).

---

## 1. A Lei Inviolável do Zero Tech Leaks (Proibição Absoluta)

O usuário final de um software compra uma **solução de negócio**, não a sua árvore de dependências no `package.json`.

**REGRA INVIOLÁVEL:** É estritamente proibido exibir nomes de provedores de infraestrutura, SDKs, microsserviços internos, bibliotecas ou APIs de terceiros nos textos de interface voltados para o cliente final (telas, botões, modais, toasts, emails e mensagens de erro).

### Dicionário Oficial de Tradução (Técnico ➔ Produto):

| ❌ NUNCA USE NA INTERFACE (Infraestrutura) | ✅ USE EXCLUSIVAMENTE (Linguagem de Produto) |
|---|---|
| `EvolutionGo` / `Evolution API` / `Z-API` / `Baileys` | **WhatsApp** ou **Conexão do Celular** |
| `Focus NFe` / `PlugNotas` / `SpeedGov` / `TecnoSpeed` | **Nota Fiscal Eletrônica (NFe)** ou **Emissão Fiscal** |
| `Asaas` / `Stripe` / `Mercado Pago` / `Iugu` / `Pagar.me` | **Cartão de Crédito**, **Pix**, **Boleto** ou **Forma de Pagamento** |
| `MinIO` / `AWS S3` / `Cloudflare R2` / `UploadThing` | **Arquivos Anexados**, **Documentos** ou **Armazenamento** |
| `BullMQ` / `Redis` / `QStash` / `Inngest` | **Fila de Envio** ou **Processamento em Segundo Plano** |
| `Resend` / `SendGrid` / `Postmark` | **Email** ou **Notificação por Email** |
| `Convex mutation` / `Server Action` / `Postgres` | *(Invisível para o usuário — use apenas o verbo da ação)* |

> ⚠️ **Exceção única:** Painéis de ferramentas para desenvolvedores (Dev Tools), onde o usuário final é o próprio engenheiro configurando credenciais de API.

---

## 2. Princípios de Concisão Brutal (Tone of Voice)

Textos gerados por IA costumam sofrer de **prolixidade condescendente** (explicar o óbvio e florear demais). O padrão ouro corta 60% a 80% das palavras:

### A. Rótulos de Formulários (1 a 3 Palavras)
- ❌ *AI Slop:* *"Por favor, informe a Razão Social da sua empresa conforme consta no CNPJ"*
- ✅ *Padrão Ouro:* `Razão Social`
- ❌ *AI Slop:* *"Selecione aqui a forma como você prefere pagar a fatura"*
- ✅ *Padrão Ouro:* `Forma de Pagamento`

### B. Proibição de Parágrafos Didáticos Óbvios
- Nunca coloque textos de ajuda redundantes embaixo de campos intuitivos (ex: não coloque *"Digite o seu nome"* embaixo do campo *"Nome"*).
- Use `helper text` apenas quando houver uma **regra restritiva invisível** (ex: *"Apenas arquivos .pfx até 5MB"* ou *"O código possui 6 dígitos"*).

### C. Botões de Ação Direta (`[Verbo] + [Objeto]`)
- ❌ *AI Slop:* *"Clique aqui para concluir o envio da sua nota fiscal"*
- ✅ *Padrão Ouro:* `Emitir Nota Fiscal`
- ❌ *AI Slop:* *"Salvar configurações agora"*
- ✅ *Padrão Ouro:* `Salvar Alterações`
- ❌ *AI Slop:* *"Conectar com o provedor EvolutionGo"*
- ✅ *Padrão Ouro:* `Conectar WhatsApp`

### D. Títulos de Telas e Modais (Substantivos Diretos)
- Elimine saudações de inteligência artificial e preâmbulos vazios:
- ❌ *AI Slop:* *"Olá! Seja bem-vindo ao seu painel financeiro. Aqui você pode acompanhar todas as métricas do seu negócio com rapidez."*
- ✅ *Padrão Ouro:* `Financeiro` (com subtítulo opcional: `Métricas de receita e fluxo de caixa`).

---

## 3. Mensagens de Erro Humanas e Resolutivas

A anatomia da mensagem de erro perfeita possui apenas duas partes:
1. **O que aconteceu** (em português claro, sem stack trace ou códigos HTTP);
2. **O que o usuário deve fazer para resolver**.

### Exemplos Práticos:

| ❌ Mensagem Críptica de IA | ✅ Mensagem Resolutiva de Elite |
|---|---|
| `Falha ao executar mutation: Error 422 Unprocessable Entity in SEFAZ proxy` | **Não foi possível emitir a nota fiscal.** Verifique se o CNPJ do cliente e a Inscrição Estadual estão corretos. |
| `Instance evolution-01 is disconnected or status 401 unauthorized` | **WhatsApp desconectado.** Abra as configurações de conexão e escaneie o QR Code novamente. |
| `Upload failed: Network error while uploading to MinIO S3 bucket` | **Falha no envio do arquivo.** Verifique sua conexão e tente enviar novamente. |
| `Exception in line 42: null pointer dereference on user.tenantId` | **Sessão expirada.** Atualize a página ou entre novamente na sua conta. |

---

## 4. Checklist de Auto-Auditoria de Microcopy

Antes de finalizar qualquer alteração de UI, revise o código com este filtro:

- [ ] **Zero Tech Leaks:** Nenhum nome de serviço interno (`EvolutionGo`, `Focus`, `Asaas`, `MinIO`, etc.) está exposto ao usuário?
- [ ] **Rótulos curtos:** Os campos usam entre 1 e 3 palavras diretas?
- [ ] **Sem didatismo óbvio:** Foram eliminados textos explicativos redundantes sob campos comuns?
- [ ] **Botões no padrão `[Verbo] + [Objeto]`:** As ações são claras e inequívocas?
- [ ] **Erros resolutivos:** As mensagens de erro explicam o que fazer sem expor detalhes internos de código?
