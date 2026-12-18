# Aplicar o modelo de parede a várias paredes

## Pedido original

> outro ponto,. veja neste print que selecionei a camposicao da parede. Tenho que fazer isso parede por parede ou tem como definir o tipo de parede e atualizar todas as paredes do projeto, da unidade, da torre etc?

Depois da proposta (18/12/2026):

> voce Pode criar esse botão assim, porem pergunte ou usuário se ele quer ou nao aplicar nas paredes que ja tem modelo aplicado

## O que entra

- Botão **Aplicar a várias paredes**, no painel da parede, junto do modelo. Abre a gaveta padrão sem véu: a planta fica à vista.
- **Modelo**, **Onde** (pavimento, unidade, torre, projeto todo), **Quais** (externas, entre unidades, entre unidade e área comum, internas, sem ambiente) e **Espessura** atual.
- As paredes escolhidas do pavimento aberto ficam destacadas na planta, sem virar seleção: Delete não as apaga.
- Ao aplicar, se alguma já tem composição, o app pergunta: trocar também, ou só as outras. Um Ctrl+Z desfaz tudo.

## Regras

- Cópia do pavimento tipo e de grupo não entra: segue a origem.
- Parede curva e cortina de vidro ficam de fora.
- Em **Pavimento**, a parte da outra torre (travada na planta) fica de fora. Nos outros lugares a escolha é explícita e ela entra.
- Ambiente aberto para o exterior (varanda, área técnica sem parede de um lado) conta como lado de fora: a parede entre ele e o quarto é externa, e a face externa do modelo vai para o lado dele.

## Onde

- `utils/blueprintAmbienteAberto.ts`, `utils/blueprintParedesDoModelo.ts`
- `components/blueprint/GavetaModeloEmVariasParedes.tsx`
