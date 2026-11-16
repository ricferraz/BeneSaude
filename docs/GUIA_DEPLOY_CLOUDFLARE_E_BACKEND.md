# Guia de Implantação (Deploy) — Cloudflare Pages/Workers, Backend Node.js e PostgreSQL/Supabase

Este documento explica por que a publicação exclusiva em hospedagens estáticas (como **Cloudflare Workers & Pages**) deixa o banco de dados offline e detalha as duas arquiteturas recomendadas para colocar o sistema em produção conectado ao **PostgreSQL / Supabase**.

---

## 1. Por que o Banco Fica Offline no Cloudflare Pages / Workers?

Ao conectar o repositório GitHub diretamente ao **Cloudflare Pages** (ou Workers Static Assets):

- O comando `npm run build` (`vite build`) compila **apenas os arquivos estáticos do frontend React** na pasta `dist/`.
- O Cloudflare Pages **não executa o servidor backend Node.js/Express (`server.ts`)** e não mantém conexões TCP persistentes com servidores PostgreSQL via driver `pg`.
- Como consequência, todas as chamadas da interface para `/api/*` (`/api/status`, `/api/bootstrap`, `/api/test-connection`, `/api/save-db-config`, etc.) atingem o servidor estático do Cloudflare, que responde com **HTTP 405 Method Not Allowed** (corpo vazio) ou **HTML/404**.
- Sem backend Express ativo, o sistema opera automaticamente em **Modo Local / Offline** (usando cache do navegador `localStorage`).

> **Nota:** Nas versões atuais, o cliente da API (`src/services/api.ts`) detecta automaticamente esse cenário de hospedagem estática sem backend ativo e exibe o diagnóstico na tela **Sistema > Banco de Dados**.

---

## 2. Opções para Colocar o Sistema Online com Banco PostgreSQL/Supabase

### Opção 1 — Deploy Full-Stack em Plataforma Node.js (Mais Simples)

Implante o mesmo repositório GitHub em uma plataforma que execute o servidor Node.js contínuo (`server.ts` servindo a API `/api/*` e o frontend compilado `dist/`):

- **Plataformas recomendadas:** Render, Railway, Fly.io, Google Cloud Run, Coolify ou VPS própria (Ubuntu + PM2/Docker).
- **Configuração de Build e Inicialização:**
  - **Build Command:** `npm install && npm run build`
  - **Start Command:** `npx tsx server.ts` *(ou `npm start` quando rodando em Node.js 22.18+ / 24+ com suporte nativo a `.ts`)*
- **Variáveis de Ambiente obrigatórias no servidor:**
  ```env
  NODE_ENV=production
  PORT=3000
  DATABASE_URL=postgresql://usuario:senha@host-supabase-ou-postgres:5432/postgres?sslmode=require
  ```
- *(Opcional)* Se o ambiente cloud usar SSL gerenciado (Supabase, Neon, RDS), inclua `sslmode=require` na `DATABASE_URL` ou defina `PGSSL=true`.

---

### Opção 2 — Manter o Frontend no Cloudflare Pages + Backend Node.js Separado

Se desejar manter a interface React publicada na borda via **Cloudflare Pages** (`dist/`), hospede o servidor backend (`server.ts`) em um serviço Node.js (Render, Railway, Fly.io, Cloud Run ou VPS) e integre os dois via variáveis de ambiente:

#### Passo A — Configurar o Backend Node.js (`server.ts`)
No serviço onde o backend está hospedado, configure as variáveis de ambiente:

```env
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://usuario:senha@host-supabase-ou-postgres:5432/postgres?sslmode=require
ALLOWED_ORIGINS=https://*.pages.dev,https://seu-dominio-personalizado.com.br
```

> **Dica de CORS:** A variável `ALLOWED_ORIGINS` aceita múltiplos domínios separados por vírgula e suporta curingas (`*`, ex.: `https://*.pages.dev` ou `https://*.workers.dev`).

#### Passo B — Configurar o Frontend no Cloudflare Pages
No painel do seu projeto no **Cloudflare Pages** (**Settings > Environment variables**):

1. Adicione a variável de build apontando para a URL pública do backend Node.js:
   ```env
   VITE_API_BASE_URL=https://sua-api-nodejs.exemplo.com
   ```
   *(Sem barra `/` no final.)*
2. Mantenha o comando de build padrão:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Dispare um novo deploy (**Retry deployment** ou novo push no GitHub) para que o Vite incorpore `VITE_API_BASE_URL` no bundle gerado.

---

## 3. Observações sobre Variáveis de Ambiente em Produção vs. Tela de Configuração

- Ao clicar em **Salvar & Ativar Conexão** na tela **Sistema > Banco de Dados**, o backend testa a conexão, ativa o pool PostgreSQL em memória, cria/atualiza todas as tabelas automaticamente (`ensureDatabaseTables`) e tenta salvar o arquivo `.env` no disco.
- Em containers cloud com sistema de arquivos efêmero ou somente leitura (Render, Cloud Run, Railway, Fly.io), a conexão passa a funcionar imediatamente em memória, mas **é obrigatório definir `DATABASE_URL` no painel de variáveis de ambiente da plataforma** para que a configuração permaneça após reinicializações do container.

---

## 4. Checklist Rápido de Verificação

1. Acesse `<URL_DO_BACKEND>/api/status` no navegador.
2. Verifique se o retorno é um JSON com `"connected": true`.
3. Caso utilize **Opção 2** (Cloudflare Pages + backend separado), confirme no DevTools do navegador (aba **Network**) se as requisições estão indo para `<VITE_API_BASE_URL>/api/...` e se não há bloqueio de CORS (`ALLOWED_ORIGINS` configurado).
4. Se estiver conectando ao **Supabase**, utilize preferencialmente a string do **Session Pooler / Transaction Pooler** (IPv4 compatível, porta `5432` ou `6543`) caso sua hospedagem Node.js não possua roteamento IPv6.
