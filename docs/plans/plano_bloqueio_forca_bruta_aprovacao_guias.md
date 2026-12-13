# Proteção contra Força Bruta na Liberação de Guias em Atraso

Implementação de bloqueio automático após 3 tentativas incorretas de senha do aprovador na liberação excepcional de guias médicas com parcelas em atraso, com alerta claro de tentativas restantes a cada erro, encerramento imediato da sessão do operador e bloqueio permanente até liberação por um administrador.

## Decisões Confirmadas

- **Limite e duração do bloqueio**: Após **3 tentativas incorretas consecutivas**, o bloqueio é **permanente** até que um administrador reative o usuário na Gestão de Usuários.
- **Alcance e ação imediata**: O bloqueio recai sobre o **operador logado**, realizando **logoff imediato do sistema** e exibindo mensagem clara informando o motivo do bloqueio na tela de login.
- **Armazenamento do contador**: O contador de tentativas parciais (1º e 2º erro) é mantido **em memória no servidor** (`supervisorAttemptsMap`, mesmo padrão do bloqueio do login), enquanto o bloqueio definitivo na 3ª falha inativa a conta do operador no PostgreSQL (`users.active = false`) para garantir permanência até a liberação administrativa.

---

## 1. Visão Geral

- **Objetivo**: Proteger as senhas dos aprovadores contra tentativas repetidas de adivinhação em balcão, exibindo aviso imediato de quantas tentativas restam após cada erro e bloqueando/desconectando automaticamente o operador na 3ª falha seguida.
- **Proteção contra bypass**: O contador é vinculado ao `userId` do operador autenticado no servidor, impedindo que o operador zere as tentativas trocando de aprovador no seletor ou fechando e reabrindo o modal.
- **Desbloqueio administrativo**: Ao reativar o operador em **Usuários** (`active = true`), o servidor limpa automaticamente os contadores em memória e restaura o acesso normalmente.

---

## 2. Fluxo do Operador e Alertas

1. **Abertura do modal**: O modal recebe do servidor os aprovadores autorizados e o saldo atual de tentativas restantes do operador (`remainingAttempts`, padrão `3`).
2. **1º erro de senha**: Limpa o campo de senha e exibe alerta claro: *"Senha incorreta. Restam 2 tentativa(s) antes do bloqueio permanente da sua conta."*
3. **2º erro de senha**: Exibe alerta visual enfático (última tentativa): *"Atenção: senha incorreta. Resta apenas 1 tentativa! Na próxima falha, sua conta será bloqueada e desconectada do sistema."*
4. **Sucesso antes da 3ª falha**: O servidor zera imediatamente o contador do operador e libera a emissão da guia.
5. **3º erro consecutivo**:
   - O servidor grava `users.active = false` no PostgreSQL, registra o evento `supervisor_bruteforce_lockout` em `audit_logs` e retorna `HTTP 423` com `operatorBlocked: true`.
   - O frontend fecha o modal, realiza logoff imediato (limpa token, sessão e dados em memória) e exibe um banner de alerta persistente na tela de Login informando o motivo do bloqueio.

---

## 3. Arquitetura e Salvaguardas de Segurança

```
┌─────────────────────────────────┐     GET /api/auth/overdue-approvers     ┌───────────────────────────────────┐
│   Modal de Aprovação de Guia    │ ──────────────────────────────────────► │        Backend Express API        │
│                                 │ ◄────────────────────────────────────── │  • supervisorAttemptsMap (memória)│
│ • Exibe tentativas restantes    │   { approvers, remainingAttempts }      │    chave: authUser.userId         │
│   (2 restantes → 1 restante)    │                                         │    limite: 3 erros consecutivos   │
│ • Dispara logoff se bloqueado   │    POST /api/auth/verify-supervisor     │                                   │
└───────────────┬─────────────────┘ ──────────────────────────────────────► │  • Erro 1 ou 2: HTTP 401          │
                │                   ◄────────────────────────────────────── │    { remainingAttempts: 2 | 1 }   │
                │                     401 (alerta) ou 423 (bloqueado)       │  • Erro 3:                        │
                ▼                                                           │    1) UPDATE users active=false │
┌─────────────────────────────────┐                                         │    2) Grava audit_logs            │
│    Fluxo de Sessão & Login      │                                         │    3) HTTP 423 operatorBlocked    │
│                                 │                                         └─────────────────┬─────────────────┘
│ • Encerra sessão e limpa estado │                                                           │
│ • Exibe banner persistente com  │                                                           ▼
│   motivo do bloqueio na tela    │                                         ┌───────────────────────────────────┐
│   de Login                      │                                         │            PostgreSQL             │
└─────────────────────────────────┘                                         │  • users (active = false)         │
                                                                            │  • audit_logs (evento lockout)    │
                                                                            └───────────────────────────────────┘
```

- A contagem de erros e o bloqueio da conta são integralmente controlados no servidor com sessão autenticada obrigatória.
- Na 3ª falha, o bloqueio é persistido no PostgreSQL via inativação imediata do operador, revogando o token em uso em todas as rotas protegidas e impedindo novo login até reativação administrativa.
- Todas as operações de banco são parametrizadas e todas as falhas e bloqueios ficam registrados na trilha de auditoria.
