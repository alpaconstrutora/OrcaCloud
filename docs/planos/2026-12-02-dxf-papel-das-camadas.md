# DXF: o papel de cada camada — parede, janela, porta, guarda-corpo, muro (02/12/2026)

## Pedido

> "pergunta: A geração de paredes lê as camadas e o que estiver selecionado é gerado parede, correto?
> Podemos fazer a mesma logica com portas, janelas, guarda corpo, escada etc?"

Proposta aceita ("sim"): cada camada da lista ganha um campo "vira" — Parede, Janela, Porta,
Guarda-corpo, Muro ou nada —, pré-preenchido pelo nome; começar por guarda-corpo, muro e a escolha
de camada para janela e porta. Escada fica para uma segunda etapa.

## Como é hoje (medido no código e na prancha da prefeitura)

- **Parede:** só as camadas marcadas na lista ("Camadas de parede").
- **Janela:** NÃO usa a lista. `aberturasDoDxf` aceita símbolo de janela de qualquer camada cujo
  NOME (ou o do bloco) casa `NOME_DE_JANELA` (`janela|window|esquadr|jan`). Prefeitura: 120 janelas
  da camada `JANELAS`.
- **Porta:** pelo ARCO (de qualquer camada) ou bloco com nome de porta; porta de correr só com camada
  ou bloco casando `NOME_DE_PORTA`. A prefeitura não tem porta desenhada (0 portas).
- **Guarda-corpo, muro, escada:** ignorados. O kernel já tem `AddGuardaCorpo`, `AddMuro`, `AddEscada`.
- Na prefeitura: `GUARDA CORPO` — 77 traços, TODOS em par (30–90 mm entre as linhas); `TOP - MURO` —
  79 traços, 72 SEM par (linha simples do contorno do lote); `ESCADA` — bloco "ESCADA - 19 ES".

## Decisão

1. **Papel por camada** (`PainelImportarDxf`): a lista de camadas troca a caixinha por um seletor
   "vira": Parede · Janela · Porta · Guarda-corpo · Muro · — . Pré-preenchido: parede pelo palpite de
   hoje (`palpiteDeCamadas`), janela por `NOME_DE_JANELA`, porta por `NOME_DE_PORTA`, guarda-corpo por
   nome (`guarda.?corpo|parapeito|corrim`), muro por nome (`muro`). O resto: nada. A pessoa corrige.
   `camadas` (as de parede) continua sendo o que já é — o desenho guardado e o "camadas que faltam"
   não mudam.
2. **Janela e porta pela camada escolhida:** `aberturasDoDxf` recebe as camadas de janela e de porta;
   a evidência "a camada declara janela/porta" passa a ser "a camada está marcada como janela/porta".
   Nome de BLOCO continua valendo como hoje. Arco de porta continua de qualquer camada (é como o
   projeto real da empresa acha as 34 portas). Sem marcação nenhuma, cai no nome — igual a hoje.
3. **Guarda-corpo:** os traços da camada pareados como faces (`parearFaces`, 20–200 mm) viram o eixo;
   traço sem par vira guarda-corpo pela própria linha. Um `AddGuardaCorpo` por trecho reto
   (`GUARDA_CORPO`, altura padrão do tipo, material padrão), no pavimento ativo.
4. **Muro:** traço simples vira muro pelo eixo; par de faces (50–500 mm) vira muro pelo eixo do par,
   com a espessura medida. Um `AddMuro` por trecho reto (`ALVENARIA`, altura e espessura padrão do
   kernel quando simples).
5. **Contagem no painel** antes de gerar: "N guarda-corpos · N muros", e entram no MESMO lote das
   paredes (um desfazer só). Região marcada (P2.38) vale para eles também.
6. **Escada:** fora desta etapa — o desenho dá degraus e bordas, mas largura, sentido e patamar
   precisam de leitura própria; conferir no bloco antes de prometer.

## Pronto quando

- Prefeitura: guarda-corpo e muro aparecem na planta onde estão no desenho; janelas continuam 120
  com `JANELAS` marcada como Janela; projeto antigo da empresa idêntico (portas 34, janelas 42).
- Desmarcar o papel de uma camada tira o que ela gerava; marcar uma camada sem nome de janela como
  Janela faz os símbolos dela valerem.
- `check-ui-standard.sh` limpo no painel; testes do papel por camada e dos geradores.

## Itens

- [x] 1 — papel por camada no painel (seletor, pré-preenchimento, contagem)
- [x] 2 — janela/porta pela camada escolhida em `aberturasDoDxf`
- [x] 3 — guarda-corpo pela camada
- [x] 4 — muro pela camada
- [ ] 5 — escada (etapa 2, depois de conferir o bloco)

## Medido (02/12/2026)

- Prefeitura: guarda-corpo 42 trechos (189 m; 30 dos pares a 30–200 mm, 12 em linha simples), muro 77
  trechos (560 m; 73 em linha simples — o contorno do lote —, 4 em par de 200 mm, a divisa do meio).
  Conferido em imagem sobre as paredes: guarda-corpo nas varandas e na frente das janelas de piso a teto.
- Com os papéis pré-preenchidos pelo nome: prefeitura 461 paredes, 120 janelas, 116 vãos; projeto antigo
  339 paredes, 34 portas, 42 janelas, 80 vãos — idênticos ao caminho sem papéis.
- O seletor nasce `h-9` (padrão de campo do app); `check-ui-standard.sh` e `campoAlturaGuard` limpos.
