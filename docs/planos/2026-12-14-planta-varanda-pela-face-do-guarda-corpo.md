# Planta: ambiente da varanda pela face interna do guarda-corpo

## Pedido original

> "Encontrei um erro: quando o ambiente tem varanda, o ambiente esta sendo criado pelo eixo da varanda e nao pela face
> interno como todos os outros ambientes" (14/12/2026, com print de um estudo real)

## Causa (medida no caso real)

- O kernel deriva todo ambiente nos EIXOS. As contas já descontam a face: `paredesDaArea` põe o guarda-corpo com a
  espessura dele, e a área útil da varanda já sai pela face.
- Na tela, o preenchimento do ambiente é o anel de eixo. A parede, pintada por cima, cobre a meia espessura, e o azul
  para na face dela.
- O guarda-corpo é só traço (duas linhas e balaústres), então o azul atravessava a faixa até o eixo. No print, o azul
  passa da linha de dentro da faixa e vai até o meio dela.

## Conserto

- `recortarForaDosGuardaCorpos` (BlueprintCanvas) recorta o contexto fora da faixa de cada guarda-corpo do nível.
  - É a mesma faixa do PDF e do DXF (`tracosSimplesDoGuardaCorpo`); sem espessura, usa a nominal, como a área útil.
  - Faz um `clip` por faixa, para que a sobreposição de duas faixas no canto também fique de fora.
  - O corrimão não recorta.
- É usado no laço "Ambientes derivados" (que inclui a trama humanizada e a hachura de material) e no realce da
  ferramenta Ambiente.
- Kernel, contas e saídas não mudam.

## Verificação

- [x] `__tests__/blueprintCanvasAmbienteNaFaceDoGuardaCorpo.test.ts`: 5 testes, vermelho (função inexistente) →
      verde.
- [x] tsc 0; vizinhos (canvas, guarda-corpo, área, editor): 12 arquivos, 113 testes verdes; check-ui-standard limpo.
- [x] PR #1098, CI verde (o 1º vermelho era real: o registro de chamadas do canvas — o recorte passou a só salvar o contexto com guarda-corpo; o 2º, o intermitente do PainelVersoes), squash 06cd59a, domínio em 06cd59a.
- [ ] Conferência visual no Garden, só leitura (`draft_saved_at` igual antes e depois).
