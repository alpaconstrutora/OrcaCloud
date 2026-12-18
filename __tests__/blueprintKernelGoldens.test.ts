/**
 * Golden files do kernel geométrico (PRD §20.1).
 *
 * ⚠️ Hashes revisados SEIS vezes, e as seis por mudança de FORMATO, nunca de
 * geometria. Nas seis, a contagem de ambientes dos seis casos seguiu idêntica — é
 * essa asserção, e não o hash, que prova que o desenho não mudou. As seis vieram
 * acompanhadas de bump de `KERNEL_VERSION`.
 *
 *   0.1.0 → 0.2.0 (08/08/2026): o payload passou a referenciar nível e parede por
 *   índice em vez de `levelId`/`wallId`, para parar de vazar identificador volátil.
 *
 *   0.2.0 → 0.3.0 (09/08/2026): entraram as etiquetas de ambiente (`labels`). São
 *   conteúdo, não decoração — renomear um ambiente muda o desenho de forma
 *   observável e precisa mudar o hash, senão publicar depois de renomear seria
 *   idempotente e o nome nunca chegaria ao snapshot.
 *
 *   0.3.0 → 0.4.0 (14/08/2026): `Opening` ganhou `hingeAtStart`/`swingReversed`
 *   (girar/espelhar porta). Nenhum dos seis casos abaixo tem abertura — `openings`
 *   continua `[]` nos seis — então o hash só mudou pela versão embutida no
 *   payload, não pelo conteúdo. É exatamente o que este arquivo existe para pegar
 *   se algum dia NÃO fosse esse o motivo.
 *
 *   0.4.0 → 0.5.0 (21/08/2026): `Boundary` ganhou `kind` (TERRENO/DIVISA) e
 *   `papel`, para a ferramenta de terreno. Nenhum dos seis casos abaixo tem
 *   limite — `boundaries` continua `[]` nos seis — então, de novo, só a versão
 *   embutida mudou.
 *
 *   ⚠️ E isso foi PROVADO, não suposto: com a string de versão trocada de volta
 *   para 0.4.0, o payload dos seis casos volta a bater BYTE A BYTE com o golden
 *   anterior, e as contagens de ambientes (9/49/144/3/78/4) seguiram idênticas.
 *   Atualizar golden sem essa conferência é o jeito mais fácil de carimbar uma
 *   regressão de geometria como "mudança de formato".
 *
 *   0.6.0 → 0.7.0 (23/08/2026): a PORTA DE CORRER entrou no modelo — `Opening`
 *   ganhou o tipo `sliding` e o campo `embutida`. Nenhum dos seis casos tem
 *   abertura de espécie nenhuma, e `embutida` é emitida SÓ em abertura de
 *   correr — então, de novo, só a versão embutida no payload mudou.
 *
 *   ⚠️ Mesma prova, refeita: com a string trocada de volta para 0.6.0, os seis
 *   voltaram a bater byte a byte e os sete testes deste arquivo passaram. As
 *   contagens de ambientes (9/49/144/3/78/4) seguiram idênticas — elas são
 *   afirmadas ANTES do hash, e nenhuma delas falhou em momento algum.
 *
 *   0.5.0 → 0.6.0 (21/08/2026): a escritura entrou no modelo — `Boundary` ganhou
 *   `medidaEscrituraMm`/`confrontante` e o modelo ganhou `areaEscrituraMm2`. De
 *   novo nenhum dos seis casos tem limite, e a área de escritura é emitida como
 *   `undefined` quando não informada (some do payload), justamente para que
 *   desenho sem lote não ganhe chave nova. Mesma prova, refeita: com a versão
 *   trocada de volta para 0.5.0, os seis voltam a bater byte a byte, e as
 *   contagens seguiram 9/49/144/3/78/4.
 *
 *   0.7.0 → 0.8.0 (30/08/2026): `Wall` ganhou `alinhamento` — de que lado do eixo
 *   estava o traço clicado, para que mudar a espessura depois não arraste a face
 *   que o usuário apontou. Nenhum dos seis casos abaixo é traçado pela face (são
 *   todos construídos como `Wall` cru, sem o campo), e o canônico só EMITE a
 *   chave quando ela difere de `'EIXO'` — então, de novo, só a versão embutida no
 *   payload mudou.
 *
 *   ⚠️ Mesma prova, refeita antes de tocar num hash: com a string trocada de
 *   volta para 0.7.0, os SETE testes deste arquivo passaram sem nenhuma outra
 *   alteração, o que só acontece se os seis payloads voltarem byte a byte ao
 *   golden anterior. As contagens (9/49/144/3/78/4) foram afirmadas na linha
 *   ANTES do hash e não falharam em momento nenhum, nem antes nem depois.
 *
 *   0.8.0 → 0.9.0 (30/08/2026): a ESTRUTURA entrou no modelo — `structures`, uma
 *   família nova com seis tipos e três formas geométricas. Nenhum dos seis casos
 *   abaixo tem peça estrutural, e o canônico EMITE a chave `structures` só
 *   quando há alguma (`undefined` quando o array está vazio, para a chave sumir
 *   do payload). Então, mais uma vez, só a versão embutida no payload mudou.
 *
 *   É a primeira família nova desde `Boundary`, e por isso a prova importava
 *   mais do que nas últimas: uma família que fosse emitida como `[]` teria
 *   mudado a forma canônica de TODO desenho do acervo, e o hash teria mudado
 *   pelo motivo errado — indistinguível daqui.
 *
 *   ⚠️ Mesma prova, refeita antes de tocar num hash: com a string trocada de
 *   volta para 0.8.0, os SETE testes deste arquivo passaram sem nenhuma outra
 *   alteração — o que só acontece se os seis payloads voltarem byte a byte ao
 *   golden anterior, e portanto se a chave `structures` de fato não aparece em
 *   desenho sem estrutura. As contagens (9/49/144/3/78/4) foram afirmadas na
 *   linha ANTES do hash e não falharam em momento nenhum: as seis falhas foram
 *   todas de hash, nenhuma de geometria.
 *
 *   0.9.0 → 0.10.0 (01/09/2026): `cedeSobreposicao` entrou em `Wall` e em
 *   `Structural` — a decisão de quem abre mão do volume que dois componentes
 *   dividem. É um campo BOOLEANO em família que já existia, e o canônico o emite
 *   só quando `true`: nenhuma das seis geometrias abaixo tem estrutura, quanto
 *   mais um pilar embutido, então nenhuma delas ganha a chave.
 *
 *   ⚠️ Mesma prova, refeita antes de tocar num hash: com a string trocada de
 *   volta para 0.9.0, os SETE testes deste arquivo passaram sem nenhuma outra
 *   alteração — o que só acontece se os seis payloads voltarem byte a byte ao
 *   golden anterior, e portanto se a chave nova de fato não aparece em parede
 *   que não cede nada. As contagens (9/49/144/3/78/4) foram afirmadas na linha
 *   ANTES do hash e não falharam em momento nenhum.
 *
 *   0.10.0 → 0.11.0 (01/09/2026): a PAREDE VIROU MULTICAMADA — `Wall` ganhou
 *   `camadas`, uma lista de faixas com espessura, função e código de catálogo.
 *   As seis geometrias abaixo são todas construídas como `Wall` cru, homogêneas,
 *   sem o campo, e o canônico emite `camadas` só quando ela existe — então
 *   nenhuma delas ganha a chave.
 *
 *   Esta entrada tinha um segundo risco, que as anteriores não tinham: junto do
 *   campo entrou um desempate NOVO na ordenação canônica das paredes, por
 *   assinatura de camadas. Desempate mal escrito reordena o array e muda o
 *   payload sem nenhum campo novo aparecer — um jeito de quebrar o acervo que a
 *   prova de reverter a versão pega e mais nada pegaria. Em parede homogênea a
 *   assinatura é `''` para todas, então o desempate é neutro por construção; é
 *   isso que a prova abaixo confirma na prática.
 *
 *   ⚠️ Mesma prova, refeita antes de tocar num hash: com a string trocada de
 *   volta para 0.10.0, os SETE testes deste arquivo passaram sem nenhuma outra
 *   alteração — o que só acontece se os seis payloads voltarem byte a byte ao
 *   golden anterior, e portanto se nem a chave `camadas` aparece em parede
 *   homogênea nem o desempate novo reordenou coisa alguma. As contagens
 *   (9/49/144/3/78/4) foram afirmadas na linha ANTES do hash e não falharam em
 *   momento nenhum: as seis falhas foram todas de hash, nenhuma de geometria.
 *
 *   0.11.0 -> 0.12.0 (04/09/2026): o TELHADO entrou no modelo -- `roofs`, a
 *   familia da AGUA (plano inclinado de cobertura). E a segunda familia nova
 *   desde `structures`, e vale a mesma cautela: uma familia emitida como `[]`
 *   teria mudado a forma canonica de TODO desenho do acervo, e o hash teria
 *   mudado pelo motivo errado -- indistinguivel daqui. O canonico emite `roofs`
 *   so quando ha alguma agua.
 *
 *   (!) Mesma prova, refeita antes de tocar num hash: com a string em 0.11.0 e
 *   todo o resto do telhado JA no lugar -- entidade, comandos, canonico,
 *   quantitativo --, os SETE testes deste arquivo passaram sem nenhuma
 *   alteracao. So acontece se os seis payloads continuarem byte a byte iguais,
 *   e portanto se a chave `roofs` de fato nao aparece em desenho sem cobertura.
 *   As contagens (9/49/144/3/78/4) foram afirmadas na linha ANTES do hash e nao
 *   falharam em momento nenhum: as seis falhas foram todas de hash.
 *
 *   0.12.0 -> 0.13.0 (05/09/2026): a LINHA DE CORTE entrou no modelo --
 *   `sections`, o plano vertical por onde a edificacao e seccionada. Terceira
 *   familia nova em duas semanas (structures, roofs, sections), e a cautela e a
 *   mesma: emitida como `[]` ela teria mudado a forma canonica de TODO desenho
 *   do acervo. O canonico emite `sections` so quando ha algum corte.
 *
 *   (!) Mesma prova, refeita antes de tocar num hash: com a string em 0.12.0 e
 *   todo o corte JA no lugar, os SETE testes deste arquivo passaram sem
 *   alteracao. As contagens (9/49/144/3/78/4) foram afirmadas ANTES do hash e
 *   nao falharam: as seis falhas foram todas de hash.
 *
 *   0.13.0 -> 0.14.0 (05/09/2026): ESCADA E RAMPA entraram no modelo --
 *   `stairs`, o percurso que vence um desnivel. Quarta familia nova, mesma
 *   cautela: o canonico emite `stairs` so quando ha alguma.
 *
 *   (!) Mesma prova, refeita antes de tocar num hash: com a string em 0.13.0 e
 *   toda a escada JA no lugar -- entidade, comandos, canonico, invariantes --,
 *   os SETE testes deste arquivo passaram sem alteracao. Depois do bump, as
 *   contagens (9/49/144/3/78/4) continuaram sendo afirmadas ANTES do hash e nao
 *   falharam: as seis falhas foram todas de hash, que e o que prova que so a
 *   string da versao mudou.
 *
 *   0.14.0 -> 0.15.0 (05/09/2026): o TIPO DE ESQUADRIA entrou na abertura --
 *   `esquadria` (nome, item, descricao), emitida SO quando declarada.
 *
 *   (!) Mesma prova, refeita antes de tocar num hash: com a string em 0.14.0 e
 *   o tipo JA no lugar, os SETE testes deste arquivo passaram sem alteracao.
 *   Depois do bump, as seis falhas foram todas de hash e nenhuma de contagem.
 *
 * Trava o payload canônico de seis geometrias. Serve a um propósito específico: o
 * arranjo planar é otimizável de muitas formas — índice espacial, união-busca,
 * rejeição por caixa — e nenhuma delas PODE mudar o resultado. Estes hashes foram
 * capturados da implementação sem nenhum índice e sobreviveram intactos à
 * introdução de todos eles.
 *
 * Se um hash aqui mudar, a pergunta não é "atualizo o golden?". É "o que na
 * geometria mudou, e era para mudar?".
 *
 *   0.15.0 -> 0.16.0 (06/09/2026): a SEÇÃO EM T entrou na peça estrutural --
 *   `secaoT` (mesa + alma), a viga faixa/nervurada. Nao e familia nova: e um
 *   campo OPCIONAL numa familia que ja existia, e por isso a cautela muda de
 *   forma. Emitido em toda peca (mesmo como `undefined`), ele teria mudado a
 *   forma canonica de CADA pilar, viga e laje do acervo -- muito mais desenhos
 *   do que uma familia nova alcanca. O canonico emite `secaoT` so na peca que
 *   de fato tem uma.
 *
 *   (!) Mesma prova, refeita antes de tocar num hash: com a string em 0.15.0 e
 *   a secao T JA no lugar -- modelo, comando, canonico, quantitativo --, os
 *   SETE testes deste arquivo passaram sem alteracao. As contagens
 *   (9/49/144/3/78/4) foram afirmadas ANTES do hash e nao falharam: as seis
 *   falhas foram todas de hash.
 *
 *   0.17.0 → 0.18.0 (08/09/2026): as INSTALAÇÕES entraram no modelo — `trechos`
 *   e `terminais`, duas famílias novas, com disciplina, bitola e DUAS COTAS por
 *   trecho (é o que distingue a prumada do trecho degenerado, e o esgoto com
 *   caimento do sem).
 *
 *   É a primeira família nova desde a escada, e a mesma disciplina se aplica: o
 *   canônico EMITE as duas chaves só quando há rede (`undefined` com o array
 *   vazio, para a chave sumir do payload). Nenhuma das seis geometrias abaixo
 *   tem instalação, então nenhuma delas ganha chave — só a versão embutida no
 *   payload mudou.
 *
 *   0.70.0 → 0.71.0 (29/09/2026): E2.1 do roadmap elétrico — `Terminal.comandoGlobal`
 *   (a letra do comando vale no desenho inteiro: a escada), `true` ou ausente
 *   como `sugerida`. Nenhum dos seis casos tem ponto elétrico. Com a string em
 *   0.70.0 os sete testes deste arquivo passaram sem outra alteração; depois
 *   do bump, só os seis hashes.
 *
 *   0.71.0 → 0.72.0 (29/09/2026): E2.3 do roadmap elétrico — `Circuito.secaoNeutroMm2`
 *   e `secaoPeMm2` (neutro e PE declarados; ausentes = a norma), omitidos no
 *   canônico quando ausentes. Nenhum dos seis casos tem circuito. Com a string
 *   em 0.71.0 os sete testes passaram sem outra alteração; depois do bump, só
 *   os seis hashes.
 *
 *   0.72.0 → 0.73.0 (29/09/2026): E3.1 do roadmap elétrico — `Quadro.drs[]`
 *   (DR como peça: In, IΔn, polos, geral ou circuitos), chave `drs` no
 *   canônico, omitida sem DR. Nenhum dos seis casos tem quadro. Com a string
 *   em 0.72.0 os sete testes passaram sem outra alteração; depois do bump, só
 *   os seis hashes.
 *
 *   0.73.0 → 0.74.0 (29/09/2026): E3.2 do roadmap elétrico — `Quadro.dps`
 *   (classe, Up, In, disjuntor de desconexão), omitido no canônico quando
 *   ausente. Nenhum dos seis casos tem quadro. Com a string em 0.73.0 os sete
 *   testes passaram sem outra alteração; depois do bump, só os seis hashes.
 *
 *   0.74.0 → 0.75.0 (29/09/2026): E3.3 do roadmap elétrico — `Circuito.curva`
 *   (B/C/D) e `Quadro.icnKa`, omitidos no canônico quando ausentes. Nenhum dos
 *   seis casos tem quadro ou circuito. Com a string em 0.74.0 os sete testes
 *   passaram sem outra alteração; depois do bump, só os seis hashes.
 *
 *   0.75.0 → 0.76.0 (29/09/2026): E4.1 do roadmap elétrico — `Quadro.tipo`,
 *   `Quadro.quadroPaiId` (canônico `pai` por índice, segundo passo) e
 *   `Circuito.reserva`, omitidos quando ausentes. Nenhum dos seis casos tem
 *   quadro ou circuito. Com a string em 0.75.0 os sete testes passaram sem
 *   outra alteração; depois do bump, só os seis hashes.
 *
 *   0.76.0 → 0.77.0 (29/09/2026): E4.3 do roadmap elétrico — tipos
 *   `ENTRADA_SERVICO`/`MEDIDOR` e `Terminal.quadroId` (canônico `quadro`),
 *   omitido sem vínculo. Nenhum dos seis casos tem terminal elétrico. Com a
 *   string em 0.76.0 os sete testes passaram sem outra alteração; depois do
 *   bump, só os seis hashes.
 *
 *   0.77.0 → 0.78.0 (29/09/2026): E4.4 do roadmap elétrico — `Quadro.unidadeId`
 *   e `Terminal.unidadeId` (canônico `unidade` por índice, segundo passo),
 *   omitidos sem vínculo. Nenhum dos seis casos tem quadro, terminal ou
 *   unidade. Com a string em 0.77.0 os sete testes passaram sem outra
 *   alteração; depois do bump, só os seis hashes.
 *
 *   0.78.0 → 0.79.0 (30/09/2026): E1.1 do roadmap de incêndio — disciplina
 *   `INCENDIO`, dez tipos de ponto hidráulico de incêndio e, no sprinkler,
 *   `Terminal.fatorK`/`posicaoSprinkler`, omitidos quando ausentes. Nenhum dos
 *   seis casos tem terminal. Com a string em 0.78.0 os sete testes passaram sem
 *   outra alteração; depois do bump, só os seis hashes.
 *
 *   0.85.0 → 0.86.0 (01/10/2026): E7.2 do roadmap de incêndio — o tipo PLACA, o
 *   código e o alvo (por índice), omitidos quando ausentes. Nenhum dos seis
 *   casos tem terminal. Com a string em 0.85.0 os sete testes passaram sem
 *   outra alteração; depois do bump, só os seis hashes.
 *
 *   0.89.0 → 0.90.0 (01/10/2026): Estudo de Massa, fase M1 — a família `blocos`
 *   (bloco volumétrico), omitida no payload e na identidade quando não há bloco.
 *   Nenhum dos seis casos tem bloco. Com a string em 0.89.0 os sete testes
 *   passaram sem outra alteração; depois do bump, só os seis hashes.
 *
 *   0.88.0 → 0.89.0 (01/10/2026): Fase F do plano pós-roadmap de incêndio — os
 *   tipos MANOMETRO e DETECTOR_CHAMA. Nenhum dos seis casos tem terminal. Com a
 *   string em 0.88.0 os sete testes passaram sem outra alteração; depois do bump,
 *   só os seis hashes.
 *
 *   0.87.0 → 0.88.0 (01/10/2026): E7.4 do roadmap de incêndio — os tipos de
 *   detecção e alarme e a central do laço (por índice), omitida quando ausente.
 *   Nenhum dos seis casos tem terminal. Com a string em 0.87.0 os sete testes
 *   passaram sem outra alteração; depois do bump, só os seis hashes.
 *
 *   0.86.0 → 0.87.0 (01/10/2026): E7.3 do roadmap de incêndio — o tipo
 *   LUMINARIA_EMERGENCIA e a autonomia, omitida quando ausente. Nenhum dos seis
 *   casos tem terminal. Com a string em 0.86.0 os sete testes passaram sem outra
 *   alteração; depois do bump, só os seis hashes.
 *
 *   0.84.0 → 0.85.0 (01/10/2026): E7.1 do roadmap de incêndio — o tipo EXTINTOR
 *   e o agente, a carga e a capacidade dele, omitidos quando ausentes. Nenhum
 *   dos seis casos tem terminal. Com a string em 0.84.0 os sete testes passaram
 *   sem outra alteração; depois do bump, só os seis hashes.
 *
 *   0.83.0 → 0.84.0 (01/10/2026): E6.2 do roadmap de incêndio — a proteção da
 *   escada e as marcas de emergência da porta, omitidas quando ausentes. Os
 *   casos com escada e porta não declaram nenhuma. Com a string em 0.83.0 os
 *   sete testes passaram sem outra alteração; depois do bump, só os seis hashes.
 *
 *   0.82.0 → 0.83.0 (01/10/2026): E5.2 do roadmap de incêndio — a coleção
 *   `areasDeOperacao` (contorno, risco e nome opcionais), omitida quando não
 *   há. Nenhum dos seis casos tem área de operação. Com a string em 0.82.0 os
 *   sete testes passaram sem outra alteração; depois do bump, só os seis hashes.
 *
 *   0.81.0 → 0.82.0 (30/09/2026): E4.1 do roadmap de incêndio — curva Q×H, NPSH
 *   requerido e a principal da jockey (por índice), omitidos quando ausentes.
 *   Nenhum dos seis casos tem terminal. Com a string em 0.81.0 os sete testes
 *   passaram sem outra alteração; depois do bump, só os seis hashes.
 *
 *   0.80.0 → 0.81.0 (30/09/2026): E3.2 do roadmap de incêndio — `RESERVATORIO`
 *   na rede de incêndio e `Terminal.volumeRtiL` na caixa de água fria, omitido
 *   quando ausente. Nenhum dos seis casos tem terminal. Com a string em 0.80.0
 *   os sete testes passaram sem outra alteração; depois do bump, só os seis hashes.
 *
 *   0.79.0 → 0.80.0 (30/09/2026): E1.2 do roadmap de incêndio — três materiais
 *   de tubo novos e `MATERIAIS_DA_DISCIPLINA` na invariante. Nenhum dos seis
 *   casos tem trecho. Com a string em 0.79.0 os sete testes passaram sem outra
 *   alteração; depois do bump, só os seis hashes.
 *
 *   0.69.0 → 0.70.0 (29/09/2026): E1.2 do roadmap elétrico — `tipoEletrico`
 *   ganhou `CAIXA_PASSAGEM` (a caixa 4×4 como terminal com medidas); a ficha do
 *   componente ganhou `ligaAoPontoEletrico` (catálogo, não payload). Só
 *   vocabulário; nenhum dos seis casos tem ponto elétrico. Com a string em
 *   0.69.0 os sete testes deste arquivo passaram sem outra alteração; depois
 *   do bump, só os seis hashes.
 *
 *   0.68.0 → 0.69.0 (29/09/2026): E1.1 do roadmap elétrico — `tipoEletrico`
 *   ganhou os EQUIPAMENTOS (ar-condicionado, motor/bomba, ventilador/exaustor,
 *   portão, carregador VE), campainha, ponto de espera e aterramento. Só
 *   vocabulário; nenhum dos seis casos tem ponto elétrico. Com a string em
 *   0.68.0 os sete testes deste arquivo passaram sem outra alteração; depois
 *   do bump, só os seis hashes.
 *
 *   0.67.0 → 0.68.0 (29/09/2026): E7.1 do roadmap hidrossanitário — tanque
 *   séptico, filtro anaeróbio e sumidouro (caixas com a cota do tubo) e as
 *   medidas no AddTerminal. Com a string em 0.67.0 a suíte inteira (6.131
 *   testes) passou; depois do bump, só os seis hashes.
 *
 *   0.66.0 → 0.67.0 (29/09/2026): E6.2 do roadmap hidrossanitário — o trecho
 *   pluvial ganhou `secaoCalha` e `alturaCalhaMm` (a calha), omitidos quando
 *   ausentes. Com a string em 0.66.0 a suíte inteira (6.103 testes) passou;
 *   depois do bump, só os seis hashes.
 *
 *   0.65.0 → 0.66.0 (29/09/2026): E6.1 do roadmap hidrossanitário — a
 *   disciplina PLUVIAL e os pontos RALO_PLUVIAL, CAIXA_AREIA e LIGACAO_PLUVIAL.
 *   Só vocabulário; com a string em 0.65.0 e os tipos no lugar a suíte inteira
 *   (6.088 testes) passou; depois do bump, só os seis hashes.
 *
 *   0.64.0 → 0.65.0 (29/09/2026): E5.3 do roadmap hidrossanitário — o ponto
 *   hidráulico ganhou LIGACAO_ESGOTO (a ligação à rede pública). Só
 *   vocabulário; com a string em 0.64.0 e o tipo no lugar a suíte inteira
 *   (6.052 testes) passou; depois do bump, só os seis hashes.
 *
 *   0.63.0 → 0.64.0 (29/09/2026): E4.2 do roadmap hidrossanitário — o
 *   reservatório ganhou `papelReservatorio` (SUPERIOR/INFERIOR) e
 *   `formaReservatorio` (PRISMA/CILINDRO), omitidos quando ausentes. Mesma
 *   prova, ANTES de tocar num hash: com a string em 0.63.0 e os campos no
 *   lugar, a suíte inteira (6.007 testes) passou; depois do bump as seis falhas
 *   foram todas de hash, contagens intactas.
 *
 *   0.62.0 → 0.63.0 (28/09/2026): E1.1 do roadmap hidrossanitário — o trecho
 *   ganhou `material` (PVC soldável, CPVC, PPR, cobre), omitido do canônico
 *   quando ausente. Mesma prova, refeita ANTES de tocar num hash: com a string
 *   em 0.62.0 e o campo no lugar, a suíte inteira (5.836 testes) passou; depois
 *   do bump as seis falhas foram todas de hash, contagens intactas.
 *
 *   0.61.0 → 0.62.0 (28/09/2026): E0.4 do roadmap hidrossanitário — o ponto
 *   hidráulico ganhou nove tipos (BIDE, BANHEIRA, MICTORIO, VALVULA_DESCARGA,
 *   PONTO_ESPERA, TORNEIRA_BOIA, RALO_LINEAR, REGISTRO_ESFERA, VRP). Só
 *   vocabulário: nenhum dos seis casos tem terminal. Mesma prova, refeita ANTES
 *   de tocar num hash: com a string em 0.61.0 e os tipos no lugar, 294 testes de
 *   kernel/goldens/hidráulica passaram; depois do bump as seis falhas foram todas
 *   de hash (a contagem de ambientes, afirmada antes, passou nas seis).
 *
 *   0.60.0 → 0.61.0 (26/09/2026): CAR (fase A5) — a família "área" ganhou os
 *   temas ambientais do SICAR (APP, RESERVA_LEGAL, VEGETACAO_NATIVA,
 *   AREA_CONSOLIDADA, SERVIDAO, HIDROGRAFIA). É só vocabulário novo: nenhum dos
 *   seis casos tem área, e o canônico de uma área não mudou de forma. Mesma
 *   prova, refeita ANTES de tocar num hash: com a string em 0.60.0 e os tipos no
 *   lugar, 322 testes de kernel/goldens/loteamento passaram; só depois do bump
 *   as seis falhas foram todas de hash.
 *
 *   0.59.0 → 0.60.0 (26/09/2026): O QUE O SIGEF PEDE (fase A4) — o vértice
 *   ganhou `sigmaEMm`/`sigmaNMm`/`sigmaHMm`/`altitudeM`, a divisa ganhou
 *   `tipoDeLimite` (LA1…LN6 do INCRA) e os documentos do confrontante (CNS,
 *   matrícula, CPF/CNPJ). Tudo omitido do canônico quando ausente — nenhum dos
 *   seis casos tem limite nem vértice, então só a string da versão mudou. Mesma
 *   prova, refeita ANTES de tocar num hash: com a string em 0.59.0 e tudo JÁ no
 *   lugar (modelo, invariantes, canônico, `SetBoundarySigef`, `SetVerticeDoTerreno`
 *   com sigmas, `NomearVerticesDoTerreno` com o padrão SIGEF), 313 testes de
 *   kernel/goldens/loteamento/vértices/roteiro passaram sem tocar em hash; só
 *   depois do bump as seis falhas foram todas de hash.
 *
 *   0.58.0 → 0.59.0 (26/09/2026): VÉRTICES NOMEADOS DO TERRENO (fase A1) —
 *   `verticesDoTerreno` ({ponto, nome, tipo?, sigmaMm?, metodo?}), ancorados
 *   no ponto. Nenhum dos seis casos tem vértice nomeado e a lista é omitida
 *   quando vazia — só a string da versão mudou. Mesma prova, refeita ANTES de
 *   tocar num hash: com a string em 0.58.0 e tudo JÁ no lugar (modelo, os 3
 *   comandos Set/Remover/Nomear, invariante BAD_VERTEX, canônico ida e volta),
 *   254 testes de kernel/goldens/loteamento passaram sem tocar em hash nenhum.
 *
 *   0.57.0 → 0.58.0 (25/09/2026): O LOTEAMENTO (fase B1) — quatro famílias
 *   novas: `quadras` ({nome, pontos}), `lotes` ({quadra por ÍNDICE, numero,
 *   pontos, testadaIndex, tipo}), `vias` ({nome, eixo, larguraMm, calcadaMm})
 *   e `areasPublicas` ({tipo, nome, pontos}). Nenhum dos seis casos abaixo tem
 *   loteamento, e o canônico OMITE as quatro listas quando vazias — então só
 *   a string da versão mudou. Mesma prova, refeita ANTES de tocar num hash:
 *   com a string em 0.57.0 e tudo JÁ no lugar (modelo, os 16 comandos
 *   Add/Set/Move/Delete das quatro famílias, invariantes BAD_BLOCK/BAD_PLOT/
 *   BAD_STREET/BAD_PUBLIC_AREA, canônico ida e volta), os 248 testes de
 *   kernel/goldens passaram sem tocar em nenhum hash; só depois do bump as
 *   falhas apareceram, e todas de hash.
 *
 *   0.56.0 → 0.57.0 (21/09/2026): ETAPAS DE OBRA — fases personalizadas
 *   (backlog P2 — P2.28) — família `etapas: [{nome, ordem}]` (linha do tempo
 *   da obra, por ordem e nome; identidade `etapas`, prefixo Y) e, em parede,
 *   abertura, estrutura e componente, `etapa`/`demolidaEm` como ÍNDICES nessa
 *   lista, só quando declarados. Nenhum dos seis casos tem. Mesma prova,
 *   refeita antes de tocar num hash: com a string em 0.56.0 e tudo JÁ no
 *   lugar (modelo, comandos AddEtapa/SetEtapaProps/DeleteEtapa/
 *   SetEtapaDasPecas, invariantes `BAD_STAGE`, canônico ida e volta, status
 *   derivado por etapa em vista, quadro por etapa), 303 testes de kernel/
 *   canônico/goldens/IFC passaram; só depois do bump as seis falhas foram
 *   todas de hash.
 *   0.55.0 → 0.56.0 (21/09/2026): DEPARTAMENTO DO AMBIENTE (backlog P2 — P2.22)
 *   — `departamento?: string` na etiqueta (`labels[].departamento`, setor do
 *   ambiente: Social, Íntimo, Serviço, Circulação, Técnico… texto livre
 *   normalizado até 40 caracteres), só quando declarado. Nenhum dos seis casos
 *   tem. Mesma prova, refeita antes de tocar num hash: com a string em 0.55.0
 *   e tudo JÁ no lugar (modelo, NameSpace/SetSpaceLabelProps aceitando o
 *   campo, invariante `BAD_DEPARTMENT`, canônico ida e volta, cópia de
 *   pavimento-tipo, quadro por setor, sugestão, paleta DEPARTAMENTO), 304
 *   testes de kernel/canônico/goldens/IFC passaram; só depois do bump as seis
 *   falhas foram todas de hash.
 *   0.54.0 → 0.55.0 (21/09/2026): RODAPÉ COMO ELEMENTO (backlog P2 — P2.21) —
 *   família `rodapes: [{level, pontos[], alturaMm, itemCode, descricao,
 *   sugerido?, etiqueta?}]` (trecho de rodapé desenhado; a etiqueta de origem
 *   por índice em `labels`), identidade `rodapes` (prefixo F); a chave só
 *   aparece quando há trecho. Nenhum dos seis casos tem. Mesma prova, refeita
 *   antes de tocar num hash: com a string em 0.54.0 e tudo JÁ no lugar (modelo,
 *   comandos Add/Set/Move/Delete, RemoveLevel, invariantes `BAD_BASEBOARD`,
 *   canônico ida e volta, gerador, quantitativo quant-1.15.0 → 1.16.0 somando
 *   os trechos, orçamento), 400 testes de kernel/canônico/goldens/IFC/
 *   quantitativos/orçamento passaram; só depois do bump as seis falhas foram
 *   todas de hash.
 *   0.53.0 → 0.54.0 (21/09/2026): CORTINA DE VIDRO E BRISE (backlog P2 —
 *   P2.20) — `cortina: {moduloMm, montanteMm, painel}` e `brise: {orientacao,
 *   laminaMm, passoMm, afastamentoMm, lado}` na parede, só quando existem
 *   (parede opaca sem brise não ganha chave). Nenhum dos seis casos tem. Mesma
 *   prova, refeita antes de tocar num hash: com a string em 0.53.0 e tudo JÁ no
 *   lugar (modelo, comandos SetWallCortina/SetWallBrise, invariantes
 *   `BAD_CURTAIN`/`BAD_BRISE`, MergeWalls recusando pele diferente, canônico ida
 *   e volta, quantitativo quant-1.14.0 → 1.15.0 com painéis/montantes/lâminas e
 *   sem alvenaria na cortina, IfcCurtainWall), 398 testes de kernel/canônico/
 *   goldens/IFC/quantitativos/orçamento passaram; só depois do bump as seis
 *   falhas foram todas de hash.
 *   0.52.0 → 0.53.0 (21/09/2026): SUB-REGIÕES DO TERRENO (backlog P2 — P2.19) —
 *   família `subRegioes: [{level, material, pontos[], nome}]` (polígono do
 *   lote com material de superfície; permeável ou não), identidade
 *   `subRegioes` (prefixo J); a chave só aparece quando há sub-região. Nenhum
 *   dos seis casos tem. Mesma prova, refeita antes de tocar num hash: com a
 *   string em 0.52.0 e tudo JÁ no lugar (modelo, comandos, RemoveLevel,
 *   invariantes `BAD_SUBREGION`, canônico ida e volta, regra de permeabilidade,
 *   medida de orçamento), 361 testes de kernel/canônico/goldens/IFC/regras/
 *   orçamento passaram; só depois do bump as seis falhas foram todas de hash.
 *   0.51.0 → 0.52.0 (21/09/2026): FAMÍLIAS ANINHADAS (backlog P2 — P2.18) —
 *   tipos CONJUNTO_* no catálogo de componentes (símbolo CONJUNTO) e `pai`
 *   (índice do conjunto na lista canônica) só nos filhos; componente solto não
 *   ganha chave. Nenhum dos seis casos tem componente. Mesma prova, refeita
 *   antes de tocar num hash: com a string em 0.51.0 e tudo JÁ no lugar (modelo,
 *   `AddConjunto`, cascata de mover/girar/apagar, invariantes `BAD_COMPONENT`,
 *   canônico ida e volta), 332 testes de kernel/canônico/goldens/IFC/componentes
 *   passaram; só depois do bump as seis falhas foram todas de hash.
 *   0.50.0 → 0.51.0 (21/09/2026): VISTA DEPENDENTE (backlog P2 — P2.17) —
 *   família `vistasDependentes: [{level, nome, recorte {minX,minY,maxX,maxY},
 *   denominador}]` (recorte nomeado de planta com escala própria), identidade
 *   `vistasDependentes` (prefixo D); a chave só aparece quando há vista.
 *   Nenhum dos seis casos tem. Mesma prova, refeita antes de tocar num hash:
 *   com a string em 0.50.0 e tudo JÁ no lugar (modelo, comandos Add/Set/Delete,
 *   RemoveLevel, invariantes `BAD_DEPENDENT_VIEW`, canônico ida e volta,
 *   pranchas), 319 testes de kernel/canônico/goldens/IFC/pranchas passaram; só
 *   depois do bump as seis falhas foram todas de hash.
 *   0.49.0 → 0.50.0 (21/09/2026): NUVEM DE REVISÃO (backlog P2 — P2.15) —
 *   tipo de anotação `NUVEM` e `revisao: {numero, data}` só nela (toda nuvem
 *   tem; nenhuma outra anotação ganha chave). Nenhum dos seis casos tem
 *   anotação. Mesma prova, refeita antes de tocar num hash: com a string em
 *   0.49.0 e tudo JÁ no lugar (modelo, comandos, invariantes `BAD_ANNOTATION`,
 *   canônico ida e volta), 347 testes de kernel/canônico/goldens/IFC/anotações
 *   /exportação passaram; só depois do bump as seis falhas foram todas de hash.
 *   0.48.0 → 0.49.0 (20/09/2026): COBERTURA POR EXTRUSÃO (backlog P2 — P2.13)
 *   — `extrusao: {a, b}` na água (o eixo em planta), só na água nascida do
 *   comando `AddRoofByExtrusion` (perfil em corte → uma água por trecho reto;
 *   água à mão não ganha chave). Nenhum dos seis casos tem. Mesma prova,
 *   refeita antes de tocar num hash: com a string em 0.48.0 e tudo JÁ no lugar
 *   (modelo, comando, invariante `BAD_EXTRUSION`, canônico ida e volta,
 *   transformações), 374 testes de kernel/canônico/goldens/IFC/telhado
 *   passaram; só depois do bump as seis falhas foram todas de hash.
 *   0.47.0 → 0.48.0 (20/09/2026): PAREDE CURVA (backlog P2 — P2.12) — `arco:
 *   {centro, raioMm}` na parede, só na FACETA de um arco discretizado (comando
 *   `AddCurvedWall`, três pontos → N paredes retas com o metadado; parede reta
 *   não ganha chave). Nenhum dos seis casos tem. Mesma prova, refeita antes de
 *   tocar num hash: com a string em 0.47.0 e tudo JÁ no lugar (modelo,
 *   comando, invariante `BAD_ARC`, `retirarArcosDesfeitos`, canônico ida e
 *   volta, cópias de grupo e de pavimento tipo), 314 testes de
 *   kernel/canônico/goldens/IFC/grupos passaram; só depois do bump as seis
 *   falhas foram todas de hash.
 *   0.46.0 → 0.47.0 (20/09/2026): HVAC MÍNIMO (E11.1 do roadmap) — disciplina
 *   `MECANICA` no enum das redes; `disciplina` no shaft (só SHAFT; ausente =
 *   geral); família `CLIMATIZACAO` de componente com os tipos CONDENSADORA,
 *   EVAPORADORA, CASA_DE_MAQUINAS e EXAUSTOR (reservas de espaço com folga) e
 *   `cotaMm` no componente (base acima do piso; só emitido quando > 0). Nenhum
 *   dos seis casos tem. Mesma prova, refeita antes de tocar num hash: com a
 *   string em 0.46.0 e tudo JÁ no lugar (modelo, comandos, invariantes
 *   `BAD_CORE`/`BAD_COMPONENT`, canônico ida e volta, conflitos de reserva), 343
 *   testes de kernel/canônico/goldens/IFC/componentes passaram; só depois do
 *   bump as seis falhas foram todas de hash.
 *   0.45.0 → 0.46.0 (20/09/2026): FASES DE REFORMA — `fase: 'EXISTENTE' |
 *   'DEMOLIR'` em parede, abertura, estrutura e componente (E10.2 do roadmap);
 *   a chave só aparece quando a fase não é NOVO (o padrão e a ausência). Nenhum
 *   dos seis casos tem. Mesma prova, refeita antes de tocar num hash: com a
 *   string em 0.45.0 e a família JÁ no lugar (modelo, comando `SetFase`,
 *   invariante `BAD_PHASE`, canônico ida e volta, cópias de grupo), 263 testes
 *   de kernel/canônico/goldens passaram (a única falha era a versão dos
 *   quantitativos, 1.12.0 → 1.13.0: `fase` por linha e `totais.demolicao` /
 *   `totais.existente`, com os totais de construção só do que é NOVO); só depois
 *   do bump as seis falhas foram todas de hash.
 *   0.44.0 → 0.45.0 (19/09/2026): ANOTAÇÕES — `anotacoes: [{vista {PLANTA level |
 *   CORTE corte | ELEVACAO direcao}, pontos[], tipo TEXTO|LEADER|LINHA|HACHURA|
 *   COTA_ANGULAR, texto, alturaMm, traco, hachura, rotacaoGraus, cor}]` (E8.1 do
 *   roadmap), com identidade `anotacoes` (prefixo A); a chave só aparece quando
 *   há anotação. Nenhum dos seis casos tem. Mesma prova, refeita antes de tocar
 *   num hash: com a string em 0.44.0 e a família JÁ no lugar (modelo, comandos
 *   Add/Set/Move/Delete, invariantes `BAD_ANNOTATION`, canônico ida e volta,
 *   RemoveLevel/DeleteCorte), 248 testes de kernel/canônico/goldens passaram;
 *   só depois do bump as seis falhas foram todas de hash.
 *   0.43.0 → 0.44.0 (19/09/2026): GUARDA-CORPO E CORRIMÃO — `guardaCorpos:
 *   [{level, pontos[], alturaMm, tipo GUARDA_CORPO|CORRIMAO, material, itemCode,
 *   descricao, rotulo, sugerido?}]` (E7.3 do roadmap), com identidade
 *   `guardaCorpos` (prefixo B); a chave só aparece quando há peça. Nenhum dos
 *   seis casos tem. Mesma prova, refeita antes de tocar num hash: com a string
 *   em 0.43.0 e a família JÁ no lugar (modelo, comandos Add/Set/Move/Delete,
 *   invariantes `BAD_RAILING`, canônico ida e volta, RemoveLevel), 248 testes de
 *   kernel/canônico/goldens passaram; só depois do bump as seis falhas foram
 *   todas de hash.
 *   0.42.0 → 0.43.0 (19/09/2026): ACABAMENTOS DO AMBIENTE — a etiqueta ganha
 *   `acabamentos: {piso?: camadas[], forro?: {camadas, rebaixoMm}, rodape?:
 *   {alturaMm, itemCode, descricao} | null}` (E7.2 do roadmap; camadas no
 *   molde de `CamadaParede`), emitido só quando algo foi declarado. Nenhum dos
 *   seis casos tem. Mesma prova, refeita antes de tocar num hash: com a string
 *   em 0.42.0 e o campo JÁ no lugar (modelo, `NameSpace`/`SetSpaceLabelProps`,
 *   invariantes `BAD_FINISH`, canônico ida e volta, clone), 248 testes de
 *   kernel/canônico/goldens passaram; só depois do bump as seis falhas foram
 *   todas de hash.
 *   0.41.0 → 0.42.0 (19/09/2026): COMPONENTES — `componentes: [{level, at,
 *   larguraMm, profundidadeMm, alturaMm, rotacaoGraus, tipoId (catálogo),
 *   familia MOBILIARIO|LOUCA|BANCADA|ARMARIO|EQUIPAMENTO, rotulo, sugerido?}]`
 *   (E7.1 do roadmap), com identidade `componentes` (prefixo M); a chave só
 *   aparece quando há componente. Nenhum dos seis casos tem. Mesma prova,
 *   refeita antes de tocar num hash: com a string em 0.41.0 e a família JÁ no
 *   lugar (modelo, comandos Add/Set/Move/Delete, invariantes, canônico ida e
 *   volta, RemoveLevel), 248 testes de kernel/canônico/goldens passaram; só
 *   depois do bump as seis falhas foram todas de hash.
 *   0.40.0 → 0.41.0 (19/09/2026): RESTRIÇÃO EM PLANTA — `Boundary.kind` ganha
 *   `RESTRICAO` e o limite leva `restricao: {tipo APP|CURSO_DAGUA|SERVIDAO|
 *   NAO_EDIFICAVEL, faixaMm}` (E3.1 do roadmap); ausente nas demais divisas,
 *   então a chave só aparece onde há restrição. Nenhum dos seis casos tem.
 *   Mesma prova, refeita antes de tocar num hash: com a string em 0.40.0 e a
 *   família JÁ no lugar (modelo, comandos, arranjo planar que a ignora,
 *   canônico ida e volta, envelope − faixa), 280 testes passaram; as seis
 *   falhas foram todas de hash.
 *   0.39.0 → 0.40.0 (19/09/2026): VAGAS DE GARAGEM — `vagas: [{level, at,
 *   larguraMm, comprimentoMm, rotacaoGraus, tipo COMUM|PCD|IDOSO|MOTO, numero,
 *   sugerida?}]`, omitidas sem vaga (E2.5 do roadmap). Nenhum dos seis casos
 *   tem vaga. Mesma prova, refeita antes de tocar num hash: com a string em
 *   0.39.0 e a família JÁ no lugar (modelo, quatro comandos, RemoveLevel,
 *   canônico ida e volta, invariantes), 257 testes passaram; as seis falhas
 *   foram todas de hash.
 *   0.38.0 → 0.39.0 (19/09/2026): NÚCLEO VERTICAL — `nucleos: [{level, ate?,
 *   tipo SHAFT|ELEVADOR, ring, rotulo, pocoMm?, casaDeMaquinasMm?,
 *   capacidade?}]` (omitidos sem núcleo) e `stairs[].ate` (chegada declarada
 *   da escada multiandares, ausente quando é o próximo acima) — E2.4 do
 *   roadmap. Nenhum dos seis casos tem núcleo nem escada com chegada
 *   declarada. Mesma prova, refeita antes de tocar num hash: com a string em
 *   0.38.0 e a família JÁ no lugar (modelo, quatro comandos + `ateLevelId`,
 *   furos na laje, clash, canônico ida e volta, invariantes), 301 testes
 *   passaram; as seis falhas foram todas de hash.
 *   0.37.0 → 0.38.0 (19/09/2026): GRUPOS COM ORIGEM — `grupos: [{nome, level,
 *   pivo, origem: {walls, structures, labels} por índice, instancias: [{level,
 *   translacao, rotacaoGraus, espelho}]}]`, omitidos quando não há nenhum (E2.3
 *   do roadmap). As cópias das instâncias são MATERIALIZADAS como peças
 *   normais (uid determinístico por instância × origem), como no pavimento
 *   tipo. Nenhum dos seis casos tem grupo. Mesma prova, refeita antes de tocar
 *   num hash: com a string em 0.37.0 e a família JÁ no lugar (modelo, seis
 *   comandos, recusa `GROUP_INSTANCE`, sincronização, canônico ida e volta,
 *   invariantes), 280 testes passaram; as seis falhas foram todas de hash.
 *   0.36.0 → 0.37.0 (19/09/2026): UNIDADES — `unidades: [{numero, tipologia?,
 *   pcd, etiquetas: [índices em labels]}]`, ordenadas por número, omitidas
 *   quando não há nenhuma (E2.2 do roadmap). A área privativa, a comum e a
 *   fração ideal são DERIVADAS (`utils/blueprintUnidades.ts`), não entram no
 *   payload. Nenhum dos seis casos tem unidade. Mesma prova, refeita antes de
 *   tocar num hash: com a string em 0.36.0 e a família JÁ no lugar (modelo,
 *   quatro comandos, cascata de etiquetas órfãs, canônico ida e volta,
 *   invariantes), 257 testes passaram; as seis falhas foram todas de hash.
 *   0.35.0 → 0.36.0 (18/09/2026): PAVIMENTO TIPO — `Level.tipoDe` (índice do
 *   pavimento tipo na ordem canônica; ausente = pavimento próprio). As cópias
 *   vivas são MATERIALIZADAS no payload como peças normais, com uid
 *   determinístico por (pavimento, origem). Nenhum dos seis casos tem vínculo.
 *   Mesma prova, refeita antes de tocar num hash: com a string em 0.35.0 e o
 *   campo, a guarda `LEVEL_LINKED` e a sincronização JÁ no lugar, 262 testes
 *   passaram; as seis falhas foram todas de hash — recapturados.
 *   0.34.0 → 0.35.0 (18/09/2026): RESTRIÇÕES — `restricoes: [{tipo, alvo, referencia?,
 *   valorMm?}]` com referências por ÍNDICE nas famílias ordenadas (E1.4b do
 *   roadmap); omitidas quando não há nenhuma. Nenhum dos seis casos tem. Mesma
 *   prova, refeita antes de tocar num hash: com a string em 0.34.0 e a família
 *   JÁ no lugar (modelo, comandos, cascata de órfãs, canônico ida e volta,
 *   invariantes), 256 testes passaram; as seis falhas foram todas de hash.
 *   0.33.0 → 0.34.0 (18/09/2026): EIXOS da malha — `eixos: [{nome, a, b}]`, sem
 *   pavimento como os cortes, omitidos quando não há nenhum (E1.4 do roadmap).
 *   Nenhum dos seis casos tem eixo. Mesma prova, refeita antes de tocar num
 *   hash: com a string em 0.33.0 e a família JÁ no lugar (modelo, quatro
 *   comandos, canônico ida e volta, identidade, invariantes), 268 testes
 *   passaram; as seis falhas foram todas de hash — recapturados.
 *   0.32.0 → 0.33.0 (18/09/2026): PARÂMETROS PERSONALIZADOS — `parametros:
 *   {chave: valor}` em parede, abertura, estrutura, telhado, escada, trecho,
 *   terminal e quadro (E1.2 do roadmap). A chave só sai quando há ao menos um
 *   parâmetro; nenhum dos seis casos tem. Mesma prova, refeita antes de tocar
 *   num hash: com a string em 0.32.0 e os campos JÁ no lugar (modelo, comando
 *   `SetParametros`, canônico ida e volta, invariantes), os sete testes passaram
 *   (248 com o kernel); as seis falhas foram todas de hash — recapturados.
 *   0.31.0 → 0.32.0 (18/09/2026): a TAXONOMIA HIDRÁULICA — `Terminal.tipoHidraulico`
 *   (campo fechado: torneira, chuveiro, vaso, reservatório, ralo, caixa sifonada,
 *   registro, conexão…) e `volumeL` (litros do reservatório). As duas chaves só
 *   saem quando declaradas; nenhum dos seis casos tem rede. Mesma prova, refeita
 *   antes de tocar num hash: com a string em 0.31.0 e os campos JÁ no lugar
 *   (modelo, comandos, canônico, invariantes), os sete testes passaram; as seis
 *   falhas foram todas de hash — recapturados.
 *   0.30.0 → 0.31.0 (15/09/2026): vários circuitos por eletroduto —
 *   `Trecho.circuitoIds` sai como `circuitos` (índices) no lugar do `circuito`
 *   escalar. A chave só aparece com circuito; os goldens (só paredes) mudaram
 *   apenas pela string da versão — recapturados os seis hashes.
 *   0.29.0 → 0.30.0 (13/09/2026): `Trecho.sugerido` — o eletroduto lançado
 *   automaticamente e ainda não confirmado (o irmão de `Terminal.sugerida`).
 *   `true` ou ausente, nunca `false`; nenhum dos seis casos tem rede. Mesma
 *   prova, refeita antes de tocar num hash: com a string em 0.29.0 e o campo
 *   JÁ no lugar (modelo, comandos, canônico, canvas), as goldens passaram e as
 *   contagens (9/49/144/3/78/4) seguiram idênticas.
 *
 *   0.28.0 → 0.29.0 (13/09/2026): a ALIMENTAÇÃO do quadro — `Quadro.ligacao`,
 *   `tensaoV` e `alimentadorM` (F6 do pré-dimensionamento: demanda e
 *   alimentador). Declarações, omitidas quando ausentes; nenhum dos seis casos
 *   tem quadro. Mesma prova, refeita antes de tocar num hash: com a string em
 *   0.28.0 e os campos JÁ no lugar, as goldens passaram e as contagens
 *   (9/49/144/3/78/4) seguiram idênticas.
 *
 *   0.27.0 → 0.28.0 (13/09/2026): três declarações no CIRCUITO para o
 *   pré-dimensionamento elétrico — `ligacao` (FN/FF/FFF), `protecaoDR` e
 *   `fase` (R/S/T). Declarações do projetista, não resultados: o cálculo
 *   (`blueprintEletricaDimensionamento`) lê e sugere, nunca grava. Omitidos
 *   quando ausentes; nenhum dos seis casos tem circuito. Mesma prova, refeita
 *   antes de tocar num hash: com a string em 0.27.0 e os campos JÁ no lugar
 *   (modelo, invariantes, comandos, canônico), as goldens passaram e as
 *   contagens (9/49/144/3/78/4) seguiram idênticas.
 *
 *   0.26.0 → 0.27.0 (10/09/2026): `Terminal.interruptor` — a VARIANTE do
 *   interruptor (uma, duas, três seções, paralelo, intermediário), na
 *   simbologia que o usuário mandou em print. Campo novo, omitido quando
 *   ausente; nenhum dos seis casos tem instalação. Mesma prova, refeita antes
 *   de tocar num hash: com a string em 0.26.0 e o campo JÁ inteiro (modelo,
 *   invariante, comandos, canônico, menu, símbolo, painel, IFC), as goldens
 *   passaram e as contagens (9/49/144/3/78/4) seguiram idênticas.
 *
 *   0.25.0 → 0.26.0 (10/09/2026): o décimo primeiro valor, `INTERRUPTOR` —
 *   o comando do ponto de luz que a NBR 5410 (9.5.2.1.1) exige em todo
 *   cômodo. Mesma razão do 0.25.0: valor novo num campo fechado, que um
 *   kernel anterior recusa. Mesma prova, refeita antes de tocar num hash: com
 *   a string em 0.25.0 e o valor JÁ no lugar (kernel, rótulos, símbolo, menu,
 *   IFC `IfcSwitchingDevice.TOGGLESWITCH` lido pelo web-ifc), as goldens
 *   passaram e as contagens (9/49/144/3/78/4) seguiram idênticas.
 *
 *   0.24.0 → 0.25.0 (10/09/2026): `TIPOS_DE_PONTO_ELETRICO` ganhou o décimo
 *   valor, `LIGACAO_DIRETA` — o ponto do chuveiro e do aquecedor, que a
 *   NBR 5410 (9.5.2.3) manda ligar SEM tomada. Não é campo novo: é um valor
 *   novo num campo fechado. Sobe a versão mesmo assim porque um kernel
 *   anterior a este RECUSA o payload (`BAD_POINT_KIND`) — a compatibilidade
 *   mudou, e a string no hash é onde isso fica registrado.
 *
 *   Nenhum dos seis casos tem instalação: de novo só a versão embutida no
 *   payload mudou. Mesma prova, refeita antes de tocar num hash: com a string
 *   ainda em 0.24.0 e o valor JÁ inteiro no lugar — kernel, rótulos, símbolo,
 *   IFC (`IfcJunctionBox.POWER`, lido de volta pelo web-ifc) —, as goldens
 *   passaram e as contagens (9/49/144/3/78/4) seguiram idênticas.
 *
 *   0.23.0 → 0.24.0 (10/09/2026): dois campos para a distribuição de tomadas
 *   pedida pelo usuário — *"o sistema pode inserir uma tomada no banheiro e o
 *   projetista tem o trabalho apenas de mover"*:
 *
 *     · `SpaceLabel.tipoDeAmbiente` — banheiro, cozinha/serviço, varanda,
 *       sala/dormitório, outro. É a classe pela qual a NBR 5410 (9.5.2.2.1)
 *       conta tomadas, e mora na ETIQUETA porque o ambiente é derivado;
 *     · `Terminal.sugerida` — a marca do ponto que o sistema pôs e ninguém
 *       confirmou. Vai ao canônico como `true` ou AUSENTE, nunca `false`:
 *       "não sugerida" é o estado de todo ponto que uma pessoa pôs, e
 *       escrevê-lo mudaria a forma canônica do acervo por um campo que não o
 *       descreve. MOVER limpa a marca — mover é decidir.
 *
 *   Os dois são omitidos quando ausentes, e nenhum dos seis casos abaixo tem
 *   etiqueta classificada nem instalação: de novo só a versão embutida no
 *   payload mudou.
 *
 *   ⚠️ Mesma prova, refeita antes de tocar num hash: com a string ainda em
 *   0.23.0 e os dois campos JÁ inteiros no lugar — modelo, invariante,
 *   comandos, canônico de ida e de volta, motor de distribuição, painel e
 *   desenho —, as goldens passaram e as contagens (9/49/144/3/78/4) seguiram
 *   idênticas.
 *
 *   0.22.0 → 0.23.0 (09/09/2026): as três convenções que faltavam da prancha
 *   elétrica, todas vindas de um print de projeto real:
 *
 *     · `Trecho.circuitoId` — de onde sai o "#2,5" escrito ao lado do traço. A
 *       seção é a do CIRCUITO, e não um campo do trecho: um número próprio ali
 *       poderia divergir do quadro de cargas, e a prancha diria 2,5 num traço
 *       que a tabela soma como 4;
 *     · `Trecho.condutores` — os traços cruzando a linha (2 = fase e neutro,
 *       3 = com retorno, 4 = com terra). DECLARADO, nunca derivado;
 *     · `Terminal.comando` — a letra "a"/"b"/"c" que liga interruptor e ponto
 *       de luz. Texto, e não vínculo tipado: na prancha ela vale por ambiente e
 *       o projetista a reaproveita à vontade.
 *
 *   ⚠️ E a LEITURA do canônico teve de mudar de ORDEM: os trechos passaram a
 *   referenciar o circuito por índice, e eram lidos ANTES dos circuitos. Aqui a
 *   armadilha é pior que o TDZ do terminal — não estoura: a lista de circuitos
 *   ainda vazia devolveria todo trecho SEM circuito, calado.
 *
 *   Os três campos são omitidos quando ausentes, e nenhum dos seis casos abaixo
 *   tem instalação: de novo só a versão embutida no payload mudou.
 *
 *   ⚠️ Mesma prova, refeita antes de tocar num hash: com a string ainda em
 *   0.22.0 e as três convenções JÁ inteiras no lugar, as goldens passaram e as
 *   contagens (9/49/144/3/78/4) seguiram idênticas.
 *
 *   0.21.0 → 0.22.0 (09/09/2026): o ponto elétrico ganhou CLASSIFICAÇÃO
 *   (`tipoEletrico`), na taxonomia que o usuário informou: iluminação (teto,
 *   arandela, piso), tomadas (TUG, TUE) e especiais/dados (telefone, TV, rede,
 *   USB). Ela é campo FECHADO porque dela saem os grupos, as somas por família
 *   e a entidade IFC certa — com texto livre, "TUG", "tug" e "Tomada de uso
 *   geral" seriam três famílias e a contagem sairia plausível e errada.
 *
 *   Omitida quando ausente, e ausente é estado legítimo: todo ponto anterior a
 *   esta data está assim, e aparece como "a classificar". Nenhum dos seis casos
 *   abaixo tem instalação — de novo só a versão embutida no payload mudou.
 *
 *   ⚠️ Mesma prova, refeita antes de tocar num hash: com a string ainda em
 *   0.21.0 e a taxonomia JÁ inteira no lugar — modelo, invariante, comandos,
 *   canônico de ida e de volta, menu de inserir, inventário, painel e desenho —,
 *   as goldens passaram e as contagens (9/49/144/3/78/4) seguiram idênticas.
 *
 *   0.20.0 → 0.21.0 (09/09/2026): quadro e terminal ganharam `rotacaoGraus` —
 *   a lacuna que eu havia DECLARADO ao entregar as medidas, no mesmo dia. Ele é
 *   omitido quando ausente, e nenhum dos seis casos tem instalação: de novo só a
 *   versão embutida no payload mudou.
 *
 *   ⚠️ GRAU INTEIRO e NORMALIZADO para 0–359 no comando. Sem normalizar, `0` e
 *   `360` seriam o mesmo desenho com hashes diferentes — e um campo de ângulo é
 *   justamente onde alguém digita `-90`.
 *
 *   ⚠️ Mesma prova, refeita antes de tocar num hash: com a string ainda em
 *   0.20.0 e o giro JÁ inteiro no lugar — modelo, invariante, comandos,
 *   canônico de ida e de volta, cantos em planta, acerto do cursor, rotação 3D
 *   e IFC —, as goldens passaram e as contagens (9/49/144/3/78/4) seguiram
 *   idênticas.
 *
 *   0.19.0 → 0.20.0 (09/09/2026): QUADRO e TERMINAL ganharam MEDIDAS
 *   (`larguraMm`, `alturaMm`, `profundidadeMm`), a pedido de quem estava
 *   testando: o quadro era um quadrado de 9 PIXELS e o ponto um círculo de 4 —
 *   tamanho fixo na tela, menor que a espessura da parede ao lado num zoom de
 *   trabalho. Agora a caixa é desenhada em escala, em planta e no 3D, e o IFC
 *   leva o que foi declarado.
 *
 *   Os três campos são OMITIDOS quando ausentes, e os PADRÕES são exatamente as
 *   medidas que o IFC já emitia embutidas (400 × 300 × 200 no quadro, 100 mm
 *   cúbicos no terminal) — assim o arquivo de quem nunca declarou nada continua
 *   idêntico byte a byte. Nenhum dos seis casos abaixo tem instalação: de novo
 *   só a versão embutida no payload mudou.
 *
 *   ⚠️ Mesma prova, refeita antes de tocar num hash: com a string ainda em
 *   0.19.0 e as medidas JÁ inteiras no lugar — modelo, invariante, os dois
 *   comandos, canônico de ida e de volta, acerto do cursor, caixa 3D e IFC —,
 *   as goldens passaram e as contagens (9/49/144/3/78/4) seguiram idênticas.
 *
 *   ⚠️ E uma divergência de CONVENÇÃO foi achada no caminho, antes de vazar: eu
 *   havia escrito a caixa 3D com a cota como BASE, e o `emitirQuadro` do IFC já
 *   tratava a cota como CENTRO (nasce em `cota − altura/2`). Duas convenções
 *   para a mesma peça fariam o 3D e o arquivo entregue discordarem em meia
 *   altura — plausível demais para alguém notar olhando. Venceu a que já estava
 *   publicada.
 *
 *   0.18.0 → 0.19.0 (08/09/2026): CIRCUITO e QUADRO entraram no modelo, e o
 *   terminal ganhou `circuitoId` e `potenciaW`. As duas famílias saem só quando
 *   existem, e os dois campos do terminal são OMITIDOS quando ausentes — o que
 *   protege os desenhos que já têm ponto elétrico e foram feitos antes de
 *   circuito existir.
 *
 *   ⚠️ E um defeito de TDZ apareceu no caminho: a projeção do terminal
 *   referencia o índice do circuito, e o bloco dos circuitos estava ABAIXO do
 *   dos terminais no `projetar`. Todo desenho com ponto elétrico estourava
 *   "Cannot access before initialization" — o mesmo defeito que derrubou a
 *   vista 3D em 05/09/2026. A ordem dos blocos ali é obrigatória, não estética.
 *
 *   ⚠️ Mesma prova, refeita antes de tocar num hash: com a string ainda em
 *   0.18.0 e as duas famílias JÁ inteiras no lugar — modelo, invariantes,
 *   quatro comandos, canônico de ida e de volta, cascata de pavimento e quadro
 *   de cargas —, a SUÍTE INTEIRA passou (3.217 casos), estes sete inclusive.
 *
 *   ⚠️ Mesma prova, refeita antes de tocar num hash: com a string ainda em
 *   0.17.0 e as instalações JÁ inteiras no lugar — modelo, invariantes, quatro
 *   comandos, canônico de ida e de volta, cascata de pavimento e quantitativo —,
 *   a SUÍTE INTEIRA passou (3.162 casos), estes sete inclusive. As contagens
 *   (9/49/144/3/78/4) foram afirmadas ANTES do hash e não falharam em momento
 *   nenhum: as seis falhas do bump foram todas de hash, nenhuma de geometria.
 */

import { describe, expect, it } from 'vitest';
import type { BlueprintModel, Wall } from '../utils/blueprintKernel';
import { recomputeSpaces, snapshotHash } from '../utils/blueprintKernel';

/** Grade k×k de salas quadradas de lado `s`, deslocada por (ox, oy). */
function grid(k: number, s = 3000, ox = 0, oy = 0): Wall[] {
  const walls: Wall[] = [];
  const push = (ax: number, ay: number, bx: number, by: number) => {
    walls.push({
      id: 'tmp',
      levelId: 'lvl_0001',
      a: { x: ox + ax, y: oy + ay },
      b: { x: ox + bx, y: oy + by },
      thicknessMm: 150,
      heightMm: 2800,
    });
  };
  for (let i = 0; i <= k; i++) {
    for (let j = 0; j < k; j++) {
      push(j * s, i * s, (j + 1) * s, i * s);
      push(i * s, j * s, i * s, (j + 1) * s);
    }
  }
  return walls;
}

function model(walls: Wall[]): BlueprintModel {
  return {
    levels: [{ id: 'lvl_0001', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }],
    walls: walls.map((w, i) => ({ ...w, id: `wal_${String(i + 1).padStart(5, '0')}` })),
    openings: [],
    boundaries: [],
    labels: [],
    spaces: [],
    seq: {},
  };
}

function line(ax: number, ay: number, bx: number, by: number): Wall {
  return {
    id: 'tmp',
    levelId: 'lvl_0001',
    a: { x: ax, y: ay },
    b: { x: bx, y: by },
    thicknessMm: 150,
    heightMm: 2800,
  };
}

const CASES: Record<string, { walls: Wall[]; spaces: number; hash: string }> = {
  grid3: {
    walls: grid(3),
    spaces: 9,
    hash: 'd2929665debe9a66580c96cb33cdd5bd789526b391847f867f0a080065400c7b',
  },
  grid7: {
    walls: grid(7),
    spaces: 49,
    hash: '640d9000e642658d8cd172df35c2fbf7e345936b1ad549d99dfcba76ba90eb96',
  },
  grid12: {
    walls: grid(12),
    spaces: 144,
    hash: '43faab996254d5e25c86d301153ec2ccbf3fa9ece4fd19a9aa0b7fca8a0d41f5',
  },

  // Três anéis encaixados sem se tocarem: exercita contenção entre componentes
  // desconexos, que é onde a heurística "a maior área é a face externa" quebrava.
  ilhaAninhada: {
    walls: [...grid(1, 24000), ...grid(1, 12000, 6000, 6000), ...grid(1, 4000, 10000, 10000)],
    spaces: 3,
    hash: 'fb790480ba3bc43c59500096dd93129bec360a18dfa266b6397485ece355e27c',
  },

  // 14 retas oblíquas em posição geral. O deslocamento quadrático na ponta superior
  // é deliberado: com deslocamento linear nas duas pontas as retas ficam
  // CONCORRENTES num único ponto, um feixe que não tem face limitada nenhuma.
  // As 78 faces de EIXO são exatamente (n−1)(n−2)/2 para n = 14; desde 0.135.0, 11 delas são fresta (o vazio entre
  // as paredes de 150 que se cruzam não comporta 50 mm) e não são ambiente.
  obliquos: {
    walls: Array.from({ length: 14 }, (_, i) => line(i * 700, 0, 9000 - i * i * 40, 9000)),
    spaces: 67,
    hash: 'd8bd204286bc224397edda2c0ef05a3943e8ecf9d414648f64b0da08e9a51042',
  },

  // Verticais a 0 / 4000 / 4003 / 8000 / 8004 mm: pares dentro e fora da tolerância
  // de 5 mm no mesmo desenho.
  quaseTolerancia: {
    walls: [
      ...[0, 4000, 4003, 8000, 8004].map((x) => line(x, 0, x, 6000)),
      ...[0, 3000, 6000].map((y) => line(0, y, 8004, y)),
    ],
    spaces: 4,
    hash: 'e570c296138429b29c1c3268ae27c3690cab48878c013702fdba3a3c813bac24',
  },
};

/**
 *   0.90.0 → 0.91.0 (04/10/2026): `Opening.vidro` — fator solar, U e proteção
 *   solar da abertura (E1.1 da climatização). Nenhum dos seis casos tem abertura,
 *   e `vidro` é omitido quando ausente — só a versão embutida mudou. Mesma prova,
 *   refeita ANTES de tocar num hash: com a string em 0.90.0 e o vidro no código,
 *   os sete testes deste arquivo e os sete de `blueprintEsquadria` passaram sem
 *   outra alteração; as contagens (9/49/144/3/78/4) seguiram idênticas.
 *
 *   0.91.0 → 0.92.0 (04/10/2026): o equipamento de climatização como peça da
 *   rede (E3): 20 tipos de ponto, as disciplinas FRIGORIGENA e DRENO_AC,
 *   `Terminal.capacidadeBtuH`/`condensadoraId` (índice `condensadora` no
 *   canônico) e `Trecho.bitolaSuccaoMm`/`isolamentoMm`. Nenhum dos seis casos
 *   tem rede, e todas as chaves novas são omitidas quando ausentes — só a versão
 *   embutida mudou. Mesma prova, refeita ANTES de tocar num hash: com a string
 *   em 0.91.0 e a climatização no código, os sete testes deste arquivo e os
 *   doze de `blueprintClimatizacaoTipos` passaram sem outra alteração; depois do
 *   bump as seis falhas foram todas de hash e as contagens (9/49/144/3/78/4)
 *   seguiram idênticas.
 *
 *   0.92.0 → 0.93.0 (05/10/2026): o duto retangular (`Trecho.alturaDutoMm`), a
 *   vazão do terminal de ar (`Terminal.vazaoM3h`) e os materiais de duto (E7.1 da
 *   climatização). Nenhum dos seis casos tem rede, e as chaves novas são omitidas
 *   quando ausentes — só a versão embutida mudou. Mesma prova, refeita ANTES de
 *   tocar num hash: com a string em 0.92.0 e o código novo, os sete testes deste
 *   arquivo e os de climatização, duto e HVAC passaram sem outra alteração; depois
 *   do bump as seis falhas foram todas de hash, contagens idênticas.
 *
 *   0.93.0 → 0.94.0 (10/10/2026): dois tipos de ponto novos, COLETOR_VRF e
 *   SIFAO_DRENO (pendências C4/C6 da climatização), sem campo novo. Mesma prova,
 *   refeita ANTES de tocar num hash: com a string em 0.93.0 e os tipos no código,
 *   os sete testes deste arquivo e os de climatização (HVAC, dutos, VRF, linha,
 *   símbolos, numeração) passaram sem outra alteração; depois do bump as seis
 *   falhas foram todas de hash, contagens idênticas.
 *
 *   0.94.0 → 0.95.0 (11/10/2026): tipo de anotação novo, COTA_LINEAR (F5 do plano
 *   recursos-video-synaps), sem campo novo — pontos medidos + a posição da linha.
 *   Nenhum dos seis casos tem anotação. Mesma prova, refeita ANTES de tocar num
 *   hash: com a string em 0.94.0 e o tipo + a invariante no código, os sete testes
 *   deste arquivo passaram; depois do bump as seis falhas foram todas de hash
 *   (cada hash antigo aparecia UMA vez no arquivo), contagens idênticas.
 *
 *   0.95.0 → 0.96.0 (11/10/2026): `CamadaParede.hachura` opcional (F6 do plano
 *   recursos-video-synaps), emitida só quando declarada — nenhum dos seis casos
 *   tem camada. Mesma prova, refeita ANTES de tocar num hash: com a string em
 *   0.95.0 e o campo, a validação e o canônico único (`camadaCanonica`) no lugar,
 *   411 testes de kernel/goldens/camadas/acabamentos/telhado/IFC passaram; depois
 *   do bump as seis falhas foram todas de hash (cada uma UMA vez), contagens idênticas.
 *
 *   0.96.0 → 0.97.0 (11/10/2026): `Anotacao` ganhou material/fundo/tracejadoMm/plano/ordem
 *   (F7), opcionais e emitidos só quando declarados — nenhum dos seis casos tem anotação.
 *   Mesma prova, ANTES de tocar num hash: com a string em 0.96.0 e tudo no lugar, 293
 *   testes de kernel/goldens/anotações/nuvem/cotas/padrões passaram; depois do bump as seis
 *   falhas foram todas de hash (cada uma UMA vez), contagens idênticas.
 *
 *   0.97.0 → 0.98.0 (11/10/2026): `Opening` ganhou `configuracao` (folhas e bandeira, F8),
 *   opcional e emitida só quando declarada — nenhum dos seis casos tem abertura configurada.
 *   Mesma prova, ANTES de tocar num hash: com a string em 0.97.0 e tudo no lugar, 318
 *   testes de kernel/goldens/esquadria/quantitativo/igualar passaram; depois do bump as seis
 *   falhas foram todas de hash (cada uma UMA vez), contagens idênticas.
 *
 *   0.98.0 → 0.99.0 (12/10/2026): família nova `cameras` (F12), omitida quando não há — nenhum
 *   dos seis casos tem câmera. Mesma prova, ANTES de tocar num hash: com a string em 0.98.0 e
 *   tudo no lugar, 339 testes de kernel/goldens/identidade/comentários/comandos/câmera/folhas/BCF
 *   passaram; depois do bump as seis falhas foram todas de hash (cada uma UMA vez), contagens idênticas.
 *
 *   0.99.0 → 0.100.0 (13/10/2026): classificação NBR 12721 na etiqueta, acessórios na unidade e
 *   família nova `ambientesDeclarados` — tudo omitido quando ausente; nenhum dos seis casos tem.
 *   Mesma prova, ANTES de tocar num hash: com a string em 0.99.0 e tudo no lugar, 4.191 testes de
 *   blueprint/planta/sync passaram; depois do bump as seis falhas foram todas de hash (cada uma UMA
 *   vez), contagens idênticas. (Primeira versão de 3 dígitos: 6 testes comparavam a versão como
 *   TEXTO — '0.100' < '0.46' — e passaram a comparar número.)
 *
 *   0.100.0 → 0.101.0 (14/10/2026): `AcessorioDaUnidade.levelUid?` (acessório da unidade de andar
 *   copiado), omitido quando ausente — nenhum dos seis casos tem unidade. Mesma prova, ANTES de
 *   tocar num hash: com a string em 0.100.0, 4.252 testes passaram; depois do bump as seis falhas
 *   foram todas de hash (cada uma UMA vez), contagens idênticas.
 *
 *   0.101.0 → 0.102.0 (14/10/2026): `SpaceLabel.uso?` (o uso do ambiente; o tipo NBR 5410 sai
 *   dele), omitido quando ausente — nenhum dos seis casos tem etiqueta. Mesma prova, ANTES de
 *   tocar num hash: com a string em 0.101.0, 4.563 testes de blueprint/planta passaram; depois do
 *   bump as seis falhas foram todas de hash (cada uma UMA vez), contagens idênticas.
 *
 *   0.102.0 → 0.103.0 (18/10/2026): `Escada.desdeCotaMm?` (a escada de acesso, da calçada ao piso
 *   — F25 da casa automática), omitido quando ausente — nenhum dos seis casos tem escada. Mesma
 *   prova, ANTES de tocar num hash: com a string em 0.102.0, os 7 goldens passaram; depois do bump
 *   as seis falhas foram todas de hash (cada uma UMA vez), contagens idênticas.
 *
 *   0.103.0 → 0.104.0 (18/10/2026): `muros?` (o muro, a grade e os portões — F26 da casa
 *   automática) e `Escada.veicular?`, omitidos quando ausentes — nenhum dos seis casos tem muro
 *   nem rampa. Mesma prova, ANTES de tocar num hash: com a string em 0.103.0, os 7 goldens
 *   passaram; depois do bump as seis falhas foram todas de hash, contagens idênticas.
 *
 *   0.104.0 → 0.105.0 (24/10/2026): `registrosDeLancamento?` (com que escolhas cada motor de
 *   lançamento lançou — F1 do plano relancar-quando-escolha-muda), omitido quando ausente —
 *   nenhum dos seis casos tem registro. Mesma prova, ANTES de tocar num hash: com a string em
 *   0.104.0, os 7 goldens (e 1.652 testes de kernel/payload/hash/versão) passaram; depois do
 *   bump as seis falhas foram todas de hash (cada uma UMA vez), contagens idênticas.
 *
 *   0.105.0 → 0.106.0 (12/11/2026): `Level.copiaInstalacoes?` (o pavimento tipo copia as
 *   instalações — PA1 do prédio automático), omitido quando ausente — nenhum dos seis casos tem
 *   pavimento tipo. Mesma prova, ANTES de tocar num hash: com a string em 0.105.0, os goldens, os
 *   marcos da casa e do prédio e 1.073 testes de kernel/payload/hash/elétrica passaram (as 9
 *   falhas eram só as que conferem a string da versão e o bundle); depois do bump as seis falhas
 *   foram todas de hash.
 *
 *   0.106.0 → 0.107.0 (14/11/2026): `Terminal.unidadeLevelId?` (o pavimento da unidade que o medidor mede — o 501 é
 *   a 101 no 5º pavimento; PA5 do prédio automático), omitido quando ausente — nenhum dos seis casos tem medidor.
 *   Mesma prova, ANTES de tocar num hash: com a string em 0.106.0, a suíte da planta inteira (5.217 testes, com os
 *   goldens, os dois marcos e a planta-api) passou; depois do bump as seis falhas foram todas de hash.
 *
 *   0.107.0 → 0.108.0 (14/11/2026): `Terminal.unidadeId` vale também no HIDRÔMETRO (o individual da unidade; PA6 do
 *   prédio automático) — só a invariante muda. Mesma prova: com a string em 0.107.0, os goldens, os dois marcos e o teste
 *   do uso coletivo passaram; depois do bump as seis falhas foram todas de hash.
 *
 *   0.108.0 → 0.109.0 (15/11/2026): o ponto de esgoto aceita `CAIXA_SEPARADORA` e `POCO_DE_RECALQUE` (a drenagem da
 *   garagem; PA8c do prédio automático) — vocabulário novo, forma igual. Mesma prova: com a string em 0.108.0, os
 *   goldens, os dois marcos e os testes de hidráulica, IFC e quantitativos passaram (22 arquivos, 209 testes); depois do
 *   bump as seis falhas foram todas de hash.
 *
 *   0.111.0 → 0.112.0 (06/12/2026): `SpaceLabel.usoDoCatalogo?` (o id do uso de ambiente criado pela organização —
 *   "Home office" por cima de Escritório), omitido quando ausente — nenhum dos seis casos tem etiqueta. Mesma prova,
 *   ANTES de tocar num hash: com a string em 0.111.0, os goldens e os marcos da casa e do prédio (11 arquivos, 250
 *   testes) passaram; depois do bump as seis falhas foram todas de hash.
 *
 *   0.112.0 → 0.113.0 (07/12/2026): o separador (`DIVISA`) do pavimento tipo passa a se copiar para as cópias, e na
 *   cópia é recusado — nenhum dos seis casos tem pavimento tipo. Mesma prova: com a string em 0.112.0, goldens, marcos
 *   e testes de kernel (632) passaram; depois do bump as seis falhas foram todas de hash.
 *
 *   0.114.0 → 0.115.0 (08/12/2026): parede em linha de espessura diferente, encostada ponta com ponta, fica UNIDA no
 *   arranjo (`pontesEmLinha`) — nenhum dos seis casos tem esse encontro. Mesma prova: com a string em 0.114.0, goldens,
 *   marcos de casa/prédio e a suíte de planta (6501 testes) passaram; depois do bump as seis falhas foram todas de hash.
 *
 *   0.115.0 → 0.116.0 (09/12/2026): a ponta fina entrando no corpo da grossa também fica unida, e o grau dos vértices
 *   (pontas soltas) usa os segmentos do arranjo — nenhum dos seis casos tem esse encontro, guarda-corpo ou pilar. Mesma
 *   prova: com a string em 0.115.0, goldens, marcos e a suíte de planta (6505) passaram; depois, só hash.
 *
 *   0.116.0 → 0.117.0 (09/12/2026): guarda-corpo, muro e vaga ganham `modelo` (o nome do modelo do cadastro), omitido
 *   quando ausente — nenhum dos seis casos tem essas peças. Mesma prova: com a string em 0.116.0, goldens, marcos e
 *   plantaApi passaram (23); depois, só hash.
 *   0.118.0 → 0.119.0 (10/12/2026): guarda-corpo ganha `pecas` (a lista de peças — corrimão, montante, vidro…),
 *   omitida quando ausente ou vazia — nenhum dos seis casos tem guarda-corpo. Mesma prova, ANTES de tocar num hash:
 *   com a string em 0.118.0, goldens e os marcos da casa e do prédio passaram (6 arquivos, 19 testes); depois, só hash.
 *   0.119.0 → 0.120.0 (11/12/2026): componente ganha `modelo`, `itemCode`, `descricao` e o ponto do tipo OUTRO; escada
 *   ganha `modelo` — todos omitidos quando ausentes. Mesma prova: com a string em 0.119.0, goldens, marcos e plantaApi
 *   passaram (7 arquivos, 23 testes); depois, só hash.
 *   0.120.0 → 0.121.0 (11/12/2026): componente e escada ganham `materiais` (material por parte), omitido quando ausente
 *   ou vazio. Mesma prova: com a string em 0.120.0, goldens, marcos e plantaApi passaram (7 arquivos, 23 testes);
 *   depois, só hash.
 *   0.123.0 → 0.124.0 (13/12/2026): a cópia do pavimento tipo leva os guarda-corpos do tipo (a varanda não some mais
 *   nos andares cópia). Nenhum dos seis casos tem pavimento tipo. Mesma prova: com a string em 0.123.0, goldens, marcos
 *   e plantaApi passaram (7 arquivos, 23 testes) e os 599 arquivos da Planta também; depois, só hash.
 *   0.126.0 → 0.127.0 (14/12/2026): `origemDoProjeto` e `VerticeDoTerreno.cotaM`, omitidos quando ausentes; copiar e
 *   colar pavimento deixam o LOTE de fora — nenhum dos seis casos tem lote nem origem. Mesma prova: com a string em
 *   0.126.0, goldens, marcos e plantaApi passaram (22 de 23 — a 23ª é o bundle, já em 0.127.0); depois, só hash.
 *   0.127.0 → 0.128.0 (16/12/2026): escada de piso ACABADO a piso acabado (camadas do piso do ambiente) e patamar real
 *   (`comPatamares`, `patamarMm`), omitidos quando ausentes. Nenhum dos seis casos tem escada. Mesma prova: com a string
 *   em 0.127.0, goldens, marcos e plantaApi passaram (7 arquivos, 23 testes); depois, só hash.
 *   0.130.0 → 0.131.0 (17/12/2026): ambiente pelo VAZIO entre os corpos (F2-1 do plano das paredes BIM) — a ponta que
 *   para na face da vizinha fecha; quem já fechava pelo eixo fica com o anel de sempre, e o vazio (`Space.vazio`) não
 *   vai ao payload. Os seis casos fecham todos pelo eixo. Mesma prova, ANTES de tocar num hash: com a string em
 *   0.130.0, goldens e os marcos da casa e do prédio passaram byte a byte (6 arquivos, 19 testes) e o plantaApi só
 *   acusou o bundle (já em 0.131.0); depois, só hash. O mesmo vale para o Garden real: 784 de 784 ambientes idênticos.
 *   0.131.0 → 0.132.0 (17/12/2026): ambiente VAZIO (`SpaceLabel.semPiso`, shaft/buraco) — sem piso, forro e rodapé,
 *   área à parte e laje do piso furada; a chave só é emitida quando ligada. Nenhum dos seis casos tem etiqueta. Mesma
 *   prova, ANTES de tocar num hash: com a string em 0.131.0 (e quant-1.34.0), goldens e os marcos da casa e do prédio
 *   passaram byte a byte (6 arquivos, 19 testes); depois, só hash.
 *   0.132.0 → 0.133.0 (17/12/2026): a ponta na FACE anda com a face (F2-5) — troca de espessura/camadas e arraste com
 *   junções levam a ponta de parede e de separador que morria numa face para a face nova. Nenhum dos seis casos tem
 *   ponta na face. Mesma prova, ANTES de tocar num hash: com a string em 0.132.0, goldens, marcos e plantaApi
 *   passaram (7 arquivos, 23 testes); depois, só hash.
 *   0.133.0 → 0.134.0 (18/12/2026): `SpaceLabel.paredesInteiras` (só emitida quando ligada), a faixa dentro da parede
 *   fechada por separador na face sai do arranjo e `interiorPoint(…, porFolga)` para o nome do ambiente (o padrão não
 *   muda). Nenhum dos seis casos tem separador nem etiqueta. Mesma prova, ANTES de tocar num hash: com a string em
 *   0.133.0, goldens, marcos e plantaApi passaram (7 arquivos, 23 testes); depois, só hash.
 *   0.134.0 → 0.135.0 (18/12/2026): FRESTA não é ambiente — vazio onde não cabe um círculo de 50 mm sai do arranjo.
 *   Com a string em 0.134.0, só `obliquos` falhou (22 de 23): 78 → 67, os 11 triângulos entre paredes que se cruzam
 *   (vazio de 0,4 a 40 cm²). Os outros cinco casos e os marcos, só hash.
 *   0.135.0 → 0.136.0 (18/12/2026): `Escada.alvoBlondelMm` (só emitido quando há) — piso por Blondel, sobra do eixo
 *   livre na partida e na chegada — e a volta do U como patamar inteiro (só na escada com `comPatamares`). Nenhum dos
 *   seis casos tem escada. Mesma prova, ANTES de tocar num hash: com a string em 0.135.0 (já com a fresta do #1212),
 *   goldens, marcos, plantaApi e os testes de escada passaram (16 arquivos, 225 testes); depois, só hash.
 *   0.136.0 → 0.137.0 (18/12/2026): separador inteiro sobre a parede sai da montagem dos ambientes. Nenhum dos seis
 *   casos tem separador. Mesma prova, ANTES de tocar num hash: com a string em 0.136.0, goldens, marcos e o resto dos
 *   testes afetados passaram (904 arquivos, 9.261 testes); depois, só hash.
 *   0.137.0 → 0.138.0 (18/12/2026): `Structural.porAndar` (só emitido quando há) — seção do pilar por andar no pavimento
 *   tipo. Nenhum dos seis casos tem pilar. Mesma prova, ANTES de tocar num hash: com a string em 0.137.0, goldens e os
 *   marcos da casa e do prédio passaram (6 arquivos, 19 testes); depois, só hash.
 */
describe('kernel geométrico · golden files', () => {
  it.each(Object.entries(CASES))('%s mantém o payload canônico', (_name, expected) => {
    const built = recomputeSpaces(model(expected.walls));
    expect(built.spaces).toHaveLength(expected.spaces);
    expect(snapshotHash(built)).toBe(expected.hash);
  });

  it('o mesmo modelo recalculado repetidas vezes não muda de hash', () => {
    const walls = CASES.ilhaAninhada.walls;
    const hashes = Array.from({ length: 4 }, () => snapshotHash(recomputeSpaces(model(walls))));
    expect(new Set(hashes).size).toBe(1);
  });
});
