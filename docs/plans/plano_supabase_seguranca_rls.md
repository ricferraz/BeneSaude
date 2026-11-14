# Plano de Ação: Correção de Segurança Supabase (rls_auto_enable e Hardening RLS)

**Data de Elaboração:** 05/11/2026  
**Sistema:** BeneSaúde Card (Portal de Gestão de Benefícios & Saúde)  
**Objetivo:** Eliminar a vulnerabilidade apontada pelo Supabase Security Advisor referente à função `public.rls_auto_enable()`, garantindo que nenhuma rotina `SECURITY DEFINER` fique exposta para as roles `anon` ou `authenticated` via PostgREST RPC (`/rest/v1/rpc/`), além de reforçar o isolamento de dados via Row-Level Security (RLS).

---

## 1. Contexto e Diagnóstico do Alerta Supabase

### Alerta Emitido pelo Linter do Supabase
```text
Issue: Function public.rls_auto_enable() can be executed by the anon and authenticated roles
as a SECURITY DEFINER function via /rest/v1/rpc/rls_auto_enable.
Revoke EXECUTE or switch it to SECURITY INVOKER if that is not intentional.
```

### Vetor de Ataque e Riscos Identificados
1. **Exposição Automática via PostgREST:** Todas as funções no schema `public` são transformadas em rotinas RPC expostas na API REST do Supabase.
2. **Privilégios Públicos Excessivos:** No PostgreSQL padrão, o papel `PUBLIC` tem permissão de execução em novas funções criadas em `public`. As roles `anon` e `authenticated` herdam de `PUBLIC`.
3. **Escalação de Privilégios com `SECURITY DEFINER`:** Executada com as permissões do criador (`postgres`/`supabase_admin`), qualquer pessoa com a chave pública anônima da internet poderia invocar `rls_auto_enable()` arbitrariamente.
4. **Vulnerabilidade de Search Path:** Sem `SET search_path = ''`, a função estava suscetível a sequestro de objetos e injeção de esquemas maliciosos.

---

## 2. Decisões Confirmadas com o Usuário

- **Abordagem para a Função `rls_auto_enable`:** Revogar privilégios de execução de `anon` e `authenticated` e mover a função para o schema privado `internal`.
- **Disponibilização do Script:** Salvar no arquivo `supabase-rls-hardening.sql`, servir via endpoint `/api/rls-script` e exibir na aba **Banco de Dados** (acesso exclusivo do Programador).
- **Hardening Complementar:** Incluir proteção estrita de `search_path`, revogação de privilégios padrão para futuras rotinas e validação de RLS em todas as tabelas.

---

## 3. Arquitetura de Correção

```
               [ Atacante / Internet ]
                          │
                          ▼ (POST /rest/v1/rpc/rls_auto_enable)
        ┌─────────────────────────────────────────────────┐
        │          Supabase PostgREST Gateway             │
        └───────────────────────┬─────────────────────────┘
                                │
                    [ BLOQUEIO DE SEGURANÇA ]
       ❌ Schema 'public': Função removida do catálogo público
       ❌ Permissão REVOKE: anon e authenticated negados (403/404)
                                │
                                ▼
        ┌─────────────────────────────────────────────────┐
        │           Schema Privado 'internal'             │
        │  ┌───────────────────────────────────────────┐  │
        │  │  internal.rls_auto_enable()               │  │
        │  │  • SECURITY DEFINER                       │  │
        │  │  • SET search_path = ''                   │  │
        │  │  • Acesso restrito: postgres/service_role │  │
        │  └───────────────────────────────────────────┘  │
        └─────────────────────────────────────────────────┘
                                ▲
                                │
        ┌───────────────────────┴─────────────────────────┐
        │   BeneSaúde Backend (Express / service_role)     │
        └─────────────────────────────────────────────────┘
```

---

## 4. Etapas de Execução

1. **Atualização do Script SQL (`supabase-rls-hardening.sql`):**
   - Criação do schema `internal`.
   - Tratamento idempotente para revogar `EXECUTE` da função `rls_auto_enable()` de `PUBLIC`, `anon` e `authenticated`.
   - Movimentação da função para `internal` e configuração de `SET search_path = ''`.
   - Concessão de execução apenas para `postgres` e `service_role`.
   - Revogação de privilégios padrão para novas funções no schema `public`.
   - Ativação e reforço de RLS (`ENABLE` + `FORCE`) em todas as 9 tabelas do BeneSaúde.
   - Adição de consulta de verificação e auditoria de segurança no final do script.

2. **Integração no Painel do Programador (`DatabaseSettingsView.tsx`):**
   - Novo card de auditoria e resolução do alerta Supabase.
   - Botão direto de cópia rápida do script de correção.
   - Modal com passo a passo ilustrado para aplicação no SQL Editor do Supabase.

3. **Verificação e Testes:**
   - Validação com `tsc --noEmit` e `npm run build`.
   - Teste do endpoint `/api/rls-script`.
   - Reinicialização do servidor de desenvolvimento.
