# Tipos novos de componente com desenho próprio — banheira, bidê, cuba de apoio, churrasqueira (12/12/2026)

## Pedido original

Oferta minha, ao fechar o PR #1039 (sessão 474ee34d, 12/12/2026):

> 1. **Desenho próprio para os tipos que faltam** (minha recomendação). Banheira, bidê, cuba de apoio, churrasqueira e
> outros ainda entram pelo tipo 'Outro', que vira uma caixa genérica. Você disse 'falta bastante… deixe pronto para novas
> adições'… cada tipo novo é uma entrada na lista, com o desenho em planta, o modelo 3D e as partes que recebem material.

Resposta do usuário (sessão 474ee34d, 12/12/2026):

> implementar 1, 2 e 3

Esta frente é o item 1. O usuário não escolheu os tipos. **Decisão minha:** BANHEIRA, BIDE, CUBA_APOIO e CHURRASQUEIRA
(os quatro que a própria oferta cita e que o menu "Outro (genérico)" dá de exemplo).

Contexto: a regra "tipo novo = uma entrada na lista" nasceu na 3c, entrega 1
(`docs/planos/2026-12-11-componentes-com-modelo.md`), e as partes de material na entrega 2
(`docs/planos/2026-12-11-componentes-material-por-parte.md`).

## Decisões

| Data | Pergunta | Resposta |
|---|---|---|
| 12/12 | Quais tipos? | Decisão minha: BANHEIRA, BIDE, CUBA_APOIO, CHURRASQUEIRA. |
| 12/12 | 3D sem `.glb` (não baixar nada) | Decisão do pedido: **modelo procedural** em código, com primitivas do three.js e fatias nomeadas. |
| 12/12 | Medidas padrão | Decisão minha: banheira 1,70 × 0,75 × 0,55 m; bidê 0,36 × 0,56 × 0,40 m; cuba de apoio 0,45 × 0,35 × 0,15 m **a 0,90 m do piso** (em cima da bancada: a cota da ficha, como a evaporadora); churrasqueira 0,90 × 0,60 × 2,00 m (base, boca, coifa e o arranque da chaminé). |
| 12/12 | Pontos | Decisão minha: banheira → ponto `BANHEIRA`; bidê → `BIDE` (os dois já existem no kernel desde a E0.4, com AF/AQ/esgoto); cuba de apoio → `LAVATORIO` (é um lavatório sobre o tampo); churrasqueira → **sem ponto** (a carvão não pede água nem energia; a pia da área gourmet é a bancada com pia). A água quente dos pontos segue a hipótese `aguaQuenteEm` (não mudei o padrão). |
| 12/12 | Família | Decisão minha: banheira, bidê e cuba → `LOUCA`; churrasqueira → `EQUIPAMENTO`. |
| 12/12 | Partes de material | Decisão minha: banheira, bidê e cuba → só `CORPO` (a louça); churrasqueira → `CORPO` (estrutura: base, laterais da boca, coifa e chaminé) + `FRENTE` (o revestimento frontal da base). A planta pinta o `CORPO` (o que se vê de cima). |
| 12/12 | IFC | Decisão minha: banheira `.BATH.`, bidê `.BIDET.`, cuba `.WASHHANDBASIN.` (IfcSanitaryTerminal); churrasqueira segue IfcFurniture `.USERDEFINED.`. |
| 12/12 | Bump do kernel | Decisão minha: **0.122.0**. O canônico não lista os tipos, mas um kernel 0.121.0 recusa um desenho com `BANHEIRA` — a versão diz o que o kernel aceita. Receita: goldens, marcos e plantaApi com a string em 0.121.0 primeiro; depois, só hash. |
| 12/12 | Mobiliário automático | Fora: a proposta automática por ambiente (`blueprintMobiliario`) não sugere os tipos novos nesta frente. |

## Plano

Um item por arquivo; cada um com o critério de pronto.

| # | Arquivo | O que muda | Como sei que terminou |
|---|---|---|---|
| 1 | `utils/blueprintKernel/model.ts` | 4 entradas em `TIPOS_DE_COMPONENTE`, `CATALOGO_DE_COMPONENTES` (+ símbolos `BANHEIRA`, `BIDE`, `CUBA`, `CHURRASQUEIRA`) e `PARTES_EXTRAS` (churrasqueira: `FRENTE`). | `blueprintTiposNovosDeComponente.test.ts`: `AddComponente` de cada tipo nasce com a ficha (medidas, família, cota da cuba), o ponto derivado (`fichaDaPeca`) e as partes; o kernel recusa `FRENTE` na banheira. |
| 2 | `utils/blueprintKernel/units.ts` (+ testes de versão, goldens, marcos, `kernel.bundle.mjs`) | Bump 0.121.0 → 0.122.0. | Goldens, marcos e plantaApi verdes com a string em 0.121.0 antes; depois do bump, só o hash muda. |
| 3 | `utils/blueprintSimbolosMobiliario.ts` | Desenho em planta de cada tipo (contorno, detalhe e textura), em mm da peça. | `blueprintSimbolosMobiliario.test.ts`: dentro da caixa (já cobre todo tipo), cada tipo novo ≠ caixa simples, detalhe opcional. |
| 4 | `utils/blueprintModelosProcedurais.ts` (novo) | A tabela pura `MODELOS_PROCEDURAIS` (uma entrada por tipo: fatias com cor/parte/vidro e primitivas em mm). | `blueprintModelosProcedurais.test.ts`: toda primitiva dentro da caixa, toda fatia declarada, parte da fatia existe no tipo. |
| 5 | `utils/blueprint3dProcedural.ts` (novo) | Monta a cena three.js da tabela (mesh = pedaço, material = fatia). | `blueprint3dProcedural.test.ts`: a caixa da cena = a caixa da peça (padrão e esticada); `pinturaDoGltf` pinta só as fatias de parte; vidro segue vidro. |
| 6 | `utils/blueprintPartesDoComponente.ts` | `parteDaFatia` lê a parte declarada pela fatia procedural. | `blueprintPartesDoComponente.test.ts`: churrasqueira `frente` → FRENTE, `metal` → null. |
| 7 | `utils/blueprintModelos3d.ts` | `modeloProceduralDoTipo` (o caminho do 3D: glTF → procedural → caixa). | `blueprintModelos3d.test.ts`: os 4 tipos têm procedural; "sem modelo" segue só climatização, tanque, outro e conjuntos. |
| 8 | `components/blueprint/Blueprint3DViewer.tsx` | `ModeloProcedural` (encaixe + pintura + liberar memória) entre o glTF e a caixa. | Typecheck; a conferência no app (prints com e sem material). |
| 9 | `components/blueprint/MenuComponentes.tsx` | Os 4 tipos na faixa "Mobiliário — cozinha, serviço e banho"; o "Outro" deixa de citá-los. | `check-ui-standard.sh`; teste do menu. |
| 10 | `utils/blueprintIfc.ts` | O `PredefinedType` dos tipos de louça novos. | `blueprintIfc*.test.ts` (caso novo). |
| 11 | Lugares que derivam da lista (biblioteca, Modelos de componentes, sementes, painel da peça, Quantitativo, orçamento) | Nada a mudar — conferir que leem da lista. | Testes de biblioteca e sementes com os 4 tipos. |
| 12 | `c:/tmp/pwtest/conferencia-tipos-novos.cjs` | Roteiro de conferência (fora do repositório). | O arquivo existe; o usuário roda. |

## Estado

- [x] 1 kernel — `9ba27b349` (`blueprintTiposNovosDeComponente.test.ts` ✅)
- [x] 2 bump 0.122.0 — `9ba27b349` (com a string em 0.121.0: goldens, marcos e plantaApi, 8 arquivos/31 testes ✅; depois só hash: 6 goldens, 8 casas, 4 prédios)
- [x] 3 planta — `1ee5be53a`, `c7ddd6735` (`blueprintSimbolosMobiliario.test.ts` ✅; conferido em SVG pela função da planta)
- [x] 4 tabela procedural — `61e040869` (`blueprintModelosProcedurais.test.ts` ✅)
- [x] 5 montador 3D — `61e040869` (`blueprint3dProcedural.test.ts` ✅; conferido no spike `docs/spikes/moveis-3d/?tipo=…`: frente para a frente, parede atrás)
- [x] 6 `parteDaFatia` — `61e040869` (`blueprintPartesDoComponente.test.ts` ✅)
- [x] 7 `temModeloProcedural` — `61e040869` (`blueprintModelos3d.test.ts` ✅)
- [x] 8 `ModeloProcedural` no 3D — `61e040869` (typecheck ✅; no app: o roteiro do item 12, que o usuário roda)
- [x] 9 menu — `61e040869` (teste "todo tipo do catálogo tem ficha no menu" ✅; `check-ui-standard.sh` ✅)
- [x] 10 IFC — `61e040869` (teste ✅)
- [x] 11 quem deriva da lista — biblioteca, sementes, quadro de componentes e editor de modelos testados (`blueprintTiposNovosDeComponente.test.ts`, `EditorDeModeloDeComponente.test.tsx` ✅). O orçamento (`gerarLancamentosDeComponentes`) é por `itemCode`, sem tipo; conflitos só olham a climatização.
- [x] 12 roteiro — `c:/tmp/pwtest/conferencia-tipos-novos.cjs` (sintaxe ✅; não rodado: o login é do usuário)

## Verificação

Resultado (12/12/2026): typecheck limpo; `npx vitest run blueprint Blueprint Modelos` → 604 arquivos, 6500 testes
verdes (25 pulados); `check-ui-standard.sh` sem violação em `MenuComponentes.tsx` e `Blueprint3DViewer.tsx`.


- `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck`
- `npx vitest run blueprint Blueprint Modelos`
- `bash scripts/check-ui-standard.sh` em todo `.tsx` tocado
- Conferência no app: `PW_SENHA=… node c:/tmp/pwtest/conferencia-tipos-novos.cjs` (o usuário roda)
