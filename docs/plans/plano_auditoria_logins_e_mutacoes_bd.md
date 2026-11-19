# Plano de Ação — Auditoria Completa de Logins e Mutações de Banco de Dados

**Data de Execução e Registro:** 16/11/2026 às 23:14 (Horário de Brasília GMT-3)  
**Status:** Aprovado, implementado e validado (`npm run build` e `tsc --noEmit`)  
**Plano Base Relacionado:** `docs/plans/plano_log_auditoria.md`

Este documento consolida o plano aprovado e executado para ampliar a trilha de auditoria do sistema, garantindo o registro de todos os eventos de login (sucessos, falhas e bloqueios) com metadados de rede em colunas dedicadas e assegurando que toda alteração manual ou automática no banco de dados PostgreSQL seja auditada.

---

## 1. Decisões Confirmadas

1. **Cobertura de Eventos de Autenticação**:
   - Registrar **logins bem-sucedidos** (`login`), **falhas de autenticação** (`login_failed` — credenciais incompletas, usuário inexistente, senha incorreta) e **bloqueios de acesso** (`login_blocked` — usuário inativo, ausência de permissões ou bloqueio temporário `429` por excesso de tentativas).
   - Registrar também validações de credenciais de supervisor (`supervisor_verify`) na autorização de guias com débitos.
2. **Armazenamento em Colunas Dedicadas (`ip_address` e `user_agent`)**:
   - Avaliação técnica confirmou ser mais eficiente adicionar colunas próprias na tabela `audit_logs` durante a fase pré-implantação:
     - `ip_address VARCHAR(64)` com índice `idx_audit_logs_ip` para busca rápida e futura integração com controle de acesso por IP.
     - `user_agent TEXT` para identificação sanitizada do dispositivo/navegador (ou assinatura de rotina interna em execuções automáticas).
   - Mantém os snapshots JSONB (`before_data` e `after_data`) limpos e dedicados às alterações de negócio no comparativo **Antes × Depois**.
3. **Auditoria de Mutações Automáticas no Banco de Dados**:
   - **Sincronização Automática de Status (`auto_status`)**: Mudanças automáticas entre adimplente e inadimplente tanto no carregamento inicial (`/api/bootstrap`) quanto em emissões/atualizações de faturas e baixas de pagamento.
   - **Carga Inicial e Manutenção (`seed`)**: Registro consolidado na rotina `seedInitialDatabase()` (no boot do servidor, via `POST /api/seed` ou após reconfigurar conexão) apenas quando houver inserções reais ou ajustes efetivos (evitando ruído em reinicializações sem alterações).
   - **Migração Automática de Senhas (`security_upgrade`)**: Registro específico sempre que uma senha legada em texto puro for convertida silenciosamente para hash seguro `scrypt` (durante login, validação de supervisor ou seed), sem expor senhas ou hashes.
   - **Configuração de Banco de Dados (`db_config`)**: Registro de reconfiguração e aplicação de conexão PostgreSQL em `/api/save-db-config` com dados sanitizados (host, porta, banco, SSL e persistência de `.env`), ocultando senhas e strings de conexão.

---

## 2. Arquitetura e Implementação Executada

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    ORIGENS DE AUDITORIA NO BACKEND                      │
├─────────────────────────────┬───────────────────────────────────────────┤
│ Autenticação & Supervisor   │ Mutações Operacionais & Automáticas       │
│ • /api/auth/login           │ • syncClientStatusInDb (faturas/baixas)   │
│   (sucesso, falha, bloqueio)│ • /api/bootstrap (status divergente)      │
│ • /api/auth/verify-supervisor│ • seedInitialDatabase (boot/seed/db)     │
│ • Migração scrypt de senhas │ • /api/save-db-config + CRUDs e baixas    │
└──────────────┬──────────────┴─────────────────────┬─────────────────────┘
               │                                    │
               ▼                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│              REGISTRADOR CENTRAL (recordAuditLog)                       │
│ • Extrai IP real (CF-Connecting-IP / X-Forwarded-For / X-Real-IP / IP)  │
│ • Sanitiza User-Agent (até 512 chars) e trunca VARCHARs com segurança   │
│ • Suporta ator explícito (pré-login), sessão JWT ou 'system' automático │
│ • Aceita db ou tx (transação Drizzle) para atomicidade com a escrita    │
│ • Omite campos sensíveis (password, token, connectionString, pixCode)   │
└──────────────┬────────────────────────────────────┬─────────────────────┘
               │ PostgreSQL Ativo                   │ Contingência
               ▼                                    ▼
┌───────────────────────────────────┐  ┌──────────────────────────────────┐
│ Tabela `audit_logs`               │  │ IN_MEMORY_AUDIT_LOGS             │
│ + ip_address VARCHAR(64) [INDEX]  │  │ (mesmos campos ipAddress/UA)     │
│ + user_agent TEXT                 │  └────────────────┬─────────────────┘
└──────────────┬────────────────────┘                   │
               └───────────────────┬────────────────────┘
                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│             PAINEL DE AUDITORIA (AuditLogsView & Exportação)            │
│ • Filtros de Módulo: Autenticação & Acessos | Banco de Dados & Sistema  │
│ • Filtros de Ação: Login, Falha, Bloqueado, Status Auto, Seed, DB, Hash │
│ • Busca textual incluindo IP de origem e User-Agent                     │
│ • Detalhe expandido com card de IP/Dispositivo + Diff Antes × Depois    │
│ • Exportação CSV com colunas dedicadas "IP de Origem" e "User-Agent"    │
└─────────────────────────────────────────────────────────────────────────┘
```

### Principais Arquivos Atualizados

- **Tipagem e Schema**:
  - `src/types/index.ts`: inclusão dos módulos `'auth'` e `'database'`, das ações `'login'`, `'login_failed'`, `'login_blocked'`, `'supervisor_verify'`, `'auto_status'`, `'seed'`, `'db_config'`, `'security_upgrade'`, e dos campos `ipAddress` e `userAgent` em `AuditLog`.
  - `src/db/schema.ts`: adição das colunas `ipAddress` (`ip_address`) e `userAgent` (`user_agent`) em `auditLogsTable`.
  - `src/db/index.ts`: DDL de criação, migração automática idempotente (`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ...`), proteção de largura `VARCHAR(64)` e criação do índice `idx_audit_logs_ip`.
- **Seed e Formatação**:
  - `src/db/seed.ts`: retorno estruturado (`SeedExecutionResult`) contabilizando inserções reais por tabela (`insertedCounts`), usuários com senha migrada (`migratedPasswordUsers`), atualização de especialidades e flag `hasMutations`.
  - `src/utils/formatters.ts`: traduções `pt-BR` em `formatAuditModuleBR`, `formatAuditActionBR`, novos rótulos em `AUDIT_FIELD_LABELS_PT` e bloqueio adicional de credenciais em `SENSITIVE_AUDIT_KEYS`.
- **Servidor, Cliente API e Interface**:
  - `server.ts`: configuração de `trust proxy`, `extractRequestMetadata`, `attachOptionalSessionUser`, `recordAuditLog` transacional com suporte a ator customizado, `auditSeedOutcome`, cobertura de todas as mutações em `/api/auth/login`, `/api/auth/verify-supervisor`, `/api/save-db-config`, `/api/seed`, `/api/bootstrap`, `syncClientStatusInDb`, `/api/clients` (auditoria pré-resposta) e retorno/busca de `ipAddress` e `userAgent` em `/api/audit-logs`.
  - `src/services/api.ts`: envio de cabeçalhos de autenticação em `triggerDatabaseSeedApi` e `saveDatabaseConfigApi` para identificar o operador executor.
  - `src/components/AuditLogsView.tsx`: novos filtros, badges semânticos, métricas resumidas atualizadas, exibição de IP na listagem e painel técnico no detalhamento expandido, além das novas colunas na exportação CSV.

---

## 3. Verificação Realizada

- `npm run build` (`vite build`): compilação concluída com sucesso sem erros.
- `npm run lint` (`tsc --noEmit`): verificação estrita de tipos aprovada sem erros.
