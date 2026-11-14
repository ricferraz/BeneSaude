# Plano de Ação — Configuração PWA com Service Worker Seguro e Limpeza no Logout

**Data de Consolidação:** 14/11/2026  
**Escopo:** Configuração completa de Progressive Web App (PWA) no Vite (`vite-plugin-pwa`), arquivo `manifest.json`, pacote de ícones compatíveis, cache restrito a ativos estáticos (`JS/CSS/imagens/fontes`), estratégia estrita `NetworkOnly` para chamadas `/api/*`, limpeza integral de caches do Service Worker e sessão local no logout, botão discreto de instalação no cabeçalho e indicador de modo offline.

---

## 1. Arquitetura & Boas Práticas Implementadas

1. **Web App Manifest (`manifest.json`) & Metadados**:
   - Configurado via `VitePWA` (`manifestFilename: 'manifest.json'`) com `id: '/'`, `name`, `short_name: 'BeneSaúde'` (≤ 12 caracteres), `display: 'standalone'`, `start_url: '/'`, `scope: '/'`, `theme_color: '#0284c7'` e `background_color: '#f8fafc'`.
   - Ícones gerados em `public/`: `icon.svg`, `pwa-192x192.png`, `pwa-512x512.png` (`purpose: 'any'`), `pwa-maskable-512x512.png` (`purpose: 'maskable'` com zona segura) e `apple-touch-icon.png` (`180x180` para iOS Safari).
   - Metadados HTML móveis e iOS adicionados em `index.html`.

2. **Service Worker & Estratégias Workbox**:
   - `registerType: 'autoUpdate'`, `cleanupOutdatedCaches: true`, `clientsClaim: true`, `skipWaiting: true` e `devOptions.enabled: true`.
   - **Cache apenas de ativos estáticos**: `globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}']`, além de `CacheFirst` para imagens estáticas fora de `/api/` e fontes Google.
   - **Política `NetworkOnly` para APIs sensíveis**: Qualquer requisição cujo caminho inicie em `/api/` utiliza `handler: 'NetworkOnly'` e `navigateFallbackDenylist: [/^\/api\//]` (`navigateFallback: null`), impedindo cacheamento de dados clínicos, CPFs, faturas, chaves Pix e tokens.

3. **Limpeza no Logout & UI de PWA**:
   - `clearServiceWorkerCaches()` percorre e remove todos os caches em `window.caches.keys()` e limpa `sessionStorage` no logout (`handleLogout` em `App.tsx`), além de limpar o cache de dados local quando conectado ao PostgreSQL.
   - `PWAInstallButton` montado discretamente na barra superior (`TopBar`), com suporte nativo `beforeinstallprompt` (Chromium/Android/Desktop), instruções para iOS Safari e ocultação automática em modo `standalone`.
   - `OfflineIndicator` exibido discretamente no canto inferior quando `!navigator.onLine`.

---

## 2. Arquivos Impactados

- `vite.config.ts` e `tsconfig.json`
- `index.html` e `src/main.tsx`
- `public/icon.svg`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png`, `public/apple-touch-icon.png`
- `src/utils/pwa.ts`
- `src/components/PWAInstallButton.tsx` e `src/components/OfflineIndicator.tsx`
- `src/components/TopBar.tsx` e `src/App.tsx`

---

## 3. Verificação

- Build de produção (`compile_applet`) confirmando geração de `dist/manifest.json` e `dist/sw.js` e checagem de tipos (`lint_applet` / `tsc --noEmit`).
- Inspeção do Service Worker compilado confirmando `NetworkOnly` para `/api/`.
- Reinício do servidor (`restart_dev_server`).
