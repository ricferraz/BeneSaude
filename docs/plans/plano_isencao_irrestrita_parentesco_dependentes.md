# Plano de Ação — Regra de Isenção Irrestrita de Dependentes por Grau de Parentesco

**Data de Execução e Registro:** 20/11/2026 às 16:38 (Horário de Brasília GMT-3)  
**Status:** Aprovado, implementado e validado (`npm run build` e `tsc --noEmit`)

Este documento consolida o plano aprovado e executado para corrigir a regra de negócio de validação etária de dependentes: dependentes com grau de parentesco diferente de **Filho(a)** (*Cônjuge*, *Pai/Mãe* e *Outro Dependente*) passaram a contar com **isenção completa e irrestrita (sem limite de idade)**, restringindo a validação de **21 anos** exclusivamente ao parentesco **Filho(a)** (preservando a exceção vitalícia para PCD).

---

## 1. Decisões Confirmadas

1. **Regra Central de Isenção por Parentesco**:
   - **Parentesco ≠ `Filho(a)` (`spouse`, `parent`, `other`)**: Isenção completa e irrestrita (`unrestricted_exempt`, `hasAgeLimit: false`) — nunca gera alerta de 90 dias nem status expirado aos 21 anos, mantendo o cálculo informativo da idade real.
   - **Parentesco = `Filho(a)` (`child`) + PCD**: Mantém exceção vitalícia sem limite de idade (`pcd_unlimited`, `hasAgeLimit: false`).
   - **Parentesco = `Filho(a)` (`child`) sem PCD**: Mantém validação etária de 21 anos (`active`, `warning_90` para ≤ 90 dias e `expired` após completar 21 anos, `hasAgeLimit: true`).
2. **Relatório "Dependentes × Limite de Idade (21 Anos)"**:
   - Continua listando **todos os dependentes** de titulares ativos, destacando os demais parentescos como **Isenção Irrestrita** na coluna de data limite, na situação, nos filtros, no KPI consolidado *Sem Limite de Idade* e na exportação CSV.
3. **Checkbox PCD nos Formulários de Cadastro e Edição**:
   - Mantido visível para todos os parentescos como informação cadastral, com legenda contextual diferenciando **Filho(a)** (*sem limite de 21 anos, permanência indeterminada*) dos demais parentescos (*dado cadastral — este parentesco já possui isenção irrestrita*).

---

## 2. Alterações Implementadas

### 2.1. Motor de Avaliação Etária (`src/utils/formatters.ts`)
- Expandido `DependentAgeStatus` com `hasAgeLimit: boolean` e o novo status `'unrestricted_exempt'`.
- Atualizada `calculateDependentAgeStatus(birthDate, isPcd, relationship)` para avaliar `relationship` antes de aplicar o limite de 21 anos, garantindo compatibilidade retroativa com todos os dependentes já gravados no banco sem necessidade de migração de schema.

### 2.2. Dashboard Gerencial (`src/components/DashboardView.tsx`)
- Propagado `dep.relationship` para `calculateDependentAgeStatus`, eliminando falsos alertas de 21 anos para cônjuges, pais/mães e outros dependentes.
- Atualizado o texto explicativo do banner de alertas para refletir que o limite de 21 anos aplica-se apenas a **Filho(a)** não-PCD.

### 2.3. Cadastro e Detalhes de Clientes (`src/components/NewClientModal.tsx` e `src/components/ClientDetailModal.tsx`)
- Propagado `dep.relationship` nos alertas superiores e na tabela de dependentes da ficha do cliente.
- Adicionado badge e descrição dedicados para **Isenção Irrestrita** (exibindo selo auxiliar `PCD` quando o dependente também tiver o campo cadastral marcado).
- Atualizado o `exemptionReason` gravado para novos dependentes e edições (`Isenção Irrestrita por Parentesco`, `Isenção PCD (Vitalícia)` ou `Isenção Filho(a) até 21 anos`).
- Mantido o checkbox PCD visível para todos os parentescos com legenda contextual dinâmica.

### 2.4. Relatório de Limite de Idade e Planos (`src/components/ReportsView.tsx`, `src/components/PlanModal.tsx`, `src/components/PlansView.tsx`)
- Propagado `d.relationship` no processamento do relatório `dependents_age_limit`.
- Adicionada opção de filtro `unrestricted_exempt` (*Isenção Irrestrita (Outros Parentescos)*) e atualizado o 4º KPI para **Sem Limite de Idade** (detalhando irrestritos + Filhos PCD).
- Corrigida a exibição de data limite, contagem de dias restantes e exportação CSV usando `hasAgeLimit` para nunca exibir expiração ou limite de 21 anos para parentescos irrestritos.
- Atualizadas as descrições de isenção de dependentes no módulo de Planos.

---

## 3. Validação

- Compilação de produção (`npm run build`) e checagem de tipos (`tsc --noEmit`) executadas sem erros.
