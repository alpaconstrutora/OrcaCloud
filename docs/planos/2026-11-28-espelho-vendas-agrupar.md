# Empreendimento › Espelho de Vendas: Agrupar + classificação + recolher/expandir + ajuste de largura

## Pedido original (28/11/2026)

> implemente na aba espelho de vendas filtro grupo na tabela + classificação + expandir/recolher + ajuste automatico
> de largura de coluna

## Leitura

A tabela do espelho não agrupava nem ordenava. **Classificação** foi lida como as duas coisas:
- Crescente/Decrescente dos grupos, como nas Unidades (#745);
- cabeçalho clicável nas colunas de dado, porque sem agrupamento não havia como ordenar.

## Itens

1. **Funções puras** em `utils/espelhoVendasGrupos.ts`:
   - `agruparEspelho` agrupa por:
     - Publicar e Vendável ("sim" primeiro);
     - Torre e Pavimento, ou Quadra no Lote;
     - Área privativa, Dormitórios, Vagas e Banheiros (numéricos, com singular/plural);
     - Status (Empr.), na ordem do ciclo, e Status (Comercial), pelo texto da coluna.
   - O total de cada grupo é a soma do preço de tabela.
   - `ordenarEspelho` ordena pela coluna:
     - ordem natural pt-BR;
     - vazio sempre por último;
     - Status na ordem do ciclo;
     - no empate, a ordem do serviço.
   - *Pronto quando:* `__tests__/espelhoVendasGrupos.test.ts` passa. ✅
2. **Tela** (`components/empreendimento/EspelhoVendasTab.tsx`):
   - barra com `AgruparControles` (abre sem grupo, como era) e o botão de ajustar largura (`cols.autoFit()`);
   - `LinhaDeGrupo` entre as linhas;
   - cabeçalho ordenável: asc → desc → ordem original, com `aria-sort`;
   - `useResizableColumns` com `<colgroup>`, alça nos cabeçalhos e espaçador antes de Ações;
   - cabeçalho e divisórias no padrão §6.11.
   - A linha virou `renderLinha`, sem mudança de comportamento.
   - Agrupamento, ordem e larguras ficam no navegador.
   - *Pronto quando:* `EspelhoVendasAgrupar.test.tsx` e `EspelhoVendasVendavel.test.tsx` passam e o `check-ui-standard.sh`
     fica limpo. ✅
3. **Guia §6.12:** entrada de 28/11/2026. ✅

## Estado
- [x] Itens 1–3
- [x] Navegador (Garden, 43 unidades, sem gravar): 11 opções no Agrupar; Unidade asc → desc → volta à ordem original; Torre → "Torre A 17 R$ 9.686.812" e "Torre B 26 R$ 15.313.185" (preço do Comercial — no Garden nenhuma unidade tem preço no cadastro; total por u.price dava R$ 0,00, corrigido); recolher todos 0 linhas, expandir 43; ajustar largura 1435 → 1341 px
- [ ] Publicação

## Achado fora do escopo (não mexido)
O cartão "Status das unidades" mostra "VGV: —" e "A vender (tabela): —" no Garden: `vgvDoEspelho` (`lib/salesAnalysis.ts`) lê `u.price` da unidade, e o preço mora no Comercial (38 publicadas com preço, 0 unidades com preço). Já era assim antes deste PR.
