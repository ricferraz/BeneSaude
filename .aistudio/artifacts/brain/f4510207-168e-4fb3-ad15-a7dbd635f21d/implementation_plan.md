# Plano de Implementação: Segmentação Conveniado vs Particular e Fluxo de Migração

## 1. Decisões Confirmadas com o Usuário
Com base nas respostas do usuário na etapa anterior:
1. **Identificação do Cliente Particular**: Clientes particulares possuem código único de identificação no sistema, porém sem emissão de carteirinha de convênio de plano de saúde.
2. **Dependentes de Particulares**: Permitir o cadastro de dependentes para particulares, possibilitando que dependentes também recebam guias particulares avulsas sob o mesmo prontuário/titular.
3. **Migração Particular para Conveniado**: Ao migrar um particular para conveniado, o sistema calcula e gera imediatamente a primeira mensalidade proporcional (pro rata) referente aos dias restantes do ciclo até o vencimento escolhido, registrando a data de adesão oficial.

---

## 2. Visão Geral e Conceito
Atualmente, todos os clientes cadastrados assumem um plano mensal e geram faturas recorrentes de mensalidade. A nova funcionalidade introduz a modalidade **Particular**:
- **Cliente Conveniado**: Possui plano ativo, mensalidade mensal recorrente, carteirinha de convênio e data oficial de adesão.
- **Cliente Particular**: Utiliza a clínica de forma avulsa (pagamento direto por procedimento/guia), sem plano mensal, sem faturas mensais automáticas e sem carteirinha de convênio, mas mantendo histórico completo de dados clínicos, dependentes e guias emitidas.
- **Isolamento na Emissão de Guias**: Na tela de *Guias de Atendimento*, quando o atendente seleciona o tipo de atendimento, clientes particulares não se misturam aos clientes conveniados na busca.
- **Migração com Histórico Preservado**: No cadastro do cliente, um cliente particular pode ser migrado para conveniado a qualquer momento, mantendo intactas todas as guias anteriores e iniciando o ciclo de cobranças a partir da data de adesão com cobrança inicial proporcional.

---

## 3. Experiência do Usuário e Design Visual
- **Modal de Cadastro de Cliente (`NewClientModal.tsx`)**:
  - Logo no início do formulário (antes da seleção de plano), um seletor visual em destaque:
    - 🔵 **Conveniado** *(Com plano de saúde, mensalidades e carteirinha)*
    - 🟢 **Particular** *(Atendimentos e guias avulsas, sem mensalidade)*
  - Se selecionado **Particular**:
    - Oculta o seletor de Plano de Saúde e o campo de Dia de Vencimento da Mensalidade.
    - Exibe aviso contextual: *"Cliente avulso: não haverá geração de mensalidades nem emissão de carteirinha de convênio."*
    - Mantém aberta a opção de cadastrar dependentes avulsos.
    - Não gera boletos/cobranças automáticas de mensalidade ao salvar.
- **Emissão de Guias de Atendimento (`MedicalGuideView.tsx`)**:
  - Filtro estrito: Se a guia for marcada para "Conveniado", a busca de pacientes filtra estritamente clientes conveniados. Se marcada para "Particular", busca estritamente clientes particulares.
  - Tag visual indicando claramente o perfil do paciente selecionado.
- **Detalhes do Cliente e Migração (`ClientDetailModal.tsx` & `ClientsListView.tsx`)**:
  - Tag/Badge visível em lista e no modal: `[Particular]` (âmbar/cinza discreto) vs `[Conveniado]` (azul corporativo com data de adesão).
  - Para clientes particulares: botão de destaque **"Migrar para Conveniado"**.
  - **Modal de Confirmação e Configuração da Migração**:
    - Seleção do Plano desejado.
    - Seleção do Dia de Vencimento (ex: 5, 10, 15, 20, 25).
    - Exibição da Data de Adesão (data de hoje).
    - Cálculo automático da **Mensalidade Proporcional**:
      $$\text{Valor Proporcional} = \frac{\text{Mensalidade Base}}{30} \times \text{Dias até o próximo vencimento}$$
    - Resumo detalhado antes de confirmar.
    - Ao confirmar: atualiza o cliente para `conveniado`, registra a `membershipDate`, gera a primeira cobrança proporcional no módulo financeiro e emite notificação de sucesso.

---

## 4. Arquitetura Técnica e Fluxo de Dados

```
+-----------------------------------------------------------------------------+
|                            CADASTRO DE CLIENTE                              |
|                                                                             |
|  [Tipo: Conveniado]  -->  Exige Plano + Dia Vencimento  -->  Gera Mensalidade|
|  [Tipo: Particular]  -->  Oculta Plano e Vencimento      -->  Sem Mensalidade|
+-----------------------------------------------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
|                         BASE DE DADOS / ESTADO                              |
|  Client {                                                                   |
|    clientType: 'conveniado' | 'particular',                                 |
|    membershipDate?: string, // Data de adesão oficial                       |
|    planId?: string,                                                         |
|    planName?: string,                                                       |
|    ...                                                                      |
|  }                                                                          |
+-----------------------------------------------------------------------------+
         |                                                 |
         v                                                 v
+-----------------------------+         +-------------------------------------+
|   GUIAS DE ATENDIMENTO      |         |          MIGRAÇÃO DE PERFIL         |
|                             |         |                                     |
|  Busca Conveniado:          |         |  Particular -> Conveniado:          |
|    Apenas clientType == conv|         |  1. Escolhe Plano & Vencimento      |
|  Busca Particular:          |         |  2. Define membershipDate (hoje)    |
|    Apenas clientType == part|         |  3. Gera 1ª Fatura Pro Rata         |
|  Preserva histórico de guias|         |  4. Atualiza clientType para conv.  |
+-----------------------------+         +-------------------------------------+
```

---

## 5. Etapas de Implementação

### Etapa 1: Modelo de Dados e Interfaces TypeScript
- Atualizar a interface `Client` em `src/types/index.ts`:
  - `clientType: 'conveniado' | 'particular'` (com fallback default para `'conveniado'` nos dados existentes).
  - `membershipDate?: string` (formato DD/MM/AAAA ou ISO).
- Atualizar `src/db/schema.ts` e rotas do servidor em `server.ts` para persistir e trafegar os novos campos.

### Etapa 2: Cadastro de Clientes (`src/components/NewClientModal.tsx`)
- Adicionar seletor `clientType` em formato de abas/rádios elegantes no topo do modal.
- Condicionar visibilidade e obrigatoriedade de `planId` e `dueDay` apenas para `conveniado`.
- Ajustar a lógica de submissão para não registrar cobranças de adesão/mensalidade para `particular`.
- Atribuir `membershipDate` para novos clientes conveniados.

### Etapa 3: Emissão de Guias de Atendimento (`src/components/MedicalGuideView.tsx`)
- Integrar a separação estrita na busca de pacientes:
  - Clientes particulares aparecem apenas quando a emissão for identificada como atendimento particular.
  - Clientes conveniados aparecem na emissão de guias do convênio.
- Preservar a emissão com QRCode Pix e fluxo de confirmações já implementado.

### Etapa 4: Detalhes do Cliente e Fluxo de Migração (`src/components/ClientDetailModal.tsx`)
- Exibir badge de tipo (`Conveniado` com data de adesão vs `Particular`).
- Se `Particular`:
  - Ocultar seção de carteirinha de plano.
  - Exibir botão **"Migrar para Conveniado"**.
- Criar modal secundário ou gaveta de migração:
  - Seleção de plano e vencimento.
  - Cálculo em tempo real da mensalidade pro-rata (dias restantes até o vencimento).
  - Confirmação e geração da cobrança proporcional no histórico de faturas.
  - Atualização do registro do cliente com a data de adesão.

### Etapa 5: Filtro e Exibição na Lista de Clientes (`src/components/ClientsListView.tsx`)
- Adicionar filtro rápido por tipo de cliente (Todos / Conveniados / Particulares).
- Exibir tag identificadora e data de adesão na listagem.

### Etapa 6: Verificação e Testes de Compilação
- Executar `lint_applet` e `compile_applet`.
- Verificar consistência de todas as telas e integridade dos dados existentes.
