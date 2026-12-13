# Persistência PostgreSQL com Drizzle ORM - BeneSaúde Card

Este projeto foi configurado com arquitetura full-stack para persistência em **banco de dados PostgreSQL em servidor próprio**, utilizando **Drizzle ORM** no backend Express e sincronização transparente no frontend React.

---

## 1. Configuração de Conexão (.env)

No arquivo `.env` da raiz do projeto, adicione a string de conexão da sua instância PostgreSQL:

```bash
DATABASE_URL=postgresql://usuario:senha@seu-host:5432/nome_banco
```

Ou usando variáveis individuais:
```bash
PGHOST=192.168.1.100
PGPORT=5432
PGUSER=postgres
PGPASSWORD=sua_senha_secreta
PGDATABASE=benesaude
PGSSL=false
```

---

## 2. Inicialização Automática de Tabelas (DDL)

Ao iniciar o servidor (`npm run dev` ou `npm start`), o backend:
1. Conecta-se à instância PostgreSQL configurada.
2. Executa a criação segura de todas as tabelas e índices (`CREATE TABLE IF NOT EXISTS`):
   - `company_settings` (Configurações, dados corporativos e chave Pix oficial)
   - `plans` (Planos de saúde e política de dependentes)
   - `partners` (Rede credenciada e clínicas)
   - `clients` (Titulares, código do cliente estável e cartão)
   - `dependents` (Dependentes e regras de isenção)
   - `invoices` (Faturas, identificador do boleto e payload Pix)
3. Alimenta o banco com os dados iniciais padrão do sistema caso as tabelas estejam vazias.

---

## 3. Operação Estritamente Online (PostgreSQL Obrigatório)

O sistema opera **exclusivamente online** conectado ao PostgreSQL, sem cache local de dados de negócio no navegador e sem modo híbrido em memória:
- **Fail-Closed (`HTTP 503`):** Se `DATABASE_URL` não estiver configurada ou se o servidor PostgreSQL ficar inacessível, todas as rotas de negócio e autenticação retornam `HTTP 503 (DB_UNAVAILABLE)`.
- **Tela de Bloqueio:** O frontend bloqueia a operação imediatamente exibindo a tela de indisponibilidade com o botão **"Tentar Novamente"**.
- **Confirmação no Servidor:** Todas as gravações (clientes, faturas, guias, baixas, planos, parceiros, usuários e configurações) aguardam confirmação real do PostgreSQL antes de atualizar a interface.
- **Seed apenas em Desenvolvimento:** A carga automática de dados de teste ocorre somente quando conectado a um PostgreSQL real com `NODE_ENV !== 'production'`.

---

## 4. Deploy em Produção (Cloudflare Pages/Workers vs. Servidor Node.js)

Plataformas de hospedagem estática como **Cloudflare Workers & Pages** publicam apenas o bundle compilado do frontend (`dist/` gerado pelo `vite build`) e **não executam** o servidor Express (`server.ts`) nem conexões TCP com o PostgreSQL.

Para operar com o banco conectado em produção:
1. **Deploy Full-Stack:** Implante o projeto em uma plataforma Node.js contínua (Render, Railway, Fly.io, Cloud Run ou VPS) executando `npx tsx server.ts` (ou `npm start` em Node 22.18+/24+) com `DATABASE_URL` configurada.
2. **Deploy Separado (Cloudflare Pages + Backend Node.js):** Defina `VITE_API_BASE_URL` no build do Cloudflare Pages apontando para a URL pública do backend Express e configure `ALLOWED_ORIGINS` no backend.

Consulte o guia completo em [`docs/GUIA_DEPLOY_CLOUDFLARE_E_BACKEND.md`](docs/GUIA_DEPLOY_CLOUDFLARE_E_BACKEND.md).

