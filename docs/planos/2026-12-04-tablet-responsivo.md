# App no tablet — menu em gaveta, KPIs sem corte, cabeçalhos, filtros, tabelas e toque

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

## Estado

- [x] Publicação 1 — código e testes na frente `tablet-responsivo`
- [ ] Publicação 1 — medição em 768/1024 contra o build local
- [ ] Publicação 1 — publicada
- [ ] Publicação 2 — itens 5 a 7

## Verificação

`c:/tmp/pwtest/tablet-telas.cjs <BASE>`: login do `agente-leitura` (senha em `PW_SENHA`), toque
ligado, gravações bloqueadas, 10 telas × {768×1024, 1024×768}; mede barra lateral, largura útil,
título quebrado, valores de KPI cortados, controles fora da tela, alvos < 32 px; salva capturas.
