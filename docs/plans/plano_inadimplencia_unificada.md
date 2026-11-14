# Plano de Ação: Correção e Unificação da Regra de Inadimplência e Status de Clientes

**Data de Elaboração:** 13/11/2026  

Plano arquitetural para eliminar a divergência entre o card **"Inadimplência em Aberto"**, a lista **"Clientes Recentes & Status da Assinatura"** no Painel Geral e os totalizadores de **"Cobranças & Boletos"**, garantindo uma fonte única da verdade em todo o sistema.

## Decisões Confirmadas

1. **Identificação Única de Fatura Vencida (Sem Redundância):**
   Uma fatura é considerada em atraso automaticamente sempre que **não estiver paga** (`status !== 'paid'` e `status !== 'cancelled'`) **e** possuir data de vencimento anterior ao dia atual no horário de Brasília (`dueDate < hojeBR`). A verificação explícita de `status === 'overdue'` foi eliminada por ser redundante e gerar divergências quando faturas ficam como `'pending'` após o vencimento ou permanecem marcadas manualmente.
2. **Sincronização Automática do Status do Cliente:**
   O status do cliente (`Em Atraso` / `Em Dia`) e o bloqueio de sua carteirinha são calculados e sincronizados automaticamente com a existência real de faturas vencidas em aberto, tanto no carregamento inicial quanto após baixas e geração de carnês, com persistência no PostgreSQL via backend.
3. **Transparência em Cobranças & Boletos:**
   O card **"Inadimplência (Em Atraso)"** exibe de forma clara tanto a quantidade real de faturas vencidas quanto o número exato de clientes distintos com cartões suspensos.

---

## 1. Diagnóstico das Causas Raiz da Divergência

1. **Avaliação Incompleta nos Totalizadores:** O card "Inadimplência em Aberto" no Painel Geral, o contador do menu lateral e os cards de "Cobranças & Boletos" verificavam apenas `inv.status === 'overdue'`, ignorando faturas com `status === 'pending'` cujo vencimento já havia passado (somadas indevidamente em "A Vencer no Mês").
2. **Desconexão entre Faturas e Status do Cliente:** A tabela "Clientes Recentes & Status da Assinatura" e a lista de Clientes liam apenas `client.status` estático sem conferir as faturas em aberto do titular.
3. **Ausência de Sincronização na Baixa (Backend):** Ao confirmar o pagamento em `/api/invoices/:id/settle` e `/api/invoices/:id`, o servidor atualizava a fatura para `paid`, mas não recalculava nem persistia o novo status do cliente na tabela `clients` do PostgreSQL.
4. **Rótulo Impreciso em Cobranças & Boletos:** O card de inadimplência usava a contagem de faturas junto ao texto `"cliente(s) com cartões suspensos"`, confundindo quantidade de títulos com quantidade de titulares distintos.

---

## 2. Arquitetura da Solução

### Motor Único de Classificação (`src/utils/formatters.ts`)
- `getCurrentDateIsoBR()`: retorna a data corrente no fuso `America/Sao_Paulo` em `YYYY-MM-DD`.
- `isInvoiceOverdue(inv, referenceDateIso?)`: retorna `true` estritamente quando `inv.status !== 'paid' && inv.status !== 'cancelled' && normalizeDateToIso(inv.dueDate) < todayIsoBR`.
- `isInvoicePendingOnTime(inv, referenceDateIso?)`: retorna `true` quando a fatura não está paga/cancelada e `dueDate >= todayIsoBR`.
- `getEffectiveInvoiceStatus(inv, referenceDateIso?)`: normaliza o status efetivo (`'paid' | 'cancelled' | 'overdue' | 'pending'`).
- `getEffectiveClientStatus(client, invoices, referenceDateIso?)`: calcula o status real do cliente (`'cancelled'`, `'active'` para particulares, `'overdue'` se possuir ao menos uma fatura vencida, `'blocked'` ou `'active'`).
- `syncClientsAndInvoicesStatus(clients, invoices)`: sincroniza ambos os arrays de forma consistente.
- `calculateOverdueSummary(clients, invoices)`: calcula valor total vencido, quantidade de faturas vencidas e clientes distintos inadimplentes (excluindo contratos cancelados).

### Camada de Estado e Persistência (`src/App.tsx` e `server.ts`)
- **Bootstrap & Estado Global:** Carga inicial, geração em lote de boletos, atualização de faturas e baixas passam por `syncClientsAndInvoicesStatus`.
- **PostgreSQL (`server.ts`):**
  - `/api/bootstrap` retorna dados já sincronizados.
  - `POST /api/invoices/:id/settle` e `PUT /api/invoices/:id` consultam as faturas restantes do titular no PostgreSQL e atualizam automaticamente `clients.status`.

### Módulos de Interface Atualizados
- `DashboardView.tsx`: Banner prioritário, card "Inadimplência em Aberto" e tabela "Clientes Recentes & Status da Assinatura" usam a mesma fonte de verdade.
- `BillingView.tsx`: Cards financeiros ("Inadimplência (Em Atraso)" com contagem de faturas e clientes distintos + "A Vencer no Mês" apenas com faturas no prazo), filtros segmentados e badges da tabela alinhados.
- `BoletoGeneratorView.tsx`, `ClientsListView.tsx`, `ClientDetailModal.tsx`, `MedicalGuideView.tsx`, `ReportsView.tsx`, `PixBillingModal.tsx`: todos atualizados para usar as funções centrais e o fuso de Brasília.
