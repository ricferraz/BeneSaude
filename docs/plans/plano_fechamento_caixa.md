# Plano de Implementação: Fechamento de Caixa Diário, Geral e Mensal

## Objetivo
Implementar o fluxo completo de **Fechamento de Caixa Diário** para operadores com permissão de recebimento/baixa (`billingSettle`) e criar a permissão granular **"Visualizar fechamento geral"** (`cashClosingGeneralView`) no **Item 3 (`3. Faturamento & Cobranças`)** da tela de **Usuários e Permissões**, liberando a visão consolidada de todos os funcionários e o **Fechamento Mensal** completo com filtros.

## Arquitetura & Decisões Implementadas

1. **Navegação & Acesso (`BillingView` + `CashClosingView`)**
   - Adicionada a sub-aba **Fechamento de Caixa** dentro de **Cobranças & Boletos**, mantendo o `TopBar` limpo.
   - Visibilidade controlada por `canAccessCashClosing(currentUser)` (`developer`, `billingSettle === true` ou `cashClosingGeneralView === true`).
   - Operadores sem `cashClosingGeneralView` visualizam e fecham exclusivamente o próprio caixa diário (`Meu Fechamento de Caixa Diário`).

2. **Consolidação Sem Duplicidade (`extractDeduplicatedCashReceipts`)**
   - Unifica recebimentos pagos de **Mensalidades (`invoices`)** e **Guias Médicas (`medical_guides`)**.
   - Quando uma Guia Médica possui uma Fatura espelho vinculada (`invoice.guideId`), a fatura espelho é ignorada para evitar contagem dupla no caixa.
   - Agrupa totais por forma de pagamento (`Pix`, `Dinheiro`, `Cartão`, `Boleto`) e por origem (`Mensalidade` vs `Guia Médica`).

3. **Permissão Granular (`cashClosingGeneralView`)**
   - Adicionada em `UserPermissions` (`src/types/index.ts`), habilitada por padrão para `developer` e `admin` e desabilitada por padrão para `supervisor` e `attendant`.
   - Exposta no Item **3. Faturamento & Cobranças** em `UsersManagementView.tsx` com o rótulo **"Visualizar fechamento geral"**.
   - Quando habilitada:
     - Desbloqueia o filtro de **Funcionário / Operador** (`Todos os Funcionários` ou funcionário específico), além de filtros por data/mês, forma de pagamento, origem e busca.
     - Exibe no **Caixa Diário** o **Resumo Diário por Funcionário** com status (`Fechado` / `Em Aberto`) e ações individuais.
     - Libera o modo **Fechamento Mensal**, exibindo o **Consolidado Mensal por Funcionário** (dias fechados, baixas, mensalidades, guias médicas, Pix, Dinheiro, Cartão, Boleto e Total Mês) e o detalhamento cronológico do mês.

4. **Persistência PostgreSQL + RLS + Auditoria**
   - Criada tabela `cash_closings` em `src/db/schema.ts` e `src/db/index.ts` com `ROW LEVEL SECURITY` habilitado/forçado e política restrita a `postgres` / `service_role` (replicada em `supabase-rls-hardening.sql`).
   - Endpoints `GET /api/cash-closings` e `POST /api/cash-closings` em `server.ts` com validação de token, resolução ao vivo das permissões no banco, isolamento por `operatorUserId` quando `!canViewCashClosingGeneral`, cálculo server-side dos totais e registro automático no `audit_logs`.

5. **Relatórios Imprimíveis (A4) & Exportação CSV**
   - Área imprimível dedicada `#printable-cash-closing-content` integrada ao `@media print` em `src/index.css`.
   - Exportação CSV em padrão brasileiro (UTF-8 com BOM e separador `;`) para lançamentos diários, mensais, fechamentos salvos e consolidado mensal por funcionário.
