# DXF: colunete da porta de correr, lado da folha, cantos, vãos e sugestões do editor (04/12/2026)

## Pedido original

> "1. qual porta?
> 2. porta de correr nao gerou colunete. veja print. Um ponto para o app identificar quando a porta cruzar uma parede a aberta deve ser do outro lado.
>
> Achados da revisão que deixei para depois:
> 1. Nomes como "0,80 x 2,10 m" não são lidos.: ok vou corrigir o nome
> 2. "h=2,10m" seria lido como largura. Vou nomear a porta também com altura. Porta de abrir 90x210
> 3. Quando bloco e camada dizem larguras diferentes, o bloco vence, mesmo que a camada bata com o vão. ok
> 4. O aviso de largura não respeita a região marcada no painel.. Explique melhor.
> Uma porta de correr que encosta na ponta da parede só pega a largura do nome se a camada for de . nao correr. nao entendi
>
> Outros problemas encontrados:
> 1. Vão onde nao era. veirifique o motivo
> 2. Falta de uniao em paredes de diferentes espessuas. veja print
> 3. defeito no canto da janela 15 ( ver print)
> 4. vão e ambiente gerado onde nao deveria veirifique o motivo"
>
> Sessão: 474ee34d-3a6b-4e16-992f-27603cb35d44 · 04/12/2026 (hora não registrada)

Pedidos posteriores (mesma sessão, 04/12/2026):

> "sugestão: Para evitar confusão sobre o que é importado sobre o que o app sugere. Serie interessante um
> checkbox para o usuário escolher que o app faça sugestão ou não. Como por exemplo dos vãos criados. Avalie"

> "a) vão livre
> b) VL19 fica sem nada
> c) também no editor"

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 04/12/2026 | As duas aberturas de 95 cm entre a ponta da parede de 15 cm e a face da de 20 cm (sem símbolo) | **Vão livre** na importação |
| 04/12/2026 | O vão de 2,10 m entre a J12 e a J10 (VL29 na tela; em 02/12 o usuário tinha apontado "J75 é vão") | **Nada** — lado aberto, sem vão e sem parede ("VL19" na mensagem = VL29, o único vão daquele print) |
| 04/12/2026 | A folha recolhida da porta de deslizar não pode atravessar parede: só na importação ou também no editor? | **Também no editor** |
| 04/12/2026 | Caixa para ligar/desligar as sugestões do app | Proposta aceita: "Sugerir vãos entre pontas soltas", ligada por padrão, por planta; bolinhas de ponta solta ficam sempre; o tracejado passa a dizer "Sugestão" |

## Diagnóstico (arquivo importado pelo usuário, baixado do storage — `tipo-limpa-v3-portas-de-correr.dxf`, só nesta máquina)

A simulação deste arquivo reproduz o rascunho salvo (282 paredes, 194 aberturas, nenhuma diferença), e os
rótulos da tela são a ordem dos comandos da importação.

- **PC17** (porta de correr ao lado da PT1): colunete de 5 cm desenhado entre a face da parede de 20 cm e o
  vão. O caminho da correr na ponta da parede (`vaosNoCanto`) não para na tampa do colunete — a porta come o
  colunete (750 em vez de 50 + 700). E a folha recolhe para o lado da parede de 20 cm, atravessando-a.
- **"Vão 1 · 2,10 m"**: sugestão do EDITOR (`vaosCandidatos`), não da importação. A parede de 15 cm termina,
  com tampa, a 95 cm de cada face da de 20 cm (acima e abaixo), sem símbolo; a importação deixa as pontas
  soltas e o editor liga as duas atravessando a parede de 20 cm.
- **J67/J61**: a parede horizontal da J1 nasce em `vaosNoCanto` (janela até a parede), DEPOIS de
  `acabarJuncoes` — as verticais (20 cm embaixo; 14 cm em cima, eixo 3 cm deslocado, alinhada pela face de
  fora) param na face dela e nunca são fechadas.
- **Canto da J15**: o bloco do canto (200 × 246) pareou como parede de 246 mm (face de baixo × linha do
  peitoril); a horizontal real começa depois dele.
- **VL29 + Ambiente 69**: os dois blocos de canto (200 × 295) viraram paredes de 295 mm e, colineares, foram
  emendados com um vão de 2.101 mm — que fecha um ambiente falso. No desenho o lado é aberto.

## Plano

1. **Blocos de canto não são parede** (J15, VL29): peça curta, sem abertura, colinear a uma parede mais
   comprida de OUTRA espessura com a qual divide uma face, encostada nela ou sobreposta → não é parede; o
   canto fica com as paredes reais. Confirmar por experimento que, sem os blocos, as duas paredes de 20 cm
   do VL29 não são emendadas por um vão de 2,3 m (decisão b) antes de escolher a regra.
   *Terminou quando:* teste sintético de cada canto + no v3: J15 em L limpo, nenhum vão/parede entre J12 e J10.
2. **Fechar as junções depois da janela até a parede** (J67): as paredes criadas em `vaosNoCanto` passam pelo
   fechamento de cantos. *Terminou quando:* teste sintético do T de três espessuras + J67/J61 ligadas no v3.
3. **Vão livre entre a ponta de parede e a face da perpendicular** (decisão a): ponta solta, com tampa, de
   frente para a face de uma parede que passa, a 40–150 cm, sem símbolo → a parede vai até o eixo da que passa
   com um vão livre na ponta. *Terminou quando:* teste sintético + as duas de 95 cm no v3, e nenhuma nova
   nas outras plantas sem conferir uma a uma.
4. **Correr na ponta da parede para na tampa do colunete** (PC17). *Terminou quando:* teste sintético + PC17
   com 700 e colunete de 50 no v3.
5. **Lado da folha de correr** (decisão c): função pura que diz se a folha recolhida (deslizar e embutida)
   cabe em cada lado — dentro da própria parede, sem cobrir outra abertura e sem passar por parede que
   encosta na face onde ela corre; troca o lado só quando o atual não cabe e o outro cabe. Usada na
   importação e no editor (inserir, mover, mudar o modelo). *Terminou quando:* testes da função + PC17
   recolhendo para o lado da parede de 15 cm + teste do editor.
6. **Sugestões do editor**: (a) sugestão de vão nunca atravessa parede; (b) caixa "Sugerir vãos entre pontas
   soltas" nas opções de exibição, ligada por padrão, guardada por planta — desligada, some o tracejado e a
   lista; bolinhas de ponta solta ficam; (c) o tracejado diz "Sugestão · 2,10 m". *Terminou quando:* testes
   da função de sugestão + teste do editor com a caixa.
7. **Régua das plantas reais**: o v3 entra; a asserção de 02/12 "J75 é vão" vira "nada ali" (decisão b);
   PC17, J67, J15 e as duas de 95 cm. Comparar antes × depois nas 5 plantas (abertura por abertura, pontas
   pela geometria) e justificar cada diferença.

## Estado

- [x] 1. Blocos de canto (`semBlocosDeCanto`: mais curto que grosso, mais grosso que a parede que continua, cobre a
  faixa dela, espessura que nenhuma parede > 1 m tem) + lado aberto de recuo (`cortarLadosAbertos`: vão com janela
  nas duas laterais). Conferido nas 5 plantas: saem VL29 e 5 recuos iguais (tipo v2/v3, prefeitura); pilar 250 × 300
  da prefeitura e toco 500 × 150 do tipo ficam (régua).
- [x] 2. Duas passadas de `acabarJuncoes` depois de `vaosNoCanto` (J67).
- [x] 4. Janela/correr até a parede param na tampa (`aparadaNosColunetes` em `vaosNoCanto`): PC17 750→700, J15 1500,
  e janelas 1365/1230/950 → 1200/1200/900 no tipo e na prefeitura (= símbolo entre as tampas, conferido).
- [x] 3. Vão livre na face (`vaosNoCanto`, ramo da perpendicular que passa, sem nenhum traço de esquadria): ponta solta
  TAMPADA, parede de verdade, 60–150 cm e dentro do teto `vaoLivreMaxMm`. Mínimo de 60 cm (decisão minha: 47 cm
  entre peças na empresa não é passagem). Efeito: tipo/v2/v3 +4 (as duas do print + 2 iguais na área de serviço),
  empresa +2, prefeitura +45 (planta SEM porta desenhada: os buracos de porta entre ponta e face; pontas 127→75).
- [x] 5. Lado da folha (`ladoQueCabeDaFolha` em `utils/blueprintFolhas.ts`): não cabe = sai da parede (a que continua
  na reta vale), cobre outra abertura, passa por outra parede (de face: a encostada na face; embutida: a que chega
  ao eixo). Troca a ponta, depois a face. Importação: `ladoDasFolhasDeCorrer` no fim (v3: 9 de 20 de deslizar
  trocaram — conferidas a PC17, a de 1,00 m no canto e uma de face, que foi para a face onde a folha está desenhada).
  Editor (`comandosComLadoDaFolha`, mesmo lote/um Ctrl+Z): inserir, fechar vão, mover, redimensionar, trocar tipo
  e modelo. Girar/espelhar à mão NÃO é corrigido (decisão minha: o usuário escolheu o lado). Igualar e sobrado
  ficam de fora.
- [x] 6. Sugestões do editor: busca extraída para `utils/blueprintVaosEntrePontas.ts` (`vaosEntrePontas`), que não
  sugere vão atravessando parede; caixa "Sugerir vãos entre pontas soltas" (Vista › Exibir e Preferências, item
  `planta.exibir.sugerirVaos`, preferência do USUÁRIO como as outras de exibição — não por planta; ligada por padrão);
  desligada some o tracejado e a lista, as bolinhas ficam; rótulo "Sugestão N · X m" no desenho e na lista (o número
  ficou: é o que liga a linha da lista ao tracejado — decisão minha).
- [x] 7. Régua (`dxfPlantasReais`): tipo v3 entra (PC17 700 e lado da folha, J67/J61 ligadas, J15 1500, VL29 e
  os recuos sem nada, nenhuma espessura > 220, as duas de 95 cm); tipo: porta de 700 entre tampa e colunete fica
  (o toco 500 × 150 ao lado da vertical não é bloco); prefeitura: o pilar 250 × 300 não é engolido pelo vão; a
  asserção de 02/12 "J75 é vão" virou "nada" (decisão b). Comparador antes × depois (origin/main), 5 plantas:
  - tipo/v2/v3: correr 1775→1700 (= símbolo P13 entre as tampas), PC17 750→700 (+ a cópia no v2/v3), janelas
    1365/1230/950/1501 → 1200/1200/900/1500 (= símbolo entre as tampas), recuos 2101/2501 saem, +4 vãos de 950;
  - prefeitura: 3 recuos (2500/2100/2101, janelas J8 dos dois lados) saem; janelas 1365/1230 → 1200; +1 vão de
    1700 (bloco de cruzamento 350 × 150 tirado: buraco sem nada); +45 vãos livres na face (sem porta desenhada);
    1 ponta nova real (toco de 7,5 cm aparado pelo rabicho);
  - empresa: a "parede de 275" de 2,5 m (dois montantes 75 × 275 emendados) some, o vão de 2400 fica na parede
    de 5 cm no mesmo lugar; +2 vãos livres (1100 e 671).
  - Contador `resumo.pontasSoltas` segue acumulado (as passadas extras só descontam o que fecham).

## Revisão final (revisor novo, 04/12/2026)

Corrigidos (cada um com teste que falhou antes):
- **Contador de pontas soltas mentia** ("todas encostam" no v3 com 19 soltas): agora é contado no resultado final,
  com a regra da bolinha do editor (ponta que não toca o eixo de outra parede, 5 mm) — `dxfLadoAbertoDoRecuo`.
- **Pilar rente à face sumia como bloco de canto** (250 × 250; 200 × 300): o bloco agora exige evidência — o
  símbolo de uma esquadria perpendicular terminando nele, ou a peça lida também deitada (os montantes da
  empresa). As 5 plantas saem idênticas — `dxfLadoAbertoDoRecuo`, `dxfPlantasReais` (empresa sem parede de 275).
- **T grosso pela outra face trocava a folha de lado**: a parede-obstáculo é o retângulo entre as pontas, sem tampa
  redonda — `blueprintLadoDaFolha`.

Menores deixados para depois:
- O vão livre na face também dispara com a parede colinear de outra espessura (sondado: 850 mm), e o contador
  daquele ramo descontava 1 (agora irrelevante: o contador é recontado no fim).
- `comandosComLadoDaFolha` passa a abertura crua como `de` (o modelo já normaliza `hingeAtStart`/`swingReversed`
  ao carregar — sem efeito hoje).
- "Aplicar tipo de esquadria" no editor não passa pelo lado da folha.
- O JSDoc de `acabarJuncoes` ficou separado da função por `cortarLadosAbertos`.
- Destaque da sugestão de vão pode apontar para a vizinha depois de fechar uma (anterior a esta frente).

## Verificação

- `npx vitest run dxf Dxf PainelImportarDxf` (inclui `dxfPlantasReais`, só nesta máquina) + testes do editor tocados.
- Na tela: reimportar o v3 e conferir PC17, J67/J61, J15, o lado aberto entre J12 e J10, as duas de 95 cm.
