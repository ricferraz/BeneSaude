# Guia Completo de Implantação (Deploy) — Railway, Render e Hostinger

Este guia consolida o passo a passo operacional — incluindo **comandos exatos de build e inicialização**, **variáveis de ambiente**, **provisionamento do banco PostgreSQL** e **caminhos de telas nos painéis** — para colocar o sistema **BeneSaúde Card** em produção nos seguintes ambientes:

1. **Railway** *(com PostgreSQL nativo)*
2. **Render** *(com PostgreSQL nativo)*
3. **Hostinger hPanel — Aplicações Web Node.js** *(com PostgreSQL externo via Neon ou Supabase)*
4. **Hostinger VPS — Ubuntu + PM2 + Nginx + SSL** *(com PostgreSQL externo via Neon ou Supabase)*

---

## Sumário

- [1. Arquitetura de Produção e Requisitos Comuns](#1-arquitetura-de-produção-e-requisitos-comuns)
- [2. Variáveis de Ambiente (Obrigatórias e Opcionais)](#2-variáveis-de-ambiente-obrigatórias-e-opcionais)
- [3. Implantação no Railway (com PostgreSQL Nativo)](#3-implantação-no-railway-com-postgresql-nativo)
- [4. Implantação no Render (com PostgreSQL Nativo)](#4-implantação-no-render-com-postgresql-nativo)
- [5. Implantação na Hostinger (hPanel Node.js e VPS)](#5-implantação-na-hostinger-hpanel-nodejs-e-vps)
  - [5.1 Preparar Banco PostgreSQL Externo (Neon ou Supabase)](#51-preparar-banco-postgresql-externo-neon-ou-supabase)
  - [5.2 Modalidade A — Hostinger hPanel (Web Hosting / Cloud Node.js)](#52-modalidade-a--hostinger-hpanel-web-hosting--cloud-nodejs)
  - [5.3 Modalidade B — Hostinger VPS (Ubuntu + PM2 + Nginx + SSL)](#53-modalidade-b--hostinger-vps-ubuntu--pm2--nginx--ssl)
- [6. Quadro Comparativo Rápido](#6-quadro-comparativo-rápido)
- [7. Checklist de Validação Pós-Deploy](#7-checklist-de-validação-pós-deploy)
- [8. Solução de Problemas Comuns](#8-solução-de-problemas-comuns)

---

## 1. Arquitetura de Produção e Requisitos Comuns

O **BeneSaúde Card** é uma aplicação **full-stack unificada** (frontend React/Vite + backend Express/TypeScript + PostgreSQL):

- Em **build** (`npm run build`), o Vite compila o frontend React na pasta `dist/`.
- Em **produção** (`NODE_ENV=production`), o servidor Express (`server.ts`) sobe em `0.0.0.0` na porta fornecida pela variável `PORT` (padrão `3000`), servindo simultaneamente:
  - As rotas de API em `/api/*` (conectadas ao PostgreSQL via `pg` + Drizzle ORM).
  - Os arquivos estáticos compilados da pasta `dist/` e fallback SPA (`dist/index.html`).
- Na primeira conexão bem-sucedida com o PostgreSQL, o servidor executa automaticamente `ensureDatabaseTables()`, criando/atualizando todas as tabelas necessárias sem exigir execução manual de migrations SQL.

### Requisitos Técnicos

| Item | Requisito Recomendado |
| :--- | :--- |
| **Node.js** | **22.x LTS** (mínimo 20.x LTS) |
| **PostgreSQL** | **15, 16 ou 17** |
| **Comando de Build** | `npm install --include=dev && npm run build` |
| **Comando de Start** | `npx tsx server.ts` |
| **Rota de Healthcheck** | `/api/status` |
| **Porta padrão** | Variável `PORT` do provedor (fallback interno: `3000`) |

> **Atenção importante sobre `--include=dev` e `npx tsx server.ts`:**
> No `package.json` atual do projeto, o `vite` e o executor `tsx` estão listados em `devDependencies`. Quando um provedor cloud define `NODE_ENV=production` antes do build, um `npm install` simples ignora `devDependencies` e faz o build ou o start falhar (`vite: not found` ou `tsx: not found`).
> Por isso, utilize sempre **`npm install --include=dev && npm run build`** no Build Command e **`npx tsx server.ts`** no Start Command.

---

## 2. Variáveis de Ambiente (Obrigatórias e Opcionais)

Configure as variáveis abaixo no painel do seu provedor (ou no arquivo `.env` na VPS):

| Variável | Obrigatória? | Valor / Exemplo | Finalidade |
| :--- | :---: | :--- | :--- |
| `NODE_ENV` | **Sim** | `production` | Faz o `server.ts` servir o frontend compilado em `dist/` em vez do modo Vite dev. |
| `DATABASE_URL` | **Sim** | `postgresql://usuario:senha@host:5432/banco?sslmode=require` | String completa de conexão com o banco PostgreSQL. |
| `APP_SESSION_SECRET` | **Recomendada (Crítica)** | String aleatória longa (64 caracteres hex) | Assina os tokens de sessão dos operadores. **Sem ela**, cada reinício/deploy gera uma chave aleatória e desconecta todos os usuários logados. |
| `PGSSL` | Condicional | `true` | Força conexão SSL com o PostgreSQL (recomendado para Neon, Supabase e Render; opcional em rede interna). |
| `APP_URL` | Opcional | `https://seu-dominio.com.br` | URL pública principal da aplicação (adicionada automaticamente na lista de origens CORS). |
| `ALLOWED_ORIGINS` | Opcional | `https://seu-dominio.com.br,https://www.seu-dominio.com.br` | Lista separada por vírgula de origens extras autorizadas para CORS. |
| `PORT` | Automática na nuvem / Manual na VPS | `3000` | Porta HTTP onde o servidor escuta. **Railway e Render injetam automaticamente** — não fixe manualmente nesses dois provedores. |

### Como gerar uma `APP_SESSION_SECRET` segura

Execute em qualquer terminal local (Linux, macOS ou Git Bash no Windows):

```bash
openssl rand -hex 32
```

Ou via Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> **Alerta técnico sobre precedência de `PGHOST` vs. `DATABASE_URL`:**
> O código de conexão (`src/db/index.ts`) prioriza `PGHOST` caso exista uma variável `PGHOST` diferente de `localhost`. Portanto, **ao utilizar `DATABASE_URL`, não cadastre variáveis avulsas (`PGHOST`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGPORT`) apontando para outro banco** no mesmo serviço.

---

## 3. Implantação no Railway (com PostgreSQL Nativo)

O **Railway** permite hospedar o servidor Node.js e o banco PostgreSQL nativo dentro do mesmo projeto, com comunicação privada e deploy automático a cada push no GitHub.

### Passo 1 — Criar o Projeto a partir do GitHub

1. Acesse **[railway.com](https://railway.com)** e faça login com sua conta GitHub.
2. No painel inicial, clique em **`+ New Project`** (ou **`New`** no canto superior direito).
3. Selecione **`Deploy from GitHub repo`**.
4. Autorize o acesso ao repositório (se ainda não estiver conectado) e selecione o repositório do **BeneSaúde Card**.
5. Aguarde a criação do cartão do serviço da aplicação na tela de arquitetura (**Canvas**). *(O primeiro deploy pode falhar antes de configurarmos o banco e os comandos — isso é normal).*

### Passo 2 — Adicionar o Banco PostgreSQL Nativo

1. Ainda no **Canvas** do mesmo projeto, clique no botão **`+ Create`** (canto superior direito) ou clique com o botão direito em uma área vazia do Canvas.
2. Escolha **`Database`** → **`Add PostgreSQL`**.
3. Aguarde alguns segundos até o cartão **`Postgres`** ficar com status **`Online`** (indicador verde).

### Passo 3 — Configurar Variáveis de Ambiente no Serviço da Aplicação

1. Clique no cartão do **serviço da aplicação** (não no do Postgres).
2. Abra a aba **`Variables`**.
3. Clique em **`+ New Variable`** (ou **`RAW Editor`**) e adicione:

   ```env
   NODE_ENV=production
   DATABASE_URL=${{Postgres.DATABASE_URL}}
   APP_SESSION_SECRET=COLE_AQUI_SEU_SEGREDO_DE_64_CARACTERES
   ```

   > **Dica de referência no Railway:** Ao digitar `${{` no campo de valor, o Railway exibe o autocompletar. Selecione **`Postgres.DATABASE_URL`** (conexão interna rápida e gratuita entre os serviços do mesmo projeto).
   > **Não crie** a variável `PORT` manualmente: o Railway injeta a porta automaticamente e roteia o tráfego HTTPS para ela.
   > **Atenção sobre SSL interno no Railway:** Se o log indicar que o Postgres interno recusou SSL (`The server does not support SSL connections`), troque a referência de `DATABASE_URL` para **`${{Postgres.DATABASE_PUBLIC_URL}}`** e adicione `PGSSL=true`.

4. Clique em **`Deploy`** / **`Apply Changes`** quando solicitado na barra superior.

### Passo 4 — Configurar Comandos de Build, Start e Healthcheck

1. Ainda no cartão do serviço da aplicação, abra a aba **`Settings`**.
2. Em **Source** → verifique se a branch configurada é a principal (`main`).
3. Role até a seção **`Build`**:
   - **Builder:** `Nixpacks` *(ou Railpack padrão)*
   - **Custom Build Command:**
     ```bash
     npm install --include=dev && npm run build
     ```
4. Role até a seção **`Deploy`**:
   - **Custom Start Command:**
     ```bash
     npx tsx server.ts
     ```
   - **Healthcheck Path:**
     ```text
     /api/status
     ```
   - **Healthcheck Timeout:** `120` (segundos)
   - **Restart Policy:** `On Failure` (padrão)

### Passo 5 — Gerar Domínio Público e Domínio Personalizado

1. Ainda em **`Settings`**, localize a seção **`Networking`** → **`Public Networking`**.
2. Clique em **`Generate Domain`** para gerar a URL HTTPS padrão (ex.: `https://benesaude-production.up.railway.app`).
   - Se o Railway perguntar qual porta expor, informe **`3000`** (ou deixe detectar a `PORT` injetada automaticamente).
3. *(Opcional)* Para usar seu domínio próprio:
   - Clique em **`+ Custom Domain`**, digite ex. `app.seudominio.com.br`.
   - Crie o registro **`CNAME`** exibido pelo Railway no painel DNS do seu registrador de domínio.
   - Após propagação, adicione `APP_URL=https://app.seudominio.com.br` na aba **`Variables`**.

### Passo 6 — Acompanhar Deploy e Logs

1. Acesse a aba **`Deployments`** do serviço da aplicação.
2. Clique no deploy mais recente → **`View Logs`**.
3. Verifique se aparecem:
   - Build Vite concluído (`dist/index.html` gerado).
   - Mensagem `🚀 Servidor BeneSaúde ativo em http://localhost:<PORT>`.
4. Teste abrindo `https://SUA-URL.up.railway.app/api/status` e confirmando `"connected": true`.

---

## 4. Implantação no Render (com PostgreSQL Nativo)

O **Render** oferece PostgreSQL gerenciado na mesma região do Web Service com comunicação privada de baixa latência e SSL automático.

### Passo 1 — Criar o Banco PostgreSQL Nativo

1. Acesse **[dashboard.render.com](https://dashboard.render.com)** e faça login.
2. No canto superior direito, clique em **`+ New`** → **`PostgreSQL`**.
3. Preencha os campos:
   - **Name:** `benesaude-db`
   - **Database:** `benesaude`
   - **User:** `benesaude_user` *(ou padrão sugerido)*
   - **Region:** escolha a região mais próxima do Brasil disponível (ex.: **`Ohio (US East)`** ou **`Virginia (US East)`** — **anote essa região**, pois o Web Service precisa ficar na **mesma**).
   - **PostgreSQL Version:** `16` (ou mais recente disponível)
   - **Instance Type:**
     - `Free` apenas para testes *(atenção: no plano Free do Render o banco expira após 30 dias sem upgrade)*.
     - `Basic-256mb` ou superior recomendado para produção contínua.
4. Clique em **`Create Database`**.
5. Aguarde o status mudar para **`Available`**.
6. Na tela do banco criado, localize a seção **`Connections`** (ou aba **`Info`**) e copie a **`Internal Database URL`** (formato `postgresql://...@dpg-xxxxx-a/benesaude`).

### Passo 2 — Criar o Web Service (Aplicação Full-Stack)

1. Volte ao Dashboard do Render e clique em **`+ New`** → **`Web Service`**.
2. Em **Build and deploy from a Git repository**, conecte sua conta GitHub e clique em **`Connect`** no repositório do **BeneSaúde Card**.
3. Preencha os campos da tela de criação:
   - **Name:** `benesaude-app`
   - **Language / Runtime:** `Node`
   - **Branch:** `main`
   - **Region:** **a mesma região escolhida para o banco `benesaude-db`**
   - **Root Directory:** *(deixe em branco)*
   - **Build Command:**
     ```bash
     npm install --include=dev && npm run build
     ```
   - **Start Command:**
     ```bash
     npx tsx server.ts
     ```
   - **Instance Type:**
     - `Free` apenas para homologação *(o plano Free hiberna após 15 minutos sem acesso, causando demora de ~30–50s na primeira requisição)*.
     - `Starter` (ou superior) recomendado para produção 24/7.

### Passo 3 — Configurar Variáveis de Ambiente no Render

1. Ainda na tela de criação (ou depois em **`Web Service > Environment`**), role até **`Environment Variables`** e clique em **`+ Add Environment Variable`** para adicionar:

   | Key | Value |
   | :--- | :--- |
   | `NODE_ENV` | `production` |
   | `NODE_VERSION` | `22` |
   | `DATABASE_URL` | *(cole a **Internal Database URL** copiada no Passo 1)* |
   | `PGSSL` | `true` *(necessário se usar a External URL; na Internal URL também funciona com `rejectUnauthorized: false`)* |
   | `APP_SESSION_SECRET` | *(cole seu segredo gerado com `openssl rand -hex 32`)* |

   > **Nota:** Não defina `PORT` manualmente — o Render injeta automaticamente `PORT=10000` e o `server.ts` já lê `process.env.PORT`.

2. Role até a seção **`Advanced`** (ou depois em **`Settings > Build & Deploy`**):
   - **Health Check Path:** `/api/status`
   - **Auto-Deploy:** `Yes` (redeploy automático a cada push na branch `main`).
3. Clique em **`Deploy Web Service`**.

### Passo 4 — Domínio Personalizado e Logs

1. Acompanhe o build e a subida na aba **`Logs`** até visualizar `🚀 Servidor BeneSaúde ativo...`.
2. A URL HTTPS padrão aparecerá no topo da tela (ex.: `https://benesaude-app.onrender.com`).
3. *(Opcional)* Para domínio próprio:
   - Acesse **`Settings`** → **`Custom Domains`** → **`Add Custom Domain`**.
   - Configure o registro `CNAME` (para subdomínio) ou `A`/`ALIAS` (para domínio raiz) conforme instruído pelo Render e clique em **`Verify`**.
   - Atualize `APP_URL` em **`Environment`** com seu domínio final.

---

## 5. Implantação na Hostinger (hPanel Node.js e VPS)

Diferente de Railway e Render, os planos de hospedagem Web/Cloud da Hostinger oferecem MySQL nativo no hPanel (não PostgreSQL gerenciado). Por isso, para ambas as modalidades da Hostinger abaixo, utilizaremos um banco **PostgreSQL externo gerenciado (Neon ou Supabase)** — gratuito para iniciar, com backup, SSL e fácil escalabilidade.

---

### 5.1 Preparar Banco PostgreSQL Externo (Neon ou Supabase)

Escolha **uma** das duas opções abaixo antes de configurar a Hostinger:

#### Opção A — Neon (Recomendado pela simplicidade)

1. Acesse **[console.neon.tech](https://console.neon.tech)** e crie uma conta gratuita.
2. Clique em **`New Project`**:
   - **Project name:** `benesaude`
   - **Postgres version:** `16` (ou `17`)
   - **Region:** `AWS South America (São Paulo) — sa-east-1` *(menor latência para o Brasil)*
3. Clique em **`Create project`**.
4. Na tela inicial do projeto, clique no botão **`Connect`** (no topo).
5. Deixe **Pooled connection** ativado e copie a **Connection string** (formato):
   ```text
   postgresql://neondb_owner:SENHA@ep-xxxx-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require
   ```
6. Guarde essa string — ela será o valor de `DATABASE_URL`.

#### Opção B — Supabase

1. Acesse **[supabase.com/dashboard](https://supabase.com/dashboard)** e clique em **`New Project`**.
2. Defina nome (`benesaude`), uma **Database Password** forte *(anote-a)* e região **`South America (São Paulo)`**.
3. Após o provisionamento, clique no botão **`Connect`** no topo do painel.
4. Na aba **`Connection String`**:
   - **Type:** `URI`
   - **Method:** selecione **`Session pooler`** *(porta `5432`, compatível com **IPv4** — evite "Direct connection", pois muitos servidores Hostinger não têm saída IPv6)*.
5. Copie a URI exibida, substitua `[YOUR-PASSWORD]` pela senha definida no passo 2 e garanta `?sslmode=require` ao final:
   ```text
   postgresql://postgres.SEU_REF:SUA_SENHA@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=require
   ```

---

### 5.2 Modalidade A — Hostinger hPanel (Web Hosting / Cloud Node.js)

> **Pré-requisito de plano:** O recurso **Aplicações Web Node.js** no hPanel está disponível nos planos compatíveis da Hostinger (Business Web Hosting, Cloud Startup/Professional/Enterprise). Caso seu plano seja Single/Premium sem suporte a Node.js contínuo, utilize a **Modalidade B (Hostinger VPS)**.

#### Passo 1 — Criar a Aplicação Node.js no hPanel

1. Acesse **[hpanel.hostinger.com](https://hpanel.hostinger.com)** e faça login.
2. No menu lateral esquerdo, clique em **`Sites`** → **`Lista de sites`**.
3. Clique em **`+ Adicionar site`** → selecione **`Aplicações Web Node.js`** *(em algumas contas aparece dentro de **`Sites > Criar ou migrar um site > Aplicações Web Node.js`**)*.
4. Escolha a fonte do código:
   - **Recomendado:** **`Importar repositório Git`** → conecte sua conta **GitHub**, selecione o repositório do **BeneSaúde Card** e a branch **`main`**.
   - *(Alternativa)* **Upload de arquivo `.zip`**: compacte o projeto **sem** as pastas `node_modules/` e `dist/` e envie pelo assistente.
5. Escolha o domínio ou subdomínio (ex.: `app.seudominio.com.br` ou domínio temporário da Hostinger).

#### Passo 2 — Configurar Build, Start e Versão do Node.js

Na tela **`Configurações de build e saída`** (ou posteriormente em **`Sites > Gerenciar > Implantações > Configurações`**):

1. **Framework / Preset:** `Express` ou `Outro (Custom)`
2. **Versão do Node.js:** `22.x` *(ou `20.x`)*
3. **Diretório raiz (Root directory):** `./` *(raiz do repositório)*
4. **Comando de build (Build command):**
   ```bash
   npm install --include=dev && npm run build
   ```
5. **Comando de inicialização / Arquivo de entrada (Start command):**
   ```bash
   npx tsx server.ts
   ```
   > **Nota sobre campo "Arquivo de entrada" (Entry file):** Se a interface do hPanel exigir um caminho de arquivo JS em vez de um comando livre (`npx tsx server.ts`), verifique se há o campo **"Comando de inicialização personalizado"** (Custom Start Command) na mesma tela e preencha `npx tsx server.ts`. Se o hPanel só aceitar `node <arquivo>`, utilize Node.js **22.18+ / 24** ou prefira a **Modalidade B (VPS)** para controle total.

#### Passo 3 — Cadastrar Variáveis de Ambiente no hPanel

1. Ainda no assistente de criação (seção **`Variáveis de ambiente`**) ou depois em:
   **`hPanel > Sites > Gerenciar [seu domínio] > Configurações > Variáveis de ambiente`**
2. Adicione as seguintes chaves:

   ```env
   NODE_ENV=production
   DATABASE_URL=postgresql://...string_do_neon_ou_supabase...?sslmode=require
   PGSSL=true
   APP_SESSION_SECRET=COLE_AQUI_SEU_SEGREDO_DE_64_CARACTERES
   APP_URL=https://app.seudominio.com.br
   ```

   > Não fixe `PORT` se o hPanel já gerenciar a porta dinamicamente; caso a interface solicite porta explícita, informe `3000`.

3. Clique em **`Salvar`** e depois em **`Implantar`** (ou **`Reimplantar`**).

#### Passo 4 — SSL (HTTPS), Reinício e Logs no hPanel

1. **SSL automático:** Acesse **`Sites > Gerenciar > Segurança > SSL`** e confirme que o certificado HTTPS está **Ativo** e com redirecionamento forçado de HTTP para HTTPS.
2. **Logs de execução:** Acesse **`Sites > Gerenciar > Implantações`** → clique no deploy mais recente para ver os **Logs de Build** e **Logs de Runtime**.
3. **Validação:** Abra `https://app.seudominio.com.br/api/status` e confirme `"connected": true`.

---

### 5.3 Modalidade B — Hostinger VPS (Ubuntu + PM2 + Nginx + SSL)

A **Hostinger VPS** (KVM 1, KVM 2 ou superior com **Ubuntu 22.04 / 24.04 LTS**) oferece controle total do ambiente, execução contínua 24/7 sem hibernação e excelente desempenho.

#### Passo 1 — Preparar Acesso, Firewall e DNS no hPanel da VPS

1. Acesse **[hpanel.hostinger.com](https://hpanel.hostinger.com)** → menu lateral **`VPS`** → clique em **`Gerenciar`** na sua instância.
2. **Obter dados de acesso SSH:**
   - Acesse **`Visão Geral`** (ou **`Acesso SSH`**) e anote o **IP público da VPS** (ex.: `123.45.67.89`) e o usuário (`root`).
   - Você pode usar seu terminal local (`ssh root@123.45.67.89`) ou o botão **`Terminal do navegador`** no canto superior direito do hPanel.
3. **Liberar portas no Firewall da Hostinger:**
   - No menu lateral da VPS, acesse **`Segurança > Firewall`**.
   - Garanta regras de entrada (**Accept**) para:
     - **SSH:** TCP porta `22`
     - **HTTP:** TCP porta `80`
     - **HTTPS:** TCP porta `443`
   *(Não é necessário abrir a porta `3000` para a internet — o Nginx fará o proxy reverso internamente).*
4. **Apontar o domínio para o IP da VPS:**
   - No menu principal do hPanel, acesse **`Domínios > Gerenciar [seu domínio] > DNS / Nameservers`**.
   - Adicione um registro do tipo **`A`**:
     - **Nome:** `@` (para domínio raiz) ou `app` (para `app.seudominio.com.br`)
     - **Aponta para:** IP público da sua VPS
     - **TTL:** `300` (ou padrão)

#### Passo 2 — Instalar Node.js 22 LTS, PM2, Git e Nginx na VPS

Conecte-se à VPS via SSH e execute:

```bash
# 1. Atualizar pacotes do sistema
sudo apt update && sudo apt upgrade -y

# 2. Instalar utilitários básicos e Nginx
sudo apt install -y curl git nginx certbot python3-certbot-nginx

# 3. Instalar Node.js 22 LTS (NodeSource)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

# 4. Verificar versões instaladas
node -v
npm -v

# 5. Instalar PM2 globalmente (gerenciador de processos em segundo plano)
sudo npm install -g pm2
```

#### Passo 3 — Clonar o Repositório, Configurar `.env` e Fazer Build

```bash
# 1. Criar pasta da aplicação
sudo mkdir -p /var/www/benesaude
sudo chown -R $USER:$USER /var/www/benesaude

# 2. Clonar o repositório GitHub (substitua pela URL do seu repositório)
git clone https://github.com/SEU_USUARIO/SEU_REPOSITORIO.git /var/www/benesaude
cd /var/www/benesaude

# 3. Gerar segredo de sessão seguro (copie o resultado)
openssl rand -hex 32
```

Crie o arquivo `.env` de produção:

```bash
nano /var/www/benesaude/.env
```

Cole o conteúdo abaixo substituindo pelos seus valores reais:

```env
NODE_ENV=production
PORT=3000
DATABASE_URL="postgresql://usuario:senha@host-neon-ou-supabase:5432/banco?sslmode=require"
PGSSL="true"
APP_SESSION_SECRET="COLE_AQUI_O_SEGREDO_GERADO_COM_OPENSSL"
APP_URL="https://app.seudominio.com.br"
ALLOWED_ORIGINS="https://app.seudominio.com.br"
```

Salve no `nano` (`Ctrl + O`, `Enter`, `Ctrl + X`) e restrinja as permissões do arquivo `.env`:

```bash
chmod 600 /var/www/benesaude/.env
```

Agora instale as dependências e compile o frontend:

```bash
cd /var/www/benesaude
npm install --include=dev
npm run build
```

> **Confirmação:** Verifique se a pasta `/var/www/benesaude/dist` foi criada contendo `index.html` e `assets/`.

#### Passo 4 — Subir o Servidor com PM2 (Execução 24/7 e Auto-Start no Boot)

```bash
cd /var/www/benesaude

# Iniciar a aplicação com PM2 executando o tsx em modo produção
NODE_ENV=production pm2 start npx --name "benesaude" -- tsx server.ts

# Verificar se subiu corretamente e testar localmente
pm2 status
pm2 logs benesaude --lines 30
curl http://127.0.0.1:3000/api/status
```

Configure o PM2 para reiniciar o sistema automaticamente se a VPS reiniciar:

```bash
pm2 save
pm2 startup
```

*(Se o `pm2 startup` exibir um comando iniciando com `sudo env PATH=...`, copie e execute exatamente esse comando no terminal).*

#### Passo 5 — Configurar Proxy Reverso no Nginx

Crie o bloco de servidor do Nginx:

```bash
sudo nano /etc/nginx/sites-available/benesaude
```

Cole a configuração abaixo (substituindo `app.seudominio.com.br` pelo seu domínio real):

```nginx
server {
    listen 80;
    server_name app.seudominio.com.br;

    client_max_body_size 15M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 120s;
    }
}
```

Ative o site e valide o Nginx:

```bash
sudo ln -sf /etc/nginx/sites-available/benesaude /etc/nginx/sites-enabled/benesaude
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

#### Passo 6 — Ativar HTTPS Gratuito com Certbot (Let's Encrypt)

Certifique-se de que o DNS já está apontando para o IP da VPS e execute:

```bash
sudo certbot --nginx -d app.seudominio.com.br
```

Siga as instruções (informe seu e-mail e aceite o redirecionamento de HTTP para HTTPS). O Certbot configura a renovação automática do certificado.

#### Passo 7 — Como Atualizar o Sistema na VPS (Redeploy)

Sempre que publicar novas alterações no GitHub, conecte-se na VPS e execute:

```bash
cd /var/www/benesaude
git pull origin main
npm install --include=dev
npm run build
pm2 restart benesaude --update-env
pm2 logs benesaude --lines 20
```

---

## 6. Quadro Comparativo Rápido

| Critério | Railway | Render | Hostinger hPanel | Hostinger VPS |
| :--- | :--- | :--- | :--- | :--- |
| **Tipo de Hospedagem** | PaaS (Container gerenciado) | PaaS (Container gerenciado) | Node.js gerenciado no hPanel | Servidor Linux Ubuntu dedicado |
| **Banco PostgreSQL** | Nativo no mesmo projeto | Nativo na mesma região | Externo (Neon / Supabase) | Externo (Neon / Supabase) |
| **Build Command** | `npm install --include=dev && npm run build` | `npm install --include=dev && npm run build` | `npm install --include=dev && npm run build` | `npm install --include=dev && npm run build` |
| **Start Command** | `npx tsx server.ts` | `npx tsx server.ts` | `npx tsx server.ts` | `pm2 start npx --name benesaude -- tsx server.ts` |
| **Variável `PORT`** | Automática (não fixar) | Automática (não fixar) | Automática / `3000` | `PORT=3000` no `.env` |
| **Healthcheck** | `/api/status` | `/api/status` | Automático | `curl http://127.0.0.1:3000/api/status` |
| **Deploy Contínuo (Git)** | Automático a cada push | Automático a cada push | Automático / botão no hPanel | Manual via `git pull` + `pm2 restart` |
| **HTTPS / SSL** | Automático | Automático | Automático no hPanel | Automático via Certbot (`--nginx`) |

---

## 7. Checklist de Validação Pós-Deploy

Após concluir a implantação em qualquer um dos provedores, execute estas verificações na ordem abaixo:

1. **Teste da API e do Banco:**
   - Acesse `https://SEU_DOMINIO/api/status` no navegador.
   - O retorno deve ser HTTP `200` com JSON contendo `"connected": true`.
2. **Carregamento do Frontend e Assets:**
   - Acesse `https://SEU_DOMINIO/` e confirme que a tela de login carrega sem erros no Console (`F12 > Console`).
3. **Verificação Interna no Painel Administrativo:**
   - Faça login com um perfil administrador/DEV.
   - Navegue no menu lateral até **`Sistema`** → aba **`Banco de Dados`** (perfil DEV) e confirme o indicador de conexão ativa com o PostgreSQL.
4. **Persistência Real:**
   - Cadastre ou edite um registro de teste (ex.: plano, parceiro ou cliente) e recarregue a página (`F5`) confirmando que o dado permanece salvo no PostgreSQL.
5. **Segurança em Produção:**
   - Altere imediatamente as senhas padrão dos usuários iniciais em **`Cadastros > Usuários & Acessos`**.
   - Confirme que `APP_SESSION_SECRET` está definido no painel de variáveis (faça um restart/redeploy rápido e verifique que sessões válidas continuam autenticadas).
   - Se estiver usando **Supabase**, aplique o script de proteção RLS disponível na própria tela **`Sistema > Banco de Dados`** no SQL Editor do Supabase.

---

## 8. Solução de Problemas Comuns

### 1. Erro `vite: not found` ou `tsx: not found` no Build/Start
- **Causa:** O provedor definiu `NODE_ENV=production` antes do `npm install`, omitindo `devDependencies`.
- **Solução:** Confirme que o Build Command está exatamente como `npm install --include=dev && npm run build`.

### 2. `/api/status` retorna `"connected": false` ou timeout de conexão
- **Causa comum 1 (Supabase IPv6):** Foi usada a *Direct Connection* em vez do **Session Pooler** (IPv4).
  - **Solução:** No painel do Supabase (**Connect > Connection String**), troque para **Session pooler** (porta `5432`) e atualize `DATABASE_URL`.
- **Causa comum 2 (Conflito de `PGHOST`):** Existem variáveis `PGHOST`/`PGUSER` antigas configuradas junto com `DATABASE_URL`.
  - **Solução:** Remova as variáveis `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` e mantenha apenas `DATABASE_URL` (e `PGSSL=true` quando necessário).
- **Causa comum 3 (SSL recusado no Postgres interno do Railway):**
  - **Solução:** Utilize `${{Postgres.DATABASE_PUBLIC_URL}}` com `PGSSL=true`.

### 3. Usuários são deslogados a cada deploy ou reinício do servidor
- **Causa:** A variável `APP_SESSION_SECRET` não foi configurada, fazendo o backend gerar um segredo aleatório em memória a cada inicialização.
- **Solução:** Defina uma `APP_SESSION_SECRET` fixa (gerada com `openssl rand -hex 32`) nas variáveis de ambiente do provedor e reinicie o serviço.

### 4. Tela branca ou erro 404 ao recarregar páginas internas
- **Causa:** `NODE_ENV=production` não foi configurado ou `npm run build` não gerou a pasta `dist/`.
- **Solução:** Confirme `NODE_ENV=production` nas variáveis de ambiente e verifique nos logs de build se o Vite gerou `dist/index.html`.

### 5. Na VPS, o Nginx retorna `502 Bad Gateway`
- **Causa:** O processo Node.js no PM2 parou ou está ouvindo em outra porta diferente de `3000`.
- **Solução:** Rode `pm2 status` e `pm2 logs benesaude --lines 50` na VPS, confirme `PORT=3000` no `.env` e reinicie com `pm2 restart benesaude --update-env`.

### 6. Alterações salvas na tela `Sistema > Banco de Dados` somem após redeploy
- **Causa:** Em plataformas cloud com sistema de arquivos efêmero (Railway, Render e alguns containers gerenciados), alterações gravadas em `.env` local são descartadas no próximo deploy.
- **Solução:** Mantenha sempre `DATABASE_URL` configurada diretamente na aba de **Variáveis de Ambiente** do painel do provedor.
