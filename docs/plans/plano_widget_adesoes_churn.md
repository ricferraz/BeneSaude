# Plano de Implementação: Widget de Evolução Mensal de Adesões e Taxa de Cancelamento (Churn Rate)

**Data de Elaboração:** 13/11/2026  
**Status:** Aprovado com ajustes do usuário e executado

---

## Diretrizes Confirmadas & Ajustes Incorporados

- **Registro de Cancelamento e Reativação**:
  - Ao confirmar o cancelamento de um contrato, grava `cancelledAt` (`cancelled_at` no PostgreSQL) no formato brasileiro `DD/MM/AAAA`.
  - Ao reativar um cadastro cancelado, remove `cancelledAt` (`undefined` / `NULL` no banco) e grava a data da reativação em campo específico `reactivatedAt` (`reactivated_at` no PostgreSQL).
- **Janela Temporal Interativa**:
  - Exibição padrão dos **últimos 6 meses** com seletor segmentado no cabeçalho do widget para alternar para **últimos 12 meses**.
- **Formato Visual com Recharts**:
  - Gráfico combinado (`ComposedChart`) com **barras verticais** para o volume de novas adesões (eixo Y esquerdo) e **linha contínua com marcadores** para a taxa mensal de churn percentual (eixo Y direito).
- **Escopo da Base Monitorada**:
  - Contabiliza exclusivamente **clientes conveniados** (`clientType !== 'particular'`), excluindo atendimentos particulares avulsos.
- **Permissão Granular em Usuários e Permissões (RBAC)**:
  - Adicionada seleção granular específica no bloco **4. Gestão do Sistema & Relatórios** (`Gráfico de Adesões & Churn (Painel)` — flag `dashboardAdhesionsChurnView`).
  - O widget no Painel Geral é apresentado somente quando o operador autenticado possui esta permissão habilitada, respeitando integralmente as seleções granulares módulo a módulo.

---

## 1. Visão Geral & Conceito Central

- **O que entrega**: Widget analítico inserido no **Painel Geral** entre os cards de KPIs e a tabela de clientes recentes para acompanhar a evolução mensal de novas adesões de planos e taxa de cancelamento (churn rate).
- **Público-alvo**: Diretoria, supervisores e operadores autorizados via controle granular de permissões.
- **Fórmula de Churn Mensal**:
  $$\text{Churn (\%)} = \left(\frac{\text{Cancelamentos ocorridos no mês } M}{\text{Base ativa no início do mês } M}\right) \times 100$$

---

## 2. Arquitetura & Alterações Realizadas

1. **Modelo de Dados & Persistência**:
   - Inclusão de `cancelledAt` e `reactivatedAt` no tipo `Client` e de `dashboardAdhesionsChurnView` em `UserPermissions` (incluindo defaults por perfil).
   - Adição das colunas `cancelled_at` e `reactivated_at` na tabela `clients`, migração automática segura (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`), rotas `POST/PUT` de clientes, seed inicial e rotina de dump SQL.
2. **Fluxo de Cancelamento e Reativação**:
   - Atualização da confirmação no modal de detalhes do cliente para gravar `cancelledAt` ao cancelar e remover `cancelledAt` + gravar `reactivatedAt` ao reativar, exibindo ambas as datas no cartão de situação contratual.
3. **Permissões Granulares (`UsersManagementView` & `App`)**:
   - Novo checkbox no grupo **4. Gestão do Sistema & Relatórios** para habilitar/desabilitar a visualização do widget por funcionário.
   - Sincronização imediata da sessão ativa quando permissões do próprio usuário são alteradas e validação estrita no `DashboardView`.
4. **Cálculo Cronológico & Visualização Recharts**:
   - Utilitário `calculateMonthlyAdhesionsAndChurn` normalizando datas PT-BR (`DD/MM/AAAA`) e ISO (`YYYY-MM-DD`) no fuso `America/Sao_Paulo`.
   - Componente `AdhesionsChurnWidget` com gráfico combinado `ResponsiveContainer` + `ComposedChart`, resumo tabular horizontal (`Adesões`, `Cancelamentos`, `Saldo Líquido`, `Churn Médio Mensal`), tooltip customizado PT-BR e estado vazio acionável.
