# DXF e editor: os menores deixados para depois na revisão do #950 (05/12/2026)

## Pedido original

> "Corrigir Os itens  que ficaram para depois"
>
> Sessão: 474ee34d-3a6b-4e16-992f-27603cb35d44 · 05/12/2026 (hora não registrada)

Os itens são os da seção "Revisão final › Menores deixados para depois" de
`docs/planos/2026-12-04-dxf-prints-colunete-cantos-vaos-sugestoes.md` (PR #950).

## Plano

1. **Vão livre na face só com a PERPENDICULAR que passa.** Em `vaosNoCanto` o ramo do vão livre também disparava
   com a parede ALINHADA de outra espessura (sondado: ponta tampada a 850 mm da ponta de uma colinear → vão de
   850). A decisão do usuário (04/12, "vão livre") foi para a ponta de frente para a FACE de uma parede que passa;
   a alinhada fica como estava antes do #950 (pontas soltas; o editor sugere o vão e o usuário decide).
   *Terminou quando:* teste sintético da alinhada sem vão + as 5 plantas iguais (ou cada diferença explicada).
2. **`comandosComLadoDaFolha` compara o lado normalizado.** Passava a abertura crua como `de`; com
   `hingeAtStart`/`swingReversed` ausentes, `undefined !== false` gerava um giro que ninguém pediu. Usar o mesmo
   padrão de `ladoDaFolhaNoModelo` (`?? true` / `?? false`). *Terminou quando:* teste com a abertura sem os campos.
3. **Aplicar tipo de esquadria passa pelo lado da folha.** `aplicarTipoDeEsquadria` do editor não usava
   `comLadoDaFolha`: aplicar um tipo de deslizar numa porta junto da ponta deixava a folha fora da parede.
   Nova `comandosParaAplicarTipoNoModelo(model, id, tipo)` em `utils/blueprintAplicarTipoDeEsquadria.ts` (o lote
   do tipo + os giros, um Ctrl+Z); o editor chama ela. *Terminou quando:* teste da função no kernel de verdade.
4. **JSDoc de `acabarJuncoes` volta para cima dela** (`cortarLadosAbertos` foi inserida no meio).
5. **Destaque da sugestão de vão não fica preso no número.** Fechar a sugestão N (É porta…) desmonta a linha
   sem `onMouseLeave`; o destaque ficava no índice e acendia a sugestão que passava a ocupar o lugar. Zerar o
   destaque quando a lista de sugestões muda. *Terminou quando:* teste do editor com duas sugestões.

Fora: Igualar e sobrado continuam sem a regra do lado da folha (decisão de 04/12, não está entre os menores).

## Estado

- [x] 1. **Não era defeito — ficou, documentado e preso por teste.** Restringir à perpendicular apagava, na
  prefeitura (planta sem porta desenhada), 3 vãos de 900 e 2 de 1260: a linha de parede que muda de 20 para 15 cm
  com o buraco da porta no meio. O comentário no código e o teste (`dxfVaoLivreNaFace`, alinhada → vão de 850)
  dizem isso agora. As 5 plantas saem iguais ao main. (O contador daquele ramo já não importa: desde o #950 as
  pontas soltas são recontadas no fim.)
- [x] 2. `comandosComLadoDaFolha` compara o lado normalizado — teste `blueprintLadoDaFolha` (rascunho sem os campos).
- [x] 3. `comandosParaAplicarTipoNoModelo` (tipo + giros, um lote); o editor chama ela — teste `blueprintLadoDaFolha`
  (porta de abrir junto da parede de 20 vira a de deslizar do tipo com a folha do outro lado).
- [x] 4. JSDoc de `acabarJuncoes` de volta em cima dela.
- [x] 5. O destaque guarda QUAL vão (`chaveDoVao`, as duas pontas), não o número da linha — teste do editor com
  três paredes na reta (fechar a Sugestão 1 em destaque não acende a que vira Sugestão 1).

## Verificação

- `npx vitest run dxf Dxf PainelImportarDxf blueprintLadoDaFolha blueprintModelosDeCorrer` (inclui `dxfPlantasReais`,
  só nesta máquina) + o teste do editor + `tsc`.
