# App no tablet — menu em gaveta, KPIs sem corte, cabeçalhos, filtros, tabelas e toque

## Status (06/12/2026)

**Implementado e no ar — os 7 itens do pedido e as sobras.** Quatro publicações, todas conferidas
no domínio:

| Publicação | O que entrou | PR | Commit |
|---|---|---|---|
| 1 | menu em gaveta abaixo de 1024, valor do KPI sem corte, título com botões, topo em pé (itens 1–4) | #943 | `1b4e25e` |
| 2 | barras de filtro que quebram, coluna fixa automática no `StandardTable`, ações visíveis sem mouse, `ActionIconButton` no dedo (itens 5–7) | #945 | `9890444` |
| 3 | coluna fixa nas 104 tabelas escritas à mão | #949 | `122f682` |
| Sobras | caixa de seleção no dedo, 269 botões e abas à mão, tom da linha na célula presa | #954 | `211ef17` |
| Rodada 2 | +34 telas medidas (P2–P5): 4 cabeçalhos no §20.0.1, 337 botões `p-1`/`p-1.5` no dedo, coluna fixa em Condomínios/Organizações/Conciliação, barra do Extrato que quebra | #963 | `0b3dc68` |
| Rodada 3 | o resto da P2 — gavetas/fichas abertas por clique, Imovib por dentro, ficha de Riscos, logins dos portais: rubricas do Imovib sem rolagem, cabeçalho e e-mail do boleto transbordando a 1024, número partido nos cartões de valor (Venda de Ativos, lista do Imovib), links e botões pequenos | #971 | `311ccd2` |
| Rodada 4 | Portal do Corretor por dentro (conta de teste): "Primeiros passos" no dedo (todos os portais), barra do mapa de unidades que quebra (Estoque do corretor, Vendas, Locações), lista vazia de Comissões fora da tabela | #978 | `ae67750` |
| Rodada 5 | Portais do Cliente e do Investidor por dentro (contas de teste): cartões do Financeiro do cliente empilhados até 1024, lista vazia presa à parte visível da tabela (todos os portais), cabeçalho de cartão que quebra, legenda do gráfico no dedo | #985 | `00b6714` |
| Rodada 6 | Portal do Fornecedor por dentro (MCC, COM dados): faixa de indicadores pela largura do cartão (todos os portais), rótulo de indicador que quebra, barra de busca/filtro dos Pedidos e Cotações que quebra, links de pedido e "Responder" no dedo | #988 | `d826f19` |
| Rodada 7 | Portal do Parceiro por dentro (conta de teste): cartões do Dashboard pela largura da área, lista de canais das Conversas mais estreita no tablet; Síndico ainda fora | #990 | `e385f76` |
| Rodada 8 | Portal do Síndico por dentro (Gabriela Guimenti, cadastro de teste, pelo link; COM dados de 2 prédios): ações em texto no dedo (`TextLinkButton`, todos os portais), ficha e cartões da Visão geral pela largura da área, tabela de Unidades com largura mínima; P2 fechada | #993 | `da107a2` |
| Celular (P6) | 54 telas × 390/360 px (toque, `isMobile`): barra do topo cabendo no celular (seletor de contexto encolhe abaixo de `sm`, "Ajuda" — mesma paleta da lupa — some abaixo de `sm`, painel do seletor preso às bordas da janela), indicadores do Imovib em 1 coluna, seletor de conta e rodapé de paginação do Extrato que cabem | #1000 | `f921185` |
| Planta Inteligente (11/12) | o editor da Incorporação › Planta Inteligente no tablet (768×1024 e 1024×768, toque emulado): **toque no desenho** (`useToqueNoDesenho`, planta e elevações/cortes — `touch-none` no canvas; 1 dedo = a ferramenta, pinça = zoom no desenho, 2 dedos = mover a vista, duplo toque); **no dedo** (`pointer-coarse:`) abas e acesso rápido em UMA linha que rola de lado, menus ▾ pela tela (`usePopoverFixo`, a faixa que rola cortava), painel lateral vira gaveta sobre o desenho com botão "Painel" (`useNoDedo`), botões ≥ 32 px no ribbon e na gaveta; cabeçalho de seção do painel com título de piso 8rem (Pavimentos sumia a 307 px, também no computador). Desenho: 10 % → 42 % da tela deitado, 23 % → 66 % em pé; alvos < 32 px no ribbon: 78 → 0 | #1018 | `ff4c426` |
| Planta com caneta (11/12) | **modo caneta** (`hooks/useModoCaneta`, guardado no aparelho): liga sozinho na 1ª vez que a caneta encosta no desenho; ligado, a caneta usa a ferramenta e o dedo só navega (1 dedo move a vista, pinça dá zoom); botão "Caneta" no topo do editor (no dedo, ou onde a caneta já apareceu) liga/desliga — desligado pelo usuário, a caneta não religa. **Mão apoiada** ignorada nos dois modos: com a caneta encostada ou por perto (último sinal < 500 ms), dedo novo não conta; a caneta encostando fecha o gesto de dedo em andamento. Medido (caneta = CDP `pointerType: pen`, 1024×768 e 768×1024): caneta laça, palma durante o traço não move a vista, duplo toque = duplo clique | — | — |

Resultado medido (21 telas × 768/1024, toque emulado): sem barra lateral em pé, nenhum valor de
KPI cortado, nenhum título quebrado, nenhuma ação escondida sem mouse, 0 alvos de toque < 32 px,
coluna de identificação presa ao rolar. Quatro catracas impedem a volta: `acaoSoNoHover`,
`tabelaFixaManual`, `caixaNoDedo`, `alvoNoDedo`.

Rodada 2 (06/12, 34 telas a mais × 768/1024, mesmo roteiro com `rodada2`): produção → build da
frente, as 28 diferenças foram todas para o lado certo — títulos de 2–3 linhas em 1 (Central da
Obra, E-commerce, Paramétrico, Plano de Aquisições), alvos < 32 px de até 36 por tela para 0,
coluna fixa ligada nas 4 tabelas à mão que não tinham, célula presa por cima em DRE/Controladoria/
Fluxo de caixa.

Rodada 3 (06/12, roteiro `C:\tmp\pwtest\tablet-rodada3.cjs`, fora do repositório): abre o que só
aparece depois de um clique — o "Novo…" de 21 telas (topo numa organização: com "Todas" ele só pede
a organização), a 1ª linha (pelo botão "Editar…/Ver detalhes" da linha; as listas daqui não abrem
por clique na linha), as 13 abas do Imovib com as sub-abas, a ficha de Riscos ("Novo risco": não há
nenhum risco no banco) e os logins dos 7 portais. Bloqueia toda gravação. Defeitos achados, todos
corrigidos e medidos de novo no build da frente (0 restantes):
- **Imovib › Orçamento › Rubricas**: a tabela, num cartão `overflow-hidden`, cortava Valor, No
  cálculo e Excluir a 768 px SEM rolagem (nome espremido em "Comiss…") → `overflow-x-auto` +
  largura mínima no nome e no valor.
- **Ficha do boleto a 1024 (menu aberto)**: as ações (`shrink-0`) não cabiam ao lado do título — o
  "Excluir" ficava por cima do banco — e o e-mail da auditoria, uma "palavra" só, empurrava a tela
  53 px → cabeçalho que quebra (ações descem, à direita) e `overflow-wrap: anywhere` no e-mail.
- **Número partido no cartão de valor** ("R$ 3.625.0" / "00"): Venda de Ativos (5 cartões a partir
  de `md`) e lista do Imovib (a partir de `lg`) → 5 colunas só em `xl`. A quebra "R$" / "30.000.001"
  é a do `KpiCard` e não é defeito.
- **Alvos < 32 px**: "À vista/Parcelado" (pedido, cotação, contrato, medição: 30 px → `h-10` no
  dedo), trilha de navegação (todas as telas com `Breadcrumb`), "Mover" e "Buscar Salvo/Gerenciar"
  do contrato, "Gerenciar" do tipo de imóvel, "Excluir" da tarefa, "Ver pedido de compra" (NF-e),
  "Abrir" do documento do boleto, 3 links do Imovib, controles da capa da Oportunidade (22 → 32 px)
  e os links dos logins de portal ("Esqueci minha senha", "Primeiro acesso", "Criar conta").
Medido sem defeito: a ficha de Riscos, 15 formulários "Novo…", as 13 abas do Imovib.

Rodada 4 (07/12, mesmo roteiro com `corretor`): Portal do Corretor por dentro, as 12 seções ×
768/1024, com um corretor de teste criado para isso (`broker_profiles` `a4bd77ae…`, organização Alpa,
comissão 0, `settings.conta_de_teste`; aparece nas listas de corretor da Alpa até ser apagado). O
tour de boas-vindas cobre o menu na 1ª visita — o roteiro o fecha antes de cada clique. Defeitos,
todos corrigidos e medidos de novo no build da frente (0 restantes):
- **"Primeiros passos"** (`PortalChecklist`, o mesmo cartão em todos os portais): "Ir" 24×16 px,
  "Ocultar"/"Recolher" 16 px de altura → área de toque no dedo (40×32 e 32).
- **Mapa de unidades** (`PropertyUnitMap`: Estoque do corretor, Vendas, Locações): a 768 px a barra
  "Agrupar por / Visão" não quebrava e cortava "Compacta"; botões de 28 px → barra que quebra e
  32 px no dedo.
- **Comissões**: a mensagem de lista vazia ia dentro da tabela de 720 px e cortava a 768 → fica fora
  da tabela (como já era no celular).
Limite: o corretor de teste não tem unidade liberada nem comissão — Estoque, Empreendimentos e
Comissões foram medidos VAZIOS.

Rodada 5 (07–08/12, roteiro com `cliente,investidor`): Portal do Cliente (5 seções) e do
Investidor (9 seções) por dentro × 768/1024, com um cadastro de teste em cada (`clients`
`1467a2ff…` e `investors` `33c4ccb0…`, organização Alpa). O roteiro ganhou dois detectores: texto
que vaza da própria caixa e texto centralizado cortado pela área que rola. Defeitos, todos
corrigidos e medidos de novo no build da frente (0 restantes):
- **Financeiro do cliente** (compra, locação e contrato por medição): a 768 px os 3 cartões lado a
  lado não cabiam ("Saldo remanescente" saía do cartão) → lado a lado só a partir de 1024 (`lg:`).
- **Lista vazia dentro de tabela** (`PortalEmpty`, comum aos portais): centrava na largura mínima
  da tabela (720–860 px) e cortava a 768 → dentro de `<td>` fica `sticky` à esquerda com a largura
  visível (`100cqw`); as 18 áreas de rolagem das tabelas de portal (Investidor, Fornecedor,
  Parceiro, Síndico, Crédito) levam `@container`.
- **Cabeçalho de cartão** (`CardHeader` do PortalKit): o filtro da Carteira espremia o subtítulo
  numa palavra por linha → o cabeçalho quebra e o filtro desce.
- **Legenda do gráfico** do Resumo do investidor: botões de 18 px de altura → área de toque no dedo.
Limite: os cadastros de teste não têm contrato, parcela, participação nem aporte — as seções foram
medidas VAZIAS. O Cliente mostra só as 5 seções padrão (sem abas escolhidas no cadastro).

Rodada 6 (08/12, roteiro com `fornecedor`): Portal do Fornecedor por dentro (4 seções) × 768/1024,
com o fornecedor "MCC" da Alpa — cadastro de teste (confirmado 08/12) que já tinha o e-mail da
conta de leitura, e o 1º portal medido COM dados (4 pedidos, 13 parcelas, 6 notas, 2 cotações). O
roteiro ganhou mais dois detectores — número cortado em reticências e controle cortado pela borda
de um cartão — e passou a bloquear também `accept`/`respond`/`link_`. Defeitos, todos corrigidos e
medidos de novo no build da frente (Fornecedor e Investidor, 0 restantes):
- **Faixa de indicadores** (`KpiStrip`, 17 telas de portal): as colunas seguiam a largura da TELA
  (3 a 768, 5 a 1024), mas ao lado do menu sobram ~460/~720 px — "R$ 19.338" virava "R…" no
  Financeiro do fornecedor → colunas pela largura do cartão (`@container`: 2, 3 a partir de 672,
  5 a partir de 1024; a 1440 continuam 5) e o "a receber"/"em atraso" desce em vez de espremer.
- **Rótulo do indicador**: "Custo de aquisição em 31/12/20…" escondia o ano (Fiscal do investidor)
  → o rótulo quebra em vez de cortar.
- **Pedidos e Cotações**: busca + filtros não quebravam e saíam do cartão ("Em trânsito" cortado a
  768) → a barra quebra e não passa da largura do cartão.
- **Links de pedido** (Financeiro, 20 px) e **"Responder"** (Cotações, 19 px) → área de toque no dedo.

Rodada 7 (08/12, roteiro com `parceiro`): Portal do Parceiro por dentro (6 seções) × 768/1024, com um
espaço de parceiro de teste para a MCC (`partner_workspaces` `d542730e…`, `partner_users` `7bb06fda…`,
ADMINISTRADOR). A entrada por e-mail só LÊ (`partner_users`/`partner_workspaces` + `partner_get_*`, que não
gravam) — roda sem gravação liberada. Defeitos vistos nas capturas (os detectores não pegam ícone sobre
rótulo), corrigidos e medidos de novo no build da frente:
- **Dashboard**: 4 cartões a partir de 768 (`md:grid-cols-4`) em ~460 px — ícone sobre o rótulo, rótulo
  palavra por linha, "R$ 0,00" partido → colunas pela largura da área (`@container`: 1, 2 a partir de
  448, 4 a partir de 896), ícone `shrink-0` com `gap-3`, valor sem quebra.
- **Conversas**: lista de canais de 256 px deixava o campo de mensagem com ~190 px → 176 px abaixo de
  1024 (`w-44 lg:w-64`).
Limite: a MCC não tem contrato como parceira — Contratos, Financeiro e Solicitações medidos VAZIOS.

Rodada 8 (08/12, roteiro com `sindico`): Portal do Síndico por dentro (9 seções) × 768/1024 — a síndica dos
prédios "007 - Bella Vista" e "010 - Galeria Altavista", Gabriela Guimenti, é cadastro de TESTE (confirmado
08/12); o roteiro entra pelo LINK dela (`PW_TOKEN_SINDICO`, lido do banco direto para a variável, nunca impresso
nem gravado), com os dados reais dos 2 prédios. Toda leitura do portal passa por `fn_sindico_resolver`, que marca
`last_used_at` do link — restaurado ao valor anterior depois de cada medição. Defeitos, corrigidos e medidos de
novo no build da frente (0 restantes):
- **Ações em texto** (`TextLinkButton` do PortalKit, 16 telas; "Editar ficha", "Editar"/"Remover" de
  Equipamentos, "Concluir"/"Editar" de Manutenção): 19–20 px → `pointer-coarse:py-2 -my-2`. "Ver todas em
  Contas a pagar" idem.
- **Visão geral**: ficha do condomínio em 2 colunas pela TELA partia "Condomínio Bella / Vista" e o mandato a
  768; "Avisos recentes" e "Próximas manutenções" lado a lado com ~220 px cada → pela largura da área
  (`@container`: ficha em 2 colunas a partir de 576, o par a partir de 672).
- **Unidades**: tabela só `w-full` — a 768 as 5 colunas encolhiam e Ocupantes ficava com um nome por linha
  (~140 px por unidade) → `min-w-[720px]` (rola) e Ocupantes com 16rem.
Limites: Assembleias pede o login de e-mail e senha do síndico (pelo link só consulta) — não medida por dentro;
a função de servidor `sindico-portal-financeiro` foi bloqueada (só some o ícone de anexo no Financeiro).

**Pendências** — ver [o fim deste arquivo](#pendências). P2, P3, P4 e P5 fechadas (os portais por dentro
foram medidos nas rodadas 4–8). Nenhuma bloqueia o uso no tablet nas telas
medidas.

## Pedido original

> o app esta preparado para funcionar em versão tablet?

Sessão Claude Code (VS Code) · 04/12/2026, tarde. Respondi pela leitura do código (`origin/main`)
e ofereci medir as telas principais em 768 e 1024 px. Pedido seguinte:

> sim

Rodei `c:/tmp/pwtest/tablet-telas.cjs` (produção, toque ligado, só leitura, 10 telas × 2
tamanhos) e levei ao usuário a lista de 7 defeitos abaixo. Pedido seguinte:

> faça todos.
> de 1 a 4 primeiro e depois 5 a 7

### A lista que o pedido aprovou (medida em 04/12/2026)

1. Menu lateral não recolhe: barra fixa de 260 px a partir de 768 px — em pé sobram 500 px.
2. Número do KPI cortado, inclusive deitado ("R$ 2.122.3…" em Contas a Pagar; "R$ 4.…" em Vendas;
   "R…" em Pedidos).
3. Título espremido pelos botões ("Contas / a / Pagar", "Pedidos / de / Compra"; "Novo pedido"
   passa da borda; botões de Obras em duas linhas).
4. Topo em pé: o seletor de Contexto fica por cima da busca.
5. Barras de filtro vazam (Obras: busca por cima de "Todos os tipos"; Empreendimentos e Contas a
   Pagar: botões cortados à direita).
6. Tabelas com rolagem lateral (450 px visíveis de tabelas de 1.250–2.450 px em pé).
7. Toque: alvos < 32 px (71 de 113 em Empreendimentos); 17 ações só aparecem ao passar o mouse
   (Minhas tarefas).

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 04/12 | Ordem | "de 1 a 4 primeiro e depois 5 a 7" — duas publicações |

Decisões minhas, registradas para conferência:
- **Item 1 — a gaveta é o menu do computador.** A gaveta do celular tinha lista PRÓPRIA (sem
  Financeiro, Comercial, Engenharia, RH). Só trocar `md`→`lg` tiraria do tablet o acesso ao
  Financeiro. A lista do celular saiu; o celular ganha o menu completo ("o celular imita o app").
- **Item 1 — corte em `lg` (1024).** Deitado (1024) a barra fixa continua: sobram 756 px, e as
  telas medidas ficaram usáveis assim.
- **Item 3 — só as telas medidas.** O padrão `flex-col md:flex-row` está em ~65 cabeçalhos; com o
  menu em gaveta, o tablet em pé ganha 260 px e a maioria passa a caber. A regra nova entrou no
  guia (§20.0.1) e as demais migram quando forem tocadas — a medição da publicação 1 diz se
  sobrou alguma quebrando.

## Plano — publicação 1 (itens 1 a 4)

| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `hooks/useLarguraMinima.ts` (novo) | `matchMedia('(min-width: Npx)')` com `useSyncExternalStore`; sem `matchMedia` = computador | usado pelo Layout; testes do Layout passam em jsdom |
| `components/Layout.tsx` | Um `<aside>` só: barra fixa a partir de `lg`, gaveta abaixo (fundo escuro, botão Fechar); "recolher" só na barra fixa; lista própria do celular removida; botão "Abrir menu" `lg:hidden`; topo: bloco do contexto com `min-w-[180px]` e a busca cede (`min-w-0`) | `LayoutMenuGaveta.test.tsx` reprova no código antigo (provado: 2 falhas) e passa no novo; 768 px medido sem barra fixa |
| `__tests__/components/LayoutMenuMarket.test.tsx` | abre "Análises e Dados" (onde o Market mora no menu único) | 7/7 passam |
| `components/ui/KpiCard.tsx` | valor `break-words` (não `truncate`), legenda `[text-wrap:pretty]`; destaque idem | `KpiCardValorNaoCorta.test.tsx`; 1024 px medido sem "…" nos valores de Contas a Pagar/Vendas/Pedidos |
| `ContasPagarManager.tsx`, `SupplyChainOrderList.tsx`, `ProjectList.tsx`, `TasksModule.tsx`, `BoletoManager.tsx`, `OpuraDocsModule.tsx` | cabeçalho §20.0.1: `flex-wrap`, título `flex-[1_1_20rem]` (Documentos: 24rem, tem ícone), botões `ml-auto` | `<h1>` em uma linha em 768 e 1024 (medição de 22 telas: as 4 medidas + Boletos e Documentos, que a 2ª medição achou em 2 linhas) |
| `docs/ui_ux_guia_unificado.md` | §4 (valor quebra), §15 (menu em gaveta abaixo de `lg`), §20.0.1 (título com botões) | seções presentes |

### Medição da publicação 1 (build local, 04/12/2026, 22 telas × 768/1024)

- Em pé: barra fixa 0 px, largura útil 500 → 760 px; gaveta = 280 px, com Financeiro, Comercial e
  Engenharia. Deitado: barra fixa 260 px, como antes.
- Nenhum valor de KPI com "…"; topo sem sobreposição em nenhuma tela.
- Achado da própria medição: o `break-words` partia o número ("R$ 2.122.362" / ",98") porque o
  `Intl` separa "R$" com espaço inquebrável (U+00A0). `valorQuebravel()` no `KpiCard` troca por
  espaço comum só no desenho — teste em `KpiCardValorNaoCorta.test.tsx`.
- `<h1>` em 2 linhas a 1024: Boletos a Pagar e Gestão de Documentos → §20.0.1 aplicado nas duas.

## Plano — publicação 2 (itens 5 a 7)

Detalhado depois da medição da publicação 1 (as larguras mudam com o menu em gaveta).

| Item | Onde | Como sei que terminou |
|---|---|---|
| 5 | barras de filtro de Obras, Empreendimentos, Contas a Pagar (e as que a medição apontar) | nenhum controle sobreposto nem cortado em 768/1024 |
| 6 | tabelas largas | a decidir com a medição (§6.13.1 coluna de identificação fixa) |
| 7 | toque: ações só-no-hover visíveis sem mouse; alvos pequenos | `acoesSoNoHover` visíveis com `hover: none`; alvos < 32 px reduzidos |

### O que a publicação 2 fez (frente `tablet-toque`)

| Item | Mudança | Prova |
|---|---|---|
| 5 | Barra de filtros `flex flex-col md:flex-row gap-2.5 items-center` → `flex flex-wrap …`, busca `relative flex-[1_1_16rem] min-w-0` — **84 arquivos** de uma vez (script; inclui a toolbar do `StandardTable`). Ficaram de fora as 2 barras com `md:flex-nowrap` explícito (`LaborEmployeeList`, `LaborRubrics`). Decisão minha: trocar todas, não só as 3 medidas — é o mesmo defeito em toda barra com esse desenho, e com `flex-wrap` nada muda onde cabe. | medição 768/1024: nenhum controle cortado |
| 6 | `StandardTable`: coluna fixa **automática** — sem a prop `colunaFixa`, a 1ª coluna de dado fica fixa só quando a tabela transborda a área (`ResizeObserver`). No computador, onde cabe, nada muda. Tabelas escritas à mão (Obras) ficam como estão. Decisão minha: automática em vez de ligar tela a tela — são 139 telas com `StandardTable`. | `StandardTableColunaFixaAuto.test.tsx` (reprova no antigo: 2 falhas); medição: `colunaFixa: true` nas tabelas que rolam |
| 7a | Variante `sem-mouse:` (`@media (hover: none)`) em `index.css`; `sem-mouse:opacity-100` em **54 ações em 39 arquivos** que só apareciam com o mouse (Minhas tarefas: 17 por tela). Camada escura sobre foto: botões aparecem, escurecimento não. 10 enfeites ficam só no mouse, cada um justificado. | catraca `acaoSoNoHover.test.ts` (reprova no `TasksList` antigo); medição com `hover: none` emulado: ações invisíveis = 0 |
| 7b | `ActionIconButton` cresce no dedo: `pointer-coarse:p-2` (34 px `md`, 32 px `sm`; no mouse, 30/24 px como antes). Cabeçalho de ordenação contava como alvo pequeno, mas o `<th>` inteiro recebe o toque — falso positivo da medição. | medição: alvos < 32 px caem |
| guia | §15.1 (quatro regras de tablet/toque), notas em §6.13.1 e §9.2, snippets §5.1/§5.2 com a barra que quebra | seções presentes |

## Estado

- [x] Publicação 1 — código e testes na frente `tablet-responsivo`
- [x] Publicação 1 — medição em 768/1024 contra o build local
- [x] Publicação 1 — publicada (#943, `1b4e25e`; a 1ª CI do main caiu num teste instável — `TelaDeAssinatura`, 9/9 local — e passou na reexecução)
- [x] Publicação 2 — itens 5 a 7: código, testes e guia na frente `tablet-toque`
- [x] Publicação 2 — medição contra o build local (abaixo)
- [x] Publicação 2 — publicada (#945, `9890444`)
- [x] Publicação 3 — coluna fixa nas tabelas escritas à mão: código, testes e guia na frente `tablet-tabelas`
- [x] Publicação 3 — medição final: Vendas (caixa + imóvel), Dívidas (contrato) e Documentos (caixa + nome) presos ao rolar
- [x] Publicação 3 — publicada (#949, `122f682`, conferida no domínio)

### O que a publicação 3 fez (frente `tablet-tabelas`)

- `useResizableColumns` mede `transborda` (área que rola mais estreita que a tabela; `ResizeObserver`
  na área e na tabela, que aparece depois do carregamento). O `StandardTable` passou a usar essa
  medição — o hook próprio dele saiu. `useTabelaTransborda` exportado para tabela sem
  redimensionamento (Dívidas).
- `index.css`: classe `tabela-fixa` + `data-fixas` (1–4) com a receita do §6.13.1 — bordas por
  célula, fundo opaco, sombra da última fixa, cabeçalho acima da alça. Célula com `colspan` não fixa.
- **104 tabelas em 79 arquivos** marcadas (script + revisão): caixa de seleção + identificação em 18;
  Tarefas com alça + seleção + concluir + nome; Mapa Regulatório com "Aplicável" + zona.
  De fora: Obras (decisão de 14/11), `ProjectList`/`StandardTable` (receita própria).
- Decisão minha: célula fixa com fundo branco opaco perde o tom da linha (selecionada/vencida) só
  nela — o mesmo que o `StandardTable` já fazia.
- Catraca `__tests__/tabelaFixaManual.test.tsx`: tabela com `cols.tableRef` + `border-collapse` sem a
  troca reprova (achou 18 que o 1º script não pegou: `ref` em linha separada).

### Medição da publicação 3 (build local, 21 telas × 768/1024)

- Coluna fixa conferida ROLANDO cada tabela até o fim: colada à esquerda e por cima do conteúdo em
  Tarefas (4 células), Contas a Pagar/Receber, Pedidos, Empreendimentos, Orçamentos, Planejamento,
  Cotações, Contratos, Boletos, Imovib, Cadastros, Vendas.
- Achados da própria medição, corrigidos: Vendas (Imóveis) fixava só a caixa — cabeçalho da caixa é
  vazio, o script contou 1 —; Documentos (`DocumentsTable`, `ref` em linha separada) e Dívidas
  (tabela sem redimensionamento) não tinham a troca.

### Medição da publicação 2 (build local, 04/12/2026, 21 telas × 768/1024, `hover: none` e `pointer: coarse` emulados)

- Ações invisíveis no toque: Minhas tarefas 17 → **0**; todas as telas 0.
- Alvos < 32 px: Empreendimentos 70 → 22 (em pé), Documentos 61 → 33, Contas a Receber 46 → 29,
  Pedidos 43 → 26, Obras 30 → 14. O que sobra: caixas de seleção (16 px, a célula inteira não
  recebe o toque), cabeçalhos de ordenação (o `<th>` inteiro recebe — falso positivo) e
  botões-ícone escritos à mão.
- Controles cortados: iguais à publicação 1 em todas as telas; os exemplos são gavetas fechadas
  fora da tela ("Fechar painel", "Cancelar"), não barras de filtro. Barras conferidas nas capturas.
- **Coluna fixa: só em 3 telas** (Orçamentos, Planejamento, Cadastros). As tabelas que mais rolam —
  Contas a Pagar/Receber (2.190–2.452 px), Pedidos, Boletos, Documentos, Tarefas, Empreendimentos,
  Contratos, Dívidas, Imovib, Vendas, Obras — são escritas à mão, sem `StandardTable`.
  → **Publicação 3:** extrair a receita do §6.13.1 (hoje duplicada em `StandardTable` e
  `ProjectList`) numa peça só, automática como a do `StandardTable`, e ligá-la nessas tabelas.

## Verificação

`c:/tmp/pwtest/tablet-telas.cjs <BASE>`: login do `agente-leitura` (senha em `PW_SENHA`), toque
ligado, gravações bloqueadas, 10 telas × {768×1024, 1024×768}; mede barra lateral, largura útil,
título quebrado, valores de KPI cortados, controles fora da tela, alvos < 32 px; salva capturas.

## Sobras (05/12/2026)

Depois da publicação 3 relatei o que ficou de fora (caixas de seleção de 16 px; botões-ícone escritos
à mão; cabeçalhos de ordenação contados como alvo pequeno; tom da linha que some na célula presa).
Pedido seguinte:

> Ataque o que sobrou

| Sobra | O que fazer | Como sei que terminou |
|---|---|---|
| Caixa de seleção / radio 16 px | só com dedo (`pointer: coarse`): caixa desenhada pelo app, 20 px, com área de toque invisível de 32 px (`::before`); no mouse, a nativa de sempre | medição: alvo efetivo ≥ 32 px |
| Botão-ícone escrito à mão | a medição lista os alvos pequenos por desenho; corrigir na origem (componente ou padrão repetido) | medição: lista vazia ou só o justificado |
| Cabeçalho de ordenação | falso positivo da MEDIÇÃO (o `<th>` inteiro recebe o toque) — corrigir o roteiro, não o app | roteiro mede o `<th>` |
| Tom da linha na célula presa | `.tabela-fixa`: fundo da célula = tom herdado da linha sobre camada branca opaca (pseudo-elementos abaixo do conteúdo) | medição: cor da célula presa = cor da linha |

Medição de 05/12 (preview da frente `tablet-sobras`, 21 telas × 768/1024, toque emulado): tom da
célula presa = tom da linha nas 3 tabelas com linha colorida (contas a pagar, a receber, boletos);
caixa de seleção e cabeçalho de ordenação fora da lista de alvos pequenos. A lista por desenho
mostrou que o resto era cópia de dois desenhos — ícone `p-1.5 rounded-[6px]` (169) e aba
`px-3 h-7 rounded-[6px]` (100) — mais 11 avulsos (links de texto de 20 px, interruptor, recolher
menu, círculo da tarefa, ações da Central, "Mais ações" do `InlineActionTray`).

- [x] Caixa de seleção no dedo + mapa das cores `accent-*` — `__tests__/caixaNoDedo.test.ts`
- [x] Tom da linha na célula presa: `.tabela-fixa` e `StandardTable` (`celula-fixa`)
- [x] Roteiro de medição: `<th>` de ordenação e área de `::before` contam
- [x] Botões à mão: os dois desenhos em lote + 11 avulsos — `__tests__/alvoNoDedo.test.ts`
- [x] Medição final na frente (`tablet-sobras2`): 0 alvos < 32 px em 41 das 42 telas; o último ("Atualizar dados" do Planejamento, espremido a 31 px na barra em 1024) levou `shrink-0`
- [x] Publicada (#954, `211ef17`, 05/12/2026 — produção conferida)
- [x] `StandardTable` conferido no navegador (05/12, página isolada com tabela larga rolada, com e
  sem caixa de seleção): linha selecionada, vencida, sob o mouse e com foco de teclado pintam a
  célula presa; o contorno azul do foco corre contínuo por ela; o que rola não vaza por baixo

## Pendências

Levantadas em 05/12/2026 contra `origin/main` (`8b08921`). Nenhuma foi pedida ainda; ficam aqui
para não se perderem.

| # | Pendência | Por que ficou | Como fechar |
|---|---|---|---|
| P1 | **Iniciada 08/12 — aguarda o usuário com o aparelho** (roteiro de 5 itens: menu, caixa de seleção, ações sem mouse, tabela larga, campo sem zoom/teclado por cima). **Nenhum tablet de verdade.** Toda medição foi no Chromium com toque emulado (`hover: none`, `pointer: coarse`). | não havia aparelho na sessão | abrir orcacloud.pages.dev num iPad/Android (Safari e Chrome), em pé e deitado: menu em gaveta, caixa de seleção desenhada, ações sem mouse, rolar uma tabela larga |
| P2 | ✅ **Fechada (08/12).** Rodada 2: mais 34 telas principais. Rodada 3: gavetas/fichas abertas por clique, Imovib por dentro, ficha de Riscos e os logins dos 7 portais — o que acharam foi corrigido (ver Status). Portais POR DENTRO nas rodadas 4–7 (Corretor, Cliente, Investidor e Parceiro medidos vazios; Fornecedor com dados). Síndico com dados na 8, pelo link da síndica de teste (Assembleias exige login — fora). | abrir um portal grava: o login chama `portal_token_para_mim` (cria/renova o link da pessoa) e as leituras `*_get_data` marcam o último uso do link (o Investidor ainda insere em `investor_portal_acessos`) — abrir o link de um cliente real registraria um acesso falso dele. Sem cadastro ativo e ligado a uma organização a RPC devolve `nao_cadastrado` (ou `sem_organizacao`) e o app volta à escolha de portal | decidido 07/12: um cadastro de teste por portal, cada gravação com o SQL e o desfazer aprovados antes (o do Corretor está na rodada 4); Cliente e Investidor na rodada 5; Fornecedor na 6 (a MCC, que já tinha o e-mail da conta de leitura — nada criado); Parceiro na 7 (espaço de teste para a MCC); Síndico na 8 (Gabriela Guimenti, de teste, pelo link) |
| P3 | ✅ **Fechada (06/12).** Dos 12 cabeçalhos antigos, 4 quebravam o título (CentralObra, EcommerceDashboard, ParametricEstimator, ProcurementModule) → §20.0.1. 6 cabem em 1 linha a 768/1024 e ficam como estão (BIDashboard, LaborCargos, ServicesPipeline, BlueprintModule, DiaryProjectsList, WarrantyModule). `PlanningList` é código morto (não está em rota). `OpuraGovernanceModule` não tem `<h1>` na org medida (abre vazio sem org específica) — sem defeito medível. | — | — |
| P4 | ✅ **Fechada (06/12), sem defeito.** Colaboradores e Rubricas a 768/1024: nada cortado, título em 1 linha; o `md:flex-nowrap` cabe. | — | — |
| P5 | ✅ **Fechada (06/12).** Planejamento a 768/1024: "Atualizar dados" inteiro, nada cortado no topo. | — | — |
| P6 | ✅ **Fechada (08/12).** `PW_APARELHO=celular` no `tablet-telas.cjs` mede 390×844 e 360×800 em pé. Produção: barra do topo saindo da tela (sino cortado e avatar sumido a 360) e "R$ 30.000.001,0/7" no Imovib — o detector de corte só olhava o `<main>`, e o pai da barra tem `overflow-hidden`; ganhou `topoCortado`. Frente: Extrato com "Próxima" fora da tela e seletor de conta mais largo que o cartão. Tudo corrigido (ver Status). Restam no celular, sem defeito medido: títulos em 2 linhas (cabe), tabelas que rolam de lado com a coluna presa. | — | — |

Decididas, não pendentes: Obras (`ProjectList`) com receita própria de coluna fixa (14/11); 10 enfeites
que só aparecem no mouse, cada um justificado (publicação 2); barra fixa mantida deitado (1024).
