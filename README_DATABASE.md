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
   - `benefit_usages` (Histórico de atendimentos na rede)
3. Alimenta o banco com os dados iniciais padrão do sistema caso as tabelas estejam vazias.

---

## 3. Modo Resiliente / Fallback

Se nenhuma variável `DATABASE_URL` for informada no `.env` ou se o servidor PostgreSQL estiver inacessível, o sistema:
- **Não quebra**: O servidor Express inicializa normalmente.
- **Modo Local**: Opera com fallback transparente no armazenamento local (`localStorage`).
- **Sinalização Visual**: Exibe o badge `🟡 Modo Local` no topo e orientações detalhadas na aba **Sistema > Configurações**.

---

## 4. Deploy em Produção (Cloudflare Pages/Workers vs. Servidor Node.js)

Plataformas de hospedagem estática como **Cloudflare Workers & Pages** publicam apenas o bundle compilado do frontend (`dist/` gerado pelo `vite build`) e **não executam** o servidor Express (`server.ts`) nem conexões TCP com o PostgreSQL.

Para operar com o banco conectado em produção:
1. **Deploy Full-Stack:** Implante o projeto em uma plataforma Node.js contínua (Render, Railway, Fly.io, Cloud Run ou VPS) executando `npx tsx server.ts` (ou `npm start` em Node 22.18+/24+) com `DATABASE_URL` configurada.
2. **Deploy Separado (Cloudflare Pages + Backend Node.js):** Defina `VITE_API_BASE_URL` no build do Cloudflare Pages apontando para a URL pública do backend Express e configure `ALLOWED_ORIGINS` no backend.

Consulte o guia completo em [`docs/GUIA_DEPLOY_CLOUDFLARE_E_BACKEND.md`](docs/GUIA_DEPLOY_CLOUDFLARE_E_BACKEND.md).

