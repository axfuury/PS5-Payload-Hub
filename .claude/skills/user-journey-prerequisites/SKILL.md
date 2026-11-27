---
name: user-journey-prerequisites
description: "Design de jornadas completas, mapeamento de pré-requisitos do mundo real (Readiness Gate) e eliminação do viés do caminho feliz. Use sempre ao planejar, criar ou refatorar qualquer feature, fluxo transacional, integração de terceiros, emissão fiscal, pagamento ou formulário de ação."
---

# User Journey & Prerequisites Gate (Jornadas Completas de Ponta a Ponta)

> Protocolo de arquitetura de produto para eliminar o **Viés do Caminho Feliz (Happy-Path Blindness)** e garantir que nenhuma funcionalidade seja criada sem contemplar os pré-requisitos do mundo real, componentes de configuração e estados de ativação.

---

## 1. O Problema: Viés de Ação Direta da IA

Quando solicitada a criar uma funcionalidade como *"Integrar emissão de Nota Fiscal"*, a IA tende a cometer um erro crítico de produto:
- Ela foca exclusivamente no **verbo final** (o botão *"Emitir Nota"* e a mutação de envio para a SEFAZ);
- Ela **ignora a cadeia de dependências operacionais** do mundo real: no Brasil, nenhuma empresa emite nota sem antes subir um **Certificado Digital A1**, cadastrar a senha do certificado, informar a Inscrição Municipal/Estadual e escolher a série fiscal;
- O resultado é uma tela incompleta, sem o componente de upload do certificado, que quebra na primeira interação real do usuário.

---

## 2. O Readiness Gate (Protocolo de Prontidão Operacional)

Antes de escrever qualquer código para uma nova feature, responda obrigatoriamente às **4 Perguntas de Prontidão**:

```mermaid
flowchart TD
    Q1["1. Qual o pré-requisito técnico, cadastral ou legal para esta ação acontecer?"] --> Q2{"O sistema já possui tela/modal para o usuário configurar isso?"}
    Q2 -- "NÃO" --> A1["SUBTASK 1 OBRIGATÓRIA:<br/>Criar a tela de configuração prévia (ex: Upload do Certificado A1)"]
    Q2 -- "SIM" --> A2["Prosseguir para o fluxo da feature"]
    A1 --> Q3["2. Como a tela se comporta quando o pré-requisito NÃO foi cumprido?"]
    A2 --> Q3
    Q3 --> E1["• Botão de ação desabilitado com tooltip explicativo<br/>• Empty State com Onboarding guiado ('Antes de emitir, configure X')<br/>• Banner de Alerta com Deep Link direto para a aba de configuração"]
```

### As 4 Perguntas Invioláveis:

1. **Dependência Prévia do Mundo Real:** O que precisa estar configurado, autenticado ou cadastrado no banco de dados ANTES de o usuário poder realizar esta ação pela primeira vez? *(Ex: Certificado A1, chave Pix, credenciais de webhook, CNPJ validado)*.
2. **Existência do Componente de Setup:** Essa tela, aba ou modal de configuração já existe no sistema?
   - Se **NÃO** existir: a criação do componente de setup/onboarding **torna-se automaticamente a Subtask 1 do escopo**. É proibido criar a ação principal sem fornecer o meio de o usuário configurar seus pré-requisitos.
3. **Bloqueio Preventivo (Guardrail de UI):** Como a tela se comporta para um usuário que ainda não completou os pré-requisitos?
   - O botão de ação principal DEVE estar desabilitado (`disabled`) acompanhado de um indicador visual claro (tooltip ou badge);
   - Proibido deixar o botão ativo para falhar com erro 500 ou mensagem críptica da API externa.
4. **Caminho de Resolução Direta (Deep Linking):** A interface fornece um atalho direto com 1 clique para a tela de resolução? *(Ex: "Para emitir sua primeira nota, [vincule o certificado digital da empresa ➔]")*.

---

## 3. O Triângulo de Estados de Ativação de Toda Feature

Toda feature transacional deve implementar os 3 estados de ativação:

### A. Estado Não Configurado (Unconfigured / Setup State)
*Quando a empresa ainda não completou os requisitos prévios.*
- **Visual:** Banner de destaque no topo da tela ou Empty State com passo a passo ilustrado;
- **Texto:** Objetivo e prestativo: *"Vincule o Certificado Digital da empresa para habilitar a emissão automática de notas."*;
- **CTA Primário:** Botão direto: *"Configurar Certificado Digital ➔"*;
- **Ação Principal:** Bloqueada preventivamente.

### B. Estado Configurado mas Sem Dados (Configured / Zero Records)
*Quando os pré-requisitos foram cumpridos, mas o usuário ainda não realizou a primeira operação.*
- **Visual:** Empty State limpo com foco no primeiro sucesso;
- **Texto:** *"Nenhuma nota fiscal emitida neste mês."*;
- **CTA Primário:** Botão ativo: *"Emitir Primeira Nota"*.

### C. Estado Ativo & Falhas do Mundo Físico (Operational & Edge Cases)
*Quando o fluxo já opera, mas ocorrem exceções operacionais externas.*
- **Validade e Expiração:** Alerta preventivo quando um recurso estiver perto de expirar (ex: *"Certificado Digital vence em 15 dias"*);
- **Erros Externos Explicados:** Tradução humana de rejeições da API externa (ex: *"A SEFAZ rejeitou o lote: CNPJ do destinatário inválido"* em vez de *"Error 422 Unprocessable Entity"*).

---

## 4. Checklist Pré-Implementação

Ao aprovar o plano de qualquer feature com o usuário, declare explicitamente:

- [ ] Pré-requisitos operacionais identificados e validados no banco;
- [ ] Componente de configuração/upload incluído no escopo da feature;
- [ ] Botão de ação bloqueado preventivamente com tooltip explicativo caso os requisitos faltem;
- [ ] Empty State com onboarding guiado modelado;
- [ ] Deep Link direto para resolução rápida em 1 clique.
