# Espelho de Vendas: status em KpiCard e botões no cabeçalho

## Pedido original (28/11/2026)

> 1. transformar a barra Status das unidades em dashcard padrao do app. oculpa menos espaço vertical.
> 2. mover botões sync do comercial e publicar para o topo ao lado do botão ver estudo

## Itens

1. **KpiCard (guia §4).** O cartão "Status das unidades" tinha título, quatro contagens, barra empilhada e linha de VGV.
   Virou uma fila de 5 `KpiCard`:
   - VGV, com legenda "A vender (tabela)", ou "Vendido · a vender" quando há vendido;
   - Disponíveis, Reservadas e Vendidas, com "% das vendáveis";
   - Vendidas mostra "N sem negociação registrada" quando houver;
   - Permutadas, com "Fora do VGV · N não vendáveis".
   - A regra do VGV fica no `title` do card. Sai o `StatusPill` local.
2. **Botões no cabeçalho.**
   - `EmpreendimentoDetail` ganhou um espaço (`acoes-da-aba`) antes de "Ver Estudo".
   - O `EspelhoVendasTab` recebe esse espaço (`acoesNoTopo`) e põe "Sync do Comercial" e "Publicar" lá por `createPortal`.
   - Sem o espaço (outra tela que monte a aba), os botões ficam no alto da própria aba.
   - Nas outras abas o espaço fica vazio (`empty:hidden`).

*Pronto quando:* os 2 testes novos em `EspelhoVendasAgrupar.test.tsx` passam (KPIs; botões no espaço do cabeçalho ou no alto
da aba) e os de `EmpreendimentoDetail*` também; tsc limpo; check-ui limpo nos dois arquivos.

## Estado
- [x] Código e testes (22 verdes)
- [x] Navegador (Garden, 1600 px): KPIs numa linha de 78 px ("VGV R$ 24.999.997 · Disponíveis 33 (87%) · Reservadas 5 (13%)
  · Vendidas 0 · Permutadas 0, Fora do VGV · 5 não vendáveis"); "Sync do Comercial" e "Publicar" na mesma linha de "Ver
  Estudo"; nenhum botão no espaço em Visão Geral e Documentos. Efeito: com mais 2 botões, "· Edifício Residencial" desce
  para a 2ª linha do título em 1600 px.
- [ ] Publicação
