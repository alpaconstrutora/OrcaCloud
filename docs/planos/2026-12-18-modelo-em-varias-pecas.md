# Aplicar o modelo a várias peças: os demais componentes

## Pedido original

> Da mesma forma que fizemos com as paredes, em escolher um modelo para unidade pavimentos e torre, gostaria de fazer para os demais componentes como portas e janelas e demais componentes

## Entregas

1. **Portas e janelas** (esta).
2. Móveis e louças, guarda-corpos, muros, vagas e escadas. O botão que hoje aplica às peças sem modelo do projeto todo passa a ser este.
3. Pilares, vigas e lajes; telhado; piso, forro e revestimento (por ambiente).

Em todas: as peças escolhidas ficam destacadas na planta, o app pergunta antes de trocar o modelo de quem já tem, e um Ctrl+Z desfaz tudo.

## Portas e janelas

- Botão **Aplicar a várias janelas** (ou portas), no painel da esquadria. Desligado, diz por quê.
- Entram só as do mesmo tipo da peça (janela, porta de abrir, de correr, de deslizar). **Quais** separa por medida e começa na medida da peça.
- O modelo entra inteiro: largura, altura, peitoril, folhas, vidro e material. O resumo diz quantas mudam de medida.
- A que não comporta a medida (parede curta ou baixa, outra abertura no caminho) fica como está, sem destaque, e o resumo diz quantas são. O vão cresce a partir do começo dele, como ao mudar a medida de uma só.
- Cópia do pavimento tipo e de grupo não entra: segue a origem.

## Um comando só

Numa peça por vez, aplicar um modelo a 34 janelas de um prédio real levava 17 s. `EditMany` (kernel) executa as edições das peças no mesmo desenho e recalcula os ambientes uma vez. Não muda o formato gravado: a versão do kernel não sobe.

## Onde

- `utils/blueprintAplicarEmVarias.ts` (lugar e ambientes, comum), `utils/blueprintEsquadriasEmVarias.ts`
- `components/blueprint/GavetaAplicarEmVarias.tsx` (comum), `GavetaModeloEmVariasParedes.tsx`, `GavetaModeloEmVariasEsquadrias.tsx`
