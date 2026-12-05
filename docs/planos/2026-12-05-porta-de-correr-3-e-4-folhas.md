# Porta de correr de 3 e 4 folhas (05/12/2026)

## Pedido original

> Crie portas de correr de 3 e 4 folhas

Decisões do usuário (pergunta de 05/12):

- 3 folhas: **3 de correr, 3 trilhos** (as três correm, cada uma no seu trilho, empilham num lado).
- 4 folhas: **4 de correr, 4 trilhos**.

## O que já existia

O kernel já guarda porta de correr com até 6 folhas (`configuracao`, modelo "de correr", 0.110.0), e o
painel "Folhas" já acrescenta/tira folha. Faltava: (1) escolher 3 ou 4 folhas ao INSERIR; (2) o desenho —
as folhas de correr alternavam em DOIS trilhos, então a 1ª e a 3ª caíam no mesmo trilho.

## O que muda

1. **Desenho (planta, PDF, DXF e 3D)** — porta de correr (`sliding`) com 3+ folhas de correr: uma folha
   por trilho, na ordem a partir da ponta da dobradiça (telescópica). Folha fixa segue no eixo. Porta de
   correr de 2 folhas, fixa + correr e janelas: desenho idêntico ao de hoje.
   - Planta: trilhos espalhados por ±`meia × min(0,6; 0,15 × n)`.
   - 3D: caixilho com profundidade `min(n × 35 mm, espessura da parede)`; folha de `min(35, prof/n)`.
2. **Menu Esquadrias** — dois itens novos: "Porta de correr de 3 folhas" e "de 4 folhas".
3. **Barra ao inserir** — o seletor "Modelo" ganha "De correr — 2/3/4 folhas" (um seletor só). Escolher
   3 ou 4 folhas com largura menor que a do modelo sobe a largura para 2,40 m (3) / 3,20 m (4); as duas
   entram na lista de larguras.
4. **Abertura já inserida** — a quantidade continua no painel "Folhas" (+ Folha / ×), um lugar só
   (`feedback_uma_operacao_um_lugar`): ao passar de 2 para 3 folhas de correr, o desenho já vira 3 trilhos.

5. **Importação DXF pelo nome** (2º pedido do mesmo dia: *"Implemente: importação de DXF não reconhece o
   nome '3 folhas' ou '4 folhas'"*): "3 folhas", "três folhas", "4 folhas", "quatro folhas", "PC-4FOLHAS" no
   nome (bloco antes de camada, a hierarquia de sempre) → porta de correr de folhas com esse número
   (`folhasDeCorrerPeloNome`, `camposDaCorrerImportada`). Sem número no nome, a largura, como antes.

## Fora

- Janela de correr de 3+ folhas: continua em dois trilhos alternados (pedido é de porta).

## Estado

- [x] Desenho telescópico (planta + 3D) — `__tests__/blueprintCorrerTresEQuatroFolhas.test.ts`
- [x] `camposDoModeloDeCorrer(modelo, folhas)` + menu + barra — `BlueprintEditor.test.tsx` ("4 folhas no menu")
- [x] Nome "3/4 folhas" no DXF — `__tests__/dxfModeloDeCorrer.test.ts`
- [ ] tsc, testes de folhas/modelos/editor, CI, merge, produção
