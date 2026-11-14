# Plano de Ação — Ajuste Visual do Menu Relatórios e Otimização do Menu Carteirinhas

**Data de Consolidação:** 14/11/2026  
**Escopo:** Reorganização das abas de seleção do menu **Relatórios** em dois blocos sem barra de rolagem horizontal e renderização sob demanda das carteirinhas digitais apenas após pesquisa com no mínimo 3 caracteres.

---

## 1. Ajustes Aprovados

1. **Menu Relatórios em Dois Blocos (`ReportsView`)**:
   - Remoção do container único com `overflow-x-auto` que gerava barra de rolagem horizontal.
   - Distribuição das opções em dois blocos temáticos alinhados:
     - **Operacional & Financeiro**: `Clientes & Vidas`, `Guias Médicas`, `Recebimentos & Faturamento`, `Inadimplência & Cobrança`.
     - **Gestão, Rede & Auditoria**: `Dependentes` (rótulo simplificado em substituição a *Dependentes & Limite 21 Anos*), `Desempenho Parceiros`, `Desempenho Planos` e `Log de Auditoria` (exibido mediante permissão granular `auditLogsView`).

2. **Menu Carteirinhas Sob Demanda (`CardsGalleryView`)**:
   - Na abertura da tela, nenhum componente visual de carteirinha ou QR Code SVG (`DigitalCardItem`) é montado inicialmente no DOM.
   - Exibição inicial de faixa com 4 contadores tabulares (`Total de Carteirinhas`, `Titulares`, `Dependentes`, `Suspensos / Bloqueadas`), barra de busca em destaque, filtro refinador (`Todos | Titulares | Dependentes | Suspensos`) e painel inicial orientativo.
   - Geração e renderização visual do grid de carteirinhas liberada exclusivamente quando o termo pesquisado possuir **pelo menos 3 caracteres (`length >= 3`, isto é, `> 2`)** por nome do beneficiário/titular, número do cartão ou CPF (incluindo correspondência por dígitos sem pontuação).
   - Tratamento completo para estado intermediário (1–2 caracteres digitados), estado vazio com botão **Limpar Pesquisa** e estado populado.

---

## 2. Arquivos Impactados

- `src/components/ReportsView.tsx` (barra de seleção de modelos dividida em 2 blocos + rótulo `Dependentes`)
- `src/components/CardsGalleryView.tsx` (contadores tabulares + estado inicial orientativo + gatilho `>= 3` caracteres para montagem das carteirinhas)

---

## 3. Verificação

- Compilação Vite (`compile_applet`) e checagem TypeScript (`lint_applet` / `tsc --noEmit`).
- Reinício do servidor de desenvolvimento (`restart_dev_server`).
