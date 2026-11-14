# Plano de Ação: Correção de Login de Usuário Inativo e Blindagem Total de Permissões (RBAC)

**Data de Consolidação:** 14/11/2026  
Este documento registra o diagnóstico, as decisões aprovadas e a arquitetura implementada para corrigir a mensagem incorreta no login de operadores inativos e blindar estritamente as 19 permissões granulares na interface e no servidor Express/PostgreSQL.

---

## Decisões Aprovadas

- **Operador sem Nenhuma Permissão Marcada**: **Bloquear o login** imediatamente com mensagem clara informando que o usuário não possui permissões de acesso configuradas, impedindo entrada no sistema.
- **Comportamento Visual de Menus e Botões Sem Permissão**: **Ocultar completamente** menus principais, sub-abas, abas internas e botões de ação (como `+ Novo Cliente`, `Excluir Cadastro`, `Emissão de Boletos`, `Carteirinha Digital` e `Guias`) quando a respectiva permissão estiver desmarcada.
- **Vigência de Alterações e Inativação em Sessões Ativas**: **Aplicar imediatamente** nas próximas requisições e interações no servidor (consulta ao vivo ao usuário no banco de dados), sem depender de novo login para que o bloqueio passe a valer.

---

## Diagnóstico das Causas Raiz

1. **Mensagem incorreta no login de usuário inativo**:
   - Na rota `/api/auth/login` e no cliente `loginApi`, falhas HTTP 403/500 sem parsing seguro de `res.text()` ou fallback automático acabavam disparando a mensagem genérica `"Falha de comunicação com o servidor de autenticação."` ao invés de preservar `"Usuário inativo. Contate o administrador do sistema."`.
2. **Validação incompleta das permissões granulares (RBAC)**:
   - O frontend ocultava apenas `Sistema` (`cadastros`), `Relatórios` (`reports`) e a ação de `Dar Baixa`, deixando visíveis e navegáveis as abas de `Painel`, `Clientes & Família`, `Guias de Atendimento`, `Cobranças` e `Carteirinhas`, além de ações críticas no modal de detalhe de cliente (`Editar Dados`, `Excluir Cadastro`, `Emissão de Boletos`).
   - O backend confiava nas permissões embutidas no payload do token JWT/HMAC emitido no login, sem consultar o estado atualizado (`active` e `permissions`) no PostgreSQL a cada requisição, além de permitir leitura irrestrita em `GET /api/bootstrap`, `GET /api/clients`, `GET /api/invoices`, `GET /api/guides` e `GET /api/users`.

---

## Solução Implementada

### 1. Domínio Central de Permissões (`src/utils/formatters.ts`)
- Centralização de `ALL_USER_PERMISSION_KEYS` (19 flags granulares) e helpers explícitos:
  - `hasUserPermission`, `hasAnyUserPermission`
  - `canViewDashboard`, `canViewClients`, `canCreateEditClients`, `canDeleteClients`
  - `canViewBilling`, `canGenerateBilling`, `canSettlePayments`, `canAccessCashClosing`, `canViewCashClosingGeneral`, `canAccessBillingModule`
  - `canViewGuides`, `canCreateGuides`, `canAccessGuidesModule`
  - `canViewCards`, `canViewReports`, `canViewAuditLogs`, `canAccessSystemModule`
  - `getPermittedTabs`, `getFirstPermittedTab`
- Regra unificada: se `user.active === false`, qualquer checagem retorna `false`; apenas o perfil técnico `developer` mantém passe livre para depuração; todos os demais perfis (`admin`, `supervisor`, `attendant`) obedecem estritamente às flags booleanas marcadas (`=== true`).

### 2. Autenticação & Sincronização ao Vivo (`src/services/api.ts` & `src/components/LoginView.tsx`)
- `loginApi`: leitura segura do corpo via `res.text()` + `JSON.parse` preservando códigos (`USER_INACTIVE`, `NO_PERMISSIONS`, `FORBIDDEN`) e mensagens exatas do servidor para HTTP 401/403/500, reservando `isNetworkError: true` exclusivamente para falhas reais de rede.
- `LoginView`: validação explícita de `active === false` e `!hasAnyUserPermission(...)` também no fallback offline, impedindo entrada sem permissões.
- `fetchCurrentSessionUserApi` (`GET /api/auth/me`): verificação contínua da sessão autenticada para aplicar alterações de permissões ou inativação em tempo real.

### 3. Blindagem da Interface & Roteamento (`src/App.tsx` e Componentes)
- **Roteamento (`src/App.tsx`)**: inicialização e redirecionamento automático para `getFirstPermittedTab(effectiveUser)`, bloqueio de handlers (`handleSaveClient`, `handleUpdateClient`, `handleDeleteClient`, `handleBatchGenerateInvoices`, `handlePromoteDependent`) e modais globais conforme permissão, além de reidratação do `/api/bootstrap` após o login e sincronização automática em foco/visibilidade/intervalo via `/api/auth/me`.
- **Navegação (`TopBar.tsx` e sub-header móvel)**: ocultação completa de menus e do botão `+ Novo Cliente` sem permissão.
- **Painel (`DashboardView.tsx` & `AdhesionsChurnWidget.tsx`)**: ocultação de atalhos (`Novo Cliente`, `Cobranças`, `Relatórios`) quando não autorizados.
- **Clientes (`ClientsListView.tsx` & `ClientDetailModal.tsx`)**: ocultação de `+ Novo Cliente`, `Ver Carteirinha`, `Cobrar / Pix`, abas internas (`Carteirinha Digital`, `Faturas & Cobrança`, `Emissão de Boletos`) e ações cadastrais (`Editar Dados`, `Dependentes`, `Mudar Plano`, `Dia de Vencimento`, `Cancelar/Reativar`, `Migrar`, `Excluir Cadastro`).
- **Carteirinha (`DigitalCardModal.tsx`)**: ocultação do atalho `Regularizar` caso não possua acesso ao módulo de cobranças.
- **Guias (`MedicalGuideView.tsx`)**: isolamento estrito entre `Emitir Nova Guia` (`guidesCreate`) e `Histórico Emitido` (`guidesView`), com seleção automática da sub-aba autorizada.
- **Cobranças (`BillingView.tsx` & `BoletoGeneratorView.tsx`)**: isolamento estrito entre `Faturas & Cobranças` (`billingView`), `Emissão de Boletos Pix` (`billingGenerate`) e `Fechamento de Caixa` (`canAccessCashClosing`), eliminando o vazamento para a aba de faturas.

### 4. Validação ao Vivo e Proteção de Rotas no Servidor (`server.ts`)
- `authenticateToken` atualizado para modo assíncrono: consulta `resolveEffectiveSessionUser(db, payload)` em todas as requisições autenticadas, rejeitando imediatamente sessões cujo usuário não exista mais (`401 SESSION_INVALID`), esteja inativo (`403 USER_INACTIVE`) ou sem nenhuma permissão (`403 NO_PERMISSIONS`), e injetando `role`, `permissions` e `active` atualizados do PostgreSQL.
- Fallback `x-user-role` restrito exclusivamente ao modo sem banco (`!db`).
- `POST /api/auth/login` retorna explicitamente HTTP `403` com código `USER_INACTIVE` ou `NO_PERMISSIONS` e mensagem clara em português.
- `GET /api/auth/me` expõe verificação direta da sessão ativa.
- `GET /api/bootstrap` não vaza dados sem token válido e filtra cada coleção (`clients`, `invoices`, `guides`, `plans`, `partners`, `users`) pelas permissões reais do operador autenticado.
- Proteção adicionada em `GET /api/clients`, `GET /api/invoices`, `GET /api/guides` (`requireAnyPermission`), `GET /api/users` (escopo completo apenas para `usersManage`/`cashClosingGeneralView`/`admin`/`developer`) e `POST/PUT/DELETE /api/users` (`requirePermission('usersManage')`).
