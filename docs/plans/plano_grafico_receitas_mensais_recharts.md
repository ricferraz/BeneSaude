# Plano de Ação: Gráfico Comparativo de Receitas Recebidas (Últimos 6 Meses) no Dashboard Gerencial

**Data de Consolidação:** 14/11/2026  
**Status:** Aprovado e implementado  

Este documento registra a especificação aprovada e a arquitetura implementada para exibir, no **Dashboard Gerencial**, o gráfico de barras comparativo com Recharts das receitas mensais efetivamente recebidas nos últimos 6 meses (`status === 'paid'`), separando mensalidades de convênio e guias médicas lado a lado.

---

### Decisões Confirmadas pelo Usuário

- **Data de Competência do Recebimento**: Agrupamento mensal baseado na **data da baixa do pagamento (`paidAt`)**, com fallback seguro para a data de vencimento (`dueDate`) apenas caso algum registro pago legado não possua `paidAt`.
- **Formato Comparativo das Barras**: **Barras agrupadas lado a lado (Mensalidades vs. Guias Médicas)** para cada um dos últimos 6 meses, acompanhadas de total combinado no tooltip e na faixa de resumo tabular.
- **Visibilidade e Controle de Acesso**: Exibido para **todos os operadores que possuem permissão de acesso ao Dashboard Gerencial** (`dashboardView`), alinhado aos cards financeiros principais da tela.

---

### 1. Visão Geral & Conceito Central

- **O que faz**: Processa a base de faturas quitadas (`status === 'paid'`) nos últimos 6 meses corridos no fuso de Brasília (`America/Sao_Paulo`), separa receitas originadas de **Mensalidades** (contratos recorrentes) e **Guias Médicas** (atendimentos vinculados via `guideId`), e apresenta a evolução comparativa mês a mês em um bloco analítico dedicado no Dashboard Gerencial.
- **Público-Alvo / Persona**: Gestores, administradores, supervisores e operadores autorizados a consultar o Dashboard Gerencial para acompanhar o fluxo real de entradas sem interferência de faturas em aberto, vencidas ou canceladas.
- **Valor Principal**: Permite enxergar rapidamente a tendência recente de recebimentos em regime de caixa, diferenciando o peso da receita recorrente (planos) frente à receita assistencial (guias médicas).

---

### 2. Experiência do Usuário & Design Visual

- **Fluxo do Usuário**:
  1. Ao abrir o **Dashboard Gerencial**, abaixo dos 3 KPIs principais, é exibido o painel **Receitas Recebidas — Comparativo dos Últimos 6 Meses**.
  2. No topo do card, uma faixa horizontal tabular resume os totais do semestre: **Total Recebido (6 meses)**, **Mensalidades Pagas**, **Guias Médicas Pagas** e **Média Mensal (6 meses)**.
  3. Abaixo, uma legenda limpa identifica as duas séries (`Mensalidades (R$)` e `Guias Médicas (R$)`), seguida pelo gráfico `BarChart` com os 6 meses ordenados cronologicamente (`Jun/26` a `Nov/26`).
  4. Ao passar o cursor ou tocar em qualquer mês, um tooltip escuro de alto contraste exibe o mês por extenso (ex.: `Novembro de 2026`), o valor em Reais de Mensalidades, o valor em Reais de Guias Médicas, o total consolidado do mês, a quantidade de faturas quitadas e a variação percentual comparada ao mês anterior.
  5. Caso ainda não existam faturas com status `'paid'` na janela dos últimos 6 meses, é exibido um estado vazio informativo orientando que o comparativo será preenchido automaticamente após a primeira baixa confirmada.
- **Identidade Visual & Diretrizes Aplicadas**:
  - Superfície branca de elevação única (`border-slate-200`, `shadow-2xs`) com grade horizontal tracejada discreta (`#E2E8F0`).
  - Série **Mensalidades** em Azul Institucional (`#0284C7` / Sky-600) e série **Guias Médicas** em Esmeralda Recebido (`#059669` / Emerald-600), com barras arredondadas no topo (`radius={[6, 6, 0, 0]}`).
  - Algarismos tabulares (`font-mono tabular-nums`) em todos os totalizadores financeiros, eixos e tooltip.

---

### 3. Decisões de Produto & Trade-offs

- **Filtro Estrito em Faturas `paid` e Regime de Caixa**:
  - Filtragem exclusiva de registros cujo `status === 'paid'`, utilizando `paidAt` normalizado para ISO (`YYYY-MM-DD`) e extraindo `YYYY-MM` para encaixe exato nos últimos 6 meses calendário até o mês corrente em Brasília.
  - Evita distorções causadas por vencimentos em meses diferentes da efetiva liquidação (atrasos ou antecipações).
- **Separação Direta via Vínculo de Guia**:
  - Classificação de cada fatura paga como **Guias Médicas** quando houver vínculo com guia (`guideId` preenchido ou prefixo `inv_gui_`) e como **Mensalidades** nos demais casos, aproveitando integralmente a estrutura já existente sem alterações de schema.
- **Formatação Compacta do Eixo Y vs. Precisão no Tooltip**:
  - Eixo Y formatado de forma compacta em Real (ex.: `R$ 0`, `R$ 2,5 mil`) enquanto o tooltip e os totalizadores superiores exibem o valor exato em `pt-BR` (`R$ 2.540,00`).

---

### 4. Arquitetura Técnica & Implementação

```text
┌───────────────────────────────────────────────────────────────────────────┐
│ Estado Global da Aplicação (Faturas sincronizadas com PostgreSQL)         │
└─────────────────────────────────────┬─────────────────────────────────────┘
                                      │ invoices[] (Invoice)
                                      ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ DashboardView (Visível a quem possui permissão dashboardView)             │
│  ├─ KPIs Principais (Base, Receita Prevista, Inadimplência)               │
│  ├─ MonthlyRevenueChartWidget (Recharts BarChart - 6 meses) ◄────────────┐ │
│  └─ AdhesionsChurnWidget (controlado por permissão granular)             │ │
└──────────────────────────────────────────────────────────────────────────┘ │
                                                                             │
┌────────────────────────────────────────────────────────────────────────────┘
│ calculateMonthlyReceivedRevenueSeries (src/utils/formatters.ts)
│  1. Filtra exclusivamente faturas onde status === 'paid'
│  2. Normaliza paidAt (fallback dueDate) -> chave YYYY-MM
│  3. Classifica: guideId / inv_gui_ ? "Guias Médicas" : "Mensalidades"
│  4. Consolida 6 pontos cronológicos + totais + variação % vs. mês anterior
└────────────────────────────────────────────────────────────────────────────┘
```

- **Componentes e Funções Implementados**:
  - `calculateMonthlyReceivedRevenueSeries` (`src/utils/formatters.ts`): função pura que retorna os 6 pontos cronológicos (`MonthlyReceivedRevenuePoint`), somatórios totais, média mensal, contagem de faturas quitadas e indicador de eventuais registros legados sem `paidAt`.
  - `MonthlyRevenueChartWidget` (`src/components/MonthlyRevenueChartWidget.tsx`): widget responsivo com `ResponsiveContainer`, `BarChart`, `CartesianGrid`, `XAxis`, `YAxis`, `Tooltip` customizado (`CustomRevenueTooltip`) e duas séries `<Bar>` lado a lado.
  - Integração em `DashboardView` (`src/components/DashboardView.tsx`): renderização direta do `MonthlyRevenueChartWidget` com `invoices` logo abaixo dos cards de KPIs.
