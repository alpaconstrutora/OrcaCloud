# Portal do Síndico no celular

## Pedido original
> portais > portal do condominio: fazer plano de implementacao de uma versão mobile no mesmo padrão das versões mobile ja implementado nos portais
>
> Sessão 903a1102 · 29/11/2026 · plano aprovado no plan mode

> iniciar
>
> Mesma sessão · 11/12/2026

## Decisões tomadas com o usuário
| Data | Pergunta | Resposta |
|---|---|---|
| 29/11 | Para quem é a versão de celular: síndico, moradores ou os dois? | **Só o Portal do Síndico.** Os moradores (Portal do Cliente › Condomínio) ficam para outro plano. |
| 29/11 | Quais 4 abas vão na barra do celular? | **Visão geral · Financeiro · Chamados · Avisos.** No "Mais": Unidades, Assembleias, Documentos, Manutenção e Equipamentos. |
| 29/11 | Até onde vai o Financeiro no celular? | **Completo, tudo em cards:** as 8 sub-abas, inclusive extrato e conciliação. |
| 11/12 | Casca separada mais hook (molde Corretor/Treinamentos, que era o plano) ou o celular **dentro** do `SindicoPortal`, como no Portal do Cliente (29/11)? | **Dentro do `SindicoPortal`.** Fica um componente só; a troca dos 9 painéis não se repete em dois arquivos. |

## Contexto
`/portal-sindico` é o portal que o síndico abre pelo link (`?token=`) ou pelo login por e-mail. A administradora abre o mesmo portal pelo app, em Portais › Portal do Condomínio › "Abrir o portal do síndico" (`SindicoPortal comoAdministradora embutido`).

No celular, o componente (`components/sindico/SindicoPortal.tsx`) só muda por classes `md:`. Em `origin/main` 401ef36a8:

- **Barra inferior:** as 9 abas ficam numa faixa rolável, com `min-w-[72px]` cada, e a aba ativa pode sair da vista. Os rótulos são de 10 px.
- **Cabeçalho:** é o mesmo do computador. O menu de conta é um popover de 280 px.
- **Altura:** `h-screen`, sem `dvh` nem área segura.
- **Tabelas:** são `<table>` cruas com `min-w-[720…860px]`. Elas rolam na horizontal, e as colunas de ação ficam fora da tela.
- **Financeiro:** tem 8 sub-abas em `PortalTabs`.
- **Prévia:** não existe "Ver no celular" para a administradora.

O Portal do Cliente resolveu o mesmo problema por dentro do componente (`docs/planos/2026-11-29-portal-cliente-celular.md`). Ele usa:
- cabeçalho `md:hidden` com área segura;
- folha de conta;
- barra com a régua comum `utils/barraDoCelular.ts › dividirNaBarra` (até 5 abas sem "Mais"; acima disso, 4 + "Mais");
- folha "Mais".

O celular **imita** o computador: nenhum recurso do portal some no celular, e o computador não muda para ficar igual ao celular.

## Regras que valem aqui
- **REGRA #8:** a frente é `C:/D/frentes/sindico-celular` (`nova-frente.sh`), aberta a partir de `origin/main`.
- **REGRA #1:** guia lido antes de editar. Pesam aqui:
  - §24 (o Portal do Síndico usa o vocabulário dos portais: `PortalKit`, `StatusPill`, `Th`/`Td`);
  - §15.1 (alvo de toque ≥ 32 px);
  - §20.2.1 (gutter `p-4 md:p-6` à mão);
  - §13 (toast);
  - §8/§9.2 (botão desligado diz o motivo).

  Rodar `bash scripts/check-ui-standard.sh` em cada `.tsx` tocado.
- **Sem banco:** nenhuma migration, nenhuma Edge Function. Leitura e escrita continuam nas RPCs `sindico_portal_*`.
- **Administradora grava de verdade**, inclusive na prévia do celular. O portal aberto pelo app nunca é só leitura (decisão de 25/10). Aprovar ou devolver rateio continua só do síndico.
- **Botão desligado no toque:** o `title` não aparece no dedo. No celular, o motivo vai em texto visível.

## Plano

### F1 — Casca de app no celular, dentro do `SindicoPortal`

| # | Arquivo | O que muda | Como sei que terminou |
|---|---|---|---|
| 1.1 | `utils/sindicoPortalTabs.ts` | `ORDEM_DO_CELULAR_SINDICO` e `abasDoCelularSindico()`, que delega a `dividirNaBarra` | `__tests__/sindicoPortalTabs.test.ts`: 4 na barra (Visão geral, Financeiro, Chamados, Avisos), 5 no "Mais", as 9 sem repetir |
| 1.2 | `components/sindico/SindicoPortal.tsx` | Itens abaixo | A 390 px, pelo link: cabeçalho, barra 4 + "Mais", folhas abrindo e nenhuma rolagem horizontal da página. A 1440 px, igual ao de antes |
| 1.3 | `components/condominio/SindicoAcessoCard.tsx` e `PortalCondominoAdmin.tsx` | Botão "Ver no celular" ao lado de "Abrir o portal do síndico" (desligado com o mesmo motivo quando o mandato está fora). Ele abre `MobilePreviewFrame` com `SindicoPortal clientId comoAdministradora previa` | Teste: o botão abre a moldura. No navegador, a prévia mostra a barra e a folha "Mais" |
| 1.4 | `__tests__/components/SindicoPortalCelular.test.tsx` | Testes da casca | Verde |

O que muda no `SindicoPortal.tsx` (item 1.2):
- cabeçalho do celular `md:hidden` com área segura (`pt-7` na prévia), título da aba, nome do condomínio e avatar;
- folha de conta com nome, e-mail, "Síndico" e Sair (só com `onLogout`);
- barra `md:hidden` com `abasDoCelularSindico`, `aria-current`, rótulo de 11 px e alvo de 56 px;
- folha "Mais";
- raiz `h-dvh`;
- prop `previa`;
- toast sem passar da borda.

O cabeçalho e o menu do computador continuam como estão (`hidden md:flex`).

### F2 — Abas do dia a dia em cartões (`md:hidden` × `hidden md:block`)
No celular, a tabela vira lista de cartões e o computador fica com a tabela de hoje. Ações e motivo de botão desligado ficam visíveis no cartão.

| # | Painel | Como sei que terminou |
|---|---|---|
| 2.1 | `PainelChamadosDoSindico` | Sem `<table>` visível a 390 px; Responder abre o Sheet |
| 2.2 | `PainelUnidadesDoPredio` e `PainelMoradoresDoSindico` (cotas e moradores) | Idem; convite e encerrar no cartão |
| 2.3 | `PainelAvisosDoSindico`, `PainelAssembleiasDoSindico`, Visão geral | Conferidos a 390 px (já são listas); ajustes só se transbordarem |

### F3 — Financeiro completo
| # | Peça | Como sei que terminou |
|---|---|---|
| 3.1 | `PainelFinanceiroDoSindico` | No celular, as 8 sub-abas viram um `<select>` `h-9` de largura total |
| 3.2 | `TabelaTitulosDoSindico` (pagar e receber) | Cartão por título, com Pagar, Receber, Editar, Desfazer e Cancelar |
| 3.3 | `PainelContratosDoSindico`, `PainelFornecedoresDoSindico`, `PainelContasDoSindico`, `PainelRateiosDoSindico` | Cartão por registro |
| 3.4 | `PainelExtratoDoSindico` | Cartão por lançamento, com Conciliar |
| 3.5 | Sheets de lançamento (`LancarContaSheet`, `LancarReceitaSheet`, `NovoRateioSheet`, `BaixaDoTituloSheet`, `FornecedorDoSindicoSheet`) | Cabem a 390 px: uma coluna, nenhum `w-[…]` fixo e rodapé visível |

### F4 — Documentos, Manutenção e Equipamentos
| # | Painel | Como sei que terminou |
|---|---|---|
| 4.1 | `PainelDocumentosDoSindico` | Cartões; enviar arquivo pelo celular |
| 4.2 | `PainelManutencaoDoSindico` (2 listas) | Cartões |
| 4.3 | `PainelEquipamentosDoSindico` | Cartões |

### F5 — Prova no caso real
- Playwright 390×844 (`isMobile`, `hasTouch`), pelo link da síndica de teste do Bella Vista, cobrindo as 9 abas e as 8 sub-abas. Em cada uma: página sem rolagem horizontal, nenhuma `<table>` visível, barra no pé, `aria-current` certo e zero erro de console.
- O mesmo fluxo pela prévia "Ver no celular" da administradora.
- Computador a 1440 px sem mudança.
- O usuário abre o link no celular dele.

## Fora do escopo
- Portal do Cliente › Condomínio (moradores) no celular.
- Seletor global de condomínio.
- Boleto/PIX Asaas.
- Qualquer RPC, policy ou Edge Function.

## Estado
- [x] F1 — casca (4 de 4)
  - 1.1 a 1.4 feitos.
  - `tsc` limpo e `check-ui-standard.sh` sem violação nos 3 `.tsx`.
  - Travas `Guard`/`alvoNoDedo`/`acaoSoNoHover`: 28 arquivos verdes.
  - Testes do síndico verdes, mais 6 novos em `SindicoPortalCelular.test.tsx`.
  - Navegador (11/12, `vite` da frente, banco de produção, link da síndica de teste do Bella Vista, `last_used_at` restaurado depois): ver "Provas".
  - ⚠️ O botão "Ver no celular" da administradora **não foi visto no navegador**: exige login no app (o usuário digita a senha). Fica para a F5.
- [x] F2 — dia a dia (3 de 3)
  - Peças novas no kit (§24: elemento novo nasce no kit): `ListaDoCelular` e `LinhaDoCelular` em `components/portal/PortalKit.tsx`.
  - 2.1 Chamados: um por linha, com "Responder".
  - 2.2 Unidades e cotas: uma unidade por linha; os ocupantes com contato viraram a peça `OcupantesDaUnidade`, usada pela tabela e pela lista. Moradores: uma pessoa por linha, com as 3 ações. O motivo das ações desligadas fica escrito no topo, no celular.
  - 2.3 Avisos, Assembleias e Visão geral: conferidos a 390 px, já eram listas, nada mudou.
  - Os testes `3.` e `5.` de `SindicoPortal.test.tsx` passaram a olhar a TABELA. A lista repete o dado e é testada em `SindicoPortalCelular.test.tsx` (`6.` e `6b.`).
  - `sindicoPortalDocumentosEdital.test.ts` cai só no Windows: o arquivo local da Edge tem CRLF. Não é desta frente.
- [x] F3 — Financeiro (5 de 5)
  - 3.1: `PortalTabs` ganhou `seletorNoCelular` no kit. O Financeiro (8 sub-abas) e o filtro de situação dos títulos (5) viram `<select>` no celular; os outros 75 usos de `PortalTabs` não mudam.
  - 3.2: títulos a pagar/receber em lista. A tabela e a lista usam as mesmas ações (`acoesDaLinha`). O motivo geral (link sem login, prévia) fica escrito uma vez no topo; o da linha (ex.: "vem de um contrato") fica na linha.
  - 3.3: Contratos, Fornecedores e Contas em lista, com o motivo no topo no celular. Rateios já era lista; ganhou o motivo escrito no topo e na linha.
  - 3.4: Extrato em lista, com Conciliar, Desfazer, Ignorar e Restaurar (as mesmas `acoesDoMovimento` da tabela).
  - 3.5: `BaixaDoTituloSheet`, `FornecedorDoSindicoSheet` e `LancarContaSheet` passaram para `grid-cols-1 sm:grid-cols-2`, como os outros 5 Sheets já eram. Abrir os Sheets a 390 px pede login (o link só lê), então isso fica para a F5, pela prévia da administradora.
- [x] F4 — Documentos, Manutenção, Equipamentos (3 de 3)
  - 4.1 Documentos: um por linha, com Abrir, Mostrar/Esconder e Remover. O motivo (ex.: "ata de assembleia não sai") fica escrito na linha. O envio usa o mesmo `<input type="file">` (câmera ou galeria no celular). Mandar um arquivo de verdade pede login e fica para a F5.
  - 4.2 Manutenção: ordens de serviço e plano em lista. As 2 sub-abas seguem em `PortalTabs`, porque cabem.
  - 4.3 Equipamentos: um por linha. O motivo de "Remover" desligado ("tem ordens no histórico") fica escrito.
- [ ] F5 — prova no caso real

## Provas
### F1 — 11/12/2026
Medição a 390×844 (`isMobile`, `hasTouch`) pelo link. Roteiro: `C:/tmp/pwtest/sindico-celular/casca.cjs`.

| Aba | Página (scrollWidth/janela) | Barra | `aria-current` | Tabela visível | Observação |
|---|---|---|---|---|---|
| Visão geral | 390/390 | y 787–844 | Visão geral | 0 | — |
| Financeiro | 390/390 | y 787–844 | Financeiro | 0 | as sub-abas passam da borda (F3) |
| Chamados | 390/390 | y 787–844 | Chamados | 0 | sem chamados no caso de teste |
| Avisos | 390/390 | y 787–844 | Avisos | 0 | — |
| Unidades (pelo "Mais") | 390/390 | y 787–844 | Unidades (no lugar do "Mais") | 2 | a tabela rola dentro do cartão (F2) |
| Assembleias | 390/390 | y 787–844 | Assembleias | 0 | — |
| Documentos | 390/390 | y 787–844 | Documentos | 0 | — |
| Manutenção | 390/390 | y 787–844 | Manutenção | 1 | F4 |
| Equipamentos | 390/390 | y 787–844 | Equipamentos | 1 | F4 |

- Console: zero erros, nenhuma resposta 4xx/5xx.
- Computador a 1440: cabeçalho, menu lateral e KPIs iguais aos de antes.

### F2 — 11/12/2026
Medição a 390×844 pelo link (`C:/tmp/pwtest/sindico-celular/f2.cjs`):

| Tela | Página | Tabela visível | Listas | Além da borda |
|---|---|---|---|---|
| Unidades › Unidades e cotas | 390/390 | 0 | Bella Vista (9), Galeria Altavista (12) | 0 |
| Unidades › Moradores | 390/390 | 0 | Moradores (16) | 0 |

- Console: zero erros.
- Chamados não foi visto no navegador: a síndica de teste não tem chamado. Está coberto pelo teste `6.`.

### F3 — 11/12/2026
Medição a 390×844 pelo link (`C:/tmp/pwtest/sindico-celular/f3.cjs`). Rodou em 007 Bella Vista e, para as sub-abas que lá estão vazias, de novo em 010 Galeria Altavista:

| Sub-aba | Página | Tabela visível | Listas | Além da borda |
|---|---|---|---|---|
| Resumo do mês | 390/390 | 0 | — | 0 |
| Contas a pagar | 390/390 | 0 | Contas a pagar (13) | 0 |
| Contas a receber | 390/390 | 0 | — (vazia nos dois) | 0 |
| Contratos | 390/390 | 0 | Contratos (2) | 0 |
| Fornecedores | 390/390 | 0 | Fornecedores (4) | 0 |
| Prestação de contas | 390/390 | 0 | — (já era lista) | 5 (ver abaixo) |
| Contas bancárias | 390/390 | 0 | — (sem conta nos dois) | 0 |
| Extrato e conciliação | 390/390 | 0 | — (sem conta nos dois) | 0 |

- Os 5 "além da borda" da Prestação são nomes dentro de um `truncate` do painel de rateio, que é compartilhado com o Portal do Cliente (`components/client/CondominioTab.tsx`). O pai corta e põe reticências, então não há rolagem lateral (a página fica em 390/390).
- Contas bancárias, Extrato e Contas a receber estão cobertos pelos testes `8c.`, `8d.` e `7b.`.
- Console: zero erros.

### F4 — 11/12/2026
Medição a 390×844 pelo link (`C:/tmp/pwtest/sindico-celular/f4.cjs`), nos dois condomínios:

| Tela | 007 Bella Vista | 010 Galeria Altavista |
|---|---|---|
| Documentos | 390/390, 0 tabela (sem documento) | 390/390, 0 tabela, Documentos (1) |
| Manutenção › Ordens | 390/390, 0 tabela, Ordens (1) | 390/390, 0 tabela, Ordens (1) |
| Manutenção › Plano | 390/390, 0 tabela, Plano (2) | 390/390, 0 tabela, Plano (1) |
| Equipamentos | 390/390, 0 tabela, Equipamentos (4) | 390/390, 0 tabela (sem equipamento) |

- Nada além da borda em nenhuma tela. Console: zero erros.
