/**
 * Quantitativos derivados da geometria (PRD §8.7, RF-120 a RF-122).
 *
 * ÁREA DE EIXO × ÁREA DE PISO — a distinção que este módulo existe para fazer.
 *
 * O arranjo planar deriva o ambiente a partir dos EIXOS das paredes, porque é o
 * eixo que forma o grafo. Então `Space.areaMm2` inclui meia espessura de parede
 * em toda a volta. Numa sala de 4 × 3 m com parede de 150 mm isso dá 12,00 m²,
 * enquanto o piso que se assenta mede 3,85 × 2,85 = 10,97 m² — 9,4% a mais.
 *
 * Para desenhar, a área de eixo serve. Para orçar, não: 9% em piso, revestimento
 * e rodapé é diferença que aparece na obra. Aqui a área de piso é calculada
 * recuando o contorno em meia espessura de cada parede que o compõe.
 *
 * RASTREABILIDADE (RF-121). Todo resultado carrega fórmula, entradas e versão da
 * política. Um número de quantitativo que não diz de onde veio não pode ser
 * conferido, e o PRD §22.1 exige que a importação para o orçamento continue
 * ligada ao snapshot que a originou.
 */

import type { AcabamentosDoAmbiente, BlueprintModel, Boundary, MateriaisDaEsquadria, Circuito, LigacaoDoCircuito, PainelDeCortina, OrientacaoDeBrise, FaseDeReforma, FuncaoCamada, Level, MaterialDeGuardaCorpo, Opening, Rodape, Space, Structural, StructuralKind, Terminal, TipoDeGuardaCorpo, TrechoDeRevestimento, TipoDeMuro, TipoDePortao, Wall } from './model';
import { areaDaSecaoT, perimetroDeFormaDaSecaoT, secaoTValida } from './secaoT';
import { areasDoMuro } from './muro';
import { ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM, wallLength, FORMA_ESTRUTURAL, contornoEmPlanta, nomeDoTipoEstrutural, acabamentosDoAmbiente, comprimentoDoGuardaCorpo, comprimentoDoMuro, faseDe, materialDoTrecho, TIPOS_DE_TERMINAL_DE_AR } from './model';
import { contornoExternoDoNivel } from './arrangement';
import { medirAgua } from './telhado';
import { assinaturaDaEsquadria, descricaoDaConfiguracao, nomeDaEsquadria } from './model';
import { furosDaEscada, medirEscada } from './escada';
import { furosDoNucleo } from './nucleo';
import { furosDosAmbientesSemPiso } from './ambienteSemPiso';
import { sobreposicoesDoModelo } from './sobreposicao';
import { corposDoNivel, faceDaCamadaMm, type CorpoDaParede } from './corpoDaParede';
import { conexoesDerivadas, type ConexaoDerivada, type TipoDeConexao } from './conexoes';
import { composicaoDaRede } from './fiacao';
import { secoesDosCondutores, type TipoDeCondutor } from './condutores';
import { drsDoModelo, drsDoQuadro, rotuloDoDPS, type DRDoQuadro } from './protecaoDr';
import type { DispositivoDPS, OrigemDoLado, Quadro, VazioDoAmbiente } from './model';
import {
  areCollinear,
  isBetween,
  pointInPolygon,
  polygonArea,
  polygonPerimeter,
  type Point,
} from './geom';

/** Política de cálculo. Versionada: mudar a política cria outro resultado. */
export interface QuantityPolicy {
  version: string;
  /** Altura do rodapé, em mm. Só afeta a área de rodapé, não o comprimento. */
  alturaRodapeMm: number;
  /**
   * Perda aplicada a piso e revestimento, em fração (0.10 = 10%).
   * Fica na política, e não embutida na fórmula, porque varia por empresa e por
   * material — e porque o valor SEM perda precisa continuar visível.
   */
  perdaRevestimento: number;
  /**
   * Casas decimais na APRESENTAÇÃO. O cálculo não arredonda em momento algum.
   *
   * O PRD §9.2 pede "persistir valor bruto e exibido". Aqui o bruto é guardado
   * com precisão inteira e o exibido é função pura de (bruto, política) — o que
   * é mais forte do que guardar os dois: uma cópia do valor exibido pode
   * divergir do bruto depois de uma edição, esta não pode.
   *
   * Arredondar durante o cálculo era pior ainda: somar valores já arredondados
   * acumula o erro de cada parcela no total.
   */
  casas: number;
}

/**
 * `version` NÃO É DECORAÇÃO — é a chave do cache do quantitativo.
 *
 * `computeAndStoreQuantities` é idempotente por `(snapshot, version)`: com a
 * mesma versão ele devolve o registro gravado e NÃO recalcula. Então toda
 * mudança de FÓRMULA obriga a subir a versão, senão todo estudo já quantificado
 * serve o número velho para sempre e a correção fica invisível — pior que não
 * ter corrigido, porque parece corrigida.
 *
 * Trocar a versão cria um registro novo e preserva o antigo, que é o que mantém
 * auditável o número que um orçamento já citou.
 *
 * 1.0.0 → 1.1.0 (15/08/2026): o rodapé passou a ser interrompido por peitoril
 * zero, e não por `kind === 'door'`. Corrige a porta-janela, que contava rodapé
 * ao longo de um vão sem parede.
 *
 * 1.1.0 → 1.2.0 (24/08/2026): entrou `totais.areaConstruidaM2`. Acrescentar
 * campo ao resultado É mudança de resultado — sem subir a versão, todo estudo
 * já quantificado continuaria servindo o registro velho, sem o campo novo, e a
 * área construída apareceria vazia sem nada explicando.
 *
 * 1.2.0 → 1.3.0 (30/08/2026): entrou `estruturas[]` — volume de concreto e área
 * de fôrma dos seis elementos estruturais — e os totais correspondentes. Mesma
 * razão da entrada anterior, e ela pesa mais aqui: um estudo já quantificado
 * que ganhasse pilares continuaria servindo o registro velho, e a aba mostraria
 * concreto zerado numa planta com trinta pilares desenhados. Zero é pior do que
 * vazio — parece um número.
 *
 * 1.3.0 → 1.4.0 (31/08/2026): o PILAR passou a descontar área de piso. É a
 * primeira mudança desta lista que altera um número JÁ EXISTENTE em vez de
 * acrescentar campo — a área de piso de um ambiente com pilar diminui —, e por
 * isso o bump aqui vale mais que nos anteriores: sem ele, dois estudos com a
 * mesma planta serviriam áreas diferentes conforme a data em que foram
 * quantificados, e nada na tela explicaria a divergência. Entrou junto
 * `QuantidadeAmbiente.areaEstruturaM2`, que mostra QUANTO saiu.
 *
 * 1.4.0 → 1.5.0 (01/09/2026): a SOBREPOSIÇÃO entre componentes passou a ser
 * medida e descontada. Um pilar embutido numa parede era pago duas vezes — como
 * concreto e como alvenaria —, porque a área da parede saía de `comprimento ×
 * altura` sem desconto nenhum de estrutura. Agora, quando um dos dois está
 * marcado com `cedeSobreposicao`, o volume disputado sai do lado que cede;
 * quando nenhum está, nada muda no número e a disputa aparece em
 * `sobreposicoes[]` com `quemCede: 'NINGUEM'` — a contagem dupla fica VISÍVEL
 * em vez de ser resolvida em silêncio.
 *
 * Muda número existente, como a 1.4.0: sem o bump, um estudo já quantificado
 * serviria para sempre a alvenaria cheia, e a correção seria invisível.
 *
 * 1.5.0 → 1.6.0 (01/09/2026): a PAREDE EM CAMADAS. Cada faixa passou a ter área
 * e volume próprios (`QuantidadeParede.camadas`), e o desenho inteiro ganhou
 * `totais.porMaterial` — quanto de bloco, quanto de reboco, quanto de gesso.
 *
 * Nenhum número que já existia mudou: a soma das camadas é exatamente o
 * `volumeM3` que a parede já devolvia, porque as espessuras somam `thicknessMm`
 * por invariante do modelo. É acréscimo de campo, como as entradas 1.2.0 e
 * 1.3.0 — e vale o mesmo que valeu nelas: sem o bump, um estudo já quantificado
 * continuaria servindo o registro velho, e a aba mostraria a coluna de materiais
 * VAZIA numa planta cujas paredes têm três camadas cada. Vazio sem explicação
 * parece defeito da tela, e o usuário procuraria o erro no lugar errado.
 *
 * 1.6.0 → 1.7.0 (05/09/2026): o QUADRO DE ESQUADRIAS. A abertura ganhou nome,
 * assinatura e item (`QuantidadeAbertura`), e o desenho inteiro ganhou
 * `totais.porEsquadria` — uma linha por tipo, com a quantidade. Acréscimo de
 * campo, pela regra das entradas anteriores. Registro honesto: `telhados` e
 * `escadas` entraram em 1.6.0 sem bump, e esta entrada os cobre também — um
 * estudo quantificado sob 1.6.0 pode estar sem essas listas.
 *
 * 1.7.0 → 1.8.0 (06/09/2026): cada registro por elemento ganhou `uid` — a
 * identidade persistente da Etapa 1, ao lado do id posicional. Sem ele, a linha
 * de orçamento apontava para a POSIÇÃO do elemento: republicar renumerava, e a
 * linha de uma parede intocada trocava de dono em silêncio. Acréscimo de campo,
 * pela regra das entradas anteriores — um estudo quantificado sob 1.7.0 serve o
 * registro velho, sem `uid`, e quem o consome tem de tratar a ausência.
 *
 * ⚠️ `ambientes[].uid` é o uid da ETIQUETA e pode ser `null`: ambiente é
 * derivado e sem nome não tem identidade estável. Os demais sempre têm.
 *
 * 1.8.0 → 1.9.0 (10/09/2026): o comprimento do ELETRODUTO com desnível passou
 * da DIAGONAL para o "L" — planta + prumada. Eletroduto embutido não anda em
 * diagonal: sobe pela parede e corre pela laje, e é esse caminho que o 3D, o
 * corte e a elevação passaram a mostrar. O quantitativo segue a mesma
 * geometria, senão o desenho mostraria 6,5 m e a lista compraria 4,7.
 *
 * ⚠️ SÓ a elétrica. O esgoto com caimento corre INCLINADO de verdade e continua
 * medindo a diagonal — apliquei o "L" a tudo na primeira tentativa e o teste do
 * caimento de 2 % em 10 m pegou. Prumada e trecho horizontal não mudam de
 * número em disciplina nenhuma. A fórmula diz qual conta foi feita.
 *
 * 1.9.0 → 1.10.0 (10/09/2026): o termo de canto de `areaRecuada` deixou de
 * explodir no giro de 180° (ponta solta no contorno — `tan(90°)`). Uma planta
 * real mostrava 91.863.221.361.873 m² construídos. Polígono sem ponta solta
 * não muda de número; o que tinha ponta passa de infinito para finito.
 *
 * 1.10.0 → 1.11.0 (19/09/2026, E7.2): ACABAMENTOS. O ambiente que declara piso,
 * forro e rodapé na etiqueta (kernel 0.43.0) passa a sair com as camadas
 * MEDIDAS (área = área de piso líquida; volume = área × espessura), com
 * `forro.rebaixoM` e com o rodapé DECLARADO — altura do ambiente em vez da
 * política, e `null` zera o comprimento (banheiro azulejado até o chão não tem
 * rodapé a comprar). `totais.porAcabamento` agrupa por escopo × material ×
 * função, como `porMaterial` faz para a parede. Ambiente sem declaração não
 * muda de número.
 *
 * 1.11.0 → 1.12.0 (19/09/2026, E7.3): GUARDA-CORPOS E CORRIMÃOS. Cada peça sai
 * com o comprimento da polilinha (m) e a área (comprimento × altura, m² — o
 * vidro e o gradil se cotam assim); `totais.comprimentoGuardaCorpoM`,
 * `totais.comprimentoCorrimaoM` e `totais.porGuardaCorpo` (tipo × material ×
 * código). Desenho sem peça não muda de número.
 */
export const POLITICA_PADRAO: QuantityPolicy = {
  // quant-1.17.0 (28/09/2026, E1.1 do roadmap hidrossanitário): o trecho e a
  // linha de compra do tubo ganharam `material` (o declarado ou o padrão da
  // disciplina) — PVC DN 25 e PPR DN 25 são compras diferentes.
  // quant-1.18.0 (29/09/2026, E6.2 do roadmap hidrossanitário): o trecho e a
  // linha de compra ganharam `secaoCalha` — a calha de 150 não é o tubo de 150.
  // quant-1.19.0 (29/09/2026, E0.3 do roadmap elétrico): o eletroduto ganhou
  // `condutores`/`condutorM`/`condutoresPorSecao`; os totais ganharam
  // `porCondutor` (metro de fio por seção), `porQuadro`, `porDisjuntor` e `drs`.
  // Até aqui NENHUM fio, quadro, disjuntor ou DR era quantificado.
  // quant-1.20.0 (29/09/2026, E2.3 do roadmap elétrico): o fio passa a sair da
  // FIAÇÃO DERIVADA (`fiacao.ts`) — fase, neutro, RETORNO e terra por tipo e
  // seção, com o neutro pela 6.2.6.2 e o PE pela Tabela 58. Antes era contagem
  // × comprimento numa seção só, sem retorno.
  // quant-1.21.0 (29/09/2026, E3.1): o DR é PEÇA — `porDR` (In / IΔn / polos)
  // no total e no quadro; `drs` passa a contar dispositivos (declarados +
  // legados), não circuitos marcados.
  // quant-1.22.0 (29/09/2026, E3.2): o DPS do quadro — `dps` (rótulo) no
  // quadro; `dps` (contagem) e `porDPS` (classe / In / Up) no total.
  // quant-1.23.0 (29/09/2026, E3.3): o disjuntor se compra por In, CURVA e
  // Icn — `porDisjuntor` ganhou `curva` (declarada) e `icnKa` (do quadro).
  // quant-1.24.0 (01/10/2026, E9.1 do roadmap de incêndio): a peça se compra
  // pela ESPECIFICAÇÃO — `porTerminal` ganhou `especificacao` (extintor por
  // agente × carga × capacidade, placa pelo código, sprinkler por K × posição,
  // luminária de emergência pela autonomia) e ela entra na chave do grupo. Antes
  // o extintor de pó ABC 4 kg e o de CO₂ 6 kg somavam numa linha só.
  // quant-1.25.0 (07/10/2026, E9.1 do roadmap de climatização): a linha
  // frigorígena se compra pelos DOIS diâmetros e o isolamento — `trechos` e
  // `porBitola` ganharam `bitolaSuccaoMm` e `isolamentoMm` (omitidos quando o
  // trecho não declara; entram na chave do grupo); a especificação da peça
  // ganhou a CAPACIDADE (BTU/h), a VAZÃO (m³/h) e, no terminal de ar, a MEDIDA
  // declarada. Antes a evaporadora de 9.000 e a de 12.000 BTU/h somavam numa
  // linha, e o par 6/10 com o 6/13.
  // quant-1.26.0 (10/10/2026, F2 da climatização): duas conexões derivadas novas
  // no DUTO — `TRANSICAO` (redondo ↔ retangular) e `COLARINHO` (ramal redondo
  // saindo do duto retangular, no lugar do tê). `porConexao` passa a contá-las;
  // antes o encontro do flexível com o tronco saía como luva/joelho/tê.
  // quant-1.27.0 (11/10/2026, F3 do plano recursos-video-synaps): o rodapé
  // derivado do ambiente desconta os lados sobre SEPARADOR de ambiente
  // (`Boundary` DIVISA sem parede) — antes saía rodapé ao longo da linha que
  // divide a entrada da sala, onde não há parede. Planta sem separador não muda.
  // quant-1.28.0 (11/10/2026, F8 do plano recursos-video-synaps): ESQUADRIA
  // CONFIGURÁVEL — a abertura e a linha do quadro ganham `configuracao` ("3 folhas:
  // fixa · de abrir · de correr + bandeira basculante"), e duas janelas de mesma
  // medida com folhas diferentes viram DUAS linhas (a configuração entra na
  // assinatura). Esquadria sem folhas declaradas: linha e chave de antes.
  // quant-1.29.0 (18/10/2026, F26 da casa automática, kernel 0.104.0): os MUROS — `muros` (um por muro: comprimento,
  // alvenaria e grade em m² de face nos trechos cheios, portões por tipo) e os totais `comprimentoMuroM`,
  // `areaMuroAlvenariaM2`, `areaMuroGradeM2`, `portoesDePedestre`, `portoesDeGaragem`. Desenho sem muro: tudo zero.
  // quant-1.30.0 (08/12/2026, "guarda corpo e área do guarda corpo sempre alinhado à parede"): o GUARDA-CORPO conta
  // como parede na área (`paredesDaArea`) — o piso da varanda vai até a face de dentro dele (espessura declarada ou
  // a nominal de 50 mm), e a construída até a face de fora. Desenho sem guarda-corpo fechando ambiente não muda.
  // quant-1.31.0 (13/12/2026, modelos de parede): também o `modelo` da parede e o `itemCode`/`descricao` da peça
  // estrutural com material (só quando existem — o payload de quem não os usa não muda).
  // quant-1.31.0 (13/12/2026, modelos de parede): REVESTIMENTO DE PAREDE — o ambiente declara a composição e a faixa
  // (`acabamentos.parede`), medida por (perímetro − lado sem parede) × faixa − vãos na faixa; o trecho desenhado
  // (`revestimentos`) mede comprimento × faixa − vãos das paredes sob ele, e o ambiente com trecho deixa o derivado.
  // Escopo novo `REVESTIMENTO` em `porAcabamento`. Desenho sem revestimento não muda.
  // quant-1.32.0 (17/12/2026, "Fisicamente uma parede termina na face externa na parede que se liga. Da forma que
  // está hoje todas as medidas das paredes ficam erradas"): a PAREDE é medida pelo CORPO recortado nas junções
  // (`corpoDaParede`, a mesma mitra do 3D) — `comprimentoM` = (corpo + parte do miolo) ÷ espessura (o ramo de um T
  // perde meia espessura da hospedeira; canto em L de espessuras iguais fica igual ao eixo; cruzamento em X: a mais
  // fina é interrompida), volume sem contagem dupla, cada CAMADA pela reta no meio dela; campos novos
  // `comprimentoEixoM`, `faceEsquerdaM`/`faceDireitaM` e as duas áreas de face líquidas. Rodapé e revestimento
  // derivados do ambiente andam pela FACE INTERNA, aresta a aresta (`comprimentoComParedeInternoMm`), só os lados com parede. Plano
  // `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`. Muda número de estudo existente (planta real de 06/12:
  // −2,13 m² de planta de alvenaria contada em dobro).
  // quant-1.33.0 (17/12/2026, Tarefa 3 do mesmo plano): `totais.areaParedeDuasFacesM2` = Σ(face esquerda + face
  // direita líquidas), não 2 × "uma face" — "uma face" é a área de alvenaria (leva o miolo das junções, que não tem
  // face). O orçamento `AREA_PAREDE_DUAS_FACES` e o IFC (`Length` = comprimento real) mudam junto.
  // quant-1.34.0 (17/12/2026, F2-2 do mesmo plano — opção B, o ambiente é o VAZIO entre os corpos): quem tem vazio
  // (`Space.vazio`, kernel 0.131.0) é medido por ele — área útil e de piso = vazio − furos (a parede solta no meio da
  // sala e o núcleo saem pela face de verdade); rodapé e revestimento derivados andam pelos lados do vazio que têm
  // material atrás (os do núcleo também); as portas do ambiente são as das paredes atrás dele, e só as que caem no
  // trecho que dá para ele (a parede comprida que passa por dois cômodos não leva a porta do vizinho). Sem vazio,
  // o caminho de sempre (recuo de meia espessura a partir do eixo).
  // quant-1.35.0 (17/12/2026, kernel 0.132.0): AMBIENTE VAZIO — a etiqueta com `semPiso` (shaft, poço) sai da área de
  // piso (do ambiente e do total) para `areaVazioM2`/`totais.areaVaziosM2`, sem piso, forro nem rodapé, e fura a laje
  // do piso dele (`furosDosAmbientesSemPiso`).
  version: 'quant-1.35.0',
  alturaRodapeMm: 100,
  perdaRevestimento: 0.1,
  casas: 2,
};

export interface QuantidadeAmbiente {
  spaceId: string;
  /**
   * uid da ETIQUETA que nomeia o ambiente, ou `null` quando ele não tem nome.
   *
   * Ambiente é DERIVADO: não tem uid próprio. Sem etiqueta não há identidade
   * estável, e quem depende dela tem de saber disso em vez de receber um id
   * posicional disfarçado de identidade.
   */
  uid: string | null;
  nome?: string;
  /** Área do polígono de eixo. É a primitiva geométrica, não o piso. */
  areaEixoM2: number;
  /** Área útil de piso: contorno recuado em meia espessura de cada parede. 0 no ambiente vazio (`semPiso`). */
  areaPisoM2: number;
  areaPisoComPerdaM2: number;
  /**
   * AMBIENTE VAZIO (quant-1.35.0, kernel 0.132.0): o buraco (shaft, poço) — sem piso, sem rodapé, a área à parte, em
   * `areaVazioM2` (a área útil que ele teria). Ausentes no ambiente com piso.
   */
  semPiso?: true;
  areaVazioM2?: number;
  perimetroEixoM: number;
  /** Perímetro descontando os vãos de porta que dão para o ambiente. */
  comprimentoRodapeM: number;
  areaRodapeM2: number;
  /**
   * PÉ-DIREITO ÚTIL e VOLUME (quant-1.14.0, backlog P2 — P2.8): o pé-direito do
   * pavimento menos o rebaixo do forro declarado (E7.2), e o volume = área de
   * piso líquida × pé-direito útil. Antes a tela calculava isso sozinha e a
   * planilha não tinha volume — agora o número é um só, do quantitativo.
   */
  peDireitoM: number;
  volumeM3: number;
  /**
   * Área que a ESTRUTURA tira do piso deste ambiente, em m².
   *
   * Separada de `areaPisoM2` — que já vem líquida — de propósito: sem ela, uma
   * sala de 12 m² que aparece com 11,92 não diz por quê, e quem confere contra
   * a planta não tem como refazer a conta. É a mesma razão de `areaEixoM2`
   * conviver com `areaPisoM2`.
   */
  areaEstruturaM2: number;
  /** Explica de onde saiu a área de piso, para conferência. */
  formulaAreaPiso: string;
  /**
   * ACABAMENTOS declarados na etiqueta (E7.2), já medidos. Ausente quando o
   * ambiente nada declarou — o número acima vale igual.
   */
  piso?: { camadas: CamadaDeAcabamentoMedida[] };
  forro?: { rebaixoM: number; camadas: CamadaDeAcabamentoMedida[] };
  /** `null` = o ambiente declarou NÃO ter rodapé; ausente = pela política. */
  rodapeDeclarado?: Rodape | null;
  /**
   * REVESTIMENTO DE PAREDE DERIVADO (quant-1.31.0): o que o ambiente declarou,
   * medido pelo perímetro. Ausente sem declaração E quando o ambiente tem
   * trecho de revestimento desenhado — aí o trecho é o que vale.
   */
  revestimento?: { baseM: number; topoM: number; areaM2: number; modelo: string | null; camadas: CamadaDeAcabamentoMedida[] };
}

/** Uma camada de piso ou forro, medida: a área é a de piso LÍQUIDA do ambiente. */
export interface CamadaDeAcabamentoMedida {
  indice: number;
  itemCode: string;
  descricao: string;
  funcao: FuncaoCamada;
  espessuraM: number;
  areaM2: number;
  volumeM3: number;
}

/**
 * Material de acabamento somado no desenho inteiro, por escopo — a lista de
 * compras do piso, do forro e do rodapé (razão de `QuantidadePorMaterial`).
 * PISO e FORRO trazem área e volume; RODAPÉ traz comprimento e área
 * (comprimento × altura declarada).
 */
export interface QuantidadePorAcabamento {
  escopo: 'PISO' | 'FORRO' | 'RODAPE' | 'REVESTIMENTO';
  itemCode: string;
  descricao: string;
  funcao: FuncaoCamada | null;
  areaM2: number;
  volumeM3: number;
  comprimentoM: number;
  ambientes: number;
}

/**
 * Uma camada da parede, medida.
 *
 * ─── A ÁREA É A MESMA DA PAREDE, E ISSO NÃO É ERRO ──────────────────────────
 *
 * Toda camada tem a área de face líquida da parede inteira: porta e janela
 * atravessam a espessura de ponta a ponta, então o mesmo vão desconta de todas.
 * Repetir o número em cada linha é o certo — é o que se pinta, chapisca e reboca
 * naquela face, e é o número que o item de catálogo cobrado por m² vai usar.
 *
 * ⚠️ Somar `areaFaceM2` das camadas NÃO significa nada. O que soma é o volume.
 */
export interface QuantidadeCamada {
  /** Posição na composição, da face esquerda para a direita (sentido `a → b`). */
  indice: number;
  itemCode: string;
  descricao: string;
  funcao: FuncaoCamada;
  espessuraM: number;
  /** Uma face, líquida — a MESMA da parede. Ver o comentário acima. */
  areaFaceM2: number;
  volumeM3: number;
  /** De onde saiu o volume, para conferência (RF-121). */
  formula: string;
}

/**
 * Volume e área de um material somados no desenho inteiro.
 *
 * É o número que compra: "3,2 m³ de bloco cerâmico", "84 m² de reboco". Chega
 * agrupado por `itemCode` porque uma casa tem dezenas de paredes com a mesma
 * composição, e uma linha por parede não é uma lista de compras.
 */
export interface QuantidadePorMaterial {
  /** `''` quando a camada ainda não foi vinculada a um item de catálogo. */
  itemCode: string;
  descricao: string;
  funcao: FuncaoCamada;
  volumeM3: number;
  /**
   * Área de face somada. Serve a material cobrado por m² (reboco, cerâmica).
   *
   * ⚠️ É a área de UMA face por camada. Um reboco lançado como duas camadas —
   * uma em cada face — aparece aqui com as duas somadas, que é o certo; um
   * lançado como camada única aparece com uma, e quem orça precisa saber disso.
   * Por isso o desenho é a fonte, e não uma multiplicação por 2 embutida aqui.
   */
  areaFaceM2: number;
}

/** Resumo por fase de reforma (E10.2). */
export interface ResumoDeFase {
  paredes: number;
  areaParedeM2: number;
  volumeAlvenariaM3: number;
  comprimentoParedeM: number;
  aberturas: number;
  areaAberturasM2: number;
  estruturas: number;
  volumeConcretoM3: number;
}

export interface QuantidadeParede {
  wallId: string;
  /** FASES DE REFORMA (E10.2): EXISTENTE fica fora dos totais; DEMOLIR vai para `totais.demolicao`; NOVO é o que se constrói. */
  fase: FaseDeReforma;
  /**
   * Identidade PERSISTENTE do elemento (Etapa 1), estável entre publicações.
   *
   * ⚠️ Existe ao lado do id, e não no lugar dele, porque os dois respondem
   * perguntas diferentes: o id é a posição na ordem canônica DESTE payload e
   * serve para casar com o desenho carregado; o uid é o elemento, e é o que
   * pode virar chave de linha de orçamento, de vínculo com tarefa ou de
   * comentário. Usar o id para isso foi o defeito de 06/09/2026 — republicar
   * renumerava, e a linha de orçamento de uma parede intocada trocava de dono.
   */
  uid: string;
  /**
   * quant-1.32.0: comprimento REAL — (área do corpo recortado nas junções + parte do miolo) ÷ espessura
   * (`corpoDaParede`). Vezes espessura e altura, dá o volume. Era o eixo de ponta a ponta.
   */
  comprimentoM: number;
  /** quant-1.32.0: o comprimento pelo EIXO, de ponta a ponta — o que se edita e o que a 1.31.0 chamava de comprimento. */
  comprimentoEixoM: number;
  /** quant-1.32.0: comprimento de cada face, relativo a `a → b` (esquerda = `+rot90`, a convenção das camadas). */
  faceEsquerdaM: number;
  faceDireitaM: number;
  /** quant-1.32.0: cada face × altura − vãos − estrutura cedida. O reboco/pintura de cada lado sai daqui. */
  areaFaceEsquerdaLiquidaM2: number;
  areaFaceDireitaLiquidaM2: number;
  alturaM: number;
  espessuraM: number;
  /** Uma face, sem desconto. */
  areaFaceBrutaM2: number;
  areaAberturasM2: number;
  /** Uma face, já descontadas as aberturas E a estrutura que atravessa. */
  areaFaceLiquidaM2: number;
  /** Alvenaria: comprimento × altura × espessura, menos vãos e estrutura. */
  volumeM3: number;
  /**
   * O que esta parede cedeu ao concreto que a atravessa, em m³. `0` = nada.
   *
   * Separado do volume — que já vem líquido — pela razão de `areaEstruturaM2`
   * no ambiente: uma parede que aparece com 1,80 m³ em vez de 2,00 tem de dizer
   * por quê, senão quem confere contra a planta não refaz a conta.
   */
  volumeCedidoM3: number;
  /**
   * A composição, medida faixa a faixa. Vazio na parede homogênea.
   *
   * `Σ camadas.volumeM3 === volumeM3` por construção, e não por sorte: a soma
   * das espessuras é `thicknessMm` por invariante do modelo, e as duas contas
   * partem da mesma área líquida. Está fixado em teste — se um dia divergir, é
   * porque alguém afrouxou o invariante, e o sintoma apareceria no orçamento.
   */
  camadas: QuantidadeCamada[];
  /**
   * CORTINA DE VIDRO (quant-1.15.0, P2.20): a parede é pele de vidro — m² de
   * painel (a face líquida), nº de painéis e metros de montante (verticais a
   * cada módulo + duas travessas). Quando presente, `volumeM3` é 0: não há
   * alvenaria a comprar. Ausente = parede opaca.
   */
  cortina?: { painel: PainelDeCortina; areaM2: number; paineis: number; montantesM: number };
  /** BRISE (quant-1.15.0): m² de fachada sombreada, nº de lâminas e metros de lâmina. */
  brise?: { orientacao: OrientacaoDeBrise; areaM2: number; laminas: number; comprimentoLaminasM: number };
  /** MODELO DE PAREDE (quant-1.31.0): o nome do modelo aplicado — a tela soma m² por modelo. Ausente = sem modelo. */
  modelo?: string;
}

export interface QuantidadeAbertura {
  openingId: string;
  fase: FaseDeReforma;
  /**
   * Identidade PERSISTENTE do elemento (Etapa 1), estável entre publicações.
   *
   * ⚠️ Existe ao lado do id, e não no lugar dele, porque os dois respondem
   * perguntas diferentes: o id é a posição na ordem canônica DESTE payload e
   * serve para casar com o desenho carregado; o uid é o elemento, e é o que
   * pode virar chave de linha de orçamento, de vínculo com tarefa ou de
   * comentário. Usar o id para isso foi o defeito de 06/09/2026 — republicar
   * renumerava, e a linha de orçamento de uma parede intocada trocava de dono.
   */
  uid: string;
  tipo: 'door' | 'window' | 'passage' | 'sliding';
  larguraM: number;
  alturaM: number;
  areaM2: number;
  /** "P1", ou "Porta 800×2100" quando não há tipo declarado. */
  nome: string;
  /** A ASSINATURA do tipo — o que agrupa o quadro. Ver `assinaturaDaEsquadria`. */
  assinatura: string;
  /**
   * Alguém declarou um TIPO (deu nome), ou o nome é derivado das medidas?
   *
   * ⚠️ Campo próprio porque o orçamento lia isto de
   * `assinatura.split('|')[3] !== ''` — reabrindo a chave de agrupamento como
   * se fosse formato de dados. Um `|` no nome deslocava os campos e a
   * resposta saia errada. Quem precisa do campo lê o campo.
   */
  declarada: boolean;
  /** Item de catálogo do tipo. `''` = sem tipo ou tipo sem item. */
  itemCode: string;
  descricao: string;
  /** quant-1.28.0: as folhas e a bandeira, por extenso. `''` = sem configuração declarada. */
  configuracao: string;
  /** 0.118.0: o código do material de cada parte (marco, folha, vidro, travessa). Ausente = nenhum. */
  materiais?: MateriaisDaEsquadria;
}

/**
 * O QUADRO DE ESQUADRIAS: uma linha por tipo, com a quantidade.
 *
 * É o que se orça e o que se confere contra a prancha — "P1 — 80×210 — 12 un".
 * Agrupado pela assinatura (kind, medidas, nome, item), que é o mesmo critério
 * do `IfcDoorType`; assim o quadro, o IFC e o orçamento contam as mesmas
 * linhas. Vão livre fica FORA: não há caixilho a comprar.
 */
export interface QuantidadePorEsquadria {
  assinatura: string;
  /**
   * Alguém declarou um TIPO (deu nome), ou o nome é derivado das medidas?
   *
   * ⚠️ Campo próprio porque o orçamento lia isto de
   * `assinatura.split('|')[3] !== ''` — reabrindo a chave de agrupamento como
   * se fosse formato de dados. Um `|` no nome deslocava os campos.
   */
  declarada: boolean;
  nome: string;
  tipo: 'door' | 'window' | 'sliding';
  larguraM: number;
  alturaM: number;
  itemCode: string;
  descricao: string;
  /** quant-1.28.0: as folhas e a bandeira, por extenso. `''` = sem configuração declarada. */
  configuracao: string;
  /** 0.118.0: os códigos das partes — o que `codigosDoQuantitativo` busca no catálogo. A assinatura já os separa. */
  materiais?: MateriaisDaEsquadria;
  quantidade: number;
  /** Largura × altura × quantidade — para item cotado em m². */
  areaM2: number;
  openingIds: string[];
}

export interface QuantidadeEstrutural {
  structuralId: string;
  fase: FaseDeReforma;
  /**
   * Identidade PERSISTENTE do elemento (Etapa 1), estável entre publicações.
   *
   * ⚠️ Existe ao lado do id, e não no lugar dele, porque os dois respondem
   * perguntas diferentes: o id é a posição na ordem canônica DESTE payload e
   * serve para casar com o desenho carregado; o uid é o elemento, e é o que
   * pode virar chave de linha de orçamento, de vínculo com tarefa ou de
   * comentário. Usar o id para isso foi o defeito de 06/09/2026 — republicar
   * renumerava, e a linha de orçamento de uma parede intocada trocava de dono.
   */
  uid: string;
  kind: StructuralKind;
  /** "P1", "V3" — como o projeto estrutural chama a peça. Vazio quando não há. */
  rotulo: string;
  /** Comprimento do eixo (viga) ou extensão vertical (estaca). `0` na laje. */
  comprimentoM: number;
  /** Área em planta. Só a laje tem uma que signifique alguma coisa; 0 nas outras. */
  areaPlantaM2: number;
  volumeConcretoM3: number;
  /**
   * Área de FÔRMA — a superfície que precisa ser cofrada.
   *
   * Emitida para os seis tipos, inclusive estaca. Estaca escavada não usa fôrma
   * nenhuma, mas quem decide isso é o de-para do orçamento (RF-122), que pode
   * simplesmente não mapear a medida. Zerar aqui esconderia o número de quem
   * usa camisa metálica e ainda assim quer cofragem orçada — e um zero na
   * origem não tem como ser recuperado depois.
   */
  areaFormaM2: number;
  /** O que esta peça cedeu à alvenaria ou a outra peça, em m³. `0` = nada. */
  volumeCedidoM3: number;
  /** De onde saiu o volume, para conferência (RF-121). */
  formula: string;
  /**
   * MATERIAL DA PEÇA (quant-1.31.0): o código e a descrição do material do concreto. Presente, a peça gera a linha
   * do orçamento pelo código (`gerarLancamentosDeEstruturas`) e sai do de-para de volume. Ausente = o de-para decide.
   */
  itemCode?: string;
  descricao?: string;
}

/**
 * Uma água de telhado, medida.
 *
 * ─── AS DUAS ÁREAS SAEM JUNTAS, E NENHUMA SOZINHA ───────────────────────────
 *
 * `areaRealM2` é o que se compra; `areaProjetadaM2` é a sombra em planta, que é
 * o que se confere contra o desenho. É a mesma dupla de `areaEixoM2` e
 * `areaPisoM2` no ambiente, e existe pela mesma razão: dar só uma delas obriga
 * quem lê a adivinhar qual, e as duas são plausíveis.
 */
export interface QuantidadeAgua {
  aguaId: string;
  /**
   * Identidade PERSISTENTE do elemento (Etapa 1), estável entre publicações.
   *
   * ⚠️ Existe ao lado do id, e não no lugar dele, porque os dois respondem
   * perguntas diferentes: o id é a posição na ordem canônica DESTE payload e
   * serve para casar com o desenho carregado; o uid é o elemento, e é o que
   * pode virar chave de linha de orçamento, de vínculo com tarefa ou de
   * comentário. Usar o id para isso foi o defeito de 06/09/2026 — republicar
   * renumerava, e a linha de orçamento de uma parede intocada trocava de dono.
   */
  uid: string;
  /** Sombra em planta, em m². */
  areaProjetadaM2: number;
  /** Superfície inclinada, em m². É o número da compra de telha. */
  areaRealM2: number;
  inclinacaoPct: number;
  /** Derivada de `inclinacaoPct` — nunca gravada no modelo. */
  inclinacaoGraus: number;
  comprimentoBeiralM: number;
  /** Cota do ponto mais alto, relativa ao piso do pavimento, em m. */
  alturaMaximaM: number;
  /** De onde saiu a área real, para conferência (RF-121). */
  formula: string;
}

/**
 * O que uma escada ou rampa custa — e o que ela TIRA da laje.
 *
 * `degraus` e `espelhoM` são DERIVADOS (ver `escada.ts`) e saem aqui pela
 * razão de `inclinacaoGraus` na água: o quantitativo é onde se confere, e
 * conferir exige o número que o desenho usou. `areaFuroLajeM2` é a soma dos
 * furos que ela abre — o desconto que a laje já recebeu em `areaLajeM2`.
 */
/** Guarda-corpo ou corrimão medido (E7.3): comprimento da polilinha e área = comprimento × altura. */
/** TRECHO DE RODAPÉ (quant-1.16.0, P2.21): metros e m² por trecho desenhado. */
/**
 * TRECHO DE REVESTIMENTO DE PAREDE (quant-1.31.0): comprimento × faixa de
 * altura, menos o vão das paredes sob o trecho que cruza a faixa. Cada camada
 * tem a área do trecho (a razão de `QuantidadeCamada`: o mesmo vão desconta de
 * todas) e o volume = área × espessura.
 */
export interface QuantidadeRevestimento {
  revestimentoId: string;
  uid: string;
  comprimentoM: number;
  baseMm: number;
  /** Topo RESOLVIDO: o declarado, ou a altura da parede sob o trecho − rebaixo do forro. */
  topoMm: number;
  areaM2: number;
  modelo: string | null;
  sugerido: boolean;
  camadas: CamadaDeAcabamentoMedida[];
}
export interface QuantidadeRodape {
  rodapeId: string;
  uid: string;
  comprimentoM: number;
  alturaMm: number;
  areaM2: number;
  itemCode: string;
  descricao: string;
  sugerido: boolean;
}
export interface QuantidadePorRodape {
  itemCode: string;
  descricao: string;
  alturaMm: number;
  comprimentoM: number;
  areaM2: number;
  trechos: number;
}

export interface QuantidadeGuardaCorpo {
  guardaCorpoId: string;
  uid: string;
  tipo: TipoDeGuardaCorpo;
  material: MaterialDeGuardaCorpo;
  itemCode: string;
  descricao: string;
  rotulo: string | null;
  comprimentoM: number;
  alturaM: number;
  areaM2: number;
  trechos: number;
  sugerido: boolean;
}

/** MURO (0.104.0): um por muro — o que se compra dele. */
export interface QuantidadeMuro {
  muroId: string;
  uid: string;
  tipo: TipoDeMuro;
  rotulo: string | null;
  /** O percurso inteiro, m. */
  comprimentoM: number;
  /** Os trechos cheios (sem os vãos dos portões), m. */
  comprimentoCheioM: number;
  alturaM: number;
  /** Face de alvenaria (o muro, ou a mureta no misto), m². */
  areaAlvenariaM2: number;
  /** Face de grade, m². */
  areaGradeM2: number;
  portoesDePedestre: number;
  portoesDeGaragem: number;
  /** Largura somada dos portões, m (o portão se compra por m² ou por peça — a largura dá o tamanho). */
  larguraDosPortoesM: number;
  /** Os portões, na ordem do percurso. */
  portoes: { tipo: TipoDePortao; larguraM: number }[];
}

/** Guarda-corpos somados por tipo × material × código — a lista de compras. */
export interface QuantidadePorGuardaCorpo {
  tipo: TipoDeGuardaCorpo;
  material: MaterialDeGuardaCorpo;
  itemCode: string;
  descricao: string;
  comprimentoM: number;
  areaM2: number;
  pecas: number;
}

export interface QuantidadeEscada {
  escadaId: string;
  /**
   * Identidade PERSISTENTE do elemento (Etapa 1), estável entre publicações.
   *
   * ⚠️ Existe ao lado do id, e não no lugar dele, porque os dois respondem
   * perguntas diferentes: o id é a posição na ordem canônica DESTE payload e
   * serve para casar com o desenho carregado; o uid é o elemento, e é o que
   * pode virar chave de linha de orçamento, de vínculo com tarefa ou de
   * comentário. Usar o id para isso foi o defeito de 06/09/2026 — republicar
   * renumerava, e a linha de orçamento de uma parede intocada trocava de dono.
   */
  uid: string;
  tipo: 'ESCADA' | 'RAMPA';
  rotulo: string;
  /** Pegada em planta, em m². É o que se reveste e o que sai do piso. */
  areaPlantaM2: number;
  larguraM: number;
  comprimentoM: number;
  /** A inclinada — o que se percorre e o que leva corrimão. */
  comprimentoInclinadoM: number;
  desnivelM: number;
  /** Zero na rampa. */
  degraus: number;
  espelhoM: number;
  pisoM: number;
  inclinacaoPct: number;
  /** Soma dos furos que ela abre nas lajes, em m². */
  areaFuroLajeM2: number;
  formula: string;
}

/**
 * Um TRECHO de instalação medido.
 *
 * ⚠️ O comprimento é o REAL, em três dimensões — `hypot(distância em planta,
 * diferença de cota)`. Medir só a planta daria ZERO para toda prumada (a que
 * sobe pela parede, o trecho mais comum de uma instalação) e daria a menos em
 * todo esgoto com caimento. Cano se compra por metro percorrido, não por metro
 * de sombra no chão.
 */
export interface QuantidadeTrecho {
  trechoId: string;
  /** Identidade PERSISTENTE do elemento — ver `QuantidadeEscada.uid`. */
  uid: string;
  disciplina: string;
  rotulo: string;
  bitolaMm: number;
  itemCode: string | null;
  /** Material efetivo do cano (água fria/quente); `null` nas outras redes. */
  material: string | null;
  /** A seção da calha (quant-1.18.0); `null` no tubo. */
  secaoCalha: string | null;
  /** E7.1: a altura do duto retangular (a largura é a bitola). Ausente no redondo e fora da mecânica. */
  alturaDutoMm?: number;
  /** quant-1.25.0: o diâmetro da SUCÇÃO da linha frigorígena (a bitola é o líquido). Ausente quando não declarado. */
  bitolaSuccaoMm?: number;
  /** quant-1.25.0: o isolamento térmico declarado, mm. Ausente = sem isolamento. */
  isolamentoMm?: number;
  /** A projeção em planta. Zero na prumada. */
  comprimentoPlantaM: number;
  /** O que se compra: a distância real entre as duas pontas. */
  comprimentoM: number;
  desnivelM: number;
  formula: string;
  /**
   * CONDUTORES no eletroduto (quant-1.19.0, E0.3; refeito na E2.3, quant-1.20.0).
   * A lista vem da FIAÇÃO DERIVADA (`fiacao.ts`): fase, neutro, retorno e terra
   * por circuito, pelo esquema de cada ponto e pelo caminho na rede. Quando o
   * trecho tem contagem declarada diferente, ela vence (origem DECLARADO); sem
   * ponto com caminho, a base da ligação (origem BASE — `condutoresAssumidos`).
   * `null` fora da elétrica e no eletroduto sem circuito.
   */
  condutores: number | null;
  /** Origem BASE: nenhum ponto do trecho tem caminho até o quadro — a composição foi assumida pela ligação. */
  condutoresAssumidos: boolean;
  origemDaFiacao: 'DERIVADO' | 'DECLARADO' | 'BASE' | null;
  /** Metros de fio: condutores × comprimento real. Zero fora da elétrica. */
  condutorM: number;
  /**
   * Cada condutor do trecho, por circuito, TIPO e seção: fase e retorno na
   * seção do circuito; neutro pela 6.2.6.2; PE pela Tabela 58 — ou o declarado
   * no circuito. `secaoMm2` null = circuito sem seção declarada.
   */
  condutoresPorSecao: { circuitoId: string | null; tipo: TipoDeCondutor; secaoMm2: number | null; quantidade: number }[];
}

/** Metro de FIO por TIPO e seção (quant-1.20.0). `secaoMm2` null = circuito sem seção declarada. */
export interface QuantidadePorCondutor {
  tipo: TipoDeCondutor;
  secaoMm2: number | null;
  comprimentoM: number;
  /** Eletrodutos que contribuíram. */
  trechos: number;
}

/** Disjuntores por In DECLARADO, curva declarada e Icn do quadro (quant-1.23.0). `null` = não declarado. */
export interface QuantidadePorDisjuntor {
  inA: number | null;
  curva: string | null;
  icnKa: number | null;
  quantidade: number;
}

/** DRs por corrente nominal, sensibilidade e polos (quant-1.21.0). `inA`/`polos` null = não declarados (legado). */
export interface QuantidadePorDR {
  inA: number | null;
  idnMa: number;
  polos: number | null;
  quantidade: number;
}

/** DPS por classe, In e Up (quant-1.22.0). */
export interface QuantidadePorDPS {
  classe: string;
  inKa: number | null;
  upKv: number | null;
  quantidade: number;
}

/** O que um QUADRO alimenta e protege — a lista de compra do quadro (quant-1.19.0). */
export interface QuantidadeDoQuadro {
  quadroId: string;
  uid: string;
  levelId: string;
  nome: string;
  circuitos: number;
  pontos: number;
  porDisjuntor: QuantidadePorDisjuntor[];
  /** Dispositivos DR do quadro (declarados como peça + legados por circuito). */
  drs: number;
  porDR: QuantidadePorDR[];
  /** E3.2: o DPS do quadro, rotulado; `null` sem DPS. */
  dps: string | null;
  eletrodutoM: number;
  condutorM: number;
  porCondutor: QuantidadePorCondutor[];
}

/**
 * Uma linha de COMPRA: uma disciplina, uma bitola, um total.
 *
 * É por aqui que se compra cano e eletroduto — ninguém compra "instalações", e
 * um total único somaria 25 mm com 100 mm num número que não pede orçamento a
 * fornecedor nenhum. É o mesmo argumento de `porMaterial` na parede.
 */
export interface QuantidadePorBitola {
  disciplina: string;
  /** Material do cano (quant-1.17.0); `null` fora de água fria/quente. */
  material: string | null;
  /** A calha (quant-1.18.0): calha e tubo da mesma bitola são compras diferentes. `null` = tubo. */
  secaoCalha: string | null;
  bitolaMm: number;
  /** E7.1: o duto retangular (a largura é a bitola). Ausente no redondo e fora da mecânica. */
  alturaDutoMm?: number;
  /** quant-1.25.0: a sucção da linha frigorígena (a bitola é o líquido). Ausente quando não declarada. */
  bitolaSuccaoMm?: number;
  /** quant-1.25.0: o isolamento, mm. Ausente = sem isolamento. */
  isolamentoMm?: number;
  itemCode: string | null;
  comprimentoM: number;
  trechos: number;
}

/** Uma CONEXÃO contada: disciplina + tipo + bitola (e a menor, na redução). */
export interface QuantidadePorConexao {
  disciplina: string;
  tipo: TipoDeConexao;
  bitolaMm: number;
  paraMm: number | null;
  quantidade: number;
  /** Quantas vieram da derivação e quantas foram lançadas à mão. */
  derivadas: number;
  manuais: number;
}

/**
 * Um TERMINAL contado. O que agrupa é a CLASSIFICAÇÃO (o tipo fechado —
 * hidráulico ou elétrico — quando há; senão o texto livre) e o item de
 * catálogo. Sem isso, "Chuveiro", "chuveiro" e "Ponto de água fria" do mesmo
 * aparelho seriam três famílias, e a contagem sairia plausível e errada.
 */
export interface QuantidadePorTerminal {
  disciplina: string;
  /** O texto que representa a família: rótulo do primeiro terminal contado. */
  tipo: string;
  /** `tipoHidraulico` ou `tipoEletrico` quando classificado; `null` no texto livre. */
  classificacao: string | null;
  /**
   * quant-1.24.0: o que distingue a COMPRA dentro do tipo (ver
   * `especificacaoDoTerminal`); `null` quando a peça não declara nada disso.
   */
  especificacao: string | null;
  itemCode: string | null;
  quantidade: number;
}

/**
 * Dois componentes disputando o mesmo espaço, e o que se decidiu sobre isso.
 *
 * `quemCede: 'NINGUEM'` é o estado que PRECISA aparecer na tela: o volume está
 * sendo contado duas vezes, uma como concreto e outra como alvenaria, e o
 * quantitativo não escolhe sozinho por quem. Escolher em silêncio seria a pior
 * saída — o número sairia plausível e ninguém saberia que houve uma decisão.
 */
export interface SobreposicaoQuantificada {
  aId: string;
  bId: string;
  volumeM3: number;
  quemCede: 'PAREDE' | 'CONCRETO' | 'NINGUEM';
}

export interface Quantitativos {
  policy: QuantityPolicy;
  kernelVersion: string;
  ambientes: QuantidadeAmbiente[];
  paredes: QuantidadeParede[];
  aberturas: QuantidadeAbertura[];
  estruturas: QuantidadeEstrutural[];
  /** Águas de telhado. Área REAL e área projetada, lado a lado. */
  telhados: QuantidadeAgua[];
  /** Escadas e rampas, com o número de degraus que o desenho usou. */
  escadas: QuantidadeEscada[];
  /** Guarda-corpos e corrimãos (E7.3). */
  guardaCorpos: QuantidadeGuardaCorpo[];
  /** MUROS (quant-1.29.0). Vazio sem muro desenhado. */
  muros?: QuantidadeMuro[];
  /** TRECHOS DE RODAPÉ (quant-1.16.0). Vazio sem trecho desenhado. */
  rodapes: QuantidadeRodape[];
  /** TRECHOS DE REVESTIMENTO DE PAREDE (quant-1.31.0). Vazio sem trecho desenhado. */
  revestimentos: QuantidadeRevestimento[];
  /** Trechos de instalação, um a um, com o comprimento REAL de cada. */
  trechos: QuantidadeTrecho[];
  /** Onde dois componentes ocupam o mesmo espaço, e quem cedeu. */
  sobreposicoes: SobreposicaoQuantificada[];
  /**
   * CONEXÕES hidráulicas (18/09/2026) — derivadas dos encontros de trechos
   * (joelho, tê, luva, redução) mais as lançadas à mão. Ver `conexoes.ts`.
   */
  conexoes: ConexaoDerivada[];
  totais: {
    /** FASES DE REFORMA (E10.2): o que se demole — paredes, área e volume de alvenaria, aberturas, estrutura. */
    demolicao: ResumoDeFase;
    /** O que existe e fica: fora de construção e de demolição. */
    existente: ResumoDeFase;
    areaPisoM2: number;
    /** AMBIENTE VAZIO (quant-1.35.0): a soma das áreas dos ambientes vazios (`semPiso`) — à parte da de piso. */
    areaVaziosM2: number;
    /**
     * ÁREA CONSTRUÍDA — o contorno externo, pela FACE das paredes.
     *
     * Não é a soma das áreas de piso: entre os cômodos está a alvenaria, que
     * ocupa lugar e é o que separa "o que se habita" de "o que se constrói".
     * É o número de laje e cobertura, e o que a NBR 12721 chama de área real.
     */
    areaConstruidaM2: number;
    areaPisoComPerdaM2: number;
    /** Duas faces por parede — é o que se reveste e se pinta. */
    areaParedeDuasFacesM2: number;
    /**
     * Volume de parede, somado. Com composição, é a soma de TODAS as camadas —
     * inclusive reboco e isolamento, que não são alvenaria.
     *
     * O nome ficou: renomeá-lo quebraria o de-para `VOLUME_ALVENARIA` que
     * orçamentos já publicados citam. Quem quer só o bloco tem `porMaterial`,
     * que é onde a distinção passou a existir de verdade.
     */
    volumeAlvenariaM3: number;
    /** CORTINA DE VIDRO e BRISE (quant-1.15.0, P2.20). */
    areaCortinaM2: number;
    comprimentoMontantesM: number;
    porCortina: { painel: PainelDeCortina; areaM2: number; paineis: number; montantesM: number; paredes: number }[];
    areaBriseM2: number;
    laminasDeBrise: number;
    /**
     * Volume e área por material, do desenho inteiro. Vazio sem composição.
     *
     * Array, e não um número, pela razão que o bloco de estrutura logo abaixo
     * documenta: bloco cerâmico, reboco e isolamento têm preço e unidade
     * diferentes, e um total único devolveria um número que não compra nada.
     */
    porMaterial: QuantidadePorMaterial[];
    /** Piso, forro e rodapé DECLARADOS, por material (E7.2). Vazio quando nada foi declarado. */
    porAcabamento: QuantidadePorAcabamento[];
    /** Guarda-corpos (E7.3): metros por tipo e a lista por tipo × material × código. */
    comprimentoGuardaCorpoM: number;
    comprimentoCorrimaoM: number;
    porGuardaCorpo: QuantidadePorGuardaCorpo[];
    /** MUROS (quant-1.29.0): o percurso, as faces e os portões. Zero sem muro. */
    comprimentoMuroM?: number;
    areaMuroAlvenariaM2?: number;
    areaMuroGradeM2?: number;
    portoesDePedestre?: number;
    portoesDeGaragem?: number;
    /** Soma dos TRECHOS desenhados quando há algum; senão, o derivado por ambiente (perímetro − portas). */
    comprimentoRodapeM: number;
    /** `TRECHOS` quando o total vem dos elementos, `DERIVADO` quando vem dos ambientes (quant-1.16.0). */
    origemDoRodape: 'TRECHOS' | 'DERIVADO';
    porRodape: QuantidadePorRodape[];
    portas: number;
    janelas: number;
    /** Vãos livres — sem esquadria, então contados à parte de porta e janela. */
    vaosLivres: number;
    /** Correr é contada à parte de `portas`: preço e detalhe são outros. */
    portasDeCorrer: number;
    areaAberturasM2: number;
    /** O quadro de esquadrias — uma linha por tipo. Vazio sem porta nem janela. */
    porEsquadria: QuantidadePorEsquadria[];

    // ── Estrutura ──────────────────────────────────────────────────────────
    //
    // Separados por FAMÍLIA, e não um `volumeConcretoM3` só, pela mesma razão
    // que `portasDeCorrer` não entra em `portas`: concreto de pilar, de laje e
    // de fundação são itens de catálogo diferentes, com preço, fck e bombeamento
    // diferentes. Um total único devolveria um número que não compra nada.
    volumeConcretoPilarM3: number;
    volumeConcretoVigaM3: number;
    volumeConcretoLajeM3: number;
    /** Estaca + bloco de coroamento + viga de fundação. */
    volumeConcretoFundacaoM3: number;
    areaFormaPilarM2: number;
    areaFormaVigaM2: number;
    areaFormaLajeM2: number;
    areaFormaFundacaoM2: number;
    /** Metro perfurado — é como a estaca é cotada, não por volume. */
    comprimentoEstacasM: number;
    comprimentoVigasM: number;
    areaLajeM2: number;
    pilares: number;
    estacas: number;
    blocosCoroamento: number;
    /**
     * TELHADO — área da superfície inclinada, somada. É o que se compra.
     *
     * ⚠️ NÃO confundir com `areaConstruidaM2`, que é o contorno em planta. Um
     * telhado a 30% tem 4,4% mais área que a sombra dele, e a diferença cresce
     * rápido: a 100% (45°), 41%. Comprar telha pela área construída é comprar a
     * menos, e o erro é silencioso porque o número é plausível.
     */
    areaTelhadoM2: number;
    /** A SOMBRA do telhado em planta. Serve à conferência, não à compra. */
    areaTelhadoProjetadaM2: number;
    aguas: number;
    /** Pegada somada das escadas e rampas, em m². */
    areaEscadasM2: number;
    /** Espelhos somados — é o que se conta para revestir degrau. */
    degraus: number;
    escadas: number;
    /**
     * INSTALAÇÕES por disciplina e bitola — é assim que se compra.
     *
     * Array, e não um `comprimentoTubulacaoM` único, pela razão de
     * `porMaterial` e de `volumeConcreto*`: eletroduto de 25 mm e cano de
     * esgoto de 100 mm têm preço, unidade e fornecedor diferentes, e um total
     * somando os dois devolveria um número que não compra nada.
     */
    porBitola: QuantidadePorBitola[];
    /** Terminais contados por tipo e item de catálogo. */
    porTerminal: QuantidadePorTerminal[];
    /** Conexões por disciplina, tipo e bitola — a linha de compra da conexão. */
    porConexao: QuantidadePorConexao[];
    /** Comprimento somado de TODA a rede. Serve à conferência, não à compra. */
    comprimentoRedeM: number;
    terminais: number;
    /**
     * ELÉTRICA (quant-1.19.0): fio por seção, quadros, disjuntores e DR. Antes
     * só o eletroduto e a contagem de pontos saíam — o orçamento comprava tubo
     * e nenhum fio. Metro de condutor é a maior verba da elétrica residencial.
     */
    porCondutor: QuantidadePorCondutor[];
    comprimentoCondutorM: number;
    porQuadro: QuantidadeDoQuadro[];
    quadros: number;
    porDisjuntor: QuantidadePorDisjuntor[];
    drs: number;
    porDR: QuantidadePorDR[];
    dps: number;
    porDPS: QuantidadePorDPS[];
  };
}

/**
 * Reparte a CONTAGEM de condutores de um eletroduto entre os circuitos que
 * passam por ele, pela base da ligação de cada um (F-N e F-F = 3, trifásico =
 * 4). O excedente é retorno e fica no PRIMEIRO circuito; faltando, os últimos
 * ficam sem. É a conta da ocupação (`condutoresPorCircuitoNoTrecho`, no
 * dimensionamento) e a do quantitativo — mora no kernel para as duas lerem a
 * mesma. `indice` é a posição do circuito na lista de entrada.
 */
export function repartirCondutores(
  condutores: number,
  circuitos: readonly { ligacao?: LigacaoDoCircuito | null }[],
  secoes: readonly (number | null)[],
): { indice: number; secaoMm2: number | null; quantidade: number }[] {
  const base = circuitos.map((c) => ((c.ligacao ?? 'FN') === 'FFF' ? 4 : 3));
  const soma = base.reduce((t, b) => t + b, 0);
  const saida: { indice: number; secaoMm2: number | null; quantidade: number }[] = [];
  if (condutores >= soma) {
    circuitos.forEach((_, i) => saida.push({ indice: i, secaoMm2: secoes[i] ?? null, quantidade: base[i] + (i === 0 ? condutores - soma : 0) }));
    return saida;
  }
  let restam = condutores;
  circuitos.forEach((_, i) => {
    const q = Math.min(base[i], restam);
    restam -= q;
    if (q > 0) saida.push({ indice: i, secaoMm2: secoes[i] ?? null, quantidade: q });
  });
  return saida;
}

const ORDEM_DO_TIPO: Record<TipoDeCondutor, number> = { FASE: 0, NEUTRO: 1, RETORNO: 2, TERRA: 3 };

/** Metro de fio por TIPO e seção, a partir dos trechos — a mesma conta para o total e para o pavimento. */
export function agruparPorCondutor(trechos: readonly QuantidadeTrecho[]): QuantidadePorCondutor[] {
  const mapa = new Map<string, QuantidadePorCondutor>();
  for (const t of trechos) {
    if (t.disciplina !== 'ELETRICA' || t.condutoresPorSecao.length === 0) continue;
    const vistas = new Set<string>();
    for (const c of t.condutoresPorSecao) {
      const k = `${c.tipo}|${c.secaoMm2 ?? ''}`;
      const atual = mapa.get(k) ?? { tipo: c.tipo, secaoMm2: c.secaoMm2, comprimentoM: 0, trechos: 0 };
      atual.comprimentoM += c.quantidade * t.comprimentoM;
      if (!vistas.has(k)) {
        atual.trechos += 1;
        vistas.add(k);
      }
      mapa.set(k, atual);
    }
  }
  // Seção em ordem ("sem seção" por último — é pendência, não compra); dentro da seção, fase, neutro, retorno, terra.
  return [...mapa.values()].sort(
    (a, b) => (a.secaoMm2 ?? Number.POSITIVE_INFINITY) - (b.secaoMm2 ?? Number.POSITIVE_INFINITY) || ORDEM_DO_TIPO[a.tipo] - ORDEM_DO_TIPO[b.tipo],
  );
}

/** Disjuntores por (In, curva, Icn do quadro); sem In por último. */
export function agruparPorDisjuntor(circuitos: readonly Circuito[], quadros: readonly Pick<Quadro, 'id' | 'icnKa'>[] = []): QuantidadePorDisjuntor[] {
  const icnPorQuadro = new Map(quadros.map((q) => [q.id, q.icnKa ?? null]));
  const mapa = new Map<string, QuantidadePorDisjuntor>();
  for (const c of circuitos) {
    const icnKa = icnPorQuadro.get(c.quadroId) ?? null;
    const k = `${c.disjuntorA ?? ''}|${c.curva ?? ''}|${icnKa ?? ''}`;
    const atual = mapa.get(k) ?? { inA: c.disjuntorA ?? null, curva: c.curva ?? null, icnKa, quantidade: 0 };
    atual.quantidade += 1;
    mapa.set(k, atual);
  }
  return [...mapa.values()].sort(
    (a, b) => (a.inA ?? Number.POSITIVE_INFINITY) - (b.inA ?? Number.POSITIVE_INFINITY) || (a.curva ?? '').localeCompare(b.curva ?? '') || (a.icnKa ?? 0) - (b.icnKa ?? 0),
  );
}

/** DRs por (In, IΔn, polos); sem In por último. */
export function agruparPorDR(drs: readonly DRDoQuadro[]): QuantidadePorDR[] {
  const mapa = new Map<string, QuantidadePorDR>();
  for (const d of drs) {
    const k = `${d.inA ?? ''}|${d.idnMa}|${d.polos ?? ''}`;
    const atual = mapa.get(k) ?? { inA: d.inA, idnMa: d.idnMa, polos: d.polos, quantidade: 0 };
    atual.quantidade += 1;
    mapa.set(k, atual);
  }
  return [...mapa.values()].sort((a, b) => (a.inA ?? Number.POSITIVE_INFINITY) - (b.inA ?? Number.POSITIVE_INFINITY) || a.idnMa - b.idnMa || (a.polos ?? 0) - (b.polos ?? 0));
}

/** DPS por (classe, In, Up). */
export function agruparPorDPS(dps: readonly DispositivoDPS[]): QuantidadePorDPS[] {
  const mapa = new Map<string, QuantidadePorDPS>();
  for (const d of dps) {
    const k = `${d.classe}|${d.inKa ?? ''}|${d.upKv ?? ''}`;
    const atual = mapa.get(k) ?? { classe: d.classe, inKa: d.inKa, upKv: d.upKv, quantidade: 0 };
    atual.quantidade += 1;
    mapa.set(k, atual);
  }
  return [...mapa.values()].sort((a, b) => a.classe.localeCompare(b.classe) || (a.inKa ?? 0) - (b.inKa ?? 0));
}

/**
 * Cada QUADRO com o que alimenta: circuitos, pontos, disjuntores por In, DRs,
 * metros de eletroduto e de fio dos circuitos dele. O eletroduto que serve a
 * dois quadros (não deveria: a rede é por quadro) conta nos dois, e é dito.
 */
export function quadrosQuantificados(model: BlueprintModel, trechos: readonly QuantidadeTrecho[]): QuantidadeDoQuadro[] {
  const trechoPorId = new Map(trechos.map((t) => [t.trechoId, t]));
  return (model.quadros ?? []).map((q) => {
    const circuitos = (model.circuitos ?? []).filter((c) => c.quadroId === q.id);
    const ids = new Set(circuitos.map((c) => c.id));
    const pontos = (model.terminais ?? []).filter((t) => t.circuitoId && ids.has(t.circuitoId)).length;
    const eletrodutos = (model.trechos ?? []).filter((t) => t.disciplina === 'ELETRICA' && (t.circuitoIds ?? []).some((id) => ids.has(id)));
    const doQuadro = eletrodutos.map((t) => trechoPorId.get(t.id)).filter((t): t is QuantidadeTrecho => !!t);
    // Só os condutores DESTE quadro: num eletroduto compartilhado entre quadros
    // (não deveria acontecer), o fio do outro quadro fica de fora.
    const soDoQuadro: QuantidadeTrecho[] = doQuadro.map((t) => ({ ...t, condutoresPorSecao: t.condutoresPorSecao.filter((c) => c.circuitoId != null && ids.has(c.circuitoId)) }));
    const porCondutor = agruparPorCondutor(soDoQuadro);
    return {
      quadroId: q.id,
      uid: q.uid,
      levelId: q.levelId,
      nome: q.nome,
      circuitos: circuitos.length,
      pontos,
      porDisjuntor: agruparPorDisjuntor(circuitos, [q]),
      drs: drsDoQuadro(model, q.id).length,
      porDR: agruparPorDR(drsDoQuadro(model, q.id)),
      dps: q.dps ? rotuloDoDPS(q.dps) : null,
      eletrodutoM: doQuadro.reduce((s, t) => s + t.comprimentoM, 0),
      condutorM: porCondutor.reduce((s, c) => s + c.comprimentoM, 0),
      porCondutor,
    };
  });
}

const MM2_PARA_M2 = 1_000_000;
const MM3_PARA_M3 = 1_000_000_000;

/** Apresentação. Chamada pela UI, nunca dentro do cálculo. */
export function formatarQuantidade(v: number, policy: QuantityPolicy): string {
  return v.toFixed(policy.casas);
}

/**
 * Espessura da parede que sustenta um trecho do contorno.
 *
 * Devolve 0 quando nenhuma parede corresponde — é o caso do `Boundary`, que
 * divide ambiente sem ter material. Recuar por causa dele seria errado: não há
 * espessura para descontar.
 */
/**
 * O que a ÁREA vê como parede (08/12/2026, *"guarda corpo e área do guarda corpo sempre alinhado à parede"*): as paredes
 * e cada trecho de GUARDA-CORPO, com a espessura dele (sem ela, a nominal). O guarda-corpo fecha a varanda no arranjo
 * planar (`trechosDoGuardaCorpo`); sem estar aqui, o lado dele ficava no EIXO — a área útil passava da face interna, e a
 * construída e a privativa não chegavam à face de fora. O corrimão não fecha ambiente e não entra.
 *
 * É só para MEDIR (área, face). Quem quer parede de verdade (tomada, rodapé, abertura) continua com `model.walls`.
 */
export type ParedeDaArea = Pick<Wall, 'id' | 'a' | 'b' | 'thicknessMm' | 'levelId'>;

export function paredesDaArea(model: Pick<BlueprintModel, 'walls' | 'guardaCorpos'>): ParedeDaArea[] {
  const saida: ParedeDaArea[] = [...model.walls];
  for (const g of model.guardaCorpos ?? []) {
    if (g.tipo !== 'GUARDA_CORPO') continue;
    const thicknessMm = g.espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM;
    for (let i = 1; i < g.pontos.length; i++) saida.push({ id: g.id, a: g.pontos[i - 1], b: g.pontos[i], thicknessMm, levelId: g.levelId });
  }
  return saida;
}

function espessuraDoTrecho(walls: readonly ParedeDaArea[], a: Point, b: Point): number {
  for (const w of walls) {
    if (!areCollinear(w.a, w.b, a) || !areCollinear(w.a, w.b, b)) continue;
    if (!isBetween(w.a, w.b, a) || !isBetween(w.a, w.b, b)) continue;
    return w.thicknessMm;
  }
  return 0;
}

/**
 * Área do contorno recuado para dentro, aresta a aresta.
 *
 * A' = A − Σ(dᵢ · Lᵢ) + Σ(dᵢ² · tan(giroᵢ / 2))
 *
 * O termo linear tira a faixa de parede de cada lado. O termo dos cantos corrige
 * a sobreposição — sem ele, o canto seria descontado duas vezes. `tan(giro/2)`
 * vale 1 num canto reto convexo e −1 num reentrante, que é o que faz a conta
 * fechar EXATAMENTE em planta ortogonal, o caso comum.
 *
 * `sentido = -1` INVERTE o recuo e a fórmula passa a EXPANDIR — é como se obtém
 * a área pela face externa a partir do contorno de eixo. Conferido na álgebra e
 * fixado em teste: num retângulo de eixo W×H com parede `t`, recuar dá
 * (W−t)(H−t) e expandir dá (W+t)(H+t).
 *
 * ⚠️ É a MESMA fórmula nos dois sentidos, de propósito. Uma `areaExpandida`
 * própria seria a segunda cópia da regra de espessura — e a primeira coisa que
 * diverge quando alguém corrigir o termo de canto num lugar só.
 */
/**
 * ÁREA ÚTIL DO AMBIENTE, em mm² — a que se mostra ao usuário (tela, prancha, DXF; 05/12/2026: "para ambientes
 * permanece apenas face interna da parede"). Pela face interna, MENOS os furos (o núcleo no meio do hall sai com
 * a meia parede em volta dele) e só com as paredes DO NÍVEL do ambiente — a parede de outro andar nos mesmos
 * eixos, com outra espessura, não pode recuar este contorno.
 *
 * ⚠️ `Space.areaMm2` é a de EIXO e desconta os furos; chamar `areaRecuada(s.ring, …)` sozinho esquece os furos e
 * dá MAIS que o eixo (hall 10 × 10 com núcleo 2 × 2: 97,02 contra 96,00 de eixo; o certo é 92,40).
 */
export function areaUtilDoAmbiente(s: Pick<Space, 'ring' | 'holes' | 'levelId' | 'vazio'>, walls: readonly ParedeDaArea[]): number {
  if (s.vazio) return areaDoVazioMm2(s.vazio);
  const doNivel = walls.filter((w) => w.levelId === s.levelId);
  // O furo sai EXPANDIDO (sentido −1): visto do ambiente, a face da parede do núcleo fica para FORA do eixo do furo.
  const furos = s.holes.reduce((soma, h) => soma + areaRecuada(h, doNivel, -1).areaMm2, 0);
  return Math.max(0, areaRecuada(s.ring, doNivel).areaMm2 - furos);
}

export function areaRecuada(
  ring: Point[],
  walls: readonly ParedeDaArea[],
  sentido: 1 | -1 = 1,
): { areaMm2: number; formula: string } {
  const n = ring.length;
  if (n < 3) return { areaMm2: 0, formula: 'contorno degenerado' };

  // Área do polígono de eixo (laço do agrimensor).
  let duasVezes = 0;
  for (let i = 0; i < n; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % n];
    duasVezes += p.x * q.y - q.x * p.y;
  }
  const areaEixo = Math.abs(duasVezes / 2);

  let termoLinear = 0;
  let termoCanto = 0;
  const espessuras: number[] = [];

  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const d = (espessuraDoTrecho(walls, a, b) / 2) * sentido;
    espessuras.push(d);
    termoLinear += d * L;
  }

  for (let i = 0; i < n; i++) {
    const p = ring[(i - 1 + n) % n];
    const c = ring[i];
    const q = ring[(i + 1) % n];
    const ux = c.x - p.x;
    const uy = c.y - p.y;
    const vx = q.x - c.x;
    const vy = q.y - c.y;
    const giro = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    // Recuo do canto: média das duas arestas que nele chegam. Exato quando as
    // duas têm a mesma espessura, que é a planta comum.
    const d = (espessuras[(i - 1 + n) % n] + espessuras[i]) / 2;
    // ⚠️ O giro de 180° NÃO TEM MITRA. Ele acontece quando o contorno passa por
    // uma PONTA SOLTA — uma parede que entra no ambiente e volta pela mesma
    // linha: `tan(90°)` explode, e a área saía 91.863.221.361.873 m² numa
    // planta real (10/09/2026, vista no painel de ambientes). Acima de 160° de
    // giro o canto vale o de 160°: a contribuição de uma ponta é da ordem de
    // d² (≈ 0,03 m² com parede de 15) — pequena, mas FINITA.
    const GIRO_MAXIMO = (160 * Math.PI) / 180;
    const giroLimitado = Math.max(-GIRO_MAXIMO, Math.min(GIRO_MAXIMO, giro));
    termoCanto += d * d * Math.tan(giroLimitado / 2);
  }

  return {
    areaMm2: Math.max(0, areaEixo - termoLinear + termoCanto),
    formula: 'A_eixo − Σ(espessura/2 × comprimento) + Σ(recuo² × tan(giro/2))',
  };
}

/**
 * CADA ARESTA do contorno recuada para dentro (quant-1.32.0), na ordem de `ring` (aresta i = i → i+1):
 * a reta da aresta deslocada pela meia espessura da SUA parede (`espessuraDoTrecho`, a mesma premissa de
 * `areaRecuada`), cortada pelas retas deslocadas das duas vizinhas — as pontas e o comprimento. É onde se prega o
 * rodapé (o gerador de trechos usa as pontas) e o comprimento de rodapé e de revestimento derivados:
 * *"fisicamente uma parede termina na face"* (17/12/2026) — o perímetro de EIXO pregava rodapé dentro da parede.
 *
 * Aresta a aresta, e não o perímetro inteiro menos os cantos, porque quem perde no canto é a aresta VIZINHA: no
 * canto parede × separador (espessura 0) a parede não encurta e o separador encurta a meia espessura da parede —
 * o rodapé, que só soma as arestas com parede, não pode descontar esse pedaço.
 *
 * No início da aresta i, com a anterior p e giro θ (positivo = convexo): encurta (d_p − d_i·cos θ) ÷ sen θ. Com
 * espessuras iguais vira d·tan(θ/2), e as duas pontas do canto somam o termo de `areaRecuada`. Quase alinhadas
 * (|θ| < 10°) a fórmula explode quando as espessuras diferem — é um degrau, não um canto: cada lado leva
 * d̄·tan(θ/2). O teto de 160° é o mesmo de `areaRecuada` (ponta solta: giro de 180°).
 */
export interface LadoRecuado {
  a: Point;
  b: Point;
  comprimentoMm: number;
}

export function ladosRecuados(ring: Point[], walls: readonly ParedeDaArea[], sentido: 1 | -1 = 1): LadoRecuado[] {
  const n = ring.length;
  if (n < 3) return ring.map((p, i) => ({ a: p, b: ring[(i + 1) % n], comprimentoMm: 0 }));
  const d: number[] = [];
  for (let i = 0; i < n; i++) d.push((espessuraDoTrecho(walls, ring[i], ring[(i + 1) % n]) / 2) * sentido);
  // O anel do arranjo vem anti-horário (área positiva); se vier horário, o giro troca de sinal.
  let duasVezes = 0;
  for (let i = 0; i < n; i++) duasVezes += ring[i].x * ring[(i + 1) % n].y - ring[(i + 1) % n].x * ring[i].y;
  const orientacao = duasVezes >= 0 ? 1 : -1;
  const GIRO_MAXIMO = (160 * Math.PI) / 180;
  const QUASE_ALINHADO = (10 * Math.PI) / 180;
  /** Giro no vértice `i` (da aresta i−1 para a aresta i). */
  const giro = (i: number): number => {
    const p = ring[(i - 1 + n) % n];
    const c = ring[i];
    const q = ring[(i + 1) % n];
    const ux = c.x - p.x;
    const uy = c.y - p.y;
    const vx = q.x - c.x;
    const vy = q.y - c.y;
    const g = orientacao * Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return Math.max(-GIRO_MAXIMO, Math.min(GIRO_MAXIMO, g));
  };
  /** Quanto a aresta `minha` perde no canto com a `outra`, de giro `g`. */
  const perde = (minha: number, outra: number, g: number): number =>
    Math.abs(g) < QUASE_ALINHADO ? ((minha + outra) / 2) * Math.tan(g / 2) : (outra - minha * Math.cos(g)) / Math.sin(g);
  const saida: LadoRecuado[] = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-9) {
      saida.push({ a, b, comprimentoMm: 0 });
      continue;
    }
    const ux = (b.x - a.x) / L;
    const uy = (b.y - a.y) / L;
    // Normal para DENTRO: à esquerda num anel anti-horário.
    const nx = -uy * orientacao * d[i];
    const ny = ux * orientacao * d[i];
    let ini = perde(d[i], d[(i - 1 + n) % n], giro(i));
    let fim = L - perde(d[i], d[(i + 1) % n], giro((i + 1) % n));
    if (fim < ini) ini = fim = (ini + fim) / 2; // a aresta some entre as vizinhas: vira um ponto
    saida.push({
      a: { x: a.x + nx + ux * ini, y: a.y + ny + uy * ini },
      b: { x: a.x + nx + ux * fim, y: a.y + ny + uy * fim },
      comprimentoMm: fim - ini,
    });
  }
  return saida;
}

/**
 * ÁREA CONSTRUÍDA do nível — medida pela FACE EXTERNA das paredes.
 *
 * É o par da área de piso: piso é o que se assenta por dentro, área construída é
 * o que a edificação ocupa por fora. Nenhuma das duas é a "área de eixo" que o
 * arranjo planar produz, e é por isso que as três coexistem em vez de uma
 * substituir a outra.
 *
 * Sai do contorno externo (que `buildArrangement` descarta) expandido por meia
 * espessura, com a MESMA fórmula da área recuada — ver `areaRecuada`.
 *
 * Vários componentes conexos SOMAM: duas construções soltas no mesmo nível
 * ocupam as duas áreas. Fundir os contornos inventaria uma edificação só.
 */
export function areaConstruidaMm2(model: BlueprintModel, level: Level): number {
  const contornos = contornoExternoDoNivel(model, level);
  const paredes = paredesDaArea(model).filter((w) => w.levelId === level.id);
  return contornos.reduce(
    (soma, anel) => soma + areaRecuada(anel, paredes, -1).areaMm2,
    0,
  );
}

/** Quanto do vão (peitoril → peitoril + altura) cai dentro da faixa [base, topo], em mm. */
export function alturaDoVaoNaFaixa(o: Pick<Opening, 'sillMm' | 'heightMm'>, baseMm: number, topoMm: number): number {
  return Math.max(0, Math.min(o.sillMm + o.heightMm, topoMm) - Math.max(o.sillMm, baseMm));
}

/** Cada camada com a mesma área (o vão atravessa todas) e volume = área × espessura. */
function camadasNaArea(
  camadas: readonly { espessuraMm: number; itemCode: string; descricao: string; funcao: FuncaoCamada }[],
  areaMm2: number,
): CamadaDeAcabamentoMedida[] {
  return camadas.map((c, indice) => ({
    indice,
    itemCode: c.itemCode,
    descricao: c.descricao,
    funcao: c.funcao,
    espessuraM: c.espessuraMm / 1000,
    areaM2: areaMm2 / MM2_PARA_M2,
    volumeM3: (areaMm2 * c.espessuraMm) / 1e9,
  }));
}

/**
 * Trecho de revestimento medido. Cada lado da polilinha procura as paredes do
 * pavimento que correm SOB ele (paralelas, a no máximo meia espessura + 1 mm do
 * eixo — o trecho pode ter sido desenhado no eixo ou na face). Onde há parede:
 * faixa até o topo declarado, ou até a altura DA PAREDE − rebaixo do forro do
 * ambiente de origem; os vãos dessa parede que caem no lado descontam a parte
 * que cruza a faixa. Onde não há parede, a altura do pavimento − rebaixo.
 */
export function medirTrechoDeRevestimento(model: BlueprintModel, r: TrechoDeRevestimento): QuantidadeRevestimento {
  const nivel = model.levels.find((l) => l.id === r.levelId);
  const etiqueta = r.spaceUid ? model.labels.find((l) => l.uid === r.spaceUid) : undefined;
  const rebaixoMm = etiqueta?.acabamentos?.forro?.rebaixoMm ?? 0;
  const topoDe = (alturaMm: number) => Math.max(r.baseMm, r.topoMm ?? Math.max(0, alturaMm - rebaixoMm));
  const paredes = model.walls.filter((w) => w.levelId === r.levelId);
  let comprimentoMm = 0;
  let areaMm2 = 0;
  let topoResolvido = topoDe(nivel?.defaultHeightMm ?? 0);
  for (let i = 1; i < r.pontos.length; i++) {
    const p = r.pontos[i - 1];
    const q = r.pontos[i];
    const lenMm = Math.hypot(q.x - p.x, q.y - p.y);
    if (lenMm === 0) continue;
    comprimentoMm += lenMm;
    let cobertoMm = 0;
    for (const w of paredes) {
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      if (L === 0 || w.arco) continue;
      const ux = (w.b.x - w.a.x) / L;
      const uy = (w.b.y - w.a.y) / L;
      // Paralela: o lado não pode ter componente perpendicular relevante.
      const perpLado = Math.abs((q.x - p.x) * uy - (q.y - p.y) * ux);
      if (perpLado > 1) continue;
      const dist = Math.abs((p.x - w.a.x) * uy - (p.y - w.a.y) * ux);
      if (dist > w.thicknessMm / 2 + 1) continue;
      const tp = (p.x - w.a.x) * ux + (p.y - w.a.y) * uy;
      const tq = (q.x - w.a.x) * ux + (q.y - w.a.y) * uy;
      const ini = Math.max(0, Math.min(tp, tq));
      const fim = Math.min(L, Math.max(tp, tq));
      if (fim <= ini) continue;
      const topoMm = topoDe(w.heightMm);
      topoResolvido = topoMm;
      cobertoMm += fim - ini;
      areaMm2 += (fim - ini) * (topoMm - r.baseMm);
      for (const o of model.openings) {
        if (o.wallId !== w.id) continue;
        const sobreposto = Math.min(fim, o.offsetMm + o.widthMm) - Math.max(ini, o.offsetMm);
        if (sobreposto > 0) areaMm2 -= sobreposto * alturaDoVaoNaFaixa(o, r.baseMm, topoMm);
      }
    }
    const soltoMm = Math.max(0, lenMm - cobertoMm);
    if (soltoMm > 0) areaMm2 += soltoMm * (topoDe(nivel?.defaultHeightMm ?? 0) - r.baseMm);
  }
  areaMm2 = Math.max(0, areaMm2);
  return {
    revestimentoId: r.id,
    uid: r.uid,
    comprimentoM: comprimentoMm / 1000,
    baseMm: r.baseMm,
    topoMm: topoResolvido,
    areaM2: areaMm2 / MM2_PARA_M2,
    modelo: r.modelo ?? null,
    sugerido: !!r.sugerido,
    camadas: camadasNaArea(r.camadas, areaMm2),
  };
}

/**
 * O VAZIO medido (quant-1.34.0): área do anel menos a dos furos — da face de uma parede à face da outra, sem recuo
 * calculado. É a área útil e a de piso de quem tem vazio.
 */
export function areaDoVazioMm2(v: Pick<VazioDoAmbiente, 'ring' | 'holes'>): number {
  return Math.max(0, polygonArea(v.ring) - v.holes.reduce((t, h) => t + polygonArea(h), 0));
}

/** Um lado do vazio: as pontas, o comprimento e o que está atrás dele. */
export interface LadoDoVazio extends LadoRecuado {
  origem: OrigemDoLado;
}

/** Os lados do vazio — os do anel e depois os de cada furo, na ordem de `origens`. */
export function ladosDoVazio(v: VazioDoAmbiente): LadoDoVazio[] {
  const saida: LadoDoVazio[] = [];
  let k = 0;
  for (const anel of [v.ring, ...v.holes]) {
    for (let i = 0; i < anel.length; i++) {
      const a = anel[i];
      const b = anel[(i + 1) % anel.length];
      saida.push({ a, b, comprimentoMm: Math.hypot(b.x - a.x, b.y - a.y), origem: v.origens[k++] ?? { tipo: 'LIMITE' } });
    }
  }
  return saida;
}

/** Lado com material atrás (parede, miolo de junção ou guarda-corpo) — onde se prega rodapé e se reveste. */
export const ladoComMaterial = (l: Pick<LadoDoVazio, 'origem'>): boolean => l.origem.tipo !== 'LIMITE';

/**
 * Os vãos das paredes ATRÁS do lado, projetados nele: intervalos ao longo do lado, a partir de `a`. Pela posição — a
 * parede cuja face corre sobre o lado (paralela, a meia espessura do eixo, ±2 mm), e só o trecho do vão que cai no
 * lado: o vão que fica na parte da parede que dá para outro cômodo não entra. Um lado que corre por duas paredes
 * alinhadas pega os vãos das duas. Lado sem material atrás (separador) não tem vão.
 */
export function vaosNoLadoDoVazio(
  lado: LadoDoVazio,
  walls: readonly Wall[],
  openings: readonly Opening[],
): { abertura: Opening; ini: number; fim: number }[] {
  if (lado.origem.tipo !== 'PAREDE' || lado.comprimentoMm < 1) return [];
  const L = lado.comprimentoMm;
  const ux = (lado.b.x - lado.a.x) / L;
  const uy = (lado.b.y - lado.a.y) / L;
  const atras = new Map<string, Wall>();
  for (const w of walls) {
    const cw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (cw === 0 || w.arco) continue;
    const wx = (w.b.x - w.a.x) / cw;
    const wy = (w.b.y - w.a.y) / cw;
    if (Math.abs(wx * uy - wy * ux) > 1e-3) continue;
    const meia = w.thicknessMm / 2;
    const d = (p: Point) => Math.abs((p.x - w.a.x) * wy - (p.y - w.a.y) * wx);
    if (Math.abs(d(lado.a) - meia) <= 2 && Math.abs(d(lado.b) - meia) <= 2) atras.set(w.id, w);
  }
  if (!atras.size) return [];
  const saida: { abertura: Opening; ini: number; fim: number }[] = [];
  for (const o of openings) {
    const w = atras.get(o.wallId);
    if (!w) continue;
    const cw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const wx = (w.b.x - w.a.x) / cw;
    const wy = (w.b.y - w.a.y) / cw;
    const aoLongo = (t: number) => (w.a.x + wx * t - lado.a.x) * ux + (w.a.y + wy * t - lado.a.y) * uy;
    const t0 = aoLongo(o.offsetMm);
    const t1 = aoLongo(o.offsetMm + o.widthMm);
    const ini = Math.max(0, Math.min(t0, t1));
    const fim = Math.min(L, Math.max(t0, t1));
    if (fim - ini > 1) saida.push({ abertura: o, ini, fim });
  }
  return saida.sort((x, y) => x.ini - y.ini);
}

/**
 * Os vãos que dão para o ambiente com vazio, cada um com a LARGURA que cai nos lados dele (a soma dos trechos — a
 * porta na ponta da parede, parte atrás do vizinho, só conta a parte que é deste). Na ordem de `openings`.
 */
export function vaosDoVazio(
  space: Pick<Space, 'levelId'> & { vazio: VazioDoAmbiente },
  walls: readonly Wall[],
  openings: readonly Opening[],
): { abertura: Opening; larguraMm: number }[] {
  const doNivel = walls.filter((w) => w.levelId === space.levelId);
  const largura = new Map<Opening, number>();
  for (const lado of ladosDoVazio(space.vazio)) {
    for (const v of vaosNoLadoDoVazio(lado, doNivel, openings)) largura.set(v.abertura, (largura.get(v.abertura) ?? 0) + (v.fim - v.ini));
  }
  return openings.filter((o) => largura.has(o)).map((o) => ({ abertura: o, larguraMm: largura.get(o)! }));
}

/**
 * Aberturas hospedadas em paredes que compõem o contorno deste ambiente. Com vazio (quant-1.34.0): as das paredes
 * atrás dos lados dele — furos incluídos — que caem no trecho que dá para o ambiente.
 */
export function aberturasDoAmbiente(
  space: Space,
  walls: Wall[],
  openings: Opening[],
): Opening[] {
  if (space.vazio) return vaosDoVazio({ levelId: space.levelId, vazio: space.vazio }, walls, openings).map((v) => v.abertura);
  const idsNoContorno = new Set<string>();
  const n = space.ring.length;
  for (let i = 0; i < n; i++) {
    const a = space.ring[i];
    const b = space.ring[(i + 1) % n];
    for (const w of walls) {
      // quant-1.32.0: só as paredes DO PAVIMENTO do ambiente. Sem isto, o andar-tipo repetido (paredes nos mesmos
      // eixos em cada andar) dava ao ambiente as portas de TODOS os andares — no caso real (planta de 06/12, 8
      // andares iguais) a porta de correr de 2,075 m saía 8 vezes do rodapé, e 24 ambientes ficavam com rodapé zero.
      if (w.levelId !== space.levelId) continue;
      if (!areCollinear(w.a, w.b, a) || !areCollinear(w.a, w.b, b)) continue;
      if (!isBetween(w.a, w.b, a) || !isBetween(w.a, w.b, b)) continue;
      idsNoContorno.add(w.id);
    }
  }
  return openings.filter((o) => idsNoContorno.has(o.wallId));
}

/**
 * O lado `a→b` do anel corre sobre um SEPARADOR (`Boundary` DIVISA) e não sobre
 * parede — não há onde pregar rodapé (F3 do plano `2026-10-11-planta-recursos-
 * video-synaps.md`, quant-1.27.0).
 *
 * O separador entra no arranjo planar e reparte o espaço aberto em dois
 * ambientes; o lado comum dos dois é só uma linha. Sem este desconto, o rodapé
 * derivado (perímetro − portas) e o gerador de trechos punham rodapé no meio da
 * sala, calados — e o orçamento comprava.
 *
 * Mesmo teste de "lado sobre parede" de `aberturasDoAmbiente` (colinear e entre
 * as pontas). Separador desenhado SOBRE uma parede não desconta: lá há parede.
 */
export function ladoSemParede(
  a: Point,
  b: Point,
  levelId: string,
  walls: readonly Wall[],
  boundaries: readonly Boundary[],
): boolean {
  const sobre = (p: Point, q: Point) => areCollinear(p, q, a) && areCollinear(p, q, b) && isBetween(p, q, a) && isBetween(p, q, b);
  const noSeparador = boundaries.some((l) => l.levelId === levelId && l.kind === 'DIVISA' && sobre(l.a, l.b));
  if (!noSeparador) return false;
  return !walls.some((w) => w.levelId === levelId && sobre(w.a, w.b));
}

/** Soma dos lados do anel que correm sobre separador sem parede — ver `ladoSemParede`. */
/**
 * Comprimento, pela FACE INTERNA, dos lados do ambiente QUE TÊM PAREDE (quant-1.32.0) — onde se prega rodapé e se
 * aplica revestimento. Os lados sem parede (`ladoSemParede`) ficam de fora inteiros; os outros medem a reta recuada
 * (`ladosRecuados`). `paredesDoNivel` = `paredesDaArea` só do pavimento do ambiente: a parede de outro
 * andar nos mesmos eixos, com outra espessura, não pode recuar este contorno (a mesma regra de `areaUtilDoAmbiente`).
 */
export function comprimentoComParedeInternoMm(
  space: Space,
  paredesDoNivel: readonly ParedeDaArea[],
  walls: readonly Wall[],
  boundaries: readonly Boundary[],
): number {
  if (space.vazio) return ladosDoVazio(space.vazio).filter(ladoComMaterial).reduce((t, l) => t + l.comprimentoMm, 0);
  const lados = ladosRecuados(space.ring, paredesDoNivel);
  const n = space.ring.length;
  let soma = 0;
  for (let i = 0; i < n; i++) {
    if (!ladoSemParede(space.ring[i], space.ring[(i + 1) % n], space.levelId, walls, boundaries)) soma += lados[i].comprimentoMm;
  }
  return soma;
}

export function comprimentoSemParedeMm(space: Space, walls: readonly Wall[], boundaries: readonly Boundary[]): number {
  if (space.vazio) return ladosDoVazio(space.vazio).filter((l) => !ladoComMaterial(l)).reduce((t, l) => t + l.comprimentoMm, 0);
  let soma = 0;
  const n = space.ring.length;
  for (let i = 0; i < n; i++) {
    const a = space.ring[i];
    const b = space.ring[(i + 1) % n];
    if (ladoSemParede(a, b, space.levelId, walls, boundaries)) soma += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return soma;
}

/**
 * Volume de concreto e área de fôrma de uma peça estrutural.
 *
 * ─── POR QUE O CÍRCULO NÃO VIRA POLÍGONO ────────────────────────────────────
 *
 * `contornoEmPlanta` devolve o quadrado envolvente numa peça circular, de
 * propósito — polígono é o contrato dela. Aqui o caso redondo é calculado com
 * π, e não a partir daquele contorno: uma estaca ⌀300 aproximada por quatro
 * lados sairia com 27% de concreto a mais, e esse é um número que se COMPRA.
 *
 * ─── O QUE ENTRA NA FÔRMA ───────────────────────────────────────────────────
 *
 * PONTO: a lateral inteira (perímetro da seção × altura). Topo e base não são
 * cofrados — o topo é onde se lança e a base é solo ou peça de baixo.
 * LINHA: duas laterais e o fundo — `(2·h + b) × comprimento`. A face de cima
 * recebe a laje ou fica aberta para o lançamento.
 * AREA: só o fundo. A borda da laje é desprezada aqui de propósito: ela depende
 * de onde a laje encosta em viga (e aí não tem fôrma) e de onde está em balanço,
 * e essa informação não está no desenho. Quem precisa dela mapeia o perímetro
 * por fora.
 */
export function medirEstrutura(s: Structural): {
  comprimentoMm: number;
  areaPlantaMm2: number;
  volumeMm3: number;
  areaFormaMm2: number;
  formula: string;
} {
  const forma = FORMA_ESTRUTURAL[s.kind];

  if (forma === 'AREA') {
    const area = polygonArea(s.pontos);
    return {
      comprimentoMm: 0,
      areaPlantaMm2: area,
      volumeMm3: area * s.alturaMm,
      areaFormaMm2: area,
      formula: 'área do contorno × espessura',
    };
  }

  if (forma === 'LINHA') {
    const [a, b] = s.pontos;
    const comp = Math.hypot(b.x - a.x, b.y - a.y);

    // SEÇÃO T: mesa + alma. A pegada em PLANTA não muda — a viga ocupa a
    // largura da mesa de qualquer jeito —, mas volume e fôrma mudam, e muito:
    // uma T de 99×70 com mesa de 15 e alma de 19 tem ~36% do volume da caixa.
    const t = secaoTValida(s);
    if (t) {
      return {
        comprimentoMm: comp,
        areaPlantaMm2: comp * s.larguraMm,
        volumeMm3: comp * areaDaSecaoT(s.larguraMm, s.alturaMm, t),
        areaFormaMm2: comp * perimetroDeFormaDaSecaoT(s.larguraMm, s.alturaMm, t),
        formula: 'comprimento × área da seção T (mesa + alma)',
      };
    }

    return {
      comprimentoMm: comp,
      areaPlantaMm2: comp * s.larguraMm,
      volumeMm3: comp * s.larguraMm * s.alturaMm,
      areaFormaMm2: comp * (2 * s.alturaMm + s.larguraMm),
      formula: 'comprimento do eixo × base × altura da seção',
    };
  }

  if (s.circular) {
    const raio = s.larguraMm / 2;
    const areaSecao = Math.PI * raio * raio;
    return {
      comprimentoMm: s.alturaMm,
      areaPlantaMm2: areaSecao,
      volumeMm3: areaSecao * s.alturaMm,
      areaFormaMm2: Math.PI * s.larguraMm * s.alturaMm,
      formula: 'π × (diâmetro/2)² × altura',
    };
  }

  const areaSecao = s.larguraMm * s.profundidadeMm;
  return {
    comprimentoMm: s.alturaMm,
    areaPlantaMm2: areaSecao,
    volumeMm3: areaSecao * s.alturaMm,
    areaFormaMm2: 2 * (s.larguraMm + s.profundidadeMm) * s.alturaMm,
    formula: 'largura × profundidade × altura',
  };
}

/**
 * A peça OCUPA PISO? — a regra que decide o desconto de área.
 *
 * Duas condições, e nenhuma delas é o `kind`. Enumerar tipos aqui repetiria o
 * erro que a regra do rodapé já cometeu uma vez (perguntava `kind === 'door'` e
 * errava a porta-janela): o que importa é o que a peça FAZ, não como se chama.
 *
 * 1. É VERTICAL (`forma === 'PONTO'`). Pilar, estaca e bloco atravessam o piso;
 *    viga é horizontal e passa por cima; e LAJE não ocupa piso — ela É o piso.
 *    Sem esta condição, uma laje desenhada na cota 0 descontaria a própria área
 *    inteira e o ambiente iria a zero.
 * 2. ATRAVESSA O PLANO DO PISO: base ≤ 0 < topo. É o que separa o pilar (base 0,
 *    sobe 2,80 m) da estaca e do bloco, que ficam inteiramente enterrados e não
 *    tiram um centímetro de piso. Bloco cujo topo chega EXATAMENTE a 0 não
 *    atravessa — ele encosta por baixo, não emerge.
 */
function ocupaPiso(s: Structural): boolean {
  if (FORMA_ESTRUTURAL[s.kind] !== 'PONTO') return false;
  return s.baseMm <= 0 && s.baseMm + s.alturaMm > 0;
}

/**
 * Área que uma peça tira do piso de um ambiente. `0` quando não tira nada.
 *
 * ─── CONSERVADOR POR ESCOLHA: SÓ DESCONTA O QUE ESTÁ INTEIRO DENTRO ─────────
 *
 * Exige que os QUATRO cantos da seção caiam dentro do anel do ambiente. O
 * motivo é o pilar EMBUTIDO NA PAREDE, que é o caso comum: a área dele já não
 * era piso, porque a área de piso sai do contorno RECUADO em meia espessura —
 * a faixa de parede já está fora. Descontá-lo de novo seria contar duas vezes.
 *
 * E os dois erros não são simétricos. Deixar de descontar um pilar faz comprar
 * piso a mais — sobra. Descontar um que já estava fora faz comprar a MENOS —
 * falta material no meio do assentamento. Entre os dois, este código erra para
 * o lado da sobra.
 *
 * O teste de canto resolve o embutido sem nenhum caso especial: um pilar
 * centrado no eixo da parede tem cantos dos DOIS lados dela, e os de fora
 * reprovam. Um pilar solto no meio da sala tem os quatro dentro.
 *
 * ⚠️ Fica de fora o pilar que encosta na parede sem estar embutido: ele desconta
 * inteiro, incluindo a franja que invade a faixa de parede. O erro é de meia
 * espessura × largura — centímetros quadrados — e é do lado seguro.
 */
function areaOcupadaNoAmbiente(s: Structural, ring: Point[]): number {
  const cantos = contornoEmPlanta(s);
  if (cantos.length === 0) return 0;
  if (!cantos.every((c) => pointInPolygon(ring, c))) return 0;

  // Seção redonda pela área do CÍRCULO, não do quadrado envolvente — a mesma
  // disciplina do volume: o quadrado daria 27% a mais.
  if (s.circular) {
    const raio = s.larguraMm / 2;
    return Math.PI * raio * raio;
  }
  return s.larguraMm * s.profundidadeMm;
}

/**
 * As LINHAS DE COMPRA da rede (28/09/2026, E0.2 do roadmap hidrossanitário):
 * saíram de dentro de `computeQuantities` para o quantitativo POR PAVIMENTO
 * usar a MESMA conta — agrupar de outro jeito lá faria a soma dos pavimentos
 * não fechar com o total, calada.
 */
/**
 * quant-1.25.0: a MEDIDA de compra de uma linha de `porBitola` — L×A no duto
 * retangular, Ø líquido/sucção na linha frigorígena, DN no resto; o isolamento
 * no fim. Uma só, para a tela, a planilha e o orçamento dizerem a mesma coisa.
 */
export function medidaDaBitola(b: Pick<QuantidadePorBitola, 'bitolaMm' | 'alturaDutoMm' | 'bitolaSuccaoMm' | 'isolamentoMm'>): string {
  const base = b.alturaDutoMm != null ? `${b.bitolaMm}×${b.alturaDutoMm}` : b.bitolaSuccaoMm != null ? `Ø${b.bitolaMm}/${b.bitolaSuccaoMm}` : `DN ${b.bitolaMm}`;
  return b.isolamentoMm ? `${base} · isol. ${b.isolamentoMm} mm` : base;
}

export function agruparPorBitola(trechos: readonly QuantidadeTrecho[]): QuantidadePorBitola[] {
  const porBitolaMapa = new Map<string, QuantidadePorBitola>();
  for (const t of trechos) {
    const chave = `${t.disciplina}\n${t.material ?? ''}\n${t.secaoCalha ?? ''}\n${t.bitolaMm}\n${t.alturaDutoMm ?? ''}\n${t.bitolaSuccaoMm ?? ''}\n${t.isolamentoMm ?? ''}\n${t.itemCode ?? ''}`;
    const atual = porBitolaMapa.get(chave);
    if (atual) {
      atual.comprimentoM += t.comprimentoM;
      atual.trechos += 1;
    } else {
      porBitolaMapa.set(chave, {
        disciplina: t.disciplina,
        material: t.material ?? null,
        secaoCalha: t.secaoCalha ?? null,
        bitolaMm: t.bitolaMm,
        ...(t.alturaDutoMm != null ? { alturaDutoMm: t.alturaDutoMm } : {}),
        ...(t.bitolaSuccaoMm != null ? { bitolaSuccaoMm: t.bitolaSuccaoMm } : {}),
        ...(t.isolamentoMm != null ? { isolamentoMm: t.isolamentoMm } : {}),
        itemCode: t.itemCode,
        comprimentoM: t.comprimentoM,
        trechos: 1,
      });
    }
  }
  return [...porBitolaMapa.values()].sort(
    (x, y) => x.disciplina.localeCompare(y.disciplina) || (x.material ?? '').localeCompare(y.material ?? '') || (x.secaoCalha ?? '').localeCompare(y.secaoCalha ?? '') || x.bitolaMm - y.bitolaMm || (x.alturaDutoMm ?? 0) - (y.alturaDutoMm ?? 0) || (x.bitolaSuccaoMm ?? 0) - (y.bitolaSuccaoMm ?? 0) || (x.isolamentoMm ?? 0) - (y.isolamentoMm ?? 0),
  );
}

/**
 * quant-1.24.0 (E9.1 do roadmap de incêndio): o que faz duas peças do MESMO
 * tipo serem compras diferentes — só o DECLARADO (o padrão da ficha mora fora
 * do kernel). Extintor: agente · carga · capacidade; placa: o código;
 * sprinkler: K · posição; luminária de emergência: a autonomia.
 */
export function especificacaoDoTerminal(t: Terminal): string | null {
  const partes: string[] = [];
  if (t.agenteExtintor) partes.push(t.agenteExtintor);
  if (t.cargaExtintorKg != null) partes.push(`${String(t.cargaExtintorKg).replace('.', ',')} kg`);
  if (t.capacidadeExtintora) partes.push(t.capacidadeExtintora);
  if (t.codigoPlaca) partes.push(t.codigoPlaca);
  if (t.fatorK != null) partes.push(`K${t.fatorK}`);
  if (t.posicaoSprinkler) partes.push(t.posicaoSprinkler);
  if (t.autonomiaMin != null) partes.push(`${t.autonomiaMin} min`);
  // quant-1.25.0 (climatização): capacidade, vazão e — no terminal de ar — a medida declarada.
  if (t.capacidadeBtuH != null) partes.push(`${milhar(t.capacidadeBtuH)} BTU/h`);
  if (t.vazaoM3h != null) partes.push(`${milhar(t.vazaoM3h)} m³/h`);
  if (t.tipoHidraulico && (TIPOS_DE_TERMINAL_DE_AR as readonly string[]).includes(t.tipoHidraulico) && t.larguraMm != null) {
    partes.push(t.profundidadeMm != null ? `${t.larguraMm}×${t.profundidadeMm} mm` : `${t.larguraMm} mm`);
  }
  return partes.length ? partes.join(' · ') : null;
}

/** Milhar com ponto, sem depender do `Intl` da máquina (o quantitativo é cache por versão). */
const milhar = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function agruparPorTerminal(terminais: readonly Terminal[]): QuantidadePorTerminal[] {
  const porTerminalMapa = new Map<string, QuantidadePorTerminal>();
  for (const t of terminais) {
    const classificacao = t.tipoHidraulico ?? t.tipoEletrico ?? null;
    const especificacao = especificacaoDoTerminal(t);
    const chave = `${t.disciplina}\n${classificacao ?? t.tipo}\n${especificacao ?? ''}\n${t.itemCode ?? ''}`;
    const atual = porTerminalMapa.get(chave);
    if (atual) atual.quantidade += 1;
    else {
      porTerminalMapa.set(chave, {
        disciplina: t.disciplina,
        tipo: t.tipo,
        classificacao,
        especificacao,
        itemCode: t.itemCode ?? null,
        quantidade: 1,
      });
    }
  }
  return [...porTerminalMapa.values()].sort(
    (x, y) => x.disciplina.localeCompare(y.disciplina) || x.tipo.localeCompare(y.tipo) || (x.especificacao ?? '').localeCompare(y.especificacao ?? ''),
  );
}

export function agruparPorConexao(conexoes: readonly ConexaoDerivada[]): QuantidadePorConexao[] {
  const porConexaoMapa = new Map<string, QuantidadePorConexao>();
  for (const c of conexoes) {
    const k = `${c.disciplina}|${c.tipo}|${c.bitolaMm}|${c.paraMm ?? ''}`;
    const atual = porConexaoMapa.get(k) ?? { disciplina: c.disciplina, tipo: c.tipo, bitolaMm: c.bitolaMm, paraMm: c.paraMm ?? null, quantidade: 0, derivadas: 0, manuais: 0 };
    atual.quantidade += 1;
    if (c.origem === 'MANUAL') atual.manuais += 1;
    else atual.derivadas += 1;
    porConexaoMapa.set(k, atual);
  }
  return [...porConexaoMapa.values()].sort(
    (x, y) => x.disciplina.localeCompare(y.disciplina) || x.tipo.localeCompare(y.tipo) || x.bitolaMm - y.bitolaMm,
  );
}

export function computeQuantities(
  model: BlueprintModel,
  policy: QuantityPolicy = POLITICA_PADRAO,
  kernelVersion = '',
): Quantitativos {
  // ── Sobreposição entre componentes ────────────────────────────────────────
  //
  // Antes das paredes porque elas já saem com o desconto aplicado. O volume é
  // RECALCULADO aqui, não lido do modelo: o que o modelo guarda é a decisão de
  // quem cede (`cedeSobreposicao`), e um volume gravado ficaria obsoleto no
  // instante em que alguém movesse o pilar. Ver `sobreposicao.ts`.
  const disputas = sobreposicoesDoModelo(model);
  const cedeMm3 = new Map<string, number>();
  const sobreposicoes: SobreposicaoQuantificada[] = disputas.map((d) => {
    const parede = model.walls.find((w) => w.id === d.aId) ?? null;
    const peca = (model.structures ?? []).find((s) => s.id === d.bId) ?? null;
    const outroA = parede ?? (model.structures ?? []).find((s) => s.id === d.aId) ?? null;

    const aCede = (parede ?? outroA)?.cedeSobreposicao === true;
    const bCede = peca?.cedeSobreposicao === true;

    // DESEMPATE quando os dois cedem: cede a PAREDE. É a convenção do orçamento
    // — compra-se bloco pela área líquida e o pilar é concreto —, e sem uma
    // regra escrita o desconto dependeria da ordem da lista, que muda sozinha.
    const quemCedeId = aCede && bCede ? d.aId : aCede ? d.aId : bCede ? d.bId : null;
    if (quemCedeId) {
      cedeMm3.set(quemCedeId, (cedeMm3.get(quemCedeId) ?? 0) + d.volumeMm3);
    }

    return {
      aId: d.aId,
      bId: d.bId,
      volumeM3: d.volumeMm3 / MM3_PARA_M3,
      quemCede: !quemCedeId ? 'NINGUEM' : quemCedeId === d.aId && parede ? 'PAREDE' : 'CONCRETO',
    };
  });

  // ── Paredes ───────────────────────────────────────────────────────────────
  // quant-1.32.0: o CORPO de cada parede, recortado nas junções do seu pavimento (`corpoDaParede`).
  const corpos = new Map<string, CorpoDaParede>();
  for (const l of model.levels) for (const [id, c] of corposDoNivel(model, l.id)) corpos.set(id, c);
  const paredesTodas: QuantidadeParede[] = model.walls.map((w) => {
    const corpo = corpos.get(w.id);
    const eixoMm = wallLength(w);
    // Comprimento REAL: (corpo + parte do miolo) ÷ espessura. Sem corpo (espessura zero), o eixo.
    const mioloComoComprimentoMm = corpo && w.thicknessMm > 0 ? corpo.mioloMm2 / w.thicknessMm : 0;
    const compMm = corpo && w.thicknessMm > 0 ? corpo.comprimentoMm + mioloComoComprimentoMm : eixoMm;
    // As FACES não levam o miolo: ele é massa por dentro do encontro, sem face para rebocar.
    const faceEsqMm = corpo ? corpo.faceEsquerdaMm : eixoMm;
    const faceDirMm = corpo ? corpo.faceDireitaMm : eixoMm;
    const aberturas = model.openings.filter((o) => o.wallId === w.id);
    const areaAberturasMm2 = aberturas.reduce((s, o) => s + o.widthMm * o.heightMm, 0);
    const bruta = compMm * w.heightMm;

    // O desconto chega em VOLUME e vira área de face dividindo pela espessura.
    // Derivar em vez de medir de novo é o que mantém as duas grandezas
    // coerentes: a face líquida × espessura tem de dar exatamente o volume, e
    // duas contas independentes divergiriam no arredondamento.
    const cedidoMm3 = Math.min(
      cedeMm3.get(w.id) ?? 0,
      (bruta - areaAberturasMm2) * w.thicknessMm,
    );
    const cedidoFaceMm2 = w.thicknessMm > 0 ? cedidoMm3 / w.thicknessMm : 0;
    const liquidaMm2 = Math.max(0, bruta - areaAberturasMm2 - cedidoFaceMm2);

    // ── A COMPOSIÇÃO ──────────────────────────────────────────────────────
    //
    // Parte da MESMA `liquidaMm2` da parede, e não de uma medição própria. É o
    // que garante que a soma das camadas dá exatamente o volume da parede: as
    // espessuras somam `thicknessMm` por invariante do modelo, então
    // `Σ (liquida × espessuraCamada) === liquida × thicknessMm`. Medir de novo,
    // camada a camada, seria a segunda cópia da regra de desconto de vão — e a
    // primeira a divergir no dia em que alguém corrigir uma delas.
    //
    // O volume CEDIDO ao concreto já saiu de `liquidaMm2` acima, então ele se
    // distribui pelas camadas na proporção das espessuras, sem conta separada.
    // É uma aproximação assumida: o pilar embutido come mais do miolo do que do
    // reboco. Repartir "de verdade" exigiria recortar a sobreposição faixa a
    // faixa, o que só mudaria a divisão INTERNA de um volume que já está certo
    // no total — e o total é o que vai para o orçamento.
    // quant-1.32.0: cada camada pela RETA NO MEIO DELA, recortada pela mitra (`faceDaCamadaMm`) — a camada do lado
    // de dentro de um canto é mais curta que a de fora. O miolo entra como comprimento equivalente em todas, e a
    // soma Σ(área da camada × espessura) continua dando exatamente o volume da parede.
    const liquidaDaCamadaMm2 = (i: number) =>
      Math.max(0, ((corpo ? faceDaCamadaMm(corpo, w, i) : eixoMm) + mioloComoComprimentoMm) * w.heightMm - areaAberturasMm2 - cedidoFaceMm2);
    const camadas: QuantidadeCamada[] = (w.camadas ?? []).map((c, i) => ({
      indice: i,
      itemCode: c.itemCode,
      descricao: c.descricao,
      funcao: c.funcao,
      espessuraM: c.espessuraMm / 1000,
      areaFaceM2: liquidaDaCamadaMm2(i) / MM2_PARA_M2,
      volumeM3: (liquidaDaCamadaMm2(i) * c.espessuraMm) / MM3_PARA_M3,
      formula:
        cedidoMm3 > 0
          ? '(comprimento × altura − aberturas − estrutura) × espessura da camada'
          : '(comprimento × altura − aberturas) × espessura da camada',
    }));

    return {
      wallId: w.id,
      fase: faseDe(w),
      uid: w.uid,
      comprimentoM: (compMm / 1000),
      comprimentoEixoM: eixoMm / 1000,
      faceEsquerdaM: faceEsqMm / 1000,
      faceDireitaM: faceDirMm / 1000,
      areaFaceEsquerdaLiquidaM2: Math.max(0, faceEsqMm * w.heightMm - areaAberturasMm2 - cedidoFaceMm2) / MM2_PARA_M2,
      areaFaceDireitaLiquidaM2: Math.max(0, faceDirMm * w.heightMm - areaAberturasMm2 - cedidoFaceMm2) / MM2_PARA_M2,
      alturaM: (w.heightMm / 1000),
      espessuraM: (w.thicknessMm / 1000),
      areaFaceBrutaM2: (bruta / MM2_PARA_M2),
      areaAberturasM2: (areaAberturasMm2 / MM2_PARA_M2),
      areaFaceLiquidaM2: (liquidaMm2 / MM2_PARA_M2),
      // CORTINA (P2.20): pele de vidro não tem alvenaria.
      volumeM3: w.cortina ? 0 : ((liquidaMm2 * w.thicknessMm) / MM3_PARA_M3),
      volumeCedidoM3: cedidoMm3 / MM3_PARA_M3,
      camadas: w.cortina ? [] : camadas,
      ...(w.cortina
        ? (() => {
            const paineis = Math.max(1, Math.ceil(compMm / w.cortina.moduloMm));
            const montantesM = ((paineis + 1) * w.heightMm + 2 * compMm) / 1000;
            return { cortina: { painel: w.cortina.painel, areaM2: liquidaMm2 / MM2_PARA_M2, paineis, montantesM: Math.round(montantesM * 100) / 100 } };
          })()
        : {}),
      ...(w.brise
        ? (() => {
            const b = w.brise;
            const laminas = b.orientacao === 'HORIZONTAL' ? Math.max(1, Math.floor(w.heightMm / b.passoMm)) : Math.max(1, Math.floor(compMm / b.passoMm));
            const compLaminaMm = b.orientacao === 'HORIZONTAL' ? compMm : w.heightMm;
            return { brise: { orientacao: b.orientacao, areaM2: bruta / MM2_PARA_M2, laminas, comprimentoLaminasM: Math.round(((laminas * compLaminaMm) / 1000) * 100) / 100 } };
          })()
        : {}),
      ...(w.modelo ? { modelo: w.modelo } : {}),
    };
  });
  // FASES DE REFORMA (E10.2): daqui para baixo, `paredes` são as que se CONSTROEM.
  // Existente não se compra; a demolir vai para `totais.demolicao`. A lista de
  // saída (`paredesTodas`) continua inteira, com a fase em cada linha.
  const paredes = paredesTodas.filter((q) => q.fase === 'NOVO');

  // ── Agrupamento por material ──────────────────────────────────────────────
  //
  // Chave = `itemCode` + `funcao`. Só o código não basta: camada sem vínculo tem
  // código `''`, e todas elas cairiam numa linha só — bloco, reboco e isolamento
  // ainda não escolhidos somados num "sem material" que não significa nada. Com
  // a função na chave, o que ainda não foi vinculado pelo menos chega separado
  // por natureza, e quem for vincular sabe o que está olhando.
  //
  // A `descricao` fica de fora da chave, e a primeira encontrada é a que
  // aparece: ela é cache de rótulo, e duas grafias do mesmo código são o mesmo
  // material — agrupar por texto partiria a linha por um espaço a mais.
  const materiais = new Map<string, QuantidadePorMaterial>();
  for (const p of paredes) {
    for (const c of p.camadas) {
      const chave = `${c.itemCode}\n${c.funcao}`;
      const atual = materiais.get(chave);
      if (atual) {
        atual.volumeM3 += c.volumeM3;
        atual.areaFaceM2 += c.areaFaceM2;
      } else {
        materiais.set(chave, {
          itemCode: c.itemCode,
          descricao: c.descricao,
          funcao: c.funcao,
          volumeM3: c.volumeM3,
          areaFaceM2: c.areaFaceM2,
        });
      }
    }
  }
  // Ordenado, e não na ordem de inserção: esta lista vai para tela e para
  // orçamento, e uma ordem que dependesse de qual parede foi desenhada primeiro
  // faria a mesma planta sair em ordens diferentes a cada sessão.
  const porMaterial = [...materiais.values()].sort(
    (a, b) => a.itemCode.localeCompare(b.itemCode) || a.funcao.localeCompare(b.funcao),
  );


  // ── Aberturas ─────────────────────────────────────────────────────────────
  const aberturasTodas: QuantidadeAbertura[] = model.openings.map((o) => ({
    openingId: o.id,
    fase: faseDe(o),
    uid: o.uid,
    tipo: o.kind,
    larguraM: (o.widthMm / 1000),
    alturaM: (o.heightMm / 1000),
    areaM2: ((o.widthMm * o.heightMm) / MM2_PARA_M2),
    nome: nomeDaEsquadria(o),
    assinatura: assinaturaDaEsquadria(o),
    declarada: !!o.esquadria?.nome,
    itemCode: o.esquadria?.itemCode ?? '',
    descricao: o.esquadria?.descricao ?? '',
    configuracao: descricaoDaConfiguracao(o.configuracao),
    ...(o.esquadria?.materiais ? { materiais: { ...o.esquadria.materiais } } : {}),
  }));
  const aberturas = aberturasTodas.filter((q) => q.fase === 'NOVO');

  // O QUADRO: agrupado pela assinatura, ordenado por nome — a ordem da prancha,
  // e não a de desenho, pela razão de `porMaterial`.
  const grupos = new Map<string, QuantidadePorEsquadria>();
  for (const q of aberturas) {
    if (q.tipo === 'passage') continue;
    const g = grupos.get(q.assinatura);
    if (g) {
      g.quantidade += 1;
      g.areaM2 += q.areaM2;
      g.openingIds.push(q.openingId);
    } else {
      grupos.set(q.assinatura, {
        assinatura: q.assinatura,
        declarada: q.declarada,
        nome: q.nome,
        tipo: q.tipo,
        larguraM: q.larguraM,
        alturaM: q.alturaM,
        itemCode: q.itemCode,
        descricao: q.descricao,
        configuracao: q.configuracao,
        ...(q.materiais ? { materiais: { ...q.materiais } } : {}),
        quantidade: 1,
        areaM2: q.areaM2,
        openingIds: [q.openingId],
      });
    }
  }
  const porEsquadria = [...grupos.values()].sort(
    (a, b) => a.nome.localeCompare(b.nome) || a.assinatura.localeCompare(b.assinatura),
  );

  // ── Estrutura ─────────────────────────────────────────────────────────────
  //
  // Independente do arranjo planar de propósito: nenhuma peça daqui altera
  // `model.spaces`, e nenhum ambiente perde área por causa de um pilar. Ver o
  // comentário de `BlueprintModel.structures`.
  // ── Telhado ───────────────────────────────────────────────────────────────
  //
  // Independente do arranjo planar, como a estrutura: uma água sobre a sala não
  // mexe em área de piso nem em rodapé. E independente da SOBREPOSIÇÃO também —
  // telhado não disputa volume com alvenaria, ele fica acima dela.
  const telhados: QuantidadeAgua[] = (model.roofs ?? []).map((r) => {
    const m = medirAgua(r);
    return {
      aguaId: r.id,
      uid: r.uid,
      areaProjetadaM2: m.areaProjetadaM2,
      areaRealM2: m.areaRealM2,
      inclinacaoPct: r.inclinacaoPct,
      inclinacaoGraus: m.inclinacaoGraus,
      comprimentoBeiralM: m.comprimentoBeiralM,
      alturaMaximaM: m.alturaMaximaMm / 1000,
      formula: m.formula,
    };
  });

  // ── Escadas e rampas ──────────────────────────────────────────────────────
  //
  // Como o telhado: fora do arranjo planar e fora da disputa de volume. O que a
  // escada faz ao quantitativo é DESCONTAR a laje que atravessa — e esse
  // desconto é derivado a cada leitura (`furosDaEscada`), nunca gravado.
  const furos = furosDaEscada(model);
  const furoMm2PorLaje = new Map<string, number>();
  const furoMm2PorEscada = new Map<string, number>();
  for (const f of furos) {
    furoMm2PorLaje.set(f.structuralId, (furoMm2PorLaje.get(f.structuralId) ?? 0) + f.areaMm2);
    furoMm2PorEscada.set(f.escadaId, (furoMm2PorEscada.get(f.escadaId) ?? 0) + f.areaMm2);
  }
  // NÚCLEO VERTICAL (E2.4): shaft e elevador furam a laje como a escada.
  for (const f of furosDoNucleo(model)) {
    furoMm2PorLaje.set(f.structuralId, (furoMm2PorLaje.get(f.structuralId) ?? 0) + f.areaMm2);
  }
  // AMBIENTE VAZIO (quant-1.35.0): o buraco não tem a laje do piso dele.
  for (const f of furosDosAmbientesSemPiso(model)) {
    furoMm2PorLaje.set(f.structuralId, (furoMm2PorLaje.get(f.structuralId) ?? 0) + f.areaMm2);
  }
  const escadas: QuantidadeEscada[] = (model.stairs ?? []).map((e) => {
    const m = medirEscada(model, e);
    return {
      escadaId: e.id,
      uid: e.uid,
      tipo: e.tipo,
      rotulo: e.rotulo ?? '',
      areaPlantaM2: m.areaPlantaMm2 / MM2_PARA_M2,
      larguraM: e.larguraMm / 1000,
      comprimentoM: m.comprimentoMm / 1000,
      comprimentoInclinadoM: m.comprimentoInclinadoMm / 1000,
      desnivelM: m.desnivelMm / 1000,
      degraus: m.degraus,
      espelhoM: m.espelhoMm / 1000,
      pisoM: m.pisoMm / 1000,
      inclinacaoPct: m.inclinacaoPct,
      areaFuroLajeM2: (furoMm2PorEscada.get(e.id) ?? 0) / MM2_PARA_M2,
      formula:
        e.tipo === 'RAMPA'
          ? `inclinação = desnível ${m.desnivelMm} / comprimento ${m.comprimentoMm}`
          : `degraus = round(${m.desnivelMm} / ${e.alvoEspelhoMm}) = ${m.degraus}; espelho = ${m.desnivelMm} / ${m.degraus}`,
    };
  });

  const estruturasTodas: QuantidadeEstrutural[] = (model.structures ?? []).map((s) => {
    const m = medirEstrutura(s);
    // Nunca cede mais do que tem: uma peça inteiramente dentro de outra sairia
    // com volume negativo, e um número negativo num orçamento não é conservador,
    // é lixo — ele SOMA errado no total em vez de aparecer como problema.
    const cedidoMm3 = Math.min(cedeMm3.get(s.id) ?? 0, m.volumeMm3);
    return {
      structuralId: s.id,
      fase: faseDe(s),
      uid: s.uid,
      kind: s.kind,
      rotulo: s.rotulo ?? '',
      comprimentoM: m.comprimentoMm / 1000,
      // A LAJE perde o furo da escada — em área e em volume. Derivado a cada
      // leitura: mover a escada corrige o desconto sozinho.
      areaPlantaM2: (m.areaPlantaMm2 - (furoMm2PorLaje.get(s.id) ?? 0)) / MM2_PARA_M2,
      volumeConcretoM3:
        (m.volumeMm3 - cedidoMm3 - (furoMm2PorLaje.get(s.id) ?? 0) * s.alturaMm) / MM3_PARA_M3,
      // A FÔRMA não muda. Ela é a superfície que se cofra, e o pilar embutido
      // continua precisando de fôrma nas faces que ficam contra a alvenaria —
      // é o que segura o concreto até a cura. Descontar aqui tiraria material
      // que a obra usa de verdade.
      areaFormaM2: m.areaFormaMm2 / MM2_PARA_M2,
      volumeCedidoM3: cedidoMm3 / MM3_PARA_M3,
      formula: cedidoMm3 > 0 ? `${m.formula} − volume cedido à alvenaria` : m.formula,
      ...(s.itemCode ? { itemCode: s.itemCode, descricao: s.descricao ?? '' } : {}),
    };
  });
  const estruturas = estruturasTodas.filter((q) => q.fase === 'NOVO');
  /** Resumo de uma fase: o que se demole (ou o que fica), nas grandezas que o orçamento compra. */
  const resumoDaFase = (fase: FaseDeReforma) => {
    const ps = paredesTodas.filter((q) => q.fase === fase);
    const as = aberturasTodas.filter((q) => q.fase === fase);
    const es = estruturasTodas.filter((q) => q.fase === fase);
    return {
      paredes: ps.length,
      areaParedeM2: ps.reduce((soma, q) => soma + q.areaFaceLiquidaM2, 0),
      volumeAlvenariaM3: ps.reduce((soma, q) => soma + q.volumeM3, 0),
      comprimentoParedeM: ps.reduce((soma, q) => soma + q.comprimentoM, 0),
      aberturas: as.length,
      areaAberturasM2: as.reduce((soma, q) => soma + q.areaM2, 0),
      estruturas: es.length,
      volumeConcretoM3: es.reduce((soma, q) => soma + q.volumeConcretoM3, 0),
    };
  };

  /** Soma um campo das estruturas de um conjunto de tipos. */
  const somaEstrutural = (
    tipos: StructuralKind[],
    campo: 'volumeConcretoM3' | 'areaFormaM2' | 'comprimentoM' | 'areaPlantaM2',
  ) => estruturas.filter((e) => tipos.includes(e.kind)).reduce((s, e) => s + e[campo], 0);

  /** Estaca, bloco e viga de fundação — o que está abaixo do piso. */
  const FUNDACAO: StructuralKind[] = ['ESTACA', 'BLOCO_COROAMENTO', 'VIGA_FUNDACAO'];

  // ── Ambientes ─────────────────────────────────────────────────────────────
  const paredesParaArea = paredesDaArea(model);
  const paredesDaAreaPorNivel = new Map<string, ParedeDaArea[]>();
  for (const w of paredesParaArea) {
    const lista = paredesDaAreaPorNivel.get(w.levelId);
    if (lista) lista.push(w);
    else paredesDaAreaPorNivel.set(w.levelId, [w]);
  }
  const ambientesComTrecho = new Set((model.revestimentos ?? []).map((r) => r.spaceUid).filter((u): u is string => !!u));
  const etiquetasVazias = new Set((model.labels ?? []).filter((l) => l.semPiso).map((l) => l.uid));
  const ambientes: QuantidadeAmbiente[] = model.spaces.map((s) => {
    // Guarda-corpo como parede (quant-1.30.0): o piso da varanda vai até a face de dentro dele.
    // quant-1.34.0: com vazio, o piso É o vazio (anel e furos já pela face) — sem recuo calculado.
    const { areaMm2: pisoMm2, formula } = s.vazio
      ? { areaMm2: polygonArea(s.vazio.ring), formula: 'A_vazio entre os corpos (face a face) − furos' }
      : areaRecuada(s.ring, paredesParaArea);

    // Buracos (ilhas) saem da área de piso: não se assenta piso ali.
    const buracosMm2 = s.vazio
      ? s.vazio.holes.reduce((soma, h) => soma + polygonArea(h), 0)
      : s.holes.reduce((soma, h) => {
          const { areaMm2 } = areaRecuada(h, paredesParaArea);
          return soma + areaMm2;
        }, 0);

    // A ESTRUTURA sai pelo MESMO caminho dos buracos, e é aí que ela cabe: um
    // pilar no meio da sala é uma ilha onde não se assenta piso. Descontar aqui,
    // no quantitativo, é o que permite manter `arrangement.ts` intocado — se o
    // pilar entrasse no arranjo planar, o ambiente se PARTIRIA em quatro, e
    // área, rodapé e revestimento mudariam junto por causa de uma peça de
    // esqueleto. O ambiente continua inteiro; só o número de piso sabe do pilar.
    const estruturaMm2 = (model.structures ?? [])
      .filter((e) => e.levelId === s.levelId && ocupaPiso(e))
      .reduce((soma, e) => soma + areaOcupadaNoAmbiente(e, s.ring), 0);

    const pisoLiquidoMm2 = Math.max(0, pisoMm2 - buracosMm2 - estruturaMm2);

    // Rodapé: perímetro menos o que INTERROMPE o rodapé.
    //
    // O QUE INTERROMPE É O VÃO QUE CHEGA AO PISO — `sillMm === 0`, e só isso. O
    // tipo não entra na conta, e essa é a correção de 15/08/2026: a regra
    // anterior perguntava `kind === 'door'`, então a PORTA-JANELA (janela com
    // peitoril zero, que se atravessa a pé) contava rodapé ao longo de um vão
    // onde não existe parede para pregá-lo. Vinha rodapé a mais no orçamento,
    // calado, e o desenho na tela estava certo o tempo todo.
    //
    // A regra por peitoril cobre os três tipos sem enumerá-los, e continua
    // correta para os casos que já estavam certos: porta nasce com peitoril
    // zero e segue interrompendo; janela normal (peitoril 900) não interrompe,
    // o rodapé passa por baixo; passa-prato — vão sem esquadria com peitoril
    // alto — também não.
    // quant-1.34.0: com vazio, cada vão entra pela largura que cai nos lados do ambiente (`vaosDoVazio`).
    const vaosDoAmbiente = s.vazio
      ? vaosDoVazio({ levelId: s.levelId, vazio: s.vazio }, model.walls, model.openings)
      : aberturasDoAmbiente(s, model.walls, model.openings).map((o) => ({ abertura: o, larguraMm: o.widthMm }));
    const vaoPortasMm = vaosDoAmbiente.filter((v) => v.abertura.sillMm === 0).reduce((soma, v) => soma + v.larguraMm, 0);
    // quant-1.27.0 (F3): o lado sobre SEPARADOR de ambiente não tem parede —
    // nada onde pregar rodapé. Ver `ladoSemParede`.
    // quant-1.32.0: os lados COM parede, pela FACE INTERNA — não mais o perímetro de eixo menos os lados sem parede.
    const comParedeMm = comprimentoComParedeInternoMm(s, paredesDaAreaPorNivel.get(s.levelId) ?? [], model.walls, model.boundaries);
    const rodapeDerivadoMm = Math.max(0, comParedeMm - vaoPortasMm);

    // ACABAMENTOS (E7.2): o que a etiqueta declarou. Rodapé `null` zera o
    // comprimento — o ambiente disse que não tem; altura declarada vence a da
    // política. Piso e forro: cada camada com a área de piso líquida.
    const acab: AcabamentosDoAmbiente | undefined = acabamentosDoAmbiente(model, s);
    const rodapeMm = acab?.rodape === null ? 0 : rodapeDerivadoMm;
    const alturaRodapeMm = acab?.rodape ? acab.rodape.alturaMm : policy.alturaRodapeMm;
    const medirCamadas = (camadas: { espessuraMm: number; itemCode: string; descricao: string; funcao: FuncaoCamada }[]): CamadaDeAcabamentoMedida[] =>
      camadas.map((c, indice) => ({
        indice,
        itemCode: c.itemCode,
        descricao: c.descricao,
        funcao: c.funcao,
        espessuraM: c.espessuraMm / 1000,
        areaM2: pisoLiquidoMm2 / MM2_PARA_M2,
        volumeM3: (pisoLiquidoMm2 * c.espessuraMm) / 1e9,
      }));

    // P2.8: pé-direito útil = pavimento − rebaixo do forro declarado (E7.2).
    const nivelDoAmbiente = model.levels.find((l) => l.id === s.levelId);
    const peDireitoUtilMm = Math.max(0, (nivelDoAmbiente?.defaultHeightMm ?? 0) - (acab?.forro?.rebaixoMm ?? 0));

    // REVESTIMENTO DE PAREDE (quant-1.31.0): o derivado só vale sem trecho do ambiente.
    let revestimento: QuantidadeAmbiente['revestimento'];
    if (acab?.parede && !ambientesComTrecho.has(s.labelUid ?? '')) {
      const baseMm = acab.parede.baseMm;
      const topoMm = Math.max(baseMm, acab.parede.topoMm ?? peDireitoUtilMm);
      const vaosMm2 = vaosDoAmbiente.reduce((soma, v) => soma + v.larguraMm * alturaDoVaoNaFaixa(v.abertura, baseMm, topoMm), 0);
      const areaMm2 = Math.max(0, comParedeMm * (topoMm - baseMm) - vaosMm2);
      revestimento = {
        baseM: baseMm / 1000,
        topoM: topoMm / 1000,
        areaM2: areaMm2 / MM2_PARA_M2,
        modelo: acab.parede.modelo ?? null,
        camadas: camadasNaArea(acab.parede.camadas, areaMm2),
      };
    }
    return {
      ...(revestimento ? { revestimento } : {}),
      ...(acab?.piso ? { piso: { camadas: medirCamadas(acab.piso) } } : {}),
      ...(acab?.forro ? { forro: { rebaixoM: acab.forro.rebaixoMm / 1000, camadas: medirCamadas(acab.forro.camadas) } } : {}),
      ...(acab && acab.rodape !== undefined ? { rodapeDeclarado: acab.rodape ? { ...acab.rodape } : null } : {}),
      spaceId: s.id,
      uid: s.labelUid ?? null,
      nome: s.name,
      areaEixoM2: (s.areaMm2 / MM2_PARA_M2),
      ...(s.labelUid && etiquetasVazias.has(s.labelUid)
        ? { semPiso: true as const, areaVazioM2: pisoLiquidoMm2 / MM2_PARA_M2, areaPisoM2: 0, areaPisoComPerdaM2: 0 }
        : { areaPisoM2: pisoLiquidoMm2 / MM2_PARA_M2, areaPisoComPerdaM2: (pisoLiquidoMm2 * (1 + policy.perdaRevestimento)) / MM2_PARA_M2 }),
      perimetroEixoM: (s.perimeterMm / 1000),
      comprimentoRodapeM: (rodapeMm / 1000),
      areaRodapeM2: ((rodapeMm * alturaRodapeMm) / MM2_PARA_M2),
      peDireitoM: peDireitoUtilMm / 1000,
      volumeM3: Math.round((pisoLiquidoMm2 / MM2_PARA_M2) * (peDireitoUtilMm / 1000) * 100) / 100,
      areaEstruturaM2: (estruturaMm2 / MM2_PARA_M2),
      formulaAreaPiso:
        estruturaMm2 > 0 ? `${formula} − seção dos pilares no ambiente` : formula,
    };
  });

  // ── Acabamentos por material (E7.2) ───────────────────────────────────────
  const acabamentos = new Map<string, QuantidadePorAcabamento>();
  const somarAcabamento = (escopo: QuantidadePorAcabamento['escopo'], itemCode: string, descricao: string, funcao: FuncaoCamada | null, areaM2: number, volumeM3: number, comprimentoM: number) => {
    const chave = `${escopo} ${itemCode} ${funcao ?? ''}`;
    const atual = acabamentos.get(chave);
    if (atual) {
      atual.areaM2 += areaM2;
      atual.volumeM3 += volumeM3;
      atual.comprimentoM += comprimentoM;
      atual.ambientes += 1;
    } else {
      acabamentos.set(chave, { escopo, itemCode, descricao, funcao, areaM2, volumeM3, comprimentoM, ambientes: 1 });
    }
  };
  for (const a of ambientes) {
    for (const c of a.piso?.camadas ?? []) somarAcabamento('PISO', c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, 0);
    for (const c of a.forro?.camadas ?? []) somarAcabamento('FORRO', c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, 0);
    if (a.rodapeDeclarado) somarAcabamento('RODAPE', a.rodapeDeclarado.itemCode, a.rodapeDeclarado.descricao, null, a.areaRodapeM2, 0, a.comprimentoRodapeM);
    for (const c of a.revestimento?.camadas ?? []) somarAcabamento('REVESTIMENTO', c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, 0);
  }
  // TRECHOS DE REVESTIMENTO (quant-1.31.0).
  const revestimentos: QuantidadeRevestimento[] = (model.revestimentos ?? []).map((r) => medirTrechoDeRevestimento(model, r));
  for (const r of revestimentos) {
    for (const c of r.camadas) somarAcabamento('REVESTIMENTO', c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, r.comprimentoM);
  }
  const ORDEM_ESCOPO = { PISO: 0, FORRO: 1, RODAPE: 2, REVESTIMENTO: 3 } as const;
  const porAcabamento = [...acabamentos.values()].sort(
    (a, b) => ORDEM_ESCOPO[a.escopo] - ORDEM_ESCOPO[b.escopo] || a.itemCode.localeCompare(b.itemCode) || (a.funcao ?? '').localeCompare(b.funcao ?? ''),
  );

  // ── Guarda-corpos e corrimãos (E7.3) ──────────────────────────────────────
  const guardaCorpos: QuantidadeGuardaCorpo[] = (model.guardaCorpos ?? []).map((g) => {
    const comprimentoM = comprimentoDoGuardaCorpo(g) / 1000;
    return {
      guardaCorpoId: g.id,
      uid: g.uid,
      tipo: g.tipo,
      material: g.material,
      itemCode: g.itemCode,
      descricao: g.descricao,
      rotulo: g.rotulo ?? null,
      comprimentoM,
      alturaM: g.alturaMm / 1000,
      areaM2: (comprimentoM * g.alturaMm) / 1000,
      trechos: g.pontos.length - 1,
      sugerido: !!g.sugerido,
    };
  });
  // ── Muros (quant-1.29.0) ───────────────────────────────────────────────────
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const muros: QuantidadeMuro[] = (model.muros ?? []).map((m) => {
    const a = areasDoMuro(model, m);
    return {
      muroId: m.id,
      uid: m.uid,
      tipo: m.tipo,
      rotulo: m.rotulo ?? null,
      comprimentoM: r2(comprimentoDoMuro(m) / 1000),
      comprimentoCheioM: a.comprimentoCheioM,
      alturaM: m.alturaMm / 1000,
      areaAlvenariaM2: a.alvenariaM2,
      areaGradeM2: a.gradeM2,
      portoesDePedestre: m.portoes.filter((g) => g.tipo === 'PEDESTRE').length,
      portoesDeGaragem: m.portoes.filter((g) => g.tipo === 'GARAGEM').length,
      larguraDosPortoesM: r2(m.portoes.reduce((s, g) => s + g.larguraMm, 0) / 1000),
      portoes: m.portoes.map((g) => ({ tipo: g.tipo, larguraM: g.larguraMm / 1000 })),
    };
  });
  // TRECHOS DE RODAPÉ (P2.21): um por trecho; agrupados por item × altura.
  const rodapes: QuantidadeRodape[] = (model.rodapes ?? []).map((r) => {
    let compMm = 0;
    for (let i = 1; i < r.pontos.length; i++) compMm += Math.hypot(r.pontos[i].x - r.pontos[i - 1].x, r.pontos[i].y - r.pontos[i - 1].y);
    return { rodapeId: r.id, uid: r.uid, comprimentoM: compMm / 1000, alturaMm: r.alturaMm, areaM2: (compMm * r.alturaMm) / MM2_PARA_M2, itemCode: r.itemCode, descricao: r.descricao, sugerido: !!r.sugerido };
  });
  const gruposDeRodape = new Map<string, QuantidadePorRodape>();
  for (const r of rodapes) {
    const chave = `${r.itemCode}|${r.alturaMm}`;
    const atual = gruposDeRodape.get(chave);
    if (atual) {
      atual.comprimentoM += r.comprimentoM;
      atual.areaM2 += r.areaM2;
      atual.trechos += 1;
    } else gruposDeRodape.set(chave, { itemCode: r.itemCode, descricao: r.descricao, alturaMm: r.alturaMm, comprimentoM: r.comprimentoM, areaM2: r.areaM2, trechos: 1 });
  }
  const porRodape = [...gruposDeRodape.values()].sort((a, b) => a.itemCode.localeCompare(b.itemCode) || a.alturaMm - b.alturaMm);
  const gruposDeGuardaCorpo = new Map<string, QuantidadePorGuardaCorpo>();
  for (const g of guardaCorpos) {
    const chave = `${g.tipo} ${g.material} ${g.itemCode}`;
    const atual = gruposDeGuardaCorpo.get(chave);
    if (atual) {
      atual.comprimentoM += g.comprimentoM;
      atual.areaM2 += g.areaM2;
      atual.pecas += 1;
    } else {
      gruposDeGuardaCorpo.set(chave, { tipo: g.tipo, material: g.material, itemCode: g.itemCode, descricao: g.descricao, comprimentoM: g.comprimentoM, areaM2: g.areaM2, pecas: 1 });
    }
  }
  const porGuardaCorpo = [...gruposDeGuardaCorpo.values()].sort((a, b) => a.tipo.localeCompare(b.tipo) || a.material.localeCompare(b.material) || a.itemCode.localeCompare(b.itemCode));

  // ── Instalações ───────────────────────────────────────────────────────────
  //
  // ⚠️ O comprimento é o REAL, em três dimensões. Medir só a planta daria ZERO
  // para toda PRUMADA — o trecho que sobe pela parede, o mais comum de uma
  // instalação — e daria a menos em todo esgoto com caimento. E o erro seria
  // silencioso: o número sairia plausível e a obra compraria cano a menos.
  // E2.3: a FIAÇÃO DERIVADA de toda a rede elétrica, uma vez — a mesma do desenho.
  const fiacao = (model.trechos ?? []).some((t) => t.disciplina === 'ELETRICA') ? composicaoDaRede(model) : null;
  const circuitoPorId = new Map((model.circuitos ?? []).map((c) => [c.id, c]));
  const trechos: QuantidadeTrecho[] = (model.trechos ?? []).map((t) => {
    const dx = t.b.x - t.a.x;
    const dy = t.b.y - t.a.y;
    const planta = Math.hypot(dx, dy);
    const desnivel = t.cotaBMm - t.cotaAMm;
    // ⚠️ O comprimento REAL é o do "L", não o da diagonal (1.9.0). Eletroduto
    // embutido sobe pela parede e corre pela laje: o tubo que sobe 2,5 m e
    // corre 4 m mede 6,5 m, e a diagonal dizia 4,7 — subestimava justamente nos
    // trechos em que a diferença é maior. A prumada (planta = 0) e o horizontal
    // (desnível = 0) dão o mesmo número nas duas contas.
    // ⚠️ E SÓ o eletroduto: o esgoto com caimento corre inclinado de verdade e
    // mede a diagonal — o teste do caimento de 2 % em 10 m garante isso.
    const emL = t.disciplina === 'ELETRICA';
    const real = emL ? planta + Math.abs(desnivel) : Math.hypot(planta, desnivel);
    // CONDUTORES (quant-1.20.0, E2.3): a FIAÇÃO DERIVADA do trecho — fase,
    // neutro, retorno e terra por circuito, pelo esquema e pelo caminho na
    // rede (`fiacao.ts`) —, cada condutor na sua seção: fase e retorno na do
    // circuito, neutro pela 6.2.6.2, PE pela Tabela 58 (ou o declarado).
    const composicao = emL ? fiacao?.get(t.id) ?? null : null;
    const lista = composicao?.lista ?? [];
    const porChave = new Map<string, { circuitoId: string | null; tipo: TipoDeCondutor; secaoMm2: number | null; quantidade: number }>();
    for (const cd of lista) {
      const c = cd.circuitoId ? circuitoPorId.get(cd.circuitoId) : undefined;
      const secoes = c ? secoesDosCondutores(c, c.secaoMm2 ?? null) : null;
      const secaoMm2 = !secoes ? null : cd.tipo === 'NEUTRO' ? secoes.neutroMm2 : cd.tipo === 'TERRA' ? secoes.peMm2 : secoes.faseMm2;
      const k = `${cd.circuitoId ?? ''}|${cd.tipo}|${secaoMm2 ?? ''}`;
      const atual = porChave.get(k) ?? { circuitoId: cd.circuitoId, tipo: cd.tipo, secaoMm2, quantidade: 0 };
      atual.quantidade += 1;
      porChave.set(k, atual);
    }
    const condutoresPorSecao = [...porChave.values()];
    const condutores = emL ? (lista.length > 0 ? lista.length : null) : null;
    return {
      trechoId: t.id,
      condutores,
      condutoresAssumidos: composicao?.origem === 'BASE',
      origemDaFiacao: composicao?.origem ?? null,
      condutorM: ((condutores ?? 0) * real) / 1000,
      condutoresPorSecao,
      material: materialDoTrecho(t),
      secaoCalha: t.secaoCalha ?? null,
      // E7.1 (05/10/2026): o duto retangular — omitido no redondo (a saída dos desenhos antigos não muda).
      ...(t.alturaDutoMm != null ? { alturaDutoMm: t.alturaDutoMm } : {}),
      // quant-1.25.0: a sucção e o isolamento — omitidos quando o trecho não declara.
      ...(t.bitolaSuccaoMm != null ? { bitolaSuccaoMm: t.bitolaSuccaoMm } : {}),
      ...(t.isolamentoMm != null ? { isolamentoMm: t.isolamentoMm } : {}),
      uid: t.uid,
      disciplina: t.disciplina,
      rotulo: t.rotulo ?? '',
      bitolaMm: t.bitolaMm,
      itemCode: t.itemCode ?? null,
      comprimentoPlantaM: planta / 1000,
      comprimentoM: real / 1000,
      desnivelM: desnivel / 1000,
      formula:
        desnivel === 0
          ? `${(planta / 1000).toFixed(3)} m em planta`
          : planta === 0
            ? `${(Math.abs(desnivel) / 1000).toFixed(3)} m de prumada`
            : emL
              ? `${(planta / 1000).toFixed(3)} m em planta + ${(Math.abs(desnivel) / 1000).toFixed(3)} m de prumada`
              : `√(${(planta / 1000).toFixed(3)}² + ${(Math.abs(desnivel) / 1000).toFixed(3)}²) m`,
    };
  });

  // Uma linha de COMPRA por disciplina × bitola × item de catálogo.
  // As mesmas contas servem ao total e ao pavimento (E0.2 do roadmap
  // hidrossanitário) — ver `agruparPorBitola`/`agruparPorTerminal`/`agruparPorConexao`.
  const porBitola = agruparPorBitola(trechos);
  const porTerminal = agruparPorTerminal(model.terminais ?? []);
  const { conexoes } = conexoesDerivadas(model);
  const porConexao = agruparPorConexao(conexoes);
  // ELÉTRICA (quant-1.19.0): fio por seção, quadros, disjuntores e DR.
  const porCondutor = agruparPorCondutor(trechos);
  const porQuadro = quadrosQuantificados(model, trechos);

  // ── Totais ────────────────────────────────────────────────────────────────
  const somaPiso = ambientes.reduce((s, a) => s + a.areaPisoM2, 0);
  // Somando os níveis: num sobrado a área construída é a dos dois pavimentos.
  const somaConstruida = model.levels.reduce(
    (soma, nivel) => soma + areaConstruidaMm2(model, nivel) / MM2_PARA_M2,
    0,
  );

  return {
    policy,
    kernelVersion,
    ambientes,
    paredes: paredesTodas,
    aberturas: aberturasTodas,
    estruturas: estruturasTodas,
    telhados,
    escadas,
    guardaCorpos,
    muros,
    rodapes,
    revestimentos,
    trechos,
    sobreposicoes,
    conexoes,
    totais: {
      // FASES DE REFORMA (E10.2): o que se DEMOLE e o que FICA, à parte do que se constrói.
      demolicao: resumoDaFase('DEMOLIR'),
      existente: resumoDaFase('EXISTENTE'),
      areaPisoM2: (somaPiso),
      areaVaziosM2: ambientes.reduce((soma, a) => soma + (a.areaVazioM2 ?? 0), 0),
      areaConstruidaM2: (somaConstruida),
      areaPisoComPerdaM2: (somaPiso * (1 + policy.perdaRevestimento)),
      // Duas faces: é o que se reveste e se pinta dos dois lados. quant-1.33.0: a soma das DUAS faces medidas, não
      // 2 × "uma face" — o miolo das junções é alvenaria (entra em "uma face" e no volume), mas não tem face.
      areaParedeDuasFacesM2: paredes.reduce((s, p) => s + p.areaFaceEsquerdaLiquidaM2 + p.areaFaceDireitaLiquidaM2, 0),
      volumeAlvenariaM3: (paredes.reduce((s, p) => s + p.volumeM3, 0)),
      areaCortinaM2: paredes.reduce((s, p) => s + (p.cortina?.areaM2 ?? 0), 0),
      comprimentoMontantesM: paredes.reduce((s, p) => s + (p.cortina?.montantesM ?? 0), 0),
      porCortina: (['VIDRO', 'ACM', 'POLICARBONATO'] as PainelDeCortina[])
        .map((painel) => {
          const ps = paredes.filter((p) => p.cortina?.painel === painel);
          return { painel, areaM2: ps.reduce((s, p) => s + p.cortina!.areaM2, 0), paineis: ps.reduce((s, p) => s + p.cortina!.paineis, 0), montantesM: ps.reduce((s, p) => s + p.cortina!.montantesM, 0), paredes: ps.length };
        })
        .filter((x) => x.paredes > 0),
      areaBriseM2: paredes.reduce((s, p) => s + (p.brise?.areaM2 ?? 0), 0),
      laminasDeBrise: paredes.reduce((s, p) => s + (p.brise?.laminas ?? 0), 0),
      porMaterial,
      porAcabamento,
      comprimentoGuardaCorpoM: guardaCorpos.filter((g) => g.tipo === 'GUARDA_CORPO').reduce((s, g) => s + g.comprimentoM, 0),
      comprimentoCorrimaoM: guardaCorpos.filter((g) => g.tipo === 'CORRIMAO').reduce((s, g) => s + g.comprimentoM, 0),
      porGuardaCorpo,
      comprimentoMuroM: r2(muros.reduce((s, m) => s + m.comprimentoM, 0)),
      areaMuroAlvenariaM2: r2(muros.reduce((s, m) => s + m.areaAlvenariaM2, 0)),
      areaMuroGradeM2: r2(muros.reduce((s, m) => s + m.areaGradeM2, 0)),
      portoesDePedestre: muros.reduce((s, m) => s + m.portoesDePedestre, 0),
      portoesDeGaragem: muros.reduce((s, m) => s + m.portoesDeGaragem, 0),
      // P2.21: os trechos mandam quando existem; senão, o derivado de sempre.
      comprimentoRodapeM: rodapes.length > 0 ? rodapes.reduce((s, r) => s + r.comprimentoM, 0) : (ambientes.reduce((s, a) => s + a.comprimentoRodapeM, 0)),
      origemDoRodape: rodapes.length > 0 ? 'TRECHOS' : 'DERIVADO',
      porRodape,
      portas: aberturas.filter((o) => o.tipo === 'door').length,
      janelas: aberturas.filter((o) => o.tipo === 'window').length,
      vaosLivres: aberturas.filter((o) => o.tipo === 'passage').length,
      // Contada à PARTE de `portas`: correr e abrir têm preço e detalhe
      // diferentes, e somá-las devolveria um número que não serve para
      // comprar nada.
      portasDeCorrer: aberturas.filter((o) => o.tipo === 'sliding').length,
      areaAberturasM2: (aberturas.reduce((s, o) => s + o.areaM2, 0)),
      porEsquadria,

      volumeConcretoPilarM3: somaEstrutural(['PILAR'], 'volumeConcretoM3'),
      volumeConcretoVigaM3: somaEstrutural(['VIGA'], 'volumeConcretoM3'),
      volumeConcretoLajeM3: somaEstrutural(['LAJE'], 'volumeConcretoM3'),
      volumeConcretoFundacaoM3: somaEstrutural(FUNDACAO, 'volumeConcretoM3'),
      areaFormaPilarM2: somaEstrutural(['PILAR'], 'areaFormaM2'),
      areaFormaVigaM2: somaEstrutural(['VIGA'], 'areaFormaM2'),
      areaFormaLajeM2: somaEstrutural(['LAJE'], 'areaFormaM2'),
      areaFormaFundacaoM2: somaEstrutural(FUNDACAO, 'areaFormaM2'),
      comprimentoEstacasM: somaEstrutural(['ESTACA'], 'comprimentoM'),
      comprimentoVigasM: somaEstrutural(['VIGA', 'VIGA_FUNDACAO'], 'comprimentoM'),
      areaLajeM2: somaEstrutural(['LAJE'], 'areaPlantaM2'),
      pilares: estruturas.filter((e) => e.kind === 'PILAR').length,
      estacas: estruturas.filter((e) => e.kind === 'ESTACA').length,
      blocosCoroamento: estruturas.filter((e) => e.kind === 'BLOCO_COROAMENTO').length,
      areaTelhadoM2: telhados.reduce((t, a) => t + a.areaRealM2, 0),
      areaTelhadoProjetadaM2: telhados.reduce((t, a) => t + a.areaProjetadaM2, 0),
      aguas: telhados.length,
      areaEscadasM2: escadas.reduce((t, e) => t + e.areaPlantaM2, 0),
      degraus: escadas.reduce((t, e) => t + e.degraus, 0),
      escadas: escadas.length,
      porBitola,
      porTerminal,
      porConexao,
      comprimentoRedeM: trechos.reduce((soma, t) => soma + t.comprimentoM, 0),
      terminais: (model.terminais ?? []).length,
      porCondutor,
      comprimentoCondutorM: porCondutor.reduce((s, c) => s + c.comprimentoM, 0),
      porQuadro,
      quadros: porQuadro.length,
      porDisjuntor: agruparPorDisjuntor(model.circuitos ?? [], model.quadros ?? []),
      drs: drsDoModelo(model).length,
      porDR: agruparPorDR(drsDoModelo(model)),
      dps: (model.quadros ?? []).filter((q) => q.dps).length,
      porDPS: agruparPorDPS((model.quadros ?? []).map((q) => q.dps).filter((d): d is DispositivoDPS => !!d)),
    },
  };
}
