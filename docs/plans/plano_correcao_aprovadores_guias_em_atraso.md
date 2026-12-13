# Correção da Seleção e Validação de Aprovadores de Guias em Atraso

Correção do fluxo de autorização excepcional para emissão de guias médicas de clientes inadimplentes, garantindo que operadores sem acesso à gestão de usuários (como Atendentes) visualizem exclusivamente os aprovadores realmente habilitados pela permissão granular no PostgreSQL.

## Revisão do Usuário & Decisões Confirmadas

- **Origem da lista de aprovadores (Confirmado)**: Consultar apenas aprovadores autorizados em tempo real por meio de uma rota dedicada e autenticada no servidor (`GET /api/auth/overdue-approvers`), retornando somente os campos mínimos necessários para identificação no seletor.
- **Regra de elegibilidade (Confirmado)**: Apenas usuários **ativos** com a permissão granular **Autorizar guias com inadimplência** (`guidesAuthorizeOverdue === true`) podem aparecer na lista e aprovar liberações — sem exceção automática por perfil base.
- **Comportamento sem aprovadores disponíveis (Confirmado)**: Quando não houver nenhum aprovador ativo habilitado no banco de dados, o modal bloqueia o envio da aprovação e exibe um aviso claro orientando a configuração no cadastro de usuários.

---

## 1. Visão Geral e Diagnóstico do Problema

- **Causa raiz identificada**: Por segurança, o carregamento inicial da sessão (`/api/bootstrap`) entrega a lista completa de usuários apenas para perfis administrativos; um **Atendente** recebe somente o próprio registro. Ao abrir o modal de aprovação, o filtro local não encontrava aprovadores e aplicava um fallback que voltava a exibir a própria lista local — fazendo o Atendente aparecer como único aprovador disponível.
- **Quem é beneficiado**: Atendentes, operadores de guias médicas, supervisores e administradores que precisam liberar atendimentos excepcionais de clientes com mensalidades em atraso com rastreabilidade completa.
- **Valor entregue**: Fluxo confiável de dupla conferência em balcão, respeitando integralmente o princípio do menor privilégio e as permissões granulares cadastradas no PostgreSQL.

---

## 2. Experiência do Usuário e Estados do Modal

### Fluxo Principal (Atendente liberando guia de cliente inadimplente)

1. O Atendente seleciona um cliente conveniado com parcelas vencidas e aciona a solicitação de autorização excepcional.
2. Ao abrir o modal de autorização, o sistema consulta em tempo real no servidor os aprovadores ativos que possuem a permissão granular habilitada, exibindo um estado breve de carregamento.
3. **Caso existam aprovadores disponíveis**:
   - O seletor lista somente os aprovadores elegíveis (nome, perfil de exibição e login).
   - Se o operador logado também for um aprovador elegível, ele já vem pré-selecionado; caso contrário, o primeiro aprovador da lista é selecionado automaticamente.
   - O aprovador selecionado informa sua senha pessoal e a justificativa gerencial (mínimo 5 caracteres) e confirma em **Autorizar e Liberar Emissão**.
   - O servidor valida em tempo real a senha e a permissão granular diretamente no PostgreSQL, grava a trilha de auditoria e libera a emissão da guia.
4. **Caso não exista nenhum aprovador ativo elegível**:
   - O modal exibe um alerta informativo claro explicando que nenhum usuário ativo possui a permissão *"Autorizar emissão de guias com inadimplência"* habilitada.
   - O seletor, os campos de senha/justificativa e o botão de autorização permanecem bloqueados, impedindo qualquer tentativa inválida ou seleção indevida do próprio Atendente.
   - Um botão **Atualizar Lista** permite reconsultar imediatamente após um administrador ajustar permissões em outro terminal.

---

## 3. Decisões de Produto e Trade-Offs

- **Rota dedicada de aprovadores em vez de expor todos os usuários no login**
  - *Abordagem escolhida*: Criar uma consulta específica que devolve apenas `id`, `name`, `username` e `role` dos usuários elegíveis no momento da abertura do modal.
  - *Por quê*: Preserva o isolamento de dados de usuários para perfis de atendimento, evita expor e-mails ou mapas de permissões de terceiros e garante que a lista esteja sempre atualizada mesmo se um supervisor acabou de ser ativado ou inativado.
  - *Alternativa descartada*: Liberar a listagem completa de usuários no carregamento inicial para Atendentes, o que violaria o menor privilégio e exigiria recarregar a página para refletir alterações recentes.

- **Regra unificada e estritamente granular entre listagem e validação**
  - *Abordagem escolhida*: Aplicar exatamente o mesmo critério (`active !== false` e `permissions.guidesAuthorizeOverdue === true`) tanto na listagem quanto na verificação de senha do aprovador no servidor.
  - *Por quê*: Elimina discrepâncias em que um usuário aparece no seletor mas falha na validação (ou vice-versa) e garante que desmarcar a permissão em qualquer perfil revogue imediatamente o poder de aprovação.
  - *Alternativa descartada*: Manter bypass implícito para cargos base (`admin`/`supervisor`/`developer`), o que contrariaria a gestão 100% granular de permissões.

---

## 4. Arquitetura Técnica e Estratégia de Dados

### Diagrama de Fluxo e Componentes

```
┌──────────────────────────────┐        GET /api/auth/overdue-approvers        ┌──────────────────────────────┐
│  Modal de Aprovação de Guia  │ ────────────────────────────────────────────► │     Backend Express API      │
│                              │        (Bearer Token + guidesCreate)          │                              │
│  • Estado: Carregando        │ ◄──────────────────────────────────────────── │  • Valida sessão ativa       │
│  • Estado: Lista Elegível    │   [{ id, name, username, role }] (mínimo)     │  • Consulta PostgreSQL       │
│  • Estado: Sem Aprovadores   │                                               │  • Filtra active !== false   │
│    (Bloqueado + Aviso)       │                                               │    && guidesAuthorizeOverdue │
└──────────────┬───────────────┘                                               └──────────────┬───────────────┘
               │                                                                              │
               │ POST /api/auth/verify-supervisor                                             │
               │ { username, password } + Bearer Token                                        ▼
               │                                                               ┌──────────────────────────────┐
               └─────────────────────────────────────────────────────────────► │          PostgreSQL          │
                 Valida hash de senha + active + guidesAuthorizeOverdue        │  • users (somente leitura)   │
                 Registra trilha em audit_logs e devolve aprovação             │  • audit_logs (gravação)     │
                                                                               └──────────────────────────────┘
```

### Salvaguardas de Segurança Aplicadas

- Ambas as rotas (`GET /api/auth/overdue-approvers` e `POST /api/auth/verify-supervisor`) exigem sessão autenticada válida via token Bearer e verificação de permissão no servidor (`guidesCreate` ou `guidesAuthorizeOverdue`).
- A listagem expõe apenas os campos mínimos de identificação dos aprovadores elegíveis (`id`, `name`, `username`, `role`), sem retornar hashes de senha, e-mails ou mapas completos de permissões de outros usuários.
- Todas as consultas ao PostgreSQL permanecem parametrizadas e todas as tentativas de aprovação (autorizadas, recusadas por permissão ou senha inválida) continuam registradas na trilha de auditoria.
