# Portal do Cliente no celular — grupo "Minha compra" na barra e o que faltava da versão do computador

## Pedido original

Sessão de 02/12/2026.

1. *"portais > portal do cliente: houveram varias modificações no portal do cliente que não forma implementadas na versão mobile. Verifique"*
2. (com print do menu lateral do link: Dados da Unidade · Documentos · Minha compra › · Condomínio ›)
   *"voce nao viu que agrupamos as informacoes sebre vendas de unidades em um novo grupo chamado minha compra?"*
3. Proposta respondida: grupo "Minha compra" como UM item da barra do celular, com Contratos, Financeiro e
   Manutenção como sub-abas no topo da tela (como as seções do Condomínio); vale para "Minha locação"; e, no
   mesmo trabalho, os itens 1, 2, 5 e 7 do levantamento. Resposta do usuário:
   *"sim. Mas faça localmente e abre um localhost para teste"*

## Diagnóstico (02/12/2026)

- Plano anterior (`2026-11-29-portal-cliente-grupo-minha-compra.md`) decidiu: no celular o grupo só na folha
  "Mais" e no título; **a barra não muda**. Com 5 abas ou menos não existe "Mais", então o grupo some: o José
  Roberto Gomes (Venda e Condomínio; abas condominio, financeiro, documentos, unidade, contratos) via
  `Financeiro · Condomínio · Documentos · Contratos · Unidade` — o Financeiro da compra solto ao lado do
  Condomínio, que tem outro Financeiro dentro. A decisão "barra não muda" foi revista pelo usuário (pedido 3).
- Telas com duas cópias (`md:hidden` × `hidden md:block`) receberam recursos só na cópia do computador.

## Itens

### 1. Grupo na barra do celular
- **O que muda:** `utils/clientPortalTabs.ts › abasDoCelularCliente(habilitadas, grupo)` troca as abas do
  grupo por UM item (`GRUPO_NEGOCIO`) no lugar do primeiro membro na `ORDEM_DO_CELULAR_CLIENTE`; a régua
  `dividirNaBarra` continua a única. `ClientArea` desenha o item com o ícone do menu lateral (chave) e o rótulo
  do grupo; tocar abre a última aba do grupo vista (ou a primeira); fica ativo com qualquer aba do grupo.
  Na folha "Mais" o grupo vira um item só (sai o bloco com título).
- **Pronto quando:** teste novo em `__tests__/barraDoCelular.test.ts` com o caso do José
  (`grupo` + condomínio + documentos + unidade, sem "Mais") e o preset de Vendas com 12 abas; print a 390 px
  do link do José com a barra `Minha compra · Condomínio · Documentos · Unidade`.

### 2. Sub-abas do grupo no topo da tela (celular)
- **O que muda:** com a aba ativa no grupo, o celular mostra as abas do grupo (`PortalTabs`, o mesmo das seções
  do Condomínio) no topo do conteúdo; o título do cabeçalho passa a ser só o nome do grupo.
- **Pronto quando:** print a 390 px: tocar em "Minha compra" mostra Contratos | Financeiro e troca entre elas.

### 3. Recibo da parcela paga nos três Financeiros do celular (levantamento, item 1)
- **O que muda:** compra (`renderMobileFinanceiro`), locação e serviços ganham o mesmo botão de baixar recibo
  (`baixarRecibo`, `tituloRecibo`) do computador em toda parcela paga.
- **Pronto quando:** o botão aparece nas parcelas pagas do José (se houver parcela paga) — senão, dito no relato.

### 4. Comprovante anexado (levantamento, item 2)
- **O que muda:** Financeiro de compra no celular mostra "ver comprovante" quando a parcela tem `receiptUrl`,
  como a lista do computador.
- **Pronto quando:** código + tsc; se nenhum cliente real tiver `receiptUrl`, dizer que não foi visto na tela.

### 5. Lista de contratos no celular com os dados da lista do computador (levantamento, item 5)
- **O que muda:** linha de detalhe com Nº, tipo, término; locação: periodicidade/dia e índice; serviços: SLA e
  garantia.
- **Pronto quando:** print a 390 px de Contratos do José.

### 6. Data do vencimento no Financeiro de locação do celular (levantamento, item 7)
- **O que muda:** o cartão "Vencimento" mostra a data embaixo do valor.
- **Pronto quando:** código + tsc (não há cliente de locação com grupo testado — dizer no relato).

### Fora deste trabalho (levantamento, itens 3, 4 e 6)
Início de compra/locação (Concierge Digital, bloco Contratos, índice no aviso de reajuste) e lista do Diário:
não pedidos nesta rodada.

## Verificação
- `npx vitest run __tests__/barraDoCelular.test.ts __tests__/clientCategory.test.ts`
- `npx tsc --noEmit -p .` (exit por grep)
- `bash scripts/check-ui-standard.sh components/ClientArea.tsx`
- localhost (vite da frente) aberto para o usuário testar; prints a 390 px pelo link do José.

## Estado (02/12/2026, local — não publicado)
- [x] 1 — teste em `barraDoCelular.test.ts` (3 casos) e `ClientPortalAjuda.test.tsx`; prova
  `C:/tmp/pwtest/portal-cliente-celular/minha-compra-barra.js` no link do José a 390 px: barra
  `Minha compra · Condomínio · Documentos · Unidade`. Barra cheia (5 botões): rótulo "Compra"/"Locação"
  (o nome inteiro mede ~75 px e o botão ~70 px) — teste próprio.
- [x] 2 — sub-abas Contratos | Financeiro no topo; cabeçalho "Minha compra"; tocar no grupo volta à última aba vista.
- [x] 3 — recibo nos três Financeiros do celular; visto na tela no de compra (José: 1 parcela paga, 1 botão).
  Locação e serviços: só código + tsc + teste (nenhum cliente desses com link testado).
- [x] 4 — comprovante: código + tsc; não visto na tela (as parcelas do José não têm `receiptUrl`).
- [x] 5 — visto na tela: "Nº CTV-007-007-0001 · Compra e Venda · desde 29/05/2018". De quebra, o selo
  "Reajuste próximo" da lista do celular perdeu a pílula (§8).
- [x] 6 — código + tsc (sem cliente de locação testado).
- [x] Teste do usuário no localhost ("ok!") · [x] publicado no #921 (02/12/2026).

## Rodada 2 — itens 3, 4 e 6 do levantamento (11/12/2026)

### Pedido
Oferta minha ao fechar o #921: *"Ficaram de fora, como combinado: no Início, o cartão de dica da IA e o bloco
Contratos da locação; e a lista do Diário. Se quiser, faço numa próxima rodada."* Resposta do usuário:
*"sim"*. Princípio confirmado em 02/12: *"o celular imita o app nao o contrario"* — só a cópia do celular muda.

### Diagnóstico (no código de `main` em 11/12, depois das rodadas de tablet #945…#985)
- **Concierge Digital (dica da IA):** `const [aiInsight] = React.useState(null)` sem setter desde o primeiro
  commit (17/05/2026) — o cartão nunca aparece **nem no computador**. Não há o que levar ao celular; ligar a IA
  seria recurso novo (custo de chamada, texto ao cliente) e fica fora. Dito ao usuário.
- **Início de compra/obra:** o celular já tem etapa, % da obra e avanço planejado. Faltam **Total orçado**,
  **Distribuição de custos** (rosca por etapa) e **Próximos eventos** (`calculateUpcomingPhases`). O
  "Desvio de prazo 0 dia(s)" do computador é valor fixo, não dado — não copiado.
- **Início de locação:** falta o bloco **Contratos** (3 últimos, selo de status, periodicidade e término,
  valor) e o **índice** no aviso de reajuste.
- **Diário:** a linha do celular não mostra **temperatura**, **vídeos** nem **anexos**; usa pílulas (§8).

### Itens
- **R2.1 Início compra/obra:** Distribuição de custos e Próximos eventos viram blocos únicos usados pelo
  computador E pelo celular (uma fonte); Total orçado no cartão de progresso. Só com orçamento (mesma condição
  do computador). Acima da "Atividade recente" (lista).
- **R2.2 Início locação:** bloco Contratos no celular no formato do Início de Serviços do celular; índice no
  aviso de reajuste.
- **R2.3 Diário:** linha de detalhe em texto `temperatura · N fotos · N vídeos · N anexos`; "Impedimento"
  em texto vermelho, sem pílula.
- **Pronto quando:** tsc, `check-ui-standard.sh`, testes do portal; janela de celular (390 px) aberta para o
  usuário; publicar só com o aval dele.

### Estado
- [x] R2.1 — `renderDistribuicaoCustos`/`renderProximosEventos` (uma fonte, computador e celular) + Total orçado
  no cartão de progresso. **Não visto com dado real**: nenhum dos 6 links ativos (11/12) tem orçamento no portal;
  provado por teste (`ClientPortalAjuda.test.tsx`, com e sem orçamento).
- [x] R2.2 — visto a 390 px no link da Tamara (Locação): bloco Contratos "Contrato de Locação — 102 · Ativo ·
  R$ 3.500". Índice no aviso: só código + tsc (o contrato dela não tem reajuste a ≤30 dias).
- [x] R2.3 — por teste (linha "28°C · 2 fotos · 1 vídeo · 1 anexo", impedimento em texto, sem pílula); o único
  Diário liberado (Gabriela) está vazio.
- tsc 0 erro · `check-ui-standard.sh` sem violação · 125 testes do portal verdes. Prova de tela:
  `C:/tmp/pwtest/portal-cliente-celular/inicio-diario.js`.
- [x] Teste do usuário na janela de celular do localhost (Tamara, locação): *"ok"*.
- [x] Antes de publicar, outra sessão trabalhava no Portal do Síndico no celular (#1017, #1019, #1021). Conferido:
  nenhum toque no `ClientArea`, no teste do portal ou neste plano; o `PortalTabs` ganhou `seletorNoCelular`
  opcional, que o Portal do Cliente não liga — nada muda aqui. O comentário da `LinhaDoCelular` lembrou o §4:
  as 3 linhas novas que usavam `truncate` (nome e periodicidade do contrato na locação, resumo do Diário)
  passaram a quebrar (`break-words`); o teste do Diário trava isso.
- [x] Publicado no **#1022** (11/12/2026, 706d35a), rebaseado sobre o #1021. CI do PR e de `main` verdes (15
  pesados e "publicar (Cloudflare Pages)"); orcacloud.pages.dev serve 706d35a. Em produção a 390 px: os 6 links
  ativos abrem sem erro e o Início da Tamara mostra "Contrato de Locação — 102 · Ativo · Contrato Recorrente ·
  R$ 3.500", inteiro acima da barra (`C:/tmp/pwtest/portal-cliente-celular/contratos-locacao.js`).
- Rodada 2 **encerrada**. Fica de fora só o Concierge (código morto, recurso novo se um dia for pedido).
