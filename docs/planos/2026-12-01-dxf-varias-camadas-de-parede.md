# Importar do DXF: várias camadas de parede numa importação só

## Pedido original

Sessão de 30/11–01/12/2026 (Claude Code, VS Code). Depois do diagnóstico da planta
"Planta 30/11/2026" (fundo `AR_PREFEITURA_R15 - COMUNICADO 09 - 22-04-26 limpa.dxf`),
em que só a camada `Parede 20cm` tinha sido importada e as 1.241 linhas de
`Parede 15cm` (≈412 m de parede) ficaram de fora:

> o usuario tem que importar tantas vezes quanto forem as larguras das paredes?

> ficou muito ruim. impossivel o usuario saber quantas camadas existem e quantas vezes ele tem que importar

Pedido seguinte, 01/12/2026 (mesma sessão), depois de gerar as duas camadas na "Planta 01/12/2026":

> Ficaram poucas paredes de fora, Verifique o motivo

## Causa

`PainelImportarDxf` tinha **um** `<select>` de camada: cada importação lia uma
camada só. Nada na tela dizia que existiam outras camadas de parede, nem depois
de importar. O desenho guardado (P2.38) lembrava uma camada só.

## Itens

1. **Várias camadas numa importação** — o campo "Camada de parede" vira lista de
   marcar. Pareamento de faces POR camada (faces de camadas diferentes não se
   pareiam), duplicadas tiradas no conjunto, símbolos de esquadria procurados
   fora de TODAS as camadas de parede, destaque no fundo para todas.
   *Pronto quando:* teste com DXF de duas camadas de parede gera as paredes das
   duas num `Importar` só.
2. **Palpite inicial** — já marcadas as camadas cujo nome diz parede
   (`parede`, `alvenaria`, `wall`); sem nenhuma, a de mais traço (o palpite antigo).
   *Pronto quando:* teste de `camadasDeParedePeloNome` + no DXF real as duas
   camadas `Parede 15cm`/`Parede 20cm` chegam marcadas.
3. **Desenho guardado lembra as camadas** — `DesenhoDaPrancha.camadas` (o
   `camada` antigo segue lido); gerar de novo a partir da prancha regrava a lista
   com as camadas já geradas.
   *Pronto quando:* teste do panel/serviço + regravação chamada após importar da prancha.
4. **Prancha já importada avisa o que falta** — o aviso verde lista as camadas
   com nome de parede que ainda não foram geradas e oferece "Gerar as que faltam"
   (abre com só essas marcadas, para não duplicar as que já entraram).
   *Pronto quando:* teste do painel com desenho guardado de `Parede 20cm` mostra
   `Parede 15cm` faltando e o botão abre com ela marcada.

## Andamento

- [x] 1 · [x] 2 · [x] 3 · [x] 4 — `__tests__/dxfVariasCamadas.test.ts` (5) e
  `__tests__/components/PainelImportarDxf.test.tsx` (2 novos, 3 ajustados ao campo novo).
- Prova no DXF real da prancha (desenho guardado baixado do storage, mesmo código do painel):
  `Parede 20cm` sozinha → 178 paredes / 93 aberturas (idêntico ao que está salvo no estudo);
  palpite marca `Parede 20cm` + `Parede 15cm`; a prancha antiga aponta `Parede 15cm` como faltando;
  as duas juntas → 401 paredes, 1.227 m, 174 aberturas; pontas soltas 324 (eram 219 + 280 = 499
  em duas importações separadas — os cantos entre camadas agora fecham).
- Não conferido em tela (Chrome desconectado na sessão).

## Item 5 — paredes com o par certo que não viravam parede (01/12/2026)

*Causa medida* (cruzando cada traço das camadas de parede com as paredes geradas): 112 traços,
≈199 m, sem parede nenhuma. Dois defeitos de `parearFaces`, ambos de comparar `off`/`u` de faces
diferentes em vez de geometria:

1. **Emenda de ±90°.** Vertical 0,04 mm torta desenhada ao contrário cai do outro lado da direção
   canônica: `off` e intervalo com sinal trocado; par a 200 mm parecia a 3,26 km.
2. **Origem distante.** O DXF está a 1,6 km da origem: 0,0006° entre faces vira 7 mm na espessura
   (200 → 207) e 9 mm nas pontas.

*Correção:* o trecho de B é projetado em A e a distância é medida pelo pé da perpendicular, nas
pontas do trecho comum; o eixo nasce dos meios; o consumo de B é anotado no referencial de B.

*Pronto quando:* teste com as coordenadas reais do arquivo falha no main e passa
(`__tests__/blueprintVetor.test.ts`); no DXF da prefeitura as duas camadas dão 412 paredes /
1.334 m / 190 aberturas (eram 401 / 1.227 m / 174); ausentes caem de ≈199 m para ≈59 m.

- [x] 5 — feito. Os ≈59 m restantes são do DESENHO, não do leitor: face com o par em outra camada
  (`TOP - MURO` ≈14 m; `Parede 20cm`×`Parede 15cm` ≈5 m), par desenhado só em pedaços, linha única.
  No projeto antigo da empresa (a 4 km da origem): 558 → 565 paredes; grade de vaga que saía "100 mm"
  agora sai com a medida real, 50 mm (continua fora pelo filtro "Só as principais").

## Item 6 — "importei novamente. Algumas paredes ainda ficaram de fora. verifique" (01/12/2026)

*Causa medida* na reimportação (estudo 3e3ae870, 412 paredes — bate com a simulação): 52 traços,
≈77 m, cobertos menos da metade; 50 m deles com o par a 150/200 mm. Não faltavam: saíam ERRADAS.
`juntarColineares` agrupava retas paralelas por `off.toFixed(1)` — 0,1 UNIDADE do desenho. Em PDF
(pontos) isso é ≈0,35 mm; no DXF em METRO, 100 mm. Um "pó" de 0,002 mm a 50 mm da face externa
caía no mesmo grupo e a face herdava a posição dele: parede de 200 saía com 150 (ou 250/263/270),
25 mm fora do lugar, e as pontas vizinhas não encostavam.

*Correção:* `juntarColineares(segmentos, folga, passoOffsetPt)` — a faixa vem de quem chama; o DXF
passa 1 mm real (`1 / mmPorUnidade`), inclusive em `sugerirEscala` (faces refeitas por unidade
candidata). PDF segue no padrão 0,1 pt.

*Pronto quando:* teste com as coordenadas reais (`__tests__/dxfVariasCamadas.test.ts`) falha no
main (150 ≠ 200) e passa; prefeitura 412 → 424 paredes, 1.334 → 1.362 m, 190 → 203 aberturas,
sobras 77 → 53 m.

- [x] 6 — feito. Efeito colateral medido: aparecem pares FINOS (50–80 mm) que antes se fundiam por
  acidente — 8 tocos de 150–200 mm na prefeitura, ~60 no projeto antigo (grade/telhado); ficam
  abaixo de 4% e saem com "Só as principais". Os ≈53 m restantes: par a mais de 500 mm (face sem
  par, ≈27 m) e par em outra camada/em pedaços (≈26 m) — do desenho.

## Item 7 — par entre camadas (01/12/2026)

Oferecido após o item 6 ("juntar, numa segunda passada, as faces que sobraram sem par mesmo quando
estão em camadas diferentes"); resposta do usuário: "sim".

*Decisão:* um pareamento só sobre as faces de TODAS as camadas marcadas, cada face com a camada como
grupo; os candidatos entre grupos vêm DEPOIS de todos os da mesma camada (a regra dos 60% livres
impede a parede fantasma entre a de 15 e a de 20 encostadas). Só entre camadas MARCADAS: a `0` tem
de tudo. Entre camadas, o par tem de ser mais comprido que grosso — sem isso, tampas de ponta de
frente num vão estreito viravam "paredes" de 450 × 150 mm (medido).

*Pronto quando:* prefeitura 424 → 427 paredes, 1.362 → 1.372 m; sobras entre `Parede 15cm` e
`Parede 20cm` zeram; sobras totais 53 → 37 m; projeto antigo (uma camada) idêntico.

- [x] 7 — feito. Restam: `TOP - MURO` ≈14 m (se a pessoa MARCAR a camada, +22 m, todos 200 mm),
  camada `0` ≈5 m, linha única ≈16 m, par em pedaço ≈2 m.

## Item 8 — continuidade nos encontros: vão de face a face e parede atravessada (02/12/2026)

Pedido (com a camada `0` marcada, 455 paredes conferidas): "Perfeito. verifique esses problemas de
continuidade, principalmente nos cantos" — print do corredor do pavimento com o "Vão 1 · 0,90 m".

*Causa medida* (`utils/emendaDeParedes.ts`, comum a DXF e COLLADA):
1. O buraco entre duas peças colineares era medido de EIXO a EIXO — as peças param no eixo da
   parede que chega. O vão invadia meia espessura dela e a planta o pintava por cima do canto: a
   parede do corredor aparecia cortada em todo encontro. E o vão que passava da ponta da parede
   encostada era DESCARTADO em `acabarJuncoes`: 1,55 m de vão do desenho viraram parede cheia.
2. O montante de um lado do corredor e o do outro lado viravam UMA parede com "vão" no meio,
   atravessando as duas paredes do corredor.

*Decisão:* o vão vai de face a face (recorta a meia espessura, ao longo da reta, de quem encosta
na ponta do buraco e sai do corpo da parede; toco de batente não conta). Buraco atravessado por parede
que passa dos DOIS lados (`atravessada`) não vira vão livre — no DXF e no COLLADA; janela entre as
paredes da caixa de escada continua janela (era o falso positivo da primeira versão: 4 janelas a
menos). Sobrou só a espessura de quem cruza: não emenda.

*Pronto quando:* prefeitura (3 camadas) 455 → 461 paredes, janelas 120 = 120, vãos livres 102 → 96;
projeto antigo: portas 34 = 34, janelas 42 = 42, vãos 94 → 80 (os 14 a menos são todos do corte,
"vãos" atravessando laje e caixa de escada); pontas soltas 249 → 256, as novas todas no corte.

- [x] 8 — feito.
- [x] (item 9) Pendente (editor, não importador): a pincelada 2D avança `t/2` da PRÓPRIA espessura no T
  (`extensaoDeCanto`) — parede de 200 chegando numa de 150 passa 25 mm da face. Já registrado em
  `blueprintKernel/juncoes.ts` como pendência do plano de 03/09/2026.

## Item 9 — saliência no encontro de espessuras diferentes (02/12/2026)

Pedido, depois do item 8 ("Funcionou."): "Saliência de 2,5 cm: corrigir" — a pendência deixada no
item 8: parede de 200 chegando numa de 150 passava 25 mm da face de trás dela.

*Causa:* `extensaoDeCanto` (`utils/blueprintKernel/model.ts`), a régua do avanço da pincelada usada
pela tela, PDF, elevação, corte, IFC, humanizada e encaixe, avançava a meia espessura PRÓPRIA. No T
isso passa da face de trás da hospedeira quando a que chega é mais grossa; no L com espessuras
diferentes uma passa da face da outra e a outra deixa degrau.

*Decisão:* no T, meia espessura própria limitada à face de trás da hospedeira (`recuoAteFace`); no L,
a tampa passa pelo cruzamento das faces externas — `(t_viz/2 + t_própria/2 · cos θ) / sen θ`, em 90°
metade da VIZINHA, a mesma face externa de `mitraDaPonta` (3D). Espessura igual: fórmula idêntica à
de antes (nada muda no acervo ortogonal de espessura única).

- [x] 9 — feito.

## Item 10 — vão no canto sem arco (02/12/2026)

Pedido, depois do item 9 ("funcionou. apenas um que ficou sem gerar veja print"): parede parada no
batente de uma porta encostada num canto; a perpendicular parada na face dela, o canto aberto.

*Causa:* a prancha não desenha porta nenhuma (sem camada de porta, sem arco: 0 portas no resumo).
Do outro lado do vão sobra só o quadrado do batente do canto, curto demais para parear; e a porta no
canto (P2.40) só existe com ARCO. Repetia nos 3 pavimentos.

*Decisão:* `vaosNoCanto` (`utils/dxfParaKernel.ts`), depois de `acabarJuncoes`: ponta solta de parede
de verdade (≥ 3× a espessura e ≥ 400 mm), perpendicular (±25°) com ponta solta parada na FACE dela
(±25 mm), buraco até a face da perpendicular entre 400 e 1500 mm e nada no caminho → canto fechado
no cruzamento dos eixos e vão livre no buraco. Sem a trava de comprimento, 13 tocos de canto viravam
"paredes" que eram só vão ligando paredes paralelas em dentes de fachada (medido).

*Pronto quando:* prefeitura 461 paredes, vãos livres 96 → 116 (os 20 novos conferidos um a um em
imagem: porta ao lado de canto, com o quadrado do batente); o caso do print fechado; projeto antigo
idêntico (34 portas, 42 janelas, 80 vãos).

- [x] 10 — feito.

## Item 11 — toco girado junto à porta (02/12/2026)

Pedido (prancha "tipo limpa.dwg"): "funcionou muito bem! Apenas quando pequenos pedacos de parede
proximo as portas que ficaram separados. veja print".

*Causa:* o pedaço de parede entre a porta e o batente (250 mm de uma parede de 200) é mais curto do que
a parede é grossa; o pareamento acha as tampas da ponta mais perto do que as faces e lê o pedaço
ATRAVESSADO (espessura 250 × comprimento 200). Sem ficar colinear com nada, a porta não emenda: 17
arcos "sem vão" e 82 pontas soltas na prancha.

*Decisão:* `desvirarTocos` (antes da emenda): desvira quando, girado, o pedaço cai na reta de outra
parede da mesma espessura (±5 mm) a até 1,5 m (uma porta). Não desvira se girado cai EM CIMA de peça
existente (o par das tampas do pilarete entre duas portas — duplicava o pilarete). Medido: com o teto
de 6 m, o quadrado de canto de uma caixa de escada emendava com a fachada do outro lado de um poço
("janela" de 4,3 m no vazio).

*Pronto quando:* tipo 193 → 179 paredes, portas 33 → 37, janelas 59 → 67, pontas soltas 82 → 27;
prefeitura 461 → 430 paredes, janelas 120 → 141 (faixas de janela da fachada que não tinham parede;
conferidas em imagem); projeto antigo idêntico (339 paredes, 34 portas, 42 janelas, 80 vãos).

- [x] 11 — feito.

## Item 12 — batente curto e dobradiça do lado da parede (02/12/2026)

Pedido (depois do item 11, mesmo print): "ainda nao resolveu".

*Conferido antes:* a planta do print foi gerada com o código do item 11 (179 paredes = a simulação).
O caso: duas portas numa parede de 150, dos dois lados de um pilarete que cruza uma parede de 200, com
batente de 50 mm encostado nas paredes de cima e de baixo.

*Causas:* (1) o batente de 50 × 150 sai deitado (150 de comprimento × 50 de espessura) — mais COMPRIDO que
largo, então o item 11 não o via; (2) a porta de cima tem a dobradiça na ponta da parede e a folha fecha
contra a perpendicular; a porta no canto (P2.40) só aceitava a folha fechando na ponta.

*Decisão:* (1) peça curta nas duas medidas (≤ 400 mm) desvira quando a leitura girada tem vizinho na reta
e a lida não tem; (2) P2.40 aceita a dobradiça na ponta, mas a leitura clássica vence sempre (custo
guardado junto da candidata — o custo da atual era recalculado com o meio do arco no lugar do centro).

*Pronto quando:* tipo portas 37 → 42, pontas soltas 27 → 20, arcos sem vão 13 → 8; o caso do print vira
uma parede de 2,225 m com as duas portas; prefeitura +5 janelas laterais de dente de fachada (com
símbolo); projeto antigo idêntico (339 paredes, 34 portas, 42 janelas, 80 vãos).

- [x] 12 — feito.

## Item 13 — as três plantas reais como régua de regressão (02/12/2026)

Pedido: "todas essas correções estão se transformado em aprendizado skill para ser usado em outra planta
qualquer?" → proposta de prender prefeitura e tipo como plantas de referência, aceita ("Sim").

*Decisão do usuário:* o repositório é PÚBLICO; as plantas não são publicadas. O teste
`__tests__/dxfPlantasReais.test.ts` lê `C:\D\ORÇACLOUD\referencias-dxf\` (prefeitura e tipo, salvos do
desenho guardado no app) e o DXF do projeto antigo da empresa em `C:\D\ALPA\...`; sem os arquivos (CI),
é pulado. Rodar antes de publicar qualquer mudança no importador.

*Régua:* prefeitura 422 paredes / 146 janelas / 121 vãos / 132 pontas soltas + os 3 cantos do item 10;
tipo 176 / 46 portas / 68 janelas / 20 soltas / 8 arcos sem vão + a parede das duas portas dos itens 11–12;
empresa 339 / 34 portas / 42 janelas / 80 vãos. Provado que pega: com o código de antes do item 11,
3 de 5 falham; de antes do item 10, 4 de 5.

- [x] 13 — feito.
## Item 14 — os dois batentes girados de uma porta num trecho curto (02/12/2026)

Pedido (validação na tela, tipo regerado — 176 paredes, 18 guarda-corpos = a simulação): "guarda corpos
aparecem / ainda alguns casos de portas junto aos pilaretes para corrigir" (print: porta de banheiro).

*Causa:* a porta fica num trecho curto de parede entre duas paredes paralelas; o desenho só tem os dois
batentes, e os DOIS saem girados — cada um só teria o outro como evidência, e o item 11/12 só aceitava
parede LIDA na reta.

*Decisão:* a leitura desvirada de outro toco também vale como vizinha. ⚠️ Medido na primeira versão: dois
traços de 400 × 100 a uma porta um do outro (shaft/pilar) viraram "paredes" de 400 de espessura, um
apoiando o outro — por isso a espessura desvirada tem de ser a de alguma parede comprida (≥ 1 m) do
desenho.

*Pronto quando:* tipo portas 46 → 47, pontas soltas 20 → 14 (o banheiro do print: trecho de 150 com
porta de 700 entre as duas paredes); prefeitura o mesmo caso (+1 vão de 700), pontas soltas 132 → 124;
projeto antigo: portas/janelas iguais, 1 vão a mais no CORTE (elevação desenhada na camada PAREDE).
Plantas reais (régua do item 13) verdes.

- [x] 14 — feito.

## Item 15 — portas de corredor e a faixa de 50 mm (02/12/2026)

Pedido (print do tipo, corredor PT39 · J68 · VL6 · PT40): "1. Porta gerada no sentido errado. 2. no
lugar de duas portas parece ter sido criado uma janela".

*Causa:* um par de linhas a 50 mm na camada de parede, colado na face da parede do corredor (revestimento),
virou "parede" de 50 mm com 6,2 m; os arcos das duas portas de corredor caíram nela — porta deitada ao
longo do corredor — e o buraco entre elas virou "janela" de 3,85 m. No desenho, a folha FECHADA atravessa
o corredor (a desenhada é a aberta, deitada) e não há parede nenhuma no plano dela.

*Decisão:* (1) `descartarFaixasColadas`: peça < 100 mm com a face coincidindo (±5 mm) com a de parede
paralela mais grossa, em ≥ metade do comprimento, sai; (2) `portasEntreParedes`: arco de um quarto que
não virou porta, com parede perpendicular atrás da dobradiça e à frente da ponta (até 150 mm das faces)
→ parede de eixo a eixo, perpendicular exata à de trás (a folha desenhada sai a 88°/92° — a primeira
versão nasceu torta, 33 mm em 1,3 m), com a espessura da mais fina e a porta no lugar da folha. Não cria
onde já existe parede no plano (arco sobre parede contínua continua "sem vão" — a primeira versão
duplicou uma parede).

*Pronto quando:* tipo as 4 portas de corredor (as 2 do print e o par da outra ala), a faixa e a "janela"
somem; prefeitura a mesma faixa com a "janela" de 3,85 m some; projeto antigo 7 vãos a menos, todos de
faixas de 70 mm na fachada em ELEVAÇÃO. Régua das plantas reais atualizada no mesmo PR.

- [x] 15 — feito.

## Item 16 — duas portas num buraco e janela até a parede que passa (02/12/2026)

Pedido (7 prints do tipo): "1. 3 janelas nao foram geradas 2. porta gerada no lugaer errado 3. duas colunete
4. mesmo problema de duas portas virou uma so". Atendidos aqui o 1 e o 4; o 2 e o 3 dependem de o usuário
dizer o que está errado (os rótulos da tela não batem com a ordem gravada — não deu para localizar com
certeza).

*Causas:* (4) duas portas de larguras diferentes (875 e 658) lado a lado, com pilarete que não virou peça:
nenhum arco tem a largura do buraco (1,85 m) nem a metade — caía nos traços das folhas e virava "janela";
(1) a esquadria de correr em linha dupla entre a ponta de uma parede e o CORPO de uma perpendicular (T): o
vão no canto (item 10) só fecha contra a PONTA da outra.

*Decisão:* (4) no classificador do buraco, depois da porta de duas folhas: ≥ 2 arcos com dobradiça e folha
fechada na reta do buraco, sem sobrepor, cobrindo ≥ 70% → uma porta por arco (raio a partir da dobradiça);
(1) `vaosNoCanto` com símbolo: a ponta solta que aponta para o corpo de uma perpendicular a 400–3000 mm,
com ≥ 2 traços paralelos dentro da faixa cobrindo ≥ 60%, vai até o eixo dela com janela.

*Pronto quando:* tipo janelas 67 → 73 (as 3 dos prints e outras 4 iguais, entre elas a esquadria de 2,9 m
da varanda), portas 49 → 51, pontas soltas 24 → 17; prefeitura igual; projeto antigo +1 janela no corte.
Régua das plantas reais atualizada.

- [x] 16 — feito (itens 1 e 4 do pedido).

## Item 17 — a hierarquia da esquadria: o nome escrito manda (02/12/2026)

Pedido (prints do tipo, depois do item 16): "Voce criou uma janela J25 onde era para ser duas portas.
Tambem a Janela J16 onde era para ser uma porta / J63 é uma janela. Verifique as portas PT37, PT38, PT17,
PT27, PT11, PT41 / J2 e J3 são portas. por que foi criado janelas? / 3 Janelas e 1 porta nao criadas".
E, no meio: "precisamos ter uma hierarquia. [...] considerar o nome que vem da importação. Se vier escrito o
motor fará uma porta. Caso nao veja nada, então o motor criará". Pergunta sobre a linha dupla na camada de
porta sem bloco → "Seguir nome. Porem para não dar margem a dúvida vou renomear no desenho todas as portas
que são de correr. Prepare o app para isso".

*Medido:* QUALQUER traço que não fosse de parede contava como vidro — mobiliário, guarda-corpo e escada
viravam janela (J2/J3 eram o bloco "P12 - Porta" de 4 m na camada MOBILIARIO; J16, 4,3 m em cima de uma
bancada, "emprestada" do bloco de janela de uma parede a 0,7 m); bloco "Porta" largo demais virava janela;
o caixilho do bloco "J4 - Janela 15cm" desenhado na camada de parede pareava em duas "paredes" de 60 mm
(as "colunetes" da J63); gerar pela prancha guardada não pré-preenchia os papéis das camadas (#916).
As 6 portas citadas conferem com o arco do desenho (largura, dobradiça e lado — conferido porta a porta);
J25 era o item 16.

*Decisão (`esquadriaDoTraco`):* 1. nome do BLOCO ("correr" → correr; "porta" → porta, de correr se larga
demais para uma folha; "janela" → janela; nome que diz outra coisa — escada, mobília, louça — barra);
2. PAPEL da camada (Janela → janela; Porta → porta de correr; sem papel de esquadria → nada); 3. sem
papéis, a geometria de sempre. "correr"/"sliding"/"desliz" no nome do bloco ou da camada → porta de
correr. Só vale símbolo dentro da faixa da parede: janela por bloco, o traço inteiro dentro; porta por
bloco, a folha saindo de uma PONTA do vão ou correndo ao longo dele (≥ 30%). Peça fina inteira dentro do
corpo da parede já emendada sai. Gerar pela prancha pré-preenche os papéis.

*Pronto quando:* tipo — J2/J3 de correr 4 m, P4 de correr 2 m, J16 some, J63 sem colunetes, 49 janelas
(todas de bloco "JANELA…"), 47 portas de abrir, 17 de correr, pontas soltas 17 → 11; prefeitura 145 → 121
janelas (guarda-corpo, escada e emprestadas), pontas soltas 118 → 108; projeto antigo 18 de correr (camada
PORTA, decisão do usuário), 23 janelas, 34 portas de abrir. Régua das plantas reais atualizada.

- [x] 17 — feito.

## Item 18 — a lista do tipo v2 (camada "PORTA DE CORRER" criada pelo usuário, 02/12/2026)

Pedido (prints da prancha com a camada nova): "1. Verificar colunete [...] 2. Não gerou colunete: PT36
3. Janela não gerada: ao lado da J26, J41, J61 4. Janela J75 gerado onde é vão 5. Porta gerada onde é vão:
P12 e PT10 6. Porta de correr não gerada ao lado da porta PT2 7. Porta não gerada: Ao lado da PT30 /
entender os erros e salvar aprendizado no app". (Rótulos = ordem da importação; simulação = 286 paredes.)

*Causas e decisões (`utils/dxfParaKernel.ts`):*
- "PORTA - P1" movida para a camada "PORTA DE CORRER": "porta" no bloco vencia → "correr" no nome do
  bloco OU da camada vence "porta" (janela escrita continua janela).
- PT12/PT10: a folha perpendicular do bloco de uma porta VIZINHA encostava na ponta do vão → a folha
  aberta só vale com o tamanho do vão (80–125%).
- J75: um traço solto do bloco "J8 - Janela" vizinho → janela por nome exige os traços do bloco cobrindo
  ≥ 50% do vão.
- Porta de correr desenhada com UMA linha (na camada/bloco "correr"): basta cobrir ≥ 60%.
- Ao lado da PT30: a porta no canto escolhia a parede errada (200 mm, sem batente) e desistia; o batente
  certo era a parede que a própria PT30 estica. → todas as candidatas em ordem de custo; PASSADAS até não
  nascer porta; batente aceito a meia espessura além da folga (o canto fecha depois).
- J26/J41/J61 (janela até a parede): com símbolo, toco curto vale; ponta em canto em L vale (sem parede na
  mesma reta); destino pode ser parede ALINHADA de outra espessura ou PONTA solta parada na face; a parede
  do próprio canto não é obstáculo.
- Item 6 (ao lado da PT2): o vão VL4 não tem nada desenhado; as linhas ao lado são do bloco "ESCADA - 19
  ES" — perguntado ao usuário. Itens 1–2 (colunetes): portas e bonecas conferem com o desenho — perguntado
  o que está errado.

*Aprendizado salvo:* a prancha vira a 4ª planta de referência (`referencias-dxf/tipo-limpa-v2-camadas-
renomeadas.dxf`) com os casos da lista na régua; 4 testes novos (falham no código antigo).

*Medido:* tipo v2 286 paredes, 66 portas, 26 de correr, 76 janelas, 29 vãos; prefeitura 123 janelas; tipo
51 janelas; projeto antigo inalterado.

- [x] 18 — feito (itens 3, 4, 5, 7 e a camada de correr); 1, 2 e 6 aguardam o usuário.

## Item 19 — colunetes (02/12/2026)

*Pedido do usuário:* "Itens 1 e 2 (colunetes): colunete da P54 e P53 nao estao conectados na parede; P51 e
P19 com colunete com dimensões erradas. veja print do P19; P15, P59 e P41 nao foi gerado colunete; Item 6.
Corrigindo a porta foi gerado sim" ("P" = "PT", os rótulos do editor).

*Causas e decisões (`utils/dxfParaKernel.ts`):*
- O colunete é um retângulo de 2 a 10 cm na camada de parede, entre a porta e a parede que passa — fino
  demais para parear. A porta no canto (P2.40) esticava a parede da porta até a ponta da folha, e a ponta
  ficava ali, solta, a 12,5–18 cm do eixo da perpendicular (PT54/53, PT15, PT59, PT41). → `colunetesNasPontas`:
  ponta SOLTA com abertura ENCOSTADA nela e perpendicular passando à frente (até meia espessura + 20 cm)
  vai ao eixo da perpendicular; o trecho a mais é o colunete.
- PT51 e PT19: a porta ia da face de uma parede à outra e comia o colunete (74,6 e 85 cm em vez de 70 e 80).
  → `aparadaNosColunetes`: a TAMPA do colunete (traço da camada de parede atravessando a espessura dentro
  do vão, a até 15 cm de uma ponta) é onde a porta para — no buraco entre paredes e na porta no canto.
- PT9: o colunete pareava de través num toco de 10 × 10 cm saindo 2,5 cm da face. → toco miúdo (≤ 25 cm
  nas duas medidas), sem abertura, INTEIRO dentro do corpo de outra parede (até 3 cm além da face) sai; o
  que passa da ponta da outra é batente de verdade e fica.
- Item 6: resolvido pelo usuário no desenho.

*Aprendizado salvo:* `__tests__/dxfColunete.test.ts` (4 testes; os da ponta e do buraco falham no código
antigo) e os casos da lista na régua local do tipo v2.

*Medido:* tipo v2 286 → 285 paredes, 7 pontas a menos soltas (16 → 9), 5 portas aparadas no colunete;
prefeitura e projeto da empresa idênticos; tipo antigo com as mesmas correções.

- [x] 19 — feito.
