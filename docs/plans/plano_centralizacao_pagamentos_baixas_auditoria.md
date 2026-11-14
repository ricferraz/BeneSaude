# Plano de Ação — Centralização do Fluxo de Pagamentos, Baixas e Auditoria

**Data de Consolidação:** 14/11/2026  
**Escopo:** Unificação do fluxo de liquidação (`baixa`) entre **Cobranças & Boletos**, **Guias de Atendimento**, **Modal Pix**, **Clientes**, **Painel Geral** e **Fechamento de Caixa**, com transação atômica no backend (`POST /api/payments/settle`), regra estrita de delegação de operador e trilha de auditoria completa.

---

## 1. Diagnóstico & Decisões Aprovadas

### Problemas Identificados no Fluxo Anterior
1. **Divergência de Status entre Guia e Fatura (ex: `GUA-2026-105540`)**:
   - Ao liquidar uma cobrança vinculada a guia médica por **Cobranças & Boletos**, apenas a fatura (`invoices`) era atualizada para `paid`, mantendo a guia (`medical_guides`) como `paymentStatus = 'pending'` (**A pagar**).
   - Em **Guias de Atendimento**, a baixa disparava duas chamadas independentes (`PUT /api/guides/:id` + `POST /api/invoices/:id/settle`), gerando dois logs concorrentes na auditoria.
   - No **Modal Pix** (`PixBillingModal`), havia uma caixa inline simplificada sem data/hora editável, sem seleção de funcionário para Admin/DEV e sem abertura do comprovante/recibo.
2. **Logs de Auditoria com Campos Vazios e `R$ 0.00`**:
   - Quando a baixa ocorria sem sincronização prévia da guia/fatura recém-emitida no PostgreSQL ou sem dados de snapshot, o servidor gravava `beforeData = null`, `clientName` em branco e `R$ 0.00`.
3. **Regra Incompleta do Perfil Programador (`developer`)**:
   - A seleção de outro funcionário recebedor verificava apenas `role === 'admin'`, bloqueando o perfil `developer`.

### Decisões Confirmadas
- **Seleção de Funcionário Responsável**: Apenas **Administrador (`admin`)** e **Programador (`developer` / DEV)** podem selecionar outro funcionário responsável pelo recebimento no momento da baixa (validado na UI e no servidor). Supervisores e Atendentes registram exclusivamente em seu próprio nome.
- **Unificação de Interface e Serviço**: Modal único (`PaymentSettleModal`) + serviço/endpoint centralizado (`settlePaymentApi` / `POST /api/payments/settle`) em todo o sistema.
- **Tratamento de Registros Legados**: Correção válida a partir das novas baixas realizadas após a atualização, preservando sem alteração retroativa os registros antigos já divergentes.

---

## 2. Arquitetura & Fluxo Unificado

```
┌──────────────────────────────────────────────────────────────────────┐
│                      PONTOS DE ENTRADA NA UI                         │
│  [Cobranças & Boletos]   [Guias de Atendimento]   [Modal Pix/Clientes]│
└───────────┬──────────────────────────┬───────────────────────┬───────┘
            │                          │                       │
            └──────────────────────────┼───────────────────────┘
                                       ▼
                     ┌──────────────────────────────────┐
                     │   PaymentSettleModal (Único)     │
                     │ • Resumo Boleto e/ou Guia        │
                     │ • Forma Pgto + Data/Hora GMT-3   │
                     │ • Operador (Admin/DEV escolhem)  │
                     └─────────────────┬────────────────┘
                                       │
                                       ▼
                     ┌──────────────────────────────────┐
                     │ App.tsx (Orquestração Global)    │
                     │ • Atualiza Fatura + Guia + Status│
                     │ • Abre PaymentReceiptModal       │
                     └─────────────────┬────────────────┘
                                       │
                                       ▼
            ┌────────────────────────────────────────────────────┐
            │    POST /api/payments/settle (Transação Atômica)   │
            │  1. Valida Token + Permissão (billingSettle/guides)│
            │  2. Valida Delegação Operador (apenas Admin / DEV) │
            │  3. Hidrata snapshot se registro ainda não existir │
            │  4. Atualiza `invoices` + `medical_guides` juntos  │
            │  5. Recalcula adimplência do titular (`clients`)   │
            │  6. Grava 1 Log de Auditoria completo (Antes/Depois│
            └────────────────────────────────────────────────────┘
```

---

## 3. Implementação & Arquivos Impactados

- **Helpers Compartilhados (`src/utils/formatters.ts`)**:
  - `canDelegatePaymentOperator(user)`: retorna `true` apenas para `admin` e `developer`.
  - `canSettlePayments(user, { allowGuideFallback? })`: valida permissão granular (`developer`, `billingSettle`, ou `guidesCreate` estritamente para guias médicas).
  - `formatUserRoleLabelBR(role)` e `formatPaymentMethodLabel(method)`.
- **Modal Único (`src/components/PaymentSettleModal.tsx`)**:
  - Substitui os modais locais de `BillingView`, `MedicalGuideView` e o fluxo inline de `PixBillingModal`.
  - Exibe titular, paciente, CPF, número da guia, identificador do boleto, referência, valor total, forma de pagamento, data/hora GMT-3 e seletor de operador com estado de carregamento e erro inline.
- **Serviço de API (`src/services/api.ts`)**:
  - `settlePaymentApi(payload)` chamando `POST /api/payments/settle`, diferenciando erros HTTP reais (`isNetworkError: false`) de ausência de rede (`isNetworkError: true`).
  - `settleInvoiceApi(...)` mantido como wrapper compatível delegando para `settlePaymentApi(...)`.
- **Backend Transacional (`server.ts`)**:
  - `executeAtomicPaymentSettlement` atendendo `POST /api/payments/settle` e `POST /api/invoices/:id/settle` dentro de `db.transaction` (com espelho em memória quando sem banco ativo).
  - Hidratação segura a partir de `invoiceSnapshot`/`guideSnapshot` via `.onConflictDoNothing()` antes do `UPDATE`, garantindo `beforeData` e `afterData` reais na auditoria.
  - Emissão de guias (`POST /api/guides`) em transação única (`medical_guides` + `invoices`) e sincronização cruzada em `PUT /api/guides/:id`.
  - Função `syncClientStatusInDb(tx, clientId)` executada na mesma transação para desbloqueio automático do cliente adimplente.
- **Integração nas Telas**:
  - `src/App.tsx`: `handleRequestSettlePayment`, `handleConfirmUnifiedSettlement`, montagem global de `PaymentSettleModal` e `PaymentReceiptModal`, passagem de `liveCurrentUser`.
  - `src/components/BillingView.tsx`: remoção do modal local duplicado e acionamento de `onRequestSettlePayment({ invoice })`, com recibo enriquecido caso a fatura seja vinculada a guia médica.
  - `src/components/MedicalGuideView.tsx`: remoção do modal local duplicado, `await saveMedicalGuideApi(...)` com estado `isIssuing`, substituição de `alert(...)` por `showToast(...)`, botão `Ver Recibo` para guias pagas e acionamento de `onRequestSettlePayment({ guide })`.
  - `src/components/PixBillingModal.tsx`: remoção da confirmação inline simplificada e encaminhamento direto para `onRequestSettlePayment({ invoice })`.

---

## 4. Verificação Executada

- **Compilação & Tipagem**: `npm run build` (Vite) e `npm run lint` (`tsc --noEmit`) concluídos com zero erros.
- **Validação Automatizada (`npx tsx`)**:
  - `canDelegatePaymentOperator` liberado exclusivamente para `admin` e `developer` (bloqueado para `supervisor` e `attendant`).
  - `canSettlePayments` validando corretamente `billingSettle` e `guidesCreate`.
  - Deduplicação no Fechamento de Caixa (`extractDeduplicatedCashReceipts`) confirmando ausência de contagem dupla entre Guia Médica paga e Fatura espelho vinculada.
  - `computeAuditDiffItems` gerando comparativo real **Antes × Depois** sem campos nulos indevidos ou `R$ 0.00`.
