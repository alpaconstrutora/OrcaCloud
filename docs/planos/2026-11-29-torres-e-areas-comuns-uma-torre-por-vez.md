# Torres & Unidades: uma torre por vez nas abas Torres e Áreas comuns (29/11/2026)

## Pedido literal

> na aba torres inves das torres estarem empilhadas, faca como na aba Unidades onde cada torre fica em um subaba propria,
> Faça o mesmo na aba Áreas comuns

## O que muda

- **`SeletorDeTorre`** (novo, `components/empreendimento/SeletorDeTorre.tsx`): o seletor "Torre" da aba Unidades
  extraído para um componente. Unidades, Vista da janela, Torres e Áreas comuns usam o mesmo.
- **Aba Torres**: em vez dos cards empilhados (recolhidos), o seletor (com 2 torres ou mais) e o card da torre
  escolhida, já aberto, com os Pavimentos dela. A escolha é a mesma das abas Unidades e Vista. Torre nova já fica
  escolhida. "Distância entre torres" continua no fim, por ser de pares de torres.
- **`TorreCard`**: `expandable={false}` agora mostra o corpo sempre aberto, sem a seta (único usuário é a TowerEditor).
- **Aba Áreas comuns**: seletor com as torres + "Empreendimento" (as áreas sem torre e as de torre já removida),
  com a contagem de cada uma. A tabela mostra só a escolhida; a área nova nasce na torre escolhida. Os cards de
  totais, a planilha (exportar/importar) e o rateio seguem do empreendimento inteiro. O agrupamento perde a opção
  "Torre" (padrão passa a Pavimento).

## Verificação

- Vitest: `TowerEditorSubAbas` (card por torre pelo seletor) e `AreasComunsSecao` (filtro, Empreendimento, nova na
  torre escolhida); tsc; `check-ui-standard.sh`.
- App real, Garden, só leitura: Torres e Áreas comuns com o seletor.

## Ajuste (29/11/2026, PR seguinte)

> faça a troca e aproveite para verificar por que na aba areas comuns aparece uma torre chamanda empreendimento 0

- **Por quê:** "Empreendimento" era a opção das áreas sem torre, posta sempre; o Garden não tem nenhuma (0), e ao
  lado do rótulo "Torre" parecia uma torre. Agora chama **"Sem torre"** e só aparece quando há alguma; o seletor só
  aparece com mais de uma opção (como em Unidades). Salvar uma área leva a tabela para a torre onde ela ficou.
- **A troca:** os cards de categoria somam só a escolha do seletor. "Área comum nas unidades" soma as unidades da
  torre (Sem torre: todas) e compara com o que o rateio daria a elas (as da torre + a parte das do empreendimento):
  "Faltam/Sobram X m² do rateio". Planilha e rateio continuam do empreendimento inteiro.
