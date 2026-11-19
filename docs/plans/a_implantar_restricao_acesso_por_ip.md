# A Implantar — Restrição de Acesso por IP (Módulo Benefícios vs. Sistema Principal)

> **Status:** Planejado para implementação futura (sem alterações de código aplicadas ainda).

---

## 1. Objetivo
Permitir que o futuro **Módulo Benefícios** seja acessado via **login e senha a partir de qualquer endereço IP**, enquanto o **restante do sistema** (painel administrativo, clientes, cobranças, guias, relatórios, sistema e demais rotas internas) permaneça acessível **exclusivamente a partir de IPs previamente liberados**.

---

## 2. Arquitetura Proposta

### 2.1. Regra Estrita no Backend (`server.ts`)
Para garantir segurança real (não apenas ocultação visual no frontend), a validação ocorrerá no servidor Express dividindo os endpoints em dois grupos:

1. **Grupo Aberto a Qualquer IP (Módulo Benefícios):**
   - Rotas exclusivas do módulo (ex.: `/api/benefits/*` e rota de autenticação/sessão específica ou com escopo dedicado ao módulo).
   - Acesso permitido de qualquer origem de IP, mediante autenticação válida por **login e senha** e token HMAC-SHA256 com escopo restrito.

2. **Grupo Restrito por Allowlist de IP (Sistema Principal):**
   - Todas as demais rotas internas/administrativas (`/api/bootstrap`, `/api/clients`, `/api/invoices`, `/api/guides`, `/api/users`, `/api/partners`, `/api/plans`, `/api/reports`, `/api/audit-logs`, `/api/cash-closings`, `/api/settings`, `/api/auth/login` para acesso administrativo, etc.).
   - Protegidas por um middleware de verificação de IP **antes** de liberar dados ou aceitar ações.
   - Requisições originadas de IPs não autorizados recebem **HTTP `403`** com mensagem clara informando que o acesso ao módulo principal é restrito a IPs autorizados.

### 2.2. Isolamento de Sessão / Token
- Um usuário autenticado no **Módulo Benefícios** fora de um IP liberado não poderá utilizar o mesmo token para consultar endpoints do sistema principal (o middleware de IP bloqueia a rota administrativa independentemente da validade do token).
- O payload da sessão e o retorno do login devem distinguir claramente o escopo de acesso (ex.: `benefitsScopeOnly` quando fora de IP autorizado ou perfil exclusivo do módulo).

---

## 3. Gerenciamento dos IPs Liberados

Duas camadas complementares recomendadas:

1. **Variável de Ambiente (Contingência / Bootstrap):**
   - `ADMIN_ALLOWED_IPS` (ex.: `200.150.10.20,187.45.12.0/24`) com suporte a IPs exatos (IPv4/IPv6) e faixas CIDR.
   - Serve também como fallback de emergência para evitar bloqueio total caso o banco esteja offline ou em configuração inicial.
2. **Tabela no PostgreSQL (`ip_allowlist`) + Gestão pelo DEV:**
   - Permite ao usuário **DEV** cadastrar, nomear (ex.: *"Matriz"*, *"Clínica Centro"*), ativar/inativar e auditar IPs liberados diretamente pela interface em **Sistema**, com registro automático em `audit_logs` e proteção RLS alinhada ao restante do banco.

---

## 4. Cuidados Técnicos em Produção

1. **Extração Confiável do IP Real (`trust proxy`):**
   - Em ambientes atrás de proxy reverso ou CDN (Render, Railway, Cloud Run, Nginx, Cloudflare), o IP TCP direto corresponde ao proxy.
   - Configurar `app.set('trust proxy', ...)` de acordo com o ambiente e extrair o IP real respeitando apenas proxies confiáveis (`req.ip` / `cf-connecting-ip` / `x-forwarded-for`), evitando spoofing de cabeçalhos HTTP.
2. **Separação na Interface React:**
   - Disponibilizar rota dedicada (ex.: `/beneficios`) ou subdomínio próprio (ex.: `beneficios.seudominio.com`) para o **Módulo Benefícios**.
   - Se o navegador acessar a área principal a partir de um IP não liberado, exibir tela informativa de bloqueio por IP (com eventual botão/atalho apenas para ir ao login do Módulo Benefícios).
3. **Endereços IP Dinâmicos:**
   - Caso a empresa/clínica não possua IP fixo na operadora, considerar:
     - Contratação de IP fixo; ou
     - Uso de VPN corporativa com IP de saída fixo (ex.: **Cloudflare Zero Trust / WARP**, **Tailscale** ou **WireGuard**).
4. **Camada Opcional de Borda (Cloudflare WAF):**
   - Caso o domínio esteja atrás do proxy do Cloudflare, é possível adicionar regras no **Cloudflare WAF** bloqueando acesso ao painel principal e `/api/*` (exceto `/beneficios` e `/api/benefits/*`) diretamente na borda antes mesmo de atingir o servidor Node.js.

---

## 5. Pontos a Definir Antes de Implementar
Quando formos retomar este plano, alinhar:
1. Quais telas, dados e ações fazem parte do **Módulo Benefícios** (e quem são os usuários dele: clientes/titulares, parceiros/clínicas ou operadores).
2. Se o login do Módulo Benefícios usa a tabela `users`, `clients` ou tabela própria de credenciais.
3. Onde a lista de IPs liberados será gerenciada inicialmente (`.env` somente ou tela no painel DEV + banco PostgreSQL).
4. Qual plataforma de hospedagem e proxy reverso estará na frente do servidor (`server.ts`) para calibrar corretamente o `trust proxy`.
