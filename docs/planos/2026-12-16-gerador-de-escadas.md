# Gerador de escadas da Planta Inteligente

## Pedido original

> Faça um plano para geração de escadas.
> O gerador deve levar em conta o espaço disponível,( largura e comprimento) e gerar a escada considerando a altura do pé entre pavimentos com acabamento ( contra piso e piso).
> Seguir as normas de acessibilidade nbr 9050..
> Seguir A Fórmula de Blondel calcula as dimensões ideais dos degraus de uma escada para garantir conforto e segurança: 2E + P = 63 cm a 65 cm (sendo E a altura do espelho e P a profundidade do piso).
>
> Medidas recomendadas (NBR 9050)
>
> • Espelho (E): entre 16 cm e 18 cm (altura vertical de cada degrau).
> • Piso / Pisada (P): entre 26 cm e 32 cm (largura onde se apoia o pé; geralmente entre 28 cm e 32 cm).
> • Total de espelhos: Altura total do piso ao piso (H) ÷ E (arredonde para um número inteiro e recalcule o E exato).
> • Total de pisos (degraus): Número de espelhos − 1 (considerando que o piso superior já faz parte da chegada)
> Instrução técnica dos bombeiros
> Demais normas locais prefeitura
> Demais nbr

Sessão de 16/12/2026. Respostas às perguntas do plano: o usuário envia o Código de Obras de Cambuí; acabamento:
*"Não vai perguntar nada, o usuário vai criar as camadas como é feito com paredes. Veja a planta inteligente e para
funcionar como revit, ou seja o prédio vai ser gerado como se fosse real, então tudo vai ser criado e nada será fixo"*.

## Context

Pedido de 16/12/2026: gerar a escada pelo espaço disponível (largura × comprimento), pela altura **entre pisos
acabados** (contrapiso + piso) e pelas normas: NBR 9050, Blondel, IT do Corpo de Bombeiros, código de obras da
prefeitura e demais NBR.

Respostas do usuário:
- **Prefeitura:** ele envia o Código de Obras de Cambuí, onde ficam 14 dos 15 empreendimentos.
- **Acabamento:** *"não vai perguntar nada, o usuário vai criar as camadas como é feito com paredes … como Revit …
  nada será fixo"*.

### O que já existe (origin/main 86d42637a)

**A escada** é a família `stairs` no kernel (`utils/blueprintKernel/model.ts:2142`, `escada.ts`):
- O eixo é uma polilinha (2 pontos = reta, 3 = L, 4 = U) com `larguraMm` e `alvoEspelhoMm`.
- O número de degraus é derivado: `medirEscada` (`escada.ts:289`) usa round(desnível / alvo).
- Comandos: `AddEscada` e `SetEscadaProps`. O painel é `PainelEscadaSelecionada`.

**Lacunas que o gerador não pode herdar:**
1. **Patamar não existe.** `degrausDaEscada` (`escada.ts:257`) espalha os degraus por igual ao longo do eixo
   inteiro, inclusive nas dobras do L e do U.
2. **Desnível em osso.** `desnivelDaEscada` (`escada.ts:125`) é só a diferença de `Level.elevationMm`.
   - As camadas de piso já existem por ambiente (`AcabamentosDoAmbiente.piso`, de baixo para cima, com
     `modeloDoPiso`).
   - `peDireitoUtilMm` (`blueprintAcabamentos.ts:134`) mostra que a cota do pavimento é a laje e que o piso fica
     por cima.
3. **Regras fixas.** Blondel 630–650 e espelho 160–180 estão em constantes de `escada.ts:35` e só avisam.
   - Não há regra de piso 28–32, largura, patamar, lance máximo nem bocel.
   - O motor de Legislação (`utils/blueprintRegras.ts`, tabela `blueprint_rule_sets` por município) não tem
     escopo de escada.
4. **Nenhuma função encaixa a escada num retângulo.** Casa automática (`blueprintSobrado.comandoDaEscada`, U
   fixo 1820/1000/1000) e pavimento tipo (`blueprintPavimentoTipoDaMassa`, reta de 1200) usam medidas fixas.

**IT 08 do CBMMG** (PDF em `C:\D\ORÇACLOUD\Instruções Técnicas`, lido na imagem):
- 5.7.3.1:
  - espelho de 16 a 18 cm, com 0,5 cm de tolerância;
  - **63 ≤ 2h+b ≤ 64 cm** (mais estreito que os 63–65 da NBR 9050);
  - degraus iguais no lance;
  - bocel ≥ 1,5 cm.
- 5.7.3.2: lance com no mínimo 3 degraus e no máximo 3,70 m de altura.
- 5.7.3.3: patamar reto p = (2h+b)·n + b; na mudança de direção, patamar ≥ largura.
- 5.7.2.1 c: 10 cm entre lances paralelos.
- 5.7.1.1 i: pé-direito ≥ 2,0 m sobre a linha dos bocéis.
- 5.7.1.1 d: corrimão em todos os lados.
- 5.7.5, acesso restrito (privativa, até 20 pessoas):
  - largura de 80 cm;
  - h até 20 cm nas ocupações A a G;
  - patamar de 80 cm;
  - um corrimão até 1,10 m de largura.
- A largura por unidade de passagem já está no código: `larguraExigida` em `blueprintSaidasIncendio.ts`.

## Decisões

1. **Altura entre pisos acabados, derivada do modelo e sem pergunta.**
   - H = (cota de chegada + Σ camadas do piso do ambiente onde a escada chega) − (cota de partida + Σ camadas do
     piso onde ela parte).
   - Sem camadas, a soma é 0 e o painel diz "piso sem camadas na partida/chegada: altura em osso". Não há valor
     padrão.
   - Isso entra em `desnivelDaEscada`, a fonte única. Toda escada passa a vencer a altura acabada, e o diff mostra
     "17 → 18 degraus", princípio já aceito em 05/09.
2. **Patamar real, sem gravar contagem.**
   - Campo novo `Escada.comPatamares?: true` (kernel 0.128.0). Sem ele, a escada antiga fica como está.
   - Com ele, cada vértice interno do eixo é patamar:
     - na dobra, o patamar é quadrado com a largura (IT 5.7.3.3 b);
     - no vértice alinhado, o patamar tem `patamarMm`, campo novo com o mínimo pela fórmula.
     - Um trecho inteiro dentro de patamar (o meio do U) é só patamar.
   - Os degraus de cada lance saem da geometria: P = ΣLᵢ / (n − nº de lances), kᵢ = Lᵢ/P + 1, com o maior resto
     fechando Σk = n.
   - `medirEscada` passa a devolver `lances[] {degraus, pisoMm, alturaMm}` e `patamares[]`.
   - `degrausDaEscada` e `fatiasDaEscada` desenham o patamar plano na cota acumulada. As vistas (planta, corte,
     3D) e o IFC seguem sozinhos.
3. **Regras de escada no motor de Legislação**, não em constantes.
   - Escopo novo `ESCADA` com as variáveis `espelho`, `piso`, `blondel`, `largura`, `altura_lance_max`,
     `patamar_min`, `degraus_lance_min`, `altura_livre`, `bocel`, `acesso_restrito`, `protecao`, `pessoas` e
     `largura_exigida`.
   - **Semente IT 08 CBMMG:** os itens acima, transcritos em `docs/normas/incendio-mg/it08-escadas.txt`, com um
     teste que relê o `.txt`, como as outras IT.
   - **Semente NBR 9050:2020** (`quando: nao acesso_restrito`):
     - valores do pedido: E 16–18, P 28–32, Blondel 63–65;
     - patamar a cada 3,20 m, patamar ≥ 1,20 m, largura ≥ 1,20 m, marcados `CONFERIR` até eu ler o texto (o PDF
       não está na pasta).
   - **Município:** o conjunto "Cambuí" é a Fase 5.
   - `escada.ts` perde as constantes de aviso. O `PainelEscadaSelecionada` mostra o resultado das regras daquela
     escada (violada / conforme / não avaliada), agrupado por fonte.
   - Uma regra de aviso não impede de desenhar.
   - `acesso_restrito` sai do modelo: a escada dentro de uma Unidade é restrita; a de área comum, ou com
     `protecao`, é coletiva.
4. **Gerador puro** em `utils/blueprintGeradorDeEscada.ts`:
   - **Função:** `gerarEscadas(model, { area: retângulo orientado, levelId, ateLevelId?, larguraMinMm? })` devolve
     os candidatos ordenados.
   - **Formas:** reta (com patamar se o lance passar do máximo das regras), L e U, nas 4 rotações e 2 sentidos.
     Leque e caracol ficam fora.
   - **Espelhos:** para cada n com E = H/n na faixa, P sai do centro da faixa de Blondel válida, em mm inteiro.
   - **Divisão em lances:** respeita no mínimo 3 degraus e a altura máxima do lance.
   - **Conferência:** cada candidato passa pelo **mesmo motor de regras**. ERRO descarta; AVISO só rebaixa.
   - **Largura:** a maior entre a das regras, a `larguraExigida` pela população (quando há divisão e população) e
     a pedida.
   - **Ordem:** conforme primeiro; depois Blondel mais perto do centro, menos patamares e menor área ocupada.
   - **Nenhum cabe:** devolve o mais próximo dizendo o que falta, por exemplo "faltam 35 cm de comprimento".
5. **Tela.** Botão "Gerar escada" junto da ferramenta Escada, em Componentes.
   - Clique num ambiente (a caixa) ou desenho de um retângulo.
   - Abre o drawer padrão com os candidatos: prévia (`PreviaDaEscada`) e, em uma linha, nº de espelhos, E, P,
     2E+P, lances, patamares, largura e regras.
   - "Aplicar" roda num `runBatch` (um Ctrl+Z): `AddEscada` com `comPatamares`, mais os corrimãos de todos os
     lados (`sugerirGuardaCorpos`) e o guarda-corpo dos lados abertos.
   - Uma linha de menu e uma de botões; a explicação fica na Ajuda (?), sem dica fixa.
6. **Um gerador só.** A casa automática (`comandoDaEscada`) e o pavimento tipo passam a chamar `gerarEscadas`.

Exemplo para o teste:
- A cota sobe 3,00 m e o acabamento é igual nos dois pisos, então H = 3,00 m.
- Com n = 17, E = 176,5 mm. A faixa de P é 280–287 (IT 63–64 cruzada com NBR 28–32), e P = 287.
- Reta: 16 × 287 = 4,59 m.
- U com 8 + 9 espelhos e largura 1,20: caixa de 3,50 × 2,50 m (2,30 de lance + 1,20 de patamar; 1,20 + 0,10 +
  1,20).

## Fases (um PR por fase, cada uma numa frente nova, de origin/main)

- **F0 — regras.**
  - Transcrever a IT 08 das escadas.
  - Escopo `ESCADA` em `blueprintRegras.ts`, com as variáveis em `variaveisDoAlvo`.
  - Sementes IT 08 e NBR 9050.
  - O painel da escada passa a mostrar as regras; saem as constantes de aviso de `escada.ts`.
  - Testes: `incendioEscadasMG.test.ts` (relê o `.txt`) e casos em `blueprintRegras*.test.ts`.
- **F1 — kernel 0.128.0.**
  - Altura entre pisos acabados em `desnivelDaEscada`.
  - `comPatamares` e `patamarMm`: `AddEscada` e `SetEscadaProps`, invariantes, canônico/hash.
  - `medirEscada` com lances e patamares; `degrausDaEscada` e `fatiasDaEscada` com patamar plano.
  - Furo da laje, corte, 3D e IFC pela fonte única.
  - Testes em `blueprintEscada.test.ts` e `blueprintEscadaVistas.test.ts`:
    - L e U com patamar plano;
    - Σ espelhos = H acabado;
    - camada de piso muda H;
    - escada antiga intacta.
  - Bump de versão e a lista das travas *Guard.
- **F2 — gerador puro** `blueprintGeradorDeEscada.ts` + `__tests__/blueprintGeradorDeEscada.test.ts`:
  - o exemplo acima;
  - retângulo curto que só cabe em U;
  - nada cabe (diz quanto falta);
  - acesso restrito aceita 80 cm;
  - população que exige 3 unidades de passagem alarga;
  - lance acima de 3,20/3,70 ganha patamar.
- **F3 — tela "Gerar escada"** no editor (`BlueprintEditor.tsx`, `MenuComponentes.tsx`, componente novo
  `GeradorDeEscada.tsx`).
  - Testes de componente.
  - `check-ui-standard.sh`.
  - Conferência no app com planta descartável, e print para o usuário antes do merge.
- **F4 — consolidação.**
  - `blueprintSobrado.comandoDaEscada` e o pavimento tipo chamam o gerador.
  - Sonda das casas automáticas: a escada continua cabendo no núcleo; se não couber, o núcleo cresce, e isso fica
    dito no PR.
- **F5 — Cambuí.** Redesenhada em 16/12 (ver Andamento): a lei tem LUGAR. Decisão do usuário: "o melhor lugar é na
  planta inteligente, aba Mapa Regulatório, e deve valer para todas as plantas de Cambuí; o mesmo para os bombeiros,
  deve valer para todas as plantas de Minas".
  - F5a: as leis com lugar no código (IT 08 → MG; LC 14/2020 → Cambuí/MG), o lugar da planta, os geradores e a tela
    Legislação recebem as regras do lugar.
  - F5b: sub-aba "Legislação" no Mapa Regulatório (cada lei, onde vale, as regras) e o "Vale para" das regras da
    organização.

## Verificação

- **Por fase:**
  - tsc limpo;
  - `vitest --changed origin/main`;
  - `vitest run Guard guard`;
  - `check-ui-standard.sh` nos `.tsx` tocados.
- **F1 e F3:** conferência no app com planta descartável de 2 pavimentos com camadas de piso diferentes; gerar
  reta, L e U; conferir corte e 3D. Print para o usuário.
- **Garden:** só leitura, por SELECT mais um script esbuild, com `gerarEscadas` sobre a caixa da escada da Torre B
  (nada gravado).
- **Publicação:** CI todo verde, main parado, merge com `--match-head-commit`, `conferir-producao.sh`.

## Andamento

- **F0 — no ar (#1136, 16/12/2026).** Escopo ESCADA no motor de Legislação, sementes IT 08 CBMMG e NBR 9050, painel
  da escada com as violadas. Casa (planta sem unidade e escada sem proteção) é A-1, isenta da IT 08 (IT 01 A.4.1 a):
  fica só a faixa de conforto, como aviso.
- **F1 — kernel 0.128.0, no ar (#1139, 16/12/2026).** Decisões tomadas na implementação:
  - **Pisada por lance.** A contagem de cada lance é inteira, então a pisada pode diferir entre lances numa escada
    desenhada à mão (o gerador da F2 as faz iguais). As regras recebem `piso`/`blondel` (do lance de menor pisada) e
    `piso_max`/`blondel_max` (do de maior); as sementes conferem as duas pontas da faixa.
  - **Patamar no vértice alinhado** sem `patamarMm` = a largura (a mesma medida da dobra). O mínimo da norma é regra
    (`patamar_min`), não valor gravado.
  - **U:** dois patamares separados por menos de meia largura viram um só — a faixa entre eles é o vão entre os lances
    (IT 08 5.7.2.1 c), não um lance.
  - **Rampa** ainda ignora `comPatamares`; a **escada de acesso** (terreno → piso) não soma camada (o terreno não tem
    piso de ambiente). Sem pavimento acima, a altura é o pé-direito menos o piso da partida: o topo fica onde estava.
  - O furo da laje passou a contar o topo no piso acabado de cima (com a base): com o piso da partida mais grosso que
    o da chegada, a laje de cima deixava de ser furada.
- **F2 — gerador puro** (`utils/blueprintGeradorDeEscada.ts`), no ar (#1141, 16/12/2026). Decisões tomadas na implementação:
  - **Mesmo motor de regras.** Cada candidato vira uma escada virtual e passa por `avaliarRegrasDaEscada` (o alvo
    sai da própria escada, sem precisar estar no modelo); ERRO descarta, AVISO só rebaixa. `medirEscada` tem de
    devolver os lances prometidos, senão o candidato cai.
  - **Largura:** tenta 800, 900, 1000, 1100, 1200 e 1500 mm a partir da maior entre a pedida e `larguraExigida`
    pela população; vale a primeira em que algum candidato passa nas regras e cabe.
  - **Pisada:** a do meio da faixa aceita pelas regras para aquele número de espelhos, em mm inteiro, igual em
    todos os lances. O centro de Blondel usado na ordem é o meio dos valores aceitos.
  - **Reta com patamar** só em 2 lances (lance acima do máximo das regras); três ou mais lances ficam para L e U.
  - **U:** 100 mm entre os lances paralelos (IT 08 5.7.2.1 c).
  - **Sem `ateLevelId`:** `AddEscada` não tem esse campo; a chegada é sempre o pavimento acima.
  - **Variantes:** 4 giros × 2 espelhamentos dentro da caixa; o mesmo desenho aparece uma vez só. Na tela (F3)
    elas se distinguem pelo canto de partida.
  - **Nada cabe:** diz a menor escada possível e quanto falta de comprimento e de largura, em cm.
  - **Garden (só leitura, 16/12):** caixas da Torre B · Pav. 1 de 2,40 × 3,69 e 2,40 × 3,57 m → U 17 × 176,5 mm,
    9 + 8, piso 283, 2E+P 636, largura 1,10 m, ocupa 3,36 × 2,30 m, conforme, ~0,9 s por caixa. H = 3,00 m em
    osso (o Garden não tem camadas de piso). O tempo é para um clique; a F4, que chama o gerador em lote, mede
    de novo antes de usar.
- **F3 — tela "Gerar escada"** (Componentes › Circulação, depois de Escada). Decisões tomadas na implementação:
  - **A caixa:** dois cantos, como o shaft; ou duplo clique (dois cliques no mesmo ponto) dentro de um ambiente
    retangular — girado ou não. A caixa do ambiente é a FACE das paredes (`anelInternoDoAmbiente`): o anel do
    ambiente no kernel é o EIXO, e a escada no eixo entrava meia parede (achado na conferência). Ambiente em L ou
    trapézio: o aviso pede os dois cantos.
  - **Gaveta** (drawer padrão): campo Proteção (escada comum ou NE/EP/PF/pressurizada — muda as regras e vai no
    comando) e a altura entre pisos acabados; cada escada com a prévia em planta (caixa tracejada, contorno, degraus
    e o PONTO DE PARTIDA, que distingue as variantes) e uma linha de medidas. O gerador roda depois de a gaveta abrir.
  - **Aplicar:** um lote (um Ctrl+Z) com a escada e os corrimãos dos dois lados de cada segmento do eixo
    (`corrimaosDaEscada`, extraído de `sugerirGuardaCorpos`). O **guarda-corpo dos lados abertos** do plano ficou
    fora: saber o lado aberto pede as paredes em volta, e a sugestão de guarda-corpo (Arquitetura › Guarda-corpos)
    já cobre a borda livre de laje.
  - O centro provisório da caixa girada (ângulo não múltiplo de 90°) não era mm inteiro e o kernel recusava: corrigido.
- **F4 — consolidação, em três PRs.** F4a: proteções da escada (uma função para a tela, a casa e o prédio). F4b: a
  casa automática gera a escada pelo gerador (o núcleo cresce se preciso). F4c: o prédio (pavimento tipo, ortogonal,
  garagem).
- **F4a — `protecoesDaEscada`** (`blueprintGuardaCorpo.ts`), chamada no Aplicar. Decisões:
  - **Corrimão só nos lances:** o segmento do eixo coberto inteiro por patamar (o meio da U) não ganha corrimão
    (antes a U recebia 6, dois correndo ao longo da virada). Vale também para `sugerirGuardaCorpos`.
  - **Guarda-corpo do furo** no pavimento de chegada: o contorno da escada (fecho convexo), amostrado a cada 5 cm;
    trecho livre = sem parede PARALELA por cima (a perpendicular não rouba a ponta), fora da faixa de chegada e fora
    de outra escada empilhada naquele pavimento. Escada de acesso (sem chegada) não ganha.
  - **Acesso na partida e na chegada:** a caixa vinda de um AMBIENTE (duplo clique) reserva uma faixa livre da
    largura da escada antes da partida e depois da chegada. Sem ela, a U encostava a partida e a chegada na parede, e
    os guarda-corpos dividiam o ambiente de cima em dois (achado na conferência). A caixa por dois cantos continua
    sem faixa: quem desenha a caixa decide o espaço.
  - Conferência: sala 4,80 × 2,40 m dá a U 9 + 9, 4 corrimãos e 3 guarda-corpos no furo. Em cima, o ambiente fica um
    só (a chegada aberta liga o furo ao resto).
- **F4b — a casa automática pelo gerador.** Decisões:
  - **O núcleo do tamanho da escada** (`nucleoParaAEscada`): a U do gerador (patamar na virada, acesso de uma largura
    junto do corredor, regras da semente) para o andar da casa dá o fundo e a largura do núcleo, na malha de 5 cm. As
    hipóteses (2,40 × 3,60 m) são o MÍNIMO: o núcleo só cresce, e a decisão do plano diz quanto. Andar de 2,90 m: U
    9 + 8, espelho 17,1 cm, piso 29,8 cm, núcleo 2,40 × 4,55 m (antes a U fixa de 3,60 espalhava os degraus pela
    virada, sem patamar). A hipótese `lanceMm` saiu: o lance é do gerador.
  - **`comandoDaEscada`** pede ao gerador só a forma U (`formas` no pedido, novo) dentro da face interna do núcleo e
    fica, entre as da melhor medida, com a que parte na metade da fachada junto do corredor. Na casa de 3, a do 1º é
    a mesma, empilhada. Não coube: a etapa diz, não inventa uma escada fora das regras.
  - **Proteções = `protecoesDaEscada`** (a mesma da tela). O furo passou do fecho convexo para o CONTORNO REAL (o do
    furo da laje): o fecho cortava, na diagonal, a quina da chegada da U de lances desiguais. A faixa de laje mais
    estreita que `faixaSemPassagemMm` (20 cm, hipótese) entre o furo e uma parede ou outro furo não leva guarda-corpo
    (a folga de 15 cm da escada contra a parede de dentro do núcleo; o poço de 10 cm entre os lances). O trecho livre
    dobra as quinas: na casa, um guarda-corpo em L — sobre o lance que sai de baixo e o lado dele junto da chegada.
    A regra F27-D3 (nada no 1º da casa de 3) sai sozinha da escada empilhada.
- **F4c — o prédio, em duas partes.** O usuário decidiu (16/12): **uma escada por andar**, e o gerador é GENÉRICO
  (qualquer projeto, não o Garden). F4c-1 é o kernel; F4c-2, o prédio automático usando o gerador.
- **F4c-1 — escada nas cópias vivas (kernel 0.129.0).** Decisões:
  - `sincronizarPavimentosVinculados` copia a escada do TIPO a cada cópia viva, como a parede: cada andar ganha a sua,
    do piso dele ao de cima. Editar ou mover a do tipo propaga com os mesmos ids.
  - Não se copia a escada única por natureza: a que declara outro destino (`ateLevelId`) e a de acesso
    (`desdeCotaMm`). Ganhar o destino depois apaga as cópias; perder, devolve.
  - Na cópia, a reconciliação só toca as escadas DERIVADAS (uid de cópia de uma escada do tipo). A escada própria do
    andar fica e segue editável; a derivada recusa edição (`LEVEL_LINKED`: "edite o tipo").
  - `DeleteEscada` no tipo leva as cópias junto (depois de apagada, a sincronização não as reconheceria mais).
  - Prova: antes do bump, goldens, marcos (casa e os 4 prédios), plantaApi e pavimento tipo passaram sem mudança
    (10 arquivos, 61 testes); depois do bump, só hashes.
- **F4c-2a — chegada da escada entre torres (kernel 0.130.0).** Achado ao começar a F4c-2: o prédio pelo empreendimento
  põe as torres no MESMO desenho, cada uma com os seus pavimentos nas mesmas cotas. A escada sem destino declarado
  chegava ao "próximo acima" — o primeiro do desenho, que podia ser o andar da outra torre. Sem resolver isso, "uma por
  andar" só funcionaria com uma torre. Decisões:
  - `nivelDeChegada`: no empate de cota, vale o pavimento com ambiente ou laje sobre o FIM da escada; nenhum cobre =
    o primeiro do desenho (como antes). Só desempata: não salta para um andar mais alto.
  - `pavimentosDaEscada` (novo, no kernel): fonte única dos pavimentos servidos. Rota de fuga, saídas, extintores e
    iluminação de emergência tinham, cada um, uma cópia de "o próximo da lista ordenada"; agora leem do kernel. Cabine
    e drenagem do prédio olham a chegada por `nivelDeChegada`, não só pelo `ateLevelId`.
  - Marcos R8 e R12 mudaram (o resto, só hash): a escada do subsolo, declarada até o térreo da torre, servia também o
    "Térreo" de referência da massa (cota 0, sem nada). Saem 2 (R8) e 3 (R12) luminárias de emergência e a rota de
    fuga do subsolo encurta (R8 60,3 → 56,9 m; R12 56,1 → 51,5 e 46,0 → 41,4 m).
- **F4c-2b — o prédio pelo gerador.** Decisões:
  - **A escada do núcleo sai do gerador** (`escadaNaCaixa`), no bloco retangular e no ortogonal, DEPOIS das cópias
    (a altura é a de um andar). A caixa é pela FACE das paredes do núcleo (meia parede, a mais grossa) até 10 cm dos
    elevadores — pelo eixo com 20 cm de folga, o R8 perdia 9 cm e a U com patamar não cabia. Com acesso na partida e
    na chegada. Não cabe: a etapa diz o que falta e a escada fica para o projetista.
  - **Uma por andar:** saiu o `ateLevelId` do tipo ao último andar (Massa) e à cobertura (`montarCobertura`); cada
    cópia viva ganha a sua (F4c-1) e a do último andar chega à cobertura por ser o pavimento de cima.
  - **`copiaDaEscada`**: o térreo e os subsolos repetem a escada do tipo com TODOS os campos (as cópias à mão perdiam
    `comPatamares` e a proteção).
  - **Proteções** (`protecoesDasEscadas`): a montagem do tipo protege a escada que gerou (como o "Aplicar" da tela; o
    corrimão vai às cópias pela cópia viva) e a etapa nova "Proteções das escadas", depois da cobertura, completa o
    térreo, os subsolos e o guarda-corpo do furo na cobertura. Nunca mira andar cópia (o kernel recusa).
  - **Descartado:** "cópia sem pavimento acima não ganha a escada" (seria o kernel 0.131.0). Com várias torres no
    desenho, "acima" pode ser o pavimento de outra torre, e o prédio calculado na vista da torre deixava de bater com o
    aplicado no desenho inteiro (PE7a). Sem cobertura, o último andar fica com a escada ao teto (acesso à cobertura).
  - Marcos: escadas de um andar, sem regra violada (antes a reta de 3,40 m, piso 21 cm, ou a única de 9 m). A rota de
    fuga dos andares altos cresce (a U real é mais longa que a reta curta irregular), todos os andares seguem atendidos.
  - ~~Pendente~~ (feito, ver "Escada de emergência da garagem" abaixo): a escada de emergência da garagem saía com
    piso de 42 cm e violava Blondel e a NBR 9050.
- **F5a — a lei do lugar.** Leitura do código de Cambuí (16/12): a LC 12/2020 (Plano Diretor) e a LC 13/2020 (uso e
  ocupação) não têm regra de escada de edificação (só escadarias de logradouro e degraus de calçada); a regra está no
  Código de Edificações, LC 14/2020 — transcrita em `docs/normas/cambui/lc14-2020-escadas.txt`. Decisões:
  - **`LEGISLACAO`** (em `blueprintRegras.ts`): cada lei transcrita com o lugar onde vale (`valePara`: Brasil, UF ou
    cidade/UF) e o arquivo da transcrição; `legislacaoDoLugar.test.ts` relê toda transcrição. A IT 08 SAIU da semente
    (vale só em MG); a semente é o que vale em qualquer lugar (genérico + NBR).
  - **Cambuí (LC 14/2020):** Art. 57 I em TODA escada (espelho ≤ 19 cm, piso ≥ 27 cm, 62 ≤ 2E+P ≤ 64 — "ressalvadas
    as normas das coletivas": na coletiva a IT e a NBR valem junto); Anexo VI, uso comum ≥ 1,20 m; Anexo III,
    privativa ≥ 0,80 m; Art. 56, elevador acima de 11 m (regra de PAVIMENTO, `cota > 11`). Só transcritos, sem
    regra: helicoidal, guarda-corpo 0,90 m, pé-direito 2,30 m, passagem sob a escada 2,10 m.
  - **O lugar da planta** (`lugarDaPlanta`): a cidade escolhida no Mapa Regulatório (catálogo da zona) ou a da ficha
    do empreendimento, com a UF do MESMO endereço; sem cidade, a UF da ficha. Sem lugar, só a semente — a tela
    Legislação diz "cidade não definida: leis municipais e estaduais não avaliadas"; nunca supõe MG.
  - **`regrasDoLugar`** é a lista única: tela Legislação, painel da escada, "Gerar escada", casa (`EntradaDaCasa.regras`
    — a escada e a conferência) e prédio (`EntradaDoPredio.regras` → montagem do tipo → `escadaNaCaixa`). O conjunto
    da organização entra pelo texto `municipio` de `blueprint_rule_sets` ("" = todas, "MG", "Cambuí/MG"); texto sem
    UF não vale (não dá para conferir) — sem migration.
  - Os marcos do prédio são de MG (`REGRAS_DE_MG` na fixture): a escada sai igual. A casa não muda (A-1 é isenta da
    IT 08). Em Cambuí a escada de uso comum passa de 1,10 a 1,20 m; caixa de 1,15 m: "faltam 5 cm de largura".
- **F5b — Legislação no Mapa Regulatório.** Uma operação, um lugar: a lei se vê e a regra da organização se cria e se
  exclui SÓ no Mapa Regulatório, sub-aba **Legislação** (ao lado de Mapas).
  - Lista: regras-base (Brasil), cada lei de `LEGISLACAO` e cada conjunto da organização, com "Vale para", nº de regras
    e origem. A lei abre NA PRÓPRIA TELA, com Voltar (6 colunas não cabem num drawer de 672 px; regra de `ui/sheet.tsx`:
    tela in-flow, não drawer mais largo). Lei transcrita é só leitura; conjunto da organização tem "Excluir a regra".
  - "Nova regra" (drawer): **Vale para** = todas as plantas, um estado ou uma cidade (busca de cidade). A regra entra
    no conjunto `nomeDoConjuntoDaOrg(valePara)` ("Regras da organização — Cambuí/MG"), com `municipio` = o texto do
    lugar; o motor valida antes de gravar e o botão desligado diz o que falta.
  - Editor (Analisar › Verificar legislação › Regras): só leitura, com a coluna "Vale para" e o botão "Editar no Mapa
    Regulatório" (sai do editor e abre a sub-aba Legislação). Mostra só o que vale no lugar da planta.
- **NBR 9050 conferida (16/12).** Itens e valores em `docs/normas/nbr9050/escadas-e-rampas.md` (sem o texto da ABNT).
  Na escada e na rampa de ÁREA COMUM (6.1.1.1): 6.8.2 nas faixas que já existiam; novas 6.8.3 largura ≥ 1,20, 6.8.7
  patamar a cada 3,20 m, 6.8.8 patamar ≥ 1,20 (variável nova `patamares`); rampa 6.6.2 (Tabela 4, desnível por segmento)
  e 6.6.2.5 largura ≥ 1,20. Efeito: a escada de uso comum fora de Cambuí passa de 1,10 a 1,20 m (a IT 08 aceitava 1,10);
  casa, prédios e os 4 marcos não mudam. Defeito achado no caminho: o gerador só tentava a pisada do CENTRO da faixa —
  com a faixa larga (sem a IT 08), o U deixava de caber e a frase saía "faltam ."; agora tenta as pisadas aceitas do
  centro para fora.
- **Escada de emergência da garagem pelo gerador (16/12).** Em cada subsolo, a reta sai de `gerarEscadas` (forma
  `RETA`, largura mínima a da escada do núcleo, nas regras do lugar — `EntradaDoPredio.regras` chega a
  `lancarSubsolos`). Antes era uma reta do comprimento do eixo da U do núcleo (6,745 m), com a pisada esticada a ~42 cm;
  agora 4,528 m (16 pisadas de 283 mm). Se a reta passar do lance máximo, o patamar entra no meio (os vértices do
  eixo vêm do gerador). Nenhuma reta atende = pendência SEM_SOLUCAO "desenhe-a à mão", sem caixa nem escada.
  Marcos: a caixa fica 2,2 m mais curta — R8 −4 m² (1 subsolo), R12 −8 m² (2), rota de fuga do subsolo mais curta
  (R12 pior 56,9 → 50,8 m), menos placas/luminárias/extintor e um furo de compatibilização a menos (uma parede da
  caixa saiu do caminho de um tubo).
- **Pontos anotados com o usuário (16/12).** (1) 3D sem laje estrutural: a laje fina do piso de cada pavimento é furada
  pelo vão da escada (`vaosDaEscadaNoPiso`, mesma conta de cota de `furosDaEscada`) — #1160. (2) Ir a um elemento a
  partir de qualquer tela liga a ferramenta Selecionar (`irAoElemento`; decisão do usuário) — #1159. (3) NBR 9050
  conferida — #1156. (4) **Rampa com patamar:** `comPatamares` vale na rampa; o desnível se reparte só nos lances, todos
  com a mesma inclinação; patamar plano na cota do lance de baixo; `fatiasDaEscada` dá lance inclinado + patamar plano;
  a regra 6.6.2 (desnível por segmento) lê o maior lance. (5) Escada de acesso soma a camada de piso do ambiente na
  ponta que toca o prédio (1º ambiente no prolongamento do eixo, até 1 m; decisão do usuário) — #1161. Sem mudança
  de versão do kernel: o payload não muda, só contas derivadas.
