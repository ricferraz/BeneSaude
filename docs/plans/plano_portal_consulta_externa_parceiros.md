# Portal de Consulta Externa para Parceiros (com Login Individual)

Módulo independente de verificação de situação cadastral voltado a clínicas, farmácias e laboratórios parceiros, com **login individual por estabelecimento parceiro**, hospedável em subdomínio dedicado (ex.: `beneficios.site.com.br`), permissão mínima de banco de dados e consulta estrita por termo completo.

---

## Decisões Arquiteturais e Regras de Negócio

- **Acesso ao Portal:** **Login individual por parceiro**, gerenciado diretamente no cadastro de Parceiros do sistema principal (habilitar/desabilitar acesso, definir login único e senha individual criptografada em `scrypt`).
- **Regra de Classificação de Status:**
  - **Ativo (`active`):** Beneficiários conveniados adimplentes com plano ativo (sem faturas vencidas no fuso de Brasília GMT-3).
  - **Bloqueado (`blocked`):** Beneficiários inadimplentes (com fatura vencida em aberto ou status inadimplente).
  - **Suspenso/Cancelado (`suspended_cancelled`):** Todos os demais casos (contratos cancelados, bloqueios administrativos manuais ou cadastros particulares sem plano conveniado).
- **Modelo de Hospedagem:** O mesmo repositório suporta tanto **isolamento automático por subdomínio** no servidor principal (`PARTNER_PORTAL_HOSTS`) quanto **instância dedicada somente consulta** (`PORTAL_MODE=partner_lookup`) em uma segunda hospedagem usando apenas a conexão de menor privilégio (`PARTNER_LOOKUP_DATABASE_URL`), além da rota `/consulta` para testes no domínio principal.
- **Minimização de Dados (LGPD):** A consulta retorna apenas **Status do Plano**, **Nome do Beneficiário**, **Vínculo (Titular ou Dependente)** e **Data/Hora da Verificação**, sem exibir CPF, telefone, endereço, valores ou detalhes financeiros.
- **Busca Estrita por Termo Completo:** Sem busca em tempo real enquanto o usuário digita. A consulta só dispara mediante envio explícito com **Nome Completo** (mínimo 2 palavras), **CPF completo** (11 dígitos) ou **Número completo da Carteirinha**.

---

## Arquitetura e Isolamento

```
 ┌──────────────────────────────────────────────────────────────────────────┐
 │                Navegador do Parceiro (Subdomínio / /consulta)            │
 │  ┌────────────────────────────────────────────────────────────────────┐  │
 │  │ 1. Tela de Login do Parceiro  ──► POST /api/partner-portal/login   │  │
 │  │    (Login + Senha individuais; token guardado apenas em memória)   │  │
 │  │ 2. Tela de Consulta Exata     ──► POST /api/partner-portal/lookup  │  │
 │  │    (Nome Completo / CPF / Carteirinha — zero busca ao digitar)     │  │
 │  │    (Exibe: Ativo | Bloqueado | Suspenso/Cancelado | Não encontrado)│  │
 │  └────────────────────────────────────────────────────────────────────┘  │
 └───────────────────────────────────┬──────────────────────────────────────┘
                                     │ Authorization: Bearer <partner_token>
                                     ▼
 ┌──────────────────────────────────────────────────────────────────────────┐
 │                     Servidor Express (Camada de Borda)                   │
 │  • Gate de Subdomínio (PARTNER_PORTAL_HOSTS) / Modo Instância            │
 │    └─ Bloqueia (404) todas as rotas administrativas e APIs internas      │
 │  • Proteção anti-força bruta no login (bloqueio progressivo por IP/login)│
 │  • Rate limiter nas consultas (20 req/min por parceiro/IP)               │
 │  • Validação do token exclusivo de parceiro + verificação de termo exato │
 │  • Pool PostgreSQL isolado somente leitura (PARTNER_LOOKUP_DATABASE_URL) │
 └───────────────────────────────────┬──────────────────────────────────────┘
                                     │
                 ┌───────────────────┴───────────────────┐
                 ▼                                       ▼
   autenticar_parceiro_portal($1)          consultar_status_beneficiario($1)
 ┌──────────────────────────────────────────────────────────────────────────┐
 │                     PostgreSQL (Menor Privilégio)                        │
 │  Usuário dedicado: consulta_parceiro                                     │
 │  • ZERO permissão direta nas tabelas do banco                            │
 │  • EXECUTE em autenticar_parceiro_portal(login)                          │
 │    └─ Retorna apenas hash scrypt + flags ativo/habilitado desse login    │
 │  • EXECUTE em consultar_status_beneficiario(termo_completo)              │
 │    └─ Busca exata em Titulares e Dependentes + avaliação de faturas (BR) │
 │    └─ Retorna SOMENTE: nome, tipo (Titular/Dependente), status_externo   │
 │  • SELECT apenas em portal_consulta_identidade (nome e ícone da marca)   │
 └──────────────────────────────────────────────────────────────────────────┘
```

---

## Configuração em Produção (Hostinger / Supabase)

### 1. Banco de Dados com Menor Privilégio
Execute o script SQL `supabase-partner-lookup-role.sql` (também disponível em **Sistema → Banco de Dados**) no SQL Editor do Supabase/PostgreSQL, definindo uma senha forte para a role `consulta_parceiro`.

### 2. Variáveis de Ambiente
- **Opção A — Mesmo servidor detectando o subdomínio:**
  ```env
  NODE_ENV=production
  PARTNER_PORTAL_HOSTS=beneficios.site.com.br
  PARTNER_LOOKUP_DATABASE_URL=postgresql://consulta_parceiro:SENHA_FORTE@HOST:5432/postgres
  PARTNER_PORTAL_SESSION_SECRET=chave_aleatoria_longa_32_bytes
  ```
- **Opção B — Segunda hospedagem exclusiva para consulta:**
  ```env
  NODE_ENV=production
  PORTAL_MODE=partner_lookup
  PARTNER_LOOKUP_DATABASE_URL=postgresql://consulta_parceiro:SENHA_FORTE@HOST:5432/postgres
  PARTNER_PORTAL_SESSION_SECRET=chave_aleatoria_longa_32_bytes
  ```
  *(Nesta opção, não é necessário informar a `DATABASE_URL` administrativa com permissão de escrita.)*

---

## Garantias de Segurança
- **Zero acesso direto a tabelas:** A role `consulta_parceiro` não possui `SELECT`, `INSERT`, `UPDATE` ou `DELETE` em nenhuma tabela (`clients`, `dependents`, `invoices`, `partners`, `users`, `audit_logs`, etc.).
- **Isolamento de sessão:** O token do parceiro possui segredo e escopo próprios (`partner_portal`), é mantido apenas na memória do navegador (nunca em `localStorage`/`sessionStorage`), nunca é aceito no sistema administrativo e tem revogação imediata quando o parceiro é desativado.
- **Anti-enumeração e anti-força bruta:** Login com bloqueio progressivo após 5 tentativas falhas em 15 minutos, consulta limitada a 20 req/min por parceiro/IP e resposta neutra quando não encontrado.
