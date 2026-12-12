# Modelo do móvel/louça na importação DWG/DXF (12/12/2026)

## Pedido original

Opção oferecida ao usuário na sessão de 12/12/2026:

> "3. **Escolher o modelo do móvel ao importar DWG/DXF.** Na importação, o móvel vem como bloco, e o bloco não recebe
> modelo do cadastro."

Resposta do usuário (12/12/2026):

> "implementar 1, 2 e 3"

Este plano é o item 3. Os itens 1 e 2 são de outras frentes.

Antecedente: em `2026-12-11-componentes-com-modelo.md`, na seção "Fora desta entrega", consta "Pareamento de modelo
na importação DXF (o pareamento é por camada, e móvel do DXF vem como bloco)". O molde a seguir é o pareamento
camada × modelo das esquadrias (`2026-12-09-modelos-de-componentes.md`, item 2.4; `utils/dxfModeloDaCamada.ts`).

## Como é hoje (levantado no código)

- `utils/dxfLeitor.ts` expande todo `INSERT` em traços soltos (segmentos e arcos), com a transformação do INSERT.
  Cada traço guarda o NOME do bloco de cima (`bloco`), mas não de qual instância veio. Os `INSERT` do nível de cima
  também ficam em `insercoes` (nome, ponto, escala, giro, atributos). Hoje só o Padrão ÒPURA lê essa lista
  (`OPURA-PORTA`, `OPURA-JANELA`…).
- **Na importação, o traço do móvel só vira algo se cair numa camada marcada.** Se a camada for de parede, o
  pareamento de faces pode achar "parede" no móvel. Se for de janela, pode virar esquadria. Bloco chamado
  janela/esquadria é pista de janela (P2.41). Fora disso, o traço é ignorado e só aparece no desenho de fundo
  rasterizado (P2.36). Nenhum `INSERT` vira componente.
- O resumo só conta "N bloco(s) expandido(s)".
- O seletor "Modelo" existe só por CAMADA, para porta, janela, guarda-corpo e muro.

## Decisões

| Data | Pergunta | Resposta |
|---|---|---|
| 12/12 | Pareamento por camada ou por bloco? | **Por bloco** (pedido): uma lista dos blocos do desenho, com nome e quantidade, e um seletor "Modelo" por bloco. |
| 12/12 | Quais modelos o seletor lista? | Os modelos **ativos** da família COMPONENTE (móveis e louças) do cadastro, mais "—". Os conjuntos (`CONJUNTO_*`) ficam de fora: são peça-pai, montada pelo kernel. |
| 12/12 | Quais blocos aparecem na lista? | **Decisão minha.** Os `INSERT` do nível de cima que têm desenho (ao menos um traço ou arco). Ficam de fora: os anônimos (`*D…` cota, `*U…`), os `OPURA-*` (lidos pelo Padrão ÒPURA) e os sem definição. Ordem: os com palpite primeiro; depois por quantidade e por nome. |
| 12/12 | O palpite pelo nome | **Decisão minha.** Primeiro, o nome do modelo (igual, ou contido palavra a palavra, sem acento e sem caixa: a regra de `palpiteDeModelo`). Senão, o TIPO pelo nome do bloco: uma tabela de palavras por tipo ("vaso", "bacia", "sanitário" → VASO; "cama" + "casal" → CAMA_CASAL…). Do tipo sai o modelo desse tipo; havendo vários, o primeiro por nome. Sem nada parecido: "—". Tipos que ainda não existem no kernel ficam na tabela e só valem quando existirem (BANHEIRA, BIDE, CUBA_APOIO e CHURRASQUEIRA do PR #1045). |
| 12/12 | O que "—" faz | Mantém o comportamento de hoje: os traços do bloco seguem como estão. |
| 12/12 | Medidas: do modelo ou da caixa do bloco? | **Decisão minha: do MODELO.** É o modelo que define a peça (nome, medidas, item, materiais), como na esquadria pareada, que leva altura e peitoril do modelo. O bloco dá só o LUGAR (o centro da caixa) e o GIRO. Se a caixa do bloco difere do modelo em mais de 10 cm, o resumo aponta ("ficou a do modelo"), como já faz o "modelo diferente do vão". |
| 12/12 | Onde a peça nasce | **Decisão minha: no CENTRO da caixa do bloco**, não no ponto de inserção. O ponto-base do bloco costuma ser um canto, e o componente do kernel é centrado (`at`): no ponto-base, a peça sairia deslocada meia peça. O centro é calculado no referencial da própria instância (giro e escala do INSERT, blocos aninhados incluídos), e depois volta ao desenho. |
| 12/12 | Giro | O giro do INSERT. Se as proporções do bloco e do modelo estão trocadas (bloco mais largo que fundo e modelo mais fundo que largo, com mais de 10% de diferença; caso da cama desenhada deitada), soma 90°. O lado da frente não é conhecido: o desenho de bloco de terceiro não segue convenção. Gira-se depois no painel da peça. |
| 12/12 | Espelhamento e escala | **Decisão minha.** O kernel não tem peça espelhada. Espelho em X (o comum: esquerda/direita) não muda a peça. Espelho em Y vira +180°: a frente passa para o outro lado. Em geral, o giro sai do eixo Y do bloco depois da transformação. A escala do INSERT só entra na caixa (lugar e aviso de medida). A medida da peça é a do modelo. |
| 12/12 | O desenho do bloco pareado | **A peça substitui o desenho.** Os traços e arcos do bloco pareado saem de tudo o que a importação reconhece (parede, esquadria, guarda-corpo, muro, lote) e também do desenho de fundo rasterizado. O DXF guardado na prancha (P2.38) continua inteiro, para poder gerar de novo com outra escolha. |
| 12/12 | Gerar de novo pela prancha (P2.38) | Pelo mesmo caminho: `usarODaPrancha` monta o mesmo `preparado` (com `insercoes`), então a lista, o palpite e as peças saem iguais. **Decisão minha:** para não duplicar, a peça só não entra se o pavimento já tem um componente com o mesmo modelo a até 5 cm do mesmo centro. É o caso de "Gerar as que faltam" depois de uma importação que já trouxe os móveis. O resumo diz quantas já estavam. |
| 12/12 | Região marcada (P2.38) | A peça entra se o centro dela cai dentro da região, como na parede (pelo ponto médio). |
| 12/12 | Padrão ÒPURA | A lista de blocos aparece nos dois caminhos. No Padrão ÒPURA, os `OPURA-*` não entram nela. |
| 12/12 | Memória entre importações | Nenhuma, como no pareamento por camada. |

## Plano

1. **`utils/dxfLeitor.ts`: a instância de cada traço.**
   - O que muda: `SegmentoDxf` e `ArcoDxf` ganham `insercao?: number`, o índice do `INSERT` de cima de onde vieram.
     `InsercaoDxf` ganha `indice?: number`. Os dois são opcionais: quem não usa não muda.
   - Como sei que terminou: em `__tests__/dxfMovelDoBloco.test.ts`, dois INSERT do mesmo bloco dão traços com índices
     diferentes, e o bloco aninhado leva o índice do INSERT de cima.
2. **`utils/dxfMovelDoBloco.ts` (novo, puro).**
   - O que muda: `blocosDoDesenho`, `tipoPeloNomeDoBloco`, `palpiteDeModeloDoBloco`, `pecaDaInsercao` (centro, giro
     e caixa medida), `comandosDasPecas` (AddComponente com nome, medidas, item e materiais do modelo, e o ponto do
     `OUTRO`; pula a peça repetida) e `textoDaMedidaDivergente`.
   - Como sei que terminou: os testes de `__tests__/dxfMovelDoBloco.test.ts` passam. Eles cobrem palpite (VASO,
     BACIA, CAMA CASAL, nome do modelo, sem palpite), centro fora do ponto-base, giro, troca de proporção, espelho
     em X e em Y, escala, dedupe, e o comando aceito pelo kernel (`applyCommand`).
3. **`utils/dxfModeloDaCamada.ts`.**
   - O que muda: `ModeloDaImportacao` ganha a categoria `COMPONENTE` (com `propriedades: PropriedadesDeComponente`).
   - Como sei que terminou: o typecheck passa, e o seletor por camada continua sem oferecer COMPONENTE (o teste de
     `PainelImportarDxfModelo` segue verde).
4. **`components/blueprint/PainelImportarDxf.tsx`.**
   - O que muda:
     - a seção "Blocos" (nome, × quantidade, seletor "Modelo" com palpite);
     - os traços do bloco pareado saem do reconhecimento e do fundo;
     - as peças entram no lote do Importar, respeitam a região e contam na pegada da ancoragem;
     - o resumo diz "N peça(s) por modelo", e o aviso de medida diferente aparece quando há;
     - o botão Importar conta as peças, e só peças já bastam para importar.
   - Como sei que terminou: `__tests__/components/PainelImportarDxfMovel.test.tsx` passa (DXF sintético). O teste
     cobre:
     - o palpite na tela;
     - a peça com o modelo no centro e com o giro;
     - "—" mantém hoje;
     - o bloco que caía na camada de parede deixa de virar parede;
     - o resumo;
     - gerar pela prancha guardada.
5. **`components/blueprint/BlueprintEditor.tsx`.**
   - O que muda: `modelosDaImportacao` inclui os modelos ativos de COMPONENTE (sem conjuntos).
   - Como sei que terminou: o typecheck passa, e o roteiro de conferência vê o seletor com os modelos respondidos.
6. **Roteiro de conferência: `c:/tmp/pwtest/conferencia-modelo-movel-dxf.cjs`.**
   - O que muda: o roteiro gera um DXF sintético com blocos (vaso, cama de casal, um bloco sem palpite) e responde a
     leitura dos modelos por `page.route`, sem gravar. Ele confere o palpite, importa e confere as peças com modelo.
     No fim, arquiva a planta "ZZ TESTE …".
   - Como sei que terminou: o arquivo existe e passa em `node --check`. Quem roda é o usuário, na porta 3180.

## Estado

- [x] 1. Leitor: a instância de cada traço
- [x] 2. `dxfMovelDoBloco.ts`
- [x] 3. Categoria COMPONENTE em `ModeloDaImportacao`
- [x] 4. Painel de importação
- [x] 5. Editor: os modelos de COMPONENTE na importação
- [x] 6. Roteiro de conferência

## Como ficou (12/12/2026)

- **Leitor:** cada traço e arco de bloco sabe de qual `INSERT` de cima veio (`insercao`), e cada `INSERT` tem o seu
  `indice`. Os dois campos são opcionais.
- **Painel de importação:** com a lista de modelos, aparece a seção "Blocos · N" com o nome, "× quantidade" e o
  seletor "Modelo" (h-9, fundo branco, borda gray-300) de cada bloco. Os blocos com palpite vêm primeiro. Sem modelo
  de móvel no cadastro, a seção diz por quê e não mostra seletor. Os traços dos blocos pareados saem do
  reconhecimento (paredes, esquadrias, guarda-corpo, muro, lote) e do fundo rasterizado.
- **Importar:** as peças entram no mesmo lote, então um Ctrl+Z desfaz tudo. O botão conta as peças, e só peças já
  habilitam o Importar; o motivo do botão desligado menciona "ou escolha o modelo de um bloco".
- **Resumo:** "N peça(s) de móvel e louça por modelo (K já no desenho)". Em âmbar, as peças cuja caixa do bloco
  difere do modelo em mais de 10 cm.
- **Editor:** `modelosDaImportacao` inclui os modelos ativos de COMPONENTE, sem os conjuntos.
- **Plantas reais (só nesta máquina, nada copiado):** os blocos de louça e móvel caíram no tipo certo (vaso, tanque,
  sofá, mesa, cama de solteiro, cuba). Os de esquadria, escada e os de nome em código ficaram sem palpite, em "—".

## Verificação

- `npx vitest run __tests__/dxfMovelDoBloco.test.ts __tests__/components/PainelImportarDxfMovel.test.tsx`
- `npx vitest run dxf Dxf ImportarDxf blueprint`
- `npx vitest run __tests__/dxfPlantasReais.test.ts`: só nesta máquina; confere que nada regrediu nas plantas reais.
- `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck`
- `bash scripts/check-ui-standard.sh components/blueprint/PainelImportarDxf.tsx`
- Na tela: `node c:/tmp/pwtest/conferencia-modelo-movel-dxf.cjs` (roda o usuário).
