# Planta — correções de 14/12/2026 (Editar modelo, laço, churrasqueira do Garden)

## Pedido original

> correções:
> 1. Com o topo em "Todas as organizações", se duas organizações tiverem modelos com o mesmo nome, "Editar modelo" abre o primeiro que encontrar.
> 2. Porta e janela ainda não têm "Editar modelo".
> 3. Varanda, mobiliario criado não são selecionados ao clicar inteiro dentro do botão selecionar e tem que selecionar 1 a 1 para excluir.
> 4. Problema ainda nao resolvido: compare os dois prints, a segunda imagem é do autocad. analise por que as paredes não foram geradas corretamente na churraqueira a parede de 20 e 15 não se uniram

(Com dois prints: o app e o AutoCAD, varanda com churrasqueira do Garden, "tipo limpa tipos.dwg".)

## O que foi feito

### 4 — churrasqueira e encontro 20/15 (commit a3510ac05)

- **Causa da churrasqueira:** em `parearFaces` (`utils/blueprintVetor.ts`) a ordenação dos candidatos comparava a
  cobertura em ponto flutuante cru. O par errado (faces internas a 500 mm) tinha cobertura 1,0000001 e passava à
  frente do par certo (100 mm, cobertura 1). O resultado era uma "parede" de 500 mm, o lado esquerdo faltando e uma
  bolinha laranja. Agora a cobertura é comparada arredondada a 1e-6, e o desempate vai pela distância.
- **Efeito colateral corrigido:** a porta de 700 mm entre colunetes da planta "tipo" dependia do toco fantasma.
  `atras` (`utils/dxfParaKernel.ts`) passou a aceitar também a parede EM LINHA com a porta que termina na tampa.
- **Encontro 20/15:** o arranjo já unia as duas paredes (`pontesEmLinha`). A emenda era só VISUAL: o miolo branco
  recuava na ponta. `paredeQueContinuaNaPonta` (kernel, exportada) diz ao canvas que a ponta continua numa paralela tão
  ou mais grossa, e o miolo deixa de recuar ali.
- ⚠️ O rascunho do Garden já gravado continua com as paredes antigas da churrasqueira. É preciso **gerar de novo o
  pavimento pelo DXF** para ver a churrasqueira corrigida. A emenda do 20/15 some sem regerar.

### 1 e 2 — "Editar modelo" (commit 33afaa506)

- Com "Todas as organizações", o atalho leva a organização DA PLANTA (`study.organization_id`). A tela de modelos
  prefere o modelo dessa organização quando há nomes iguais.
- Painel da esquadria (porta/janela): botão "Editar modelo" depois de "Salvar tipo". Desligado, ele diz por quê (o
  nome não é um modelo salvo, ou a esquadria não tem nome). Abre Gerenciar › Modelos na aba Portas ou Janelas, com o
  editor do modelo aberto.

### 3 — laço e Ctrl+A pegam guarda-corpo e móveis

- **Causa:** o laço (`idsNoLaco` no canvas) só varria parede, limite, estrutura, medição e rede. O guarda-corpo da
  varanda, os componentes (móveis), bloco, muro, rodapé, revestimento, escada, núcleo, vaga, sub-região, água e
  câmera ficavam de fora. O clique e a exclusão em lote já conheciam essas peças. O Ctrl+A tinha o mesmo buraco.
- A regra saiu do canvas para `utils/blueprintLacoDeSelecao.ts`: `idsNoLaco` e `idsDeTodasAsPecas` usam a mesma figura
  do desenho e do clique, e o laço e o Ctrl+A leem as mesmas peças (`pecasDoLaco`).
- **Exclusão:** o laço que pega um conjunto (ex.: jantar) pega também cada peça dele. `DeleteComponente` do conjunto já
  apaga os filhos, então mandar o filho de novo abortava o lote INTEIRO. `componentesParaExcluir`
  (`utils/blueprintSelecao.ts`) tira do lote o filho cujo conjunto está na seleção.
- Ficam fora do laço, de propósito: a abertura (vai com a parede), o eixo e o corte (atravessam a planta inteira) e a
  anotação.
- Limitação já existente, não alterada: "mover a seleção" (`TranslateEntities`) não move guarda-corpo, escada,
  rodapé, revestimento nem sub-região. Selecionados junto com paredes, eles ficam no lugar.

## Verificação

- [x] Testes vermelhos antes, verdes depois: `dxfVariasCamadas` (empate de cobertura), `dxfColunete` (tampa em linha),
  `blueprintParedeEmLinhaUnida` (`paredeQueContinuaNaPonta`), `TelaModelosDeComponentesAbrirModelo` ("Todas" +
  esquadria), `PainelEsquadria` (botão), `blueprintLacoDeSelecao` (laço/Ctrl+A), `blueprintSelecao`
  (`componentesParaExcluir`).
- [x] 4 plantas reais de referência + Garden comparadas antes/depois (`dxfPlantasReais` verde, só nesta máquina).
- [x] tsc 0 erros; `check-ui-standard` limpo nos arquivos de tela tocados.
- [ ] PR, CI verde, merge, `conferir-producao.sh`.
