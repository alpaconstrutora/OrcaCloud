# DXF: muro do lote encostado na divisa

## Pedido original

> "outra coisa que percebi para voce checar a linha pontilhada é a identificacao do terreno? se for ela esta sendo
> criada deslocada ?" (14/12/2026, com print de um estudo real)

## O que é e por que havia vão

- A linha tracejada verde é a divisa do lote (`COR_TERRENO`), desenhada exatamente nos pontos da divisa: ela não está
  deslocada.
- O que estava deslocado era o **muro**. Na planta da prefeitura, o muro do lote é UMA linha a 150 mm da linha da
  divisa: 48 de 48 traços de `TOP - MURO` que acompanham `TOP - DIVISA`, sem par na própria camada. A divisa é a face
  de fora; a linha, a de dentro.
- `trechosDasCamadas` toma a linha sem par como EIXO. Resultado: muro de 150 com o eixo a 150 da divisa e 75 mm de vão
  entre a divisa e a face dele. O vão foi medido no print (≈ 72 mm) e no estudo real (eixo a 150,0–151,9 mm da divisa).

## Conserto

- `encostarMuroNaDivisa(trechos, divisas, faixa)` (utils/dxfParaKernel.ts): a linha sem par que cumpre as três
  condições abaixo vira a FAIXA entre ela e a divisa, com o eixo no meio e a distância medida como espessura:
  - paralela a uma divisa;
  - sobreposta a ela em ao menos metade do comprimento;
  - a uma distância dentro da faixa de espessura do muro (50–500 mm).

  Se houver mais de uma divisa candidata, vale a mais próxima. Um muro que veio em par, ou uma linha em cima da divisa,
  fica como está.
- **Canto.** O muro é desenhado como faixa de ponta reta, sem emenda. Já antes ficava um dente de 75 × 75 mm na quina
  de fora (visível no print). Duas linhas que se encontravam, deslocadas cada uma para a sua divisa, se separariam.
  - Por isso a ponta deslocada vai ao cruzamento dos novos eixos e avança `meia espessura × tan(giro/2)` (a
    meia-esquadria).
  - No canto reto, avança meia espessura e a quina fecha.
  - Na emenda quase reta, não avança nada.
- `PainelImportarDxf`: as linhas das camadas do papel TERRENO (`segmentosDoLote`, que também alimentam os contornos do
  lote) são as divisas do encosto.

## Fora do escopo

- **Muros já importados não mudam sozinhos.** Corrigir os do estudo real é escrever no rascunho dele; só com
  autorização do usuário.
- **A camada do lote precisa estar marcada como Terreno na importação.** Sem lote no mesmo DXF, a linha continua
  sendo o eixo.

## Verificação

- [x] `__tests__/dxfMuroNaDivisa.test.ts`, vermelho (função inexistente; depois, o canto) → verde. São 11 testes:
  - 9 sintéticos: lado de dentro e de fora, divisa girada 2°, a mais próxima, os casos que não mexem, linha sobre a
    divisa, canto reto fechado, emenda quase reta, ponta solta;
  - 1 com a planta real da prefeitura (só nesta máquina): ≥ 40 muros com 150 e a face de fora na divisa;
  - 1 gate de ligação no painel.
- [x] tsc 0; DXF e importador: 32 arquivos, 306 testes verdes; check-ui-standard limpo.
- [x] PR #1099, CI verde, squash b46e291, domínio em b46e291.
