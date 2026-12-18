# Janela e porta sem folhas declaradas aparecem no 3D

## Pedido original

> as janelas nao estao sendo geradas no 3d?

> Sim. Pode desenhar

Data: 18/12/2026

## Causa

O 3D só montava caixilho, folha e vidro da abertura com `configuracao` (folhas declaradas). A janela nasce sem folhas, e o importador também não as declara: ficava só o furo na parede.

## Feito

- `comFolhasParaO3d` (`utils/blueprintFolhas.ts`): janela e porta de abrir sem folhas saem no padrão de `configuracaoPadrao` (2 de correr; 1 de abrir, fechada). A configuração declarada vence.
- Só no desenho do 3D: nada é gravado; planta, fachada, quantitativo e orçamento não mudam.
- Uma malha por material em cada abertura (antes, uma por peça).

## Fora

- Porta de correr sem folhas (modelo de deslizar ou embutido) segue só com o vão.
