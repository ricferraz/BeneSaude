# Plano de Ação — Sistema de Log de Auditoria e Rastreabilidade Operacional

**Data de Consolidação:** 14/11/2026  
**Escopo:** Persistência em PostgreSQL (`audit_logs` com RLS), captura automática nas rotas Express, painel de consulta com filtros e comparativo **Antes / Depois**, exportação CSV em **Relatórios**, limpeza exclusiva para **DEV** e controle granular em **Usuários & Permissões (Item 4)**.

---

## 1. Requisitos & Regras Aprovadas

1. **Cobertura Completa de Eventos**:
   - **Clientes & Contratos**: criação, edição, cancelamento (`cancel`), reativação (`reactivate`), migração conveniado/particular (`migrate`) e exclusão (`delete`).
   - **Financeiro & Cobranças**: criação de faturas avulsas, geração em lote (`create`), edição e baixa de pagamento (`settle`).
   - **Guias Médicas**: emissão (`create`), autorização excepcional de inadimplente com senha de supervisor (`authorize_override`), atualização e recebimento (`settle`).
   - **Cadastros & Configurações**: planos, parceiros credenciados, configurações da empresa e usuários/permissões.
   - **Manutenção de Auditoria**: registro automático `prune` ao executar limpeza de logs antigos.
2. **Persistência & Segurança (PostgreSQL + RLS)**:
   - Tabela `audit_logs` definida no Drizzle ORM (`src/db/schema.ts`), migrada automaticamente em `src/db/index.ts` e protegida com `ENABLE ROW LEVEL SECURITY` / `FORCE ROW LEVEL SECURITY` + política `service_role` em `src/db/index.ts` e `supabase-rls-hardening.sql`.
   - Fallback em memória (`IN_MEMORY_AUDIT_LOGS`) quando operando sem conexão PostgreSQL ativa.
   - Sanitização automática de snapshots (`sanitizeAuditSnapshot`) omitindo campos sensíveis (`password`, `token`, `pixCode`, `avatarUrl`) e computando diffs legíveis (`computeAuditDiffItems`).
3. **Interface de Auditoria (`AuditLogsView`)**:
   - Presente em **Sistema > Log de Auditoria** e **Relatórios > Log de Auditoria**.
   - Busca livre textual + filtros por **Módulo**, **Ação**, **Operador** e **Período** (datas `YYYY-MM-DD`).
   - Linhas clicáveis e expansíveis exibindo tabela comparativa **Campo | Valor Anterior (Antes) | Novo Valor (Depois)**.
   - Exportação em planilha CSV (UTF-8 BOM + delimitador `;`) e impressão gerencial.
   - Ação **Limpar Logs Antigos (DEV)** visível e executável **exclusivamente** para o perfil `developer`.
4. **Permissões Granulares (`Usuários & Permissões` — Item 4)**:
   - Nova permissão booleana `auditLogsView` em `UserPermissions` para habilitar/restringir o acesso ao **Log de Auditoria** tanto no menu **Sistema** quanto no menu **Relatórios**, respeitando 100% as seleções individuais módulo a módulo.
   - **Regra Visual Exclusiva DEV**: Dentro do item **4. Gestão do Sistema & Relatórios**, exibir a opção **"Limpar Logs de Auditoria Antigos (Exclusivo DEV)"** **marcada e bloqueada (`checked={true}` e `disabled={true}`)** apenas como referência visual quando o perfil selecionado for `developer`; ocultar completamente essa opção para todos os demais perfis (`admin`, `supervisor`, `attendant`).

---

## 2. Arquivos Impactados

- **Banco & Tipagem**:
  - `src/types/index.ts` (`UserPermissions.auditLogsView`, `AuditModule`, `AuditAction`, `AuditLog`)
  - `src/db/schema.ts` (`auditLogsTable`)
  - `src/db/index.ts` (DDL + índices + RLS `audit_logs`)
  - `supabase-rls-hardening.sql` (política RLS `audit_logs`)
- **Backend (`server.ts`) & Helpers**:
  - `src/utils/formatters.ts` (`canViewAuditLogs`, `formatAuditModuleBR`, `formatAuditActionBR`, `sanitizeAuditSnapshot`, `computeAuditDiffItems`)
  - `server.ts` (`recordAuditLog`, captura nas rotas de escrita, `GET /api/audit-logs`, `DELETE /api/audit-logs/prune` restrito a `developer`)
- **Frontend & RBAC**:
  - `src/services/api.ts` (`fetchAuditLogsApi`, `pruneAuditLogsApi`)
  - `src/components/AuditLogsView.tsx`
  - `src/components/UsersManagementView.tsx`
  - `src/components/TopBar.tsx`
  - `src/App.tsx`
  - `src/components/CadastrosView.tsx`
  - `src/components/ReportsView.tsx`

---

## 3. Verificação

- Compilação Vite (`npm run build`) e checagem estrita de tipos TypeScript (`npm run lint` / `tsc --noEmit`).
- Testes automatizados via `npx tsx` validando `canViewAuditLogs`, `sanitizeAuditSnapshot`, `computeAuditDiffItems` e regras de RBAC.
