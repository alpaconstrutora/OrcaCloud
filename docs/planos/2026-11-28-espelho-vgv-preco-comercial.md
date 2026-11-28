# Espelho de Vendas: VGV pelo preço de tabela do Comercial

## Pedido original (28/11/2026)

> Um ponto que já estava errado antes e não mexi: corrigir

(O ponto: no Garden, o cartão "Status das unidades" do Espelho de Vendas mostrava "VGV: —" e "A vender (tabela): —".)

## Causa (conferida no banco)

`vgvDoEspelho` (`lib/salesAnalysis.ts`) somava `empreendimento_units.price`. No Garden:
- 0 das 43 unidades têm preço no cadastro do empreendimento;
- 38 estão publicadas e têm preço em `commercial_properties`, onde a Tabela de Preços grava.

## Correção

- Unidade publicada cujo imóvel no Comercial tem preço: vale o preço do Comercial.
- Unidade sem vínculo, ou com o imóvel sem preço: vale o preço da unidade, como antes.
- A mesma função alimenta o Acompanhamento do Imovib (`imovibRealizadoService`), que passa a ver o mesmo VGV.

*Pronto quando:*
- o novo caso em `__tests__/salesAnalysis.test.ts` passa, e os de antes seguem iguais;
- no Garden, o cartão mostra o VGV igual à soma dos grupos por torre.

## Estado
- [x] Código e testes (46 verdes, tsc limpo)
- [x] Navegador (Garden): "VGV: R$ 24.999.997 · A vender (tabela): R$ 24.999.997" = Torre A R$ 9.686.812 + Torre B R$ 15.313.185
- [ ] Publicação
