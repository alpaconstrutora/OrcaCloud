# Torres e Unidades — compactar os espaços verticais

## Pedido original

> Empreendimento > torres e unidades: Compactar espaços verticais:
> 1. Usar como referencia a distando do padding da barra de abas. Aplicar o mesmo espaçamento na sub barra de abas
> 2. Transformar em dashcard como ja foi pedido antes (Total geral; Unidades; Área privativa; Área comum; Área total)
> 3. Compactar botões da barra de botões para caberem em apenas uma linha

> Durante o plano: "5 cards" e "cards compactos". Sessão VS Code · 29/11/2026 (com print da aba Unidades do Garden).

## Decisões

| Decisão | Por quê |
|---|---|
| Card da aba Torres & Unidades `p-6` → `p-2` (só com sub-abas; unidade única segue `p-6`); `TowerEditor` `space-y-6` → `space-y-3`; seções `p-5 space-y-4` → `p-3 space-y-3` (TowerEditor, AreasComunsSecao, TerrenoSecao) | o padding da barra de abas é `p-2` e o espaço até o conteúdo, `mb-3` |
| Total geral = 5 `KpiCard size="xs"` (Total geral, Unidades, Área privativa, Área comum, Área total) numa fileira `flex-wrap gap-2` | "cards compactos": §4.6, h-9; a explicação da área comum/total vai no `title` |
| Barra numa linha: Agrupar com `direcaoSoIcone`; Exportar/Importar só ícone (`aria-label` "Exportar planilha"/"Importar planilha"); "Ordem na Planta" → "Planta" com opções Posição/Setas/Arrasto (a explicação no `title`); "Gerar a partir dos pavimentos" → "Gerar dos pavimentos"; busca `min-w-[140px]` (cresce com a tela) | medido no Garden em 1663 px com o menu lateral aberto: barra de 82 → 36 px |

## Estado

- Conferido no app (Garden, só leitura, 0 escrita, 0 erro): sub-abas a 8 px do card; cards em 36 px; barra em 36 px (uma linha) com o menu lateral aberto.
