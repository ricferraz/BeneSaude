# Atualização das Regras de Dependentes: Isenção Universal, Limite de 21 Anos, Condição PCD e Relatório Dedicado

Revisão estrutural das regras de negócios de dependentes no BeneSaúde: isenção universal em todos os planos (eliminação de valores adicionais e campos de composição de valor), aplicação do teto de 21 anos com alertas preventivos de 90 dias para desvinculação e contratação individual, exceção para dependentes PCD com permanência permanente, e criação de relatório gerencial dedicado ordenado por dias restantes.

## User Review & Critical Decisions

> [!IMPORTANT]
> Decisões alinhadas com o usuário no esclarecimento:
> - **Localização dos Alertas (< 90 dias e >= 21 anos)**: Exibição no **Painel Geral (Dashboard)**, no **Perfil do Titular (Modal de Detalhes)** e na **Listagem e Gestão de Dependentes**.
> - **Comportamento ao Completar 21 Anos (Não PCD)**: O sistema marcará o dependente como **Limite Atingido / Expirado**, desvinculando-o e gerando aviso de orientação para contratação de novo plano individual (sem geração automática do plano).
> - **Colunas do Novo Relatório**: Nome do dependente, titular vinculado, telefone/WhatsApp de contato, idade atual, data limite de 21 anos e dias restantes para o término do benefício.
> - **Condição PCD (Pessoa com Deficiência)**: Opção de marcação no cadastro e edição do dependente que remove qualquer limite de idade, garantindo permanência indefinida e isenta.
> - **Isenção Universal & Remoção de Composição de Valor**: Todos os dependentes passam a ser isentos em qualquer plano. O campo "Composição do valor" e referências a "adicional por dependente" serão removidos de Cobranças, Boletos, Carnês e Planos.

---

## 1. Overview & Core Concept

- **O que faz**: 
  1. Simplifica o modelo de cobrança: a mensalidade do plano contratado pelo titular é única e cobre todos os seus dependentes sem nenhum acréscimo.
  2. Implementa a regra etária de transição: dependentes possuem direito ao benefício até completarem 21 anos de idade.
  3. Gera alertas preventivos aos 90 dias antes do aniversário de 21 anos para que a equipe comercial/atendimento ofereça um plano individual ao beneficiário.
  4. Protege e acolhe dependentes PCD, permitindo permanência contínua e sem limite de idade no plano do titular.
  5. Disponibiliza um relatório gerencial analítico focado em prever e gerenciar a transição etária dos dependentes.
- **Público-alvo**: Atendentes de balcão, supervisores de cadastro, equipe de pós-venda/comercial e gestores administrativos.
- **Valor Principal**: Transparência tarifária para as famílias, prevenção de perda de clientes através de alertas proativos de 90 dias para contratação individual e segurança jurídica para dependentes PCD.

---

## 2. User Experience & Visual Design

### Fluxo 1: Simplificação Financeira & Remoção de "Composição do Valor"
- Em **Cobranças & Faturamento** (`BillingView` e `BoletoGeneratorView`):
  - A coluna "Composição do Valor" (ex: "Titular R$ 49,90 + 2 dep (R$ 0,00)") é removida da listagem e dos filtros.
  - A tabela exibe diretamente o Valor da Mensalidade do plano, refletindo a isenção universal.
- Na impressão de **Boletos e Carnês Pix** (`BoletoPrintModal`):
  - O demonstrativo simplifica a descrição para a mensalidade integral do plano familiar, sem referências a cobrança adicional por dependente.
- No cadastro e edição de **Planos** (`PlanModal` e `CadastrosView`):
  - Remoção dos campos de configuração "Valor por dependente adicional" e "Dependentes inclusos no plano".

### Fluxo 2: Cadastro e Gestão de Dependente com Opção PCD
- No cadastro de novo cliente (`NewClientModal`) e na gestão de dependentes do titular (`ClientDetailModal`):
  - Inclusão do campo **"Pessoa com Deficiência (PCD)"** (checkbox destacado com ícone informativo).
  - Quando marcado como PCD: o sistema exibe uma tag roxa/azul **"PCD • Permanência Ilimitada"**, desativando qualquer cálculo ou alerta de limite etário.
  - Data de nascimento calcula automaticamente a idade atual e a data limite de 21 anos.

### Fluxo 3: Alertas Preventivos de 90 Dias & Limite Atingido
- **No Painel Geral (`DashboardView`)**:
  - Novo card de alerta operacional no topo: *"X dependente(s) completando 21 anos nos próximos 90 dias"* e *"Y dependente(s) com limite de 21 anos atingido"*, com botão direto para o novo relatório de transição.
- **No Perfil do Titular (`ClientDetailModal`)**:
  - Na lista de dependentes do titular, tags visuais automáticas:
    - *Normal (< 21 anos e > 90 dias)*: Indicador regular com idade.
    - *Alerta (< 90 dias dos 21 anos)*: Badge âmbar *"Atenção: Completa 21 anos em DD/MM/AAAA (Faltam X dias) - Oferecer plano individual"*.
    - *Limite Atingido (>= 21 anos)*: Badge vermelha *"Limite de 21 anos atingido em DD/MM/AAAA - Necessário contratar plano individual"*.
    - *PCD*: Badge azul/índigo *"PCD • Isento e sem limite de idade"*.

### Fluxo 4: Novo Modelo de Relatório Gerencial
- No menu **Relatórios** (`ReportsView`), adição da 7ª aba: **"Dependentes & Data Limite (21 anos)"**.
- **Ordenação Natural**: Por dias restantes de forma ascendente (quem está mais próximo de completar 21 anos ou quem já completou aparece no início).
- **Filtros Especializados**:
  - Todos os Dependentes
  - Apenas em Alerta (< 90 dias)
  - Apenas Limite Atingido (>= 21 anos)
  - Apenas PCD (Permanência Ilimitada)
  - Busca por nome do dependente, titular ou CPF
- **Tabela em Tela, Impressão A4 e CSV**:
  - Colunas: Dependente, Titular Vinculado, Contato do Titular (com atalho WhatsApp), Idade Atual, Condição PCD, Data Limite (21º Aniversário), Dias Restantes e Situação Atual.

---

## 3. Key Product Decisions & Trade-Offs

- **Decisão 1: Isenção Universal Aplicada no Core de Cálculos**
  - *Abordagem*: Atualizar `calculateDependentsBilling` e `buildInvoiceForCompetence` para que o valor adicional de dependentes seja invariavelmente 0, e remover a coluna "Composição do valor" nas interfaces de faturamento.
  - *Por que*: Alinha o sistema à nova regra comercial de plano familiar único e despolui as tabelas financeiras.
- **Decisão 2: Alertas Preventivos sem Desvinculação Silenciosa ou Automática**
  - *Abordagem*: O sistema não cancela nem cria planos individuais de forma automática aos 21 anos. Em vez disso, gera alertas visuais ostensivos e relatórios direcionados.
  - *Por que*: Respeita a solicitação explícita do usuário ("Não criar o plano de forma automática, mas gerar um alerta quando faltar menos de 90 dias para a data limite"), permitindo à equipe de atendimento entrar em contato com o titular para formalizar a nova contratação.
- **Decisão 3: Exceção PCD Ilimitada**
  - *Abordagem*: Flag booleana `isPcd` no tipo `Dependent`, persistida no PostgreSQL / schemas de banco.
  - *Por que*: Garante conformidade com as diretrizes de acolhimento e isenção permanente solicitadas.

---

## 4. Technical Architecture & Data Strategy

```
┌────────────────────────────────────────────────────────────────────────┐
│             Regras de Negócios: Dependentes BeneSaúde                 │
└────────────────────────────────────────────────────────────────────────┘
          │                                           │
          ▼                                           ▼
┌──────────────────────────┐                ┌──────────────────────────┐
│ Isenção Financeira 100%  │                │ Gestão de Idade e PCD    │
│ - Valor dependentes = R$0│                │ - Limite: 21 anos        │
│ - Fatura = Valor Base    │                │ - Alerta: < 90 dias      │
│ - Sem "Composição Valor" │                │ - PCD: Sem limite idade  │
└─────────────┬────────────┘                └─────────────┬────────────┘
              │                                           │
              ▼                                           ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        Componentes Impactados                          │
│ 1. formatters.ts: cálculo de idade, 21º aniversário e dias restantes   │
│ 2. types/index.ts: flag isPcd?: boolean no Dependent                   │
│ 3. BillingView & BoletoGeneratorView: remoção de 'Composição do Valor' │
│ 4. PlanModal: remoção de campos de cobrança por dependente             │
│ 5. NewClientModal & ClientDetailModal: checkbox PCD e badges de alerta │
│ 6. DashboardView: card de alerta < 90 dias e >= 21 anos                │
│ 7. ReportsView: 7º modelo 'Dependentes & Data Limite (21 anos)'        │
│ 8. server.ts: suporte ao campo isPcd nas tabelas do PostgreSQL         │
└────────────────────────────────────────────────────────────────────────┘
```

### Alterações nos Tipos e Modelagem de Dados
- **`Dependent`**:
  - `isPcd?: boolean;`
  - Remoção de uso das flags de isenção manual redundantes (`isExempt`, `exemptionReason`) já que todos são isentos por regra de negócio.
- **Funções Utilitárias (`src/utils/formatters.ts`)**:
  - `calculateDependentAgeStatus(birthDate: string, isPcd?: boolean)`:
    - Retorna `{ age, birthDateFormatted, limitDate, daysRemaining, status: 'pcd_unlimited' | 'expired' | 'warning_90' | 'active', label }`.

### Validação e Testes
1. Validar que as faturas e cobranças exibem o valor exato do plano sem nenhuma menção a cobrança de dependentes.
2. Criar e editar dependentes marcando como PCD e desmarcado.
3. Testar dependentes com menos de 90 dias para 21 anos e dependentes com mais de 21 anos.
4. Conferir a exibição dos alertas no Painel Geral e no perfil do cliente titular.
5. Acessar o novo modelo de relatório em Relatórios, testar filtros, ordenação por dias restantes, exportação CSV e impressão A4.
6. Executar compilação TypeScript com `lint_applet` e `compile_applet`.
