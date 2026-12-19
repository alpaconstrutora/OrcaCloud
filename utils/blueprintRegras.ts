/**
 * MOTOR DE REGRAS (19/09/2026, roadmap E3.2: *"Motor de Regras / Legislação"*).
 *
 * ─── REGRA DECLARATIVA, AVALIADA PELO MOTOR DE FÓRMULAS ─────────────────────
 *
 * Uma regra é `{escopo, quando?, expressao, severidade, fonte}`: para cada
 * ALVO do escopo (o lote, a edificação, cada pavimento, unidade, ambiente ou
 * porta) o motor monta as VARIÁVEIS do alvo (área, largura mínima, pé-direito,
 * área de janelas…), avalia `quando` (a regra se aplica?) e depois
 * `expressao` (verdadeiro = conforme). Expressão é texto do motor da E1.3 —
 * a mesma gramática das fórmulas de parâmetro, com `e`/`ou`/comparações — e
 * por isso o catálogo pode crescer sem código: "area >= 2.5" é dado, não
 * `if`.
 *
 * ─── TRÊS ESTADOS + NÃO AVALIADA ────────────────────────────────────────────
 *
 * CONFORME, VIOLADA, e NÃO AVALIADA quando falta variável (a zona não disse o
 * gabarito; o lote não tem frente marcada) ou a expressão não parseia. Não
 * avaliada nunca vira conforme em silêncio — é o mesmo princípio do "N.A."
 * da zona: a ausência é nomeada. Regra cujo `quando` é falso não se aplica e
 * não aparece.
 *
 * ─── ACUSA, NÃO TRAVA ───────────────────────────────────────────────────────
 *
 * Nada aqui impede desenhar. A tela "Verificar legislação" lista, agrupa por
 * fonte, e o clique leva ao elemento. Como as restrições (E1.4b).
 *
 * ─── A SEMENTE ──────────────────────────────────────────────────────────────
 *
 * `REGRAS_SEMENTE` é um código de obras GENÉRICO — ordens de grandeza comuns
 * aos códigos municipais brasileiros e às NBR 9050/15575 —, dito como semente:
 * cada município tem os seus números, e é para isso que existem as regras da
 * organização (`blueprint_rule_sets`), que somam ou substituem.
 */
import {
  anelRecuado,
  areaUtilDoAmbiente, paredesDaArea,
  areaConstruidaMm2,
  type BlueprintModel,
  type ObjectId,
  type Opening,
  type Space,
  type Wall,
  type Boundary,
  type Escada,
  medirEscada,
  vaosEntreLancesParalelos,
} from './blueprintKernel';
import { paredeContemLado } from './blueprintLadoDaParede';
import type { Terreno } from './blueprintTerreno';
import type { ValoresDaZona } from './blueprintZonaUrbanistica';
import { etiquetaDoAmbiente } from './blueprintDistribuicao';
import { avaliar, erroDeSintaxe, formatarValor, variaveisCitadas, type Valor, type Variaveis } from './blueprintFormulas';
import { dentroDoAmbiente, unidadePorEtiqueta, medirUnidade, quadroDeUnidades } from './blueprintUnidades';
import { nucleosDoNivel } from './blueprintNucleoVertical';
import { variaveisDePermeabilidade } from './blueprintSubRegioes';

export type EscopoDaRegra = 'LOTE' | 'EDIFICACAO' | 'PAVIMENTO' | 'UNIDADE' | 'AMBIENTE' | 'PORTA' | 'ESCADA';
export const ESCOPOS_DA_REGRA: readonly EscopoDaRegra[] = ['LOTE', 'EDIFICACAO', 'PAVIMENTO', 'UNIDADE', 'AMBIENTE', 'PORTA', 'ESCADA'];
export const ROTULO_DO_ESCOPO: Record<EscopoDaRegra, string> = {
  LOTE: 'Lote',
  EDIFICACAO: 'Edificação',
  PAVIMENTO: 'Pavimento',
  UNIDADE: 'Unidade',
  AMBIENTE: 'Ambiente',
  PORTA: 'Porta',
  ESCADA: 'Escada/rampa',
};

export type SeveridadeDaRegra = 'ERRO' | 'AVISO' | 'INFO';

export interface Regra {
  id: string;
  nome: string;
  escopo: EscopoDaRegra;
  /** Quando a regra se aplica ao alvo (booleano). Ausente = sempre. */
  quando?: string | null;
  /** Verdadeiro = conforme. */
  expressao: string;
  severidade: SeveridadeDaRegra;
  /** A lei/norma: "Código de obras genérico (semente)", "NBR 9050:2020", "LC 123/2019 (Município)". */
  fonte: string;
  artigo?: string | null;
  /** O que a regra pede, em uma linha, para a tela. */
  descricao?: string | null;
}

/** As variáveis de cada escopo — a documentação que o editor de regras mostra. */
export const VARIAVEIS_DO_ESCOPO: Record<EscopoDaRegra, { nome: string; descricao: string }[]> = {
  LOTE: [
    { nome: 'area', descricao: 'área do lote (m²)' },
    { nome: 'testada', descricao: 'soma das divisas de frente (m) — ausente sem frente marcada' },
    { nome: 'perimetro', descricao: 'perímetro do lote (m)' },
    { nome: 'taxa_ocupacao', descricao: 'taxa de ocupação desenhada (%)' },
    { nome: 'coeficiente', descricao: 'coeficiente de aproveitamento desenhado' },
    { nome: 'to_max', descricao: 'taxa de ocupação máxima da zona (%) — ausente se a zona não disse' },
    { nome: 'ca_max', descricao: 'coeficiente máximo da zona' },
    { nome: 'testada_min', descricao: 'testada mínima da zona (m)' },
    { nome: 'area_min', descricao: 'área mínima do lote da zona (m²)' },
    { nome: 'permeabilidade_min', descricao: 'taxa de permeabilidade mínima da zona (%)' },
    // P2.19 (21/09/2026): as sub-regiões do terreno respondem pela permeabilidade desenhada.
    { nome: 'area_permeavel', descricao: 'soma das sub-regiões permeáveis do terreno (m²) — ausente sem sub-região' },
    { nome: 'area_impermeavel', descricao: 'soma das sub-regiões impermeáveis (m²)' },
    { nome: 'taxa_permeabilidade', descricao: 'área permeável ÷ área do lote (%)' },
  ],
  EDIFICACAO: [
    { nome: 'altura', descricao: 'altura desenhada (m): topo do pavimento mais alto' },
    { nome: 'pavimentos', descricao: 'número de pavimentos' },
    { nome: 'gabarito_m', descricao: 'gabarito em altura da zona (m)' },
    { nome: 'gabarito_pav', descricao: 'gabarito em pavimentos da zona' },
    { nome: 'area_construida', descricao: 'soma da área construída dos pavimentos (m²)' },
    // P2.10 (20/09/2026): as vagas da zona fecham em regra.
    { nome: 'unidades', descricao: 'unidades do estudo (E2.2)' },
    { nome: 'vagas', descricao: 'vagas confirmadas (não sugeridas) em todos os pavimentos' },
    { nome: 'vagas_pcd', descricao: 'vagas PCD confirmadas' },
    { nome: 'vagas_idoso', descricao: 'vagas de idoso confirmadas' },
    { nome: 'vagas_por_unidade', descricao: 'vagas exigidas por unidade pela zona — ausente se a zona não disse' },
    { nome: 'vagas_exigidas', descricao: 'teto(unidades × vagas por unidade) — ausente sem unidade ou sem zona' },
  ],
  PAVIMENTO: [
    { nome: 'nome', descricao: 'nome do pavimento' },
    { nome: 'pe_direito', descricao: 'pé-direito padrão (m)' },
    { nome: 'cota', descricao: 'cota do piso (m)' },
    { nome: 'area_construida', descricao: 'área construída do pavimento (m²)' },
    { nome: 'ambientes', descricao: 'número de ambientes' },
    { nome: 'area_envelope', descricao: 'área do envelope edificável neste pavimento (m²) — E3.3' },
    { nome: 'area_fora_envelope', descricao: 'área do contorno desenhado fora do envelope (m²)' },
    { nome: 'cabe_no_envelope', descricao: 'o contorno desenhado está dentro do envelope (sim/não)' },
    { nome: 'acima_do_gabarito', descricao: 'o pavimento passa do gabarito da zona (sim/não)' },
    // P2.9 (20/09/2026): o que faltava para regra de pavimento de verdade.
    { nome: 'unidades', descricao: 'unidades com ambiente neste pavimento (E2.2)' },
    { nome: 'area_privativa', descricao: 'soma da área privativa das unidades no pavimento (m²)' },
    { nome: 'area_comum', descricao: 'área construída − privativa (m²): circulação, prumadas, comum' },
    { nome: 'eficiencia', descricao: 'privativa ÷ construída do pavimento (%) — ausente sem unidade' },
    { nome: 'escadas', descricao: 'escadas e rampas com partida neste pavimento' },
    { nome: 'elevadores', descricao: 'elevadores que atravessam o pavimento' },
    { nome: 'vagas', descricao: 'vagas confirmadas (não sugeridas) no pavimento' },
    { nome: 'banheiros', descricao: 'ambientes do tipo BANHEIRO no pavimento' },
  ],
  UNIDADE: [
    { nome: 'numero', descricao: 'número da unidade' },
    { nome: 'tipologia', descricao: 'tipologia (texto)' },
    { nome: 'pcd', descricao: 'unidade adaptada (sim/não)' },
    { nome: 'area_privativa', descricao: 'área privativa NBR 12721 (m²)' },
    { nome: 'ambientes', descricao: 'número de ambientes' },
    // P2.9 (20/09/2026): o que faltava para regra de unidade de verdade.
    { nome: 'area_util', descricao: 'soma da área útil de piso dos ambientes (m²) — o contorno recuado, sem paredes' },
    { nome: 'dormitorios', descricao: "ambientes SALA_DORMITORIO cujo nome fala em dormitório, quarto ou suíte" },
    { nome: 'banheiros', descricao: 'ambientes do tipo BANHEIRO' },
    { nome: 'cozinhas', descricao: 'ambientes do tipo COZINHA_SERVICO' },
    { nome: 'varandas', descricao: 'ambientes do tipo VARANDA' },
    { nome: 'pavimentos', descricao: 'pavimentos que a unidade ocupa (duplex = 2)' },
    { nome: 'geminada', descricao: 'divide parede com outra unidade (sim/não)' },
    { nome: 'area_por_dormitorio', descricao: 'área privativa ÷ dormitórios (m²) — ausente sem dormitório' },
  ],
  AMBIENTE: [
    { nome: 'nome', descricao: 'nome do ambiente' },
    { nome: 'tipo', descricao: "tipo NBR 5410: 'BANHEIRO', 'COZINHA_SERVICO', 'VARANDA', 'SALA_DORMITORIO', 'OUTRO' ou '' (a classificar)" },
    { nome: 'area', descricao: 'área útil de piso (m²)' },
    { nome: 'largura_min', descricao: 'menor lado da caixa do ambiente (m)' },
    { nome: 'pe_direito', descricao: 'pé-direito do pavimento (m)' },
    { nome: 'area_janelas', descricao: 'soma das áreas das janelas nas paredes do ambiente (m²)' },
    { nome: 'area_portas', descricao: 'soma das áreas das portas do ambiente (m²)' },
    { nome: 'unidade_pcd', descricao: 'o ambiente pertence a uma unidade PCD (sim/não)' },
    { nome: 'pavimento', descricao: 'nome do pavimento' },
    { nome: 'horas_sol_inverno', descricao: 'horas de sol pelas janelas no solstício de inverno (E5.1)' },
    { nome: 'horas_sol_verao', descricao: 'horas de sol pelas janelas no solstício de verão (E5.1)' },
    { nome: 'ventilacao_cruzada', descricao: 'aberturas para fora em fachadas não paralelas (sim/não)' },
    { nome: 'insolacao_minima', descricao: 'horas mínimas de sol exigidas pela zona' },
  ],
  PORTA: [
    { nome: 'largura', descricao: 'vão (m)' },
    { nome: 'altura', descricao: 'altura (m)' },
    { nome: 'tipo', descricao: "'door', 'sliding' ou 'passage'" },
    { nome: 'pavimento', descricao: 'nome do pavimento' },
  ],
  // F0 do gerador de escadas (16/12/2026): a escada se julga AQUI, não no kernel — as medidas são as de `medirEscada`.
  ESCADA: [
    { nome: 'tipo', descricao: "'ESCADA' ou 'RAMPA'" },
    { nome: 'espelho', descricao: 'altura de cada degrau (m) — desnível ÷ espelhos, exata' },
    { nome: 'piso', descricao: 'profundidade da pisada (m) — a do lance de menor pisada' },
    { nome: 'piso_max', descricao: 'a pisada do lance de maior pisada (m); sem patamar, igual a piso' },
    { nome: 'blondel', descricao: '2 × espelho + piso (m) — com a menor pisada' },
    { nome: 'blondel_max', descricao: '2 × espelho + piso_max (m); sem patamar, igual a blondel' },
    { nome: 'degraus', descricao: 'número de espelhos (0 na rampa)' },
    { nome: 'desnivel', descricao: 'altura vencida (m)' },
    { nome: 'largura', descricao: 'largura da escada (m)' },
    { nome: 'altura_lance_max', descricao: 'altura do lance mais alto entre patamares (m)' },
    { nome: 'degraus_lance_min', descricao: 'espelhos do lance mais curto' },
    { nome: 'patamares', descricao: 'número de patamares (0 na escada sem patamar)' },
    { nome: 'patamar_min', descricao: 'comprimento do menor patamar, no eixo (m) — só na escada com patamares' },
    { nome: 'lances_paralelos', descricao: 'voltas em U (dois lanços paralelos lado a lado); 0 na reta e na L' },
    { nome: 'vao_entre_lances', descricao: 'espaço entre os dois lanços paralelos do U (m) — o menor, se houver mais de uma volta; só com lances_paralelos > 0' },
    { nome: 'inclinacao', descricao: 'inclinação média da rampa (%)' },
    { nome: 'veicular', descricao: 'rampa de veículos (sim/não)' },
    { nome: 'protecao', descricao: "proteção declarada: 'NE', 'EP', 'PF', 'PRESSURIZADA' ou '' (nenhuma)" },
    { nome: 'acesso_restrito', descricao: 'escada privativa (IT 08, 5.7.5): sem proteção declarada e partindo de um ambiente de uma unidade (duplex, mezanino)' },
    { nome: 'casa', descricao: 'habitação unifamiliar: a planta não tem unidade e a escada não declara proteção — isenta da IT 08 (IT 01, A.4.1 a); vale o código de obras' },
    { nome: 'pavimento', descricao: 'nome do pavimento de partida' },
  ],
};

const FONTE_SEMENTE = 'Código de obras genérico (semente)';
const NBR_9050 = 'NBR 9050:2020';
const COLETIVA = "tipo == 'ESCADA' e nao casa e nao acesso_restrito";
const CASA = "tipo == 'ESCADA' e casa";
const RAMPA_COMUM = "tipo == 'RAMPA' e nao veicular e nao casa e nao acesso_restrito";

export const REGRAS_SEMENTE: readonly Regra[] = [
  { id: 'sem-banheiro-area', nome: 'Banheiro: área mínima', escopo: 'AMBIENTE', quando: "tipo == 'BANHEIRO'", expressao: 'area >= 2.5', severidade: 'ERRO', fonte: FONTE_SEMENTE, descricao: 'Banheiro com ao menos 2,50 m² de piso' },
  { id: 'sem-banheiro-largura', nome: 'Banheiro: largura mínima', escopo: 'AMBIENTE', quando: "tipo == 'BANHEIRO'", expressao: 'largura_min >= 1.2', severidade: 'ERRO', fonte: FONTE_SEMENTE, descricao: 'Menor lado do banheiro ≥ 1,20 m' },
  { id: 'sem-cozinha-area', nome: 'Cozinha/serviço: área mínima', escopo: 'AMBIENTE', quando: "tipo == 'COZINHA_SERVICO'", expressao: 'area >= 4', severidade: 'ERRO', fonte: FONTE_SEMENTE, descricao: 'Cozinha ou área de serviço com ao menos 4,00 m²' },
  { id: 'sem-cozinha-largura', nome: 'Cozinha/serviço: largura mínima', escopo: 'AMBIENTE', quando: "tipo == 'COZINHA_SERVICO'", expressao: 'largura_min >= 1.5', severidade: 'ERRO', fonte: FONTE_SEMENTE, descricao: 'Menor lado ≥ 1,50 m' },
  { id: 'sem-sala-area', nome: 'Sala/dormitório: área mínima', escopo: 'AMBIENTE', quando: "tipo == 'SALA_DORMITORIO'", expressao: 'area >= 8', severidade: 'ERRO', fonte: FONTE_SEMENTE, descricao: 'Compartimento habitável com ao menos 8,00 m²' },
  { id: 'sem-sala-largura', nome: 'Sala/dormitório: largura mínima', escopo: 'AMBIENTE', quando: "tipo == 'SALA_DORMITORIO'", expressao: 'largura_min >= 2.4', severidade: 'ERRO', fonte: FONTE_SEMENTE, descricao: 'Menor lado ≥ 2,40 m' },
  { id: 'sem-pe-direito-habitavel', nome: 'Pé-direito em compartimento habitável', escopo: 'AMBIENTE', quando: "tipo == 'SALA_DORMITORIO'", expressao: 'pe_direito >= 2.5', severidade: 'ERRO', fonte: FONTE_SEMENTE, descricao: 'Pé-direito ≥ 2,50 m' },
  { id: 'sem-pe-direito-servico', nome: 'Pé-direito em banheiro e serviço', escopo: 'AMBIENTE', quando: "tipo == 'BANHEIRO' ou tipo == 'COZINHA_SERVICO'", expressao: 'pe_direito >= 2.3', severidade: 'AVISO', fonte: FONTE_SEMENTE, descricao: 'Pé-direito ≥ 2,30 m' },
  { id: 'sem-iluminacao-habitavel', nome: 'Iluminação natural: 1/6 do piso', escopo: 'AMBIENTE', quando: "tipo == 'SALA_DORMITORIO'", expressao: 'area_janelas >= area / 6', severidade: 'ERRO', fonte: FONTE_SEMENTE, descricao: 'Área de janelas ≥ 1/6 da área do piso' },
  { id: 'sem-ventilacao-habitavel', nome: 'Ventilação natural: 1/12 do piso', escopo: 'AMBIENTE', quando: "tipo == 'SALA_DORMITORIO'", expressao: 'area_janelas * 0.5 >= area / 12', severidade: 'AVISO', fonte: FONTE_SEMENTE, descricao: 'Metade da área de janelas (a parte que abre) ≥ 1/12 do piso' },
  { id: 'sem-iluminacao-servico', nome: 'Iluminação natural em banheiro e cozinha: 1/8', escopo: 'AMBIENTE', quando: "tipo == 'BANHEIRO' ou tipo == 'COZINHA_SERVICO'", expressao: 'area_janelas >= area / 8', severidade: 'AVISO', fonte: FONTE_SEMENTE, descricao: 'Área de janelas ≥ 1/8 do piso (ou ventilação mecânica, a declarar)' },
  { id: 'sem-porta-largura', nome: 'Porta: vão livre mínimo', escopo: 'PORTA', quando: "tipo != 'passage'", expressao: 'largura >= 0.8', severidade: 'ERRO', fonte: NBR_9050, artigo: '6.11.2.4', descricao: 'Vão livre ≥ 0,80 m' },
  { id: 'sem-porta-altura', nome: 'Porta: altura mínima', escopo: 'PORTA', quando: "tipo != 'passage'", expressao: 'altura >= 2.1', severidade: 'AVISO', fonte: FONTE_SEMENTE, descricao: 'Altura ≥ 2,10 m' },
  { id: 'sem-giro-pcd', nome: 'Banheiro acessível: giro de 1,50 m', escopo: 'AMBIENTE', quando: "unidade_pcd e tipo == 'BANHEIRO'", expressao: 'largura_min >= 1.5', severidade: 'ERRO', fonte: NBR_9050, artigo: '7.5', descricao: 'Menor lado ≥ 1,50 m para o círculo de giro' },
  { id: 'sem-lote-to', nome: 'Taxa de ocupação', escopo: 'LOTE', expressao: 'taxa_ocupacao <= to_max', severidade: 'ERRO', fonte: 'Zona urbanística', descricao: 'Taxa de ocupação desenhada ≤ máxima da zona' },
  { id: 'sem-lote-ca', nome: 'Coeficiente de aproveitamento', escopo: 'LOTE', expressao: 'coeficiente <= ca_max', severidade: 'ERRO', fonte: 'Zona urbanística', descricao: 'Coeficiente desenhado ≤ máximo da zona' },
  { id: 'sem-lote-testada', nome: 'Testada mínima', escopo: 'LOTE', expressao: 'testada >= testada_min', severidade: 'ERRO', fonte: 'Zona urbanística', descricao: 'Testada ≥ mínima da zona' },
  { id: 'sem-lote-area', nome: 'Área mínima do lote', escopo: 'LOTE', expressao: 'area >= area_min', severidade: 'ERRO', fonte: 'Zona urbanística', descricao: 'Área ≥ mínima da zona' },
  // P2.19 (21/09/2026): a permeabilidade desenhada (sub-regiões) contra a da zona.
  { id: 'sem-lote-permeabilidade', nome: 'Taxa de permeabilidade', escopo: 'LOTE', quando: 'permeabilidade_min > 0', expressao: 'taxa_permeabilidade >= permeabilidade_min', severidade: 'ERRO', fonte: 'Zona urbanística', descricao: 'Área permeável desenhada (sub-regiões) ÷ lote ≥ taxa mínima da zona' },
  { id: 'sem-gabarito-m', nome: 'Gabarito em altura', escopo: 'EDIFICACAO', expressao: 'altura <= gabarito_m', severidade: 'ERRO', fonte: 'Zona urbanística', descricao: 'Altura desenhada ≤ gabarito da zona' },
  // P2.9 (20/09/2026): regras de UNIDADE e PAVIMENTO com as variáveis novas — referência de mercado, não norma.
  { id: 'sem-unidade-banheiro', nome: 'Unidade: ao menos um banheiro', escopo: 'UNIDADE', quando: 'ambientes >= 2', expressao: 'banheiros >= 1', severidade: 'ERRO', fonte: FONTE_SEMENTE, descricao: 'Toda unidade com mais de um ambiente tem banheiro' },
  { id: 'sem-unidade-dormitorio', nome: 'Unidade: ao menos um dormitório', escopo: 'UNIDADE', quando: 'ambientes >= 2', expressao: 'dormitorios >= 1', severidade: 'AVISO', fonte: FONTE_SEMENTE, descricao: 'Unidade residencial com dormitório nomeado (dormitório, quarto ou suíte)' },
  { id: 'sem-pavimento-eficiencia', nome: 'Pavimento tipo: eficiência ≥ 70 %', escopo: 'PAVIMENTO', quando: 'unidades >= 2', expressao: 'eficiencia >= 70', severidade: 'AVISO', fonte: FONTE_SEMENTE, descricao: 'Privativa ÷ construída do pavimento ≥ 70 % (referência de incorporação)' },
  { id: 'sem-vagas-zona', nome: 'Vagas exigidas pela zona', escopo: 'EDIFICACAO', expressao: 'vagas >= vagas_exigidas', severidade: 'ERRO', fonte: 'Zona urbanística', descricao: 'Vagas confirmadas ≥ unidades × vagas por unidade da zona' },
  { id: 'sem-vagas-pcd', nome: 'Vagas PCD: 2 % e ao menos 1', escopo: 'EDIFICACAO', quando: 'vagas >= 1', expressao: 'vagas_pcd >= 1 e vagas_pcd * 50 >= vagas', severidade: 'ERRO', fonte: 'Lei 10.098 / NBR 9050:2020', descricao: '2 % das vagas para PCD, no mínimo uma' },
  { id: 'sem-vagas-idoso', nome: 'Vagas de idoso: 5 % e ao menos 1', escopo: 'EDIFICACAO', quando: 'vagas >= 1', expressao: 'vagas_idoso >= 1 e vagas_idoso * 20 >= vagas', severidade: 'AVISO', fonte: 'Lei 10.741 (Estatuto do Idoso)', descricao: '5 % das vagas para idosos, no mínimo uma' },
  { id: 'sem-pavimento-elevador', nome: 'Elevador acima de 12 m de cota', escopo: 'PAVIMENTO', quando: 'cota > 12', expressao: 'elevadores >= 1', severidade: 'ERRO', fonte: FONTE_SEMENTE, descricao: 'Pavimento com piso acima de 12 m atendido por elevador (códigos de obras usuais)' },
  { id: 'sem-gabarito-pav', nome: 'Gabarito em pavimentos', escopo: 'EDIFICACAO', expressao: 'pavimentos <= gabarito_pav', severidade: 'ERRO', fonte: 'Zona urbanística', descricao: 'Pavimentos ≤ gabarito da zona' },
  { id: 'sem-pav-pe-direito', nome: 'Pé-direito do pavimento', escopo: 'PAVIMENTO', expressao: 'pe_direito >= 2.5', severidade: 'AVISO', fonte: FONTE_SEMENTE, descricao: 'Pé-direito padrão ≥ 2,50 m' },
  { id: 'sem-pav-envelope', nome: 'Pavimento dentro do envelope edificável', escopo: 'PAVIMENTO', expressao: 'cabe_no_envelope', severidade: 'ERRO', fonte: 'Zona urbanística', descricao: 'Contorno desenhado dentro dos recuos, afastamentos e faixas restritas (E3.3)' },
  { id: 'sem-pav-gabarito', nome: 'Pavimento dentro do gabarito', escopo: 'PAVIMENTO', expressao: 'nao acima_do_gabarito', severidade: 'ERRO', fonte: 'Zona urbanística', descricao: 'Topo do pavimento ≤ gabarito em altura e ordem ≤ gabarito em pavimentos' },
  // Insolação e ventilação (E5.1): sol de inverno pelas janelas dos ambientes de permanência prolongada; ventilação cruzada como recomendação.
  { id: 'sem-amb-insolacao', nome: 'Sala/dormitório: insolação mínima no inverno', escopo: 'AMBIENTE', quando: "tipo == 'SALA_DORMITORIO' e area_janelas > 0", expressao: 'horas_sol_inverno >= insolacao_minima', severidade: 'ERRO', fonte: 'Zona urbanística', descricao: 'Horas de sol pelas janelas em 21/06 ≥ mínimo da zona' },
  // ESCADA (F0 do gerador de escadas, 16/12/2026). A IT 08 do CBMMG saiu daqui (F5, 16/12/2026): é lei de MINAS GERAIS e
  // mora em `LEGISLACAO`, valendo só na planta de MG. A CASA (habitação unifamiliar, A-1) não é área de uso comum da
  // NBR 9050: fica a faixa de conforto do pedido como AVISO, e o código de obras do município (quando a planta é de um
  // município com código transcrito) soma o dele.
  // NBR 9050 (itens conferidos no texto da norma em 16/12/2026; valores e itens em `docs/normas/nbr9050/escadas-e-rampas.md`,
  // sem o texto, que é da ABNT): a escada e a rampa de ÁREA COMUM — 6.1.1.1 manda as áreas comuns do multifamiliar serem
  // acessíveis, e a escada delas está na rota acessível (6.8.3). A da casa e a privativa ficam fora.
  { id: 'nbr9050-escada-espelho-piso', nome: 'Escada: espelho 16–18 cm e piso 28–32 cm', escopo: 'ESCADA', quando: COLETIVA, expressao: 'espelho >= 0.16 e espelho <= 0.18 e piso >= 0.28 e piso_max <= 0.32', severidade: 'ERRO', fonte: NBR_9050, artigo: '6.8.2', descricao: 'Espelho entre 16 e 18 cm; piso entre 28 e 32 cm' },
  { id: 'nbr9050-escada-blondel', nome: 'Escada: Blondel 63 a 65 cm', escopo: 'ESCADA', quando: COLETIVA, expressao: 'blondel >= 0.63 e blondel_max <= 0.65', severidade: 'ERRO', fonte: NBR_9050, artigo: '6.8.2', descricao: '63 cm ≤ 2 × espelho + piso ≤ 65 cm' },
  { id: 'nbr9050-escada-largura', nome: 'Escada: largura mínima de 1,20 m', escopo: 'ESCADA', quando: COLETIVA, expressao: 'largura >= 1.2', severidade: 'ERRO', fonte: NBR_9050, artigo: '6.8.3', descricao: 'Largura ≥ 1,20 m na escada de rota acessível (a da área comum)' },
  { id: 'nbr9050-escada-lance', nome: 'Escada: patamar a cada 3,20 m de desnível', escopo: 'ESCADA', quando: COLETIVA, expressao: 'altura_lance_max <= 3.2', severidade: 'ERRO', fonte: NBR_9050, artigo: '6.8.7', descricao: 'Lance com no máximo 3,20 m de altura entre patamares' },
  { id: 'nbr9050-escada-patamar', nome: 'Escada: patamar de 1,20 m', escopo: 'ESCADA', quando: `${COLETIVA} e patamares > 0`, expressao: 'patamar_min >= 1.2', severidade: 'ERRO', fonte: NBR_9050, artigo: '6.8.8', descricao: 'Patamar com no mínimo 1,20 m (na mudança de direção, a largura da escada)' },
  { id: 'sem-escada-casa-espelho-piso', nome: 'Escada da casa: espelho 16–18 cm e piso 26–32 cm', escopo: 'ESCADA', quando: CASA, expressao: 'espelho >= 0.16 e espelho <= 0.18 e piso >= 0.26 e piso_max <= 0.32', severidade: 'AVISO', fonte: FONTE_SEMENTE, descricao: 'Faixas de conforto do pedido de 16/12/2026 (o código de obras do município substitui)' },
  { id: 'sem-escada-casa-blondel', nome: 'Escada da casa: Blondel 63 a 65 cm', escopo: 'ESCADA', quando: CASA, expressao: 'blondel >= 0.63 e blondel_max <= 0.65', severidade: 'AVISO', fonte: FONTE_SEMENTE, descricao: '63 cm ≤ 2 × espelho + piso ≤ 65 cm' },
  { id: 'nbr9050-rampa-inclinacao', nome: 'Rampa: inclinação até 8,33 %', escopo: 'ESCADA', quando: "tipo == 'RAMPA' e nao veicular", expressao: 'inclinacao <= 8.33', severidade: 'AVISO', fonte: NBR_9050, artigo: '6.6.2', descricao: 'Inclinação ≤ 8,33 % (rampa de veículos segue o código de obras)' },
  { id: 'nbr9050-rampa-segmento', nome: 'Rampa: desnível de cada segmento pela inclinação', escopo: 'ESCADA', quando: RAMPA_COMUM, expressao: '(inclinacao <= 5 e altura_lance_max <= 1.5) ou (inclinacao <= 6.25 e altura_lance_max <= 1) ou altura_lance_max <= 0.8', severidade: 'ERRO', fonte: NBR_9050, artigo: '6.6.2', descricao: 'Tabela 4: até 5 % → 1,50 m por segmento; até 6,25 % → 1,00 m; até 8,33 % → 0,80 m' },
  { id: 'nbr9050-rampa-largura', nome: 'Rampa: largura mínima de 1,20 m', escopo: 'ESCADA', quando: RAMPA_COMUM, expressao: 'largura >= 1.2', severidade: 'ERRO', fonte: NBR_9050, artigo: '6.6.2.5', descricao: 'Largura ≥ 1,20 m (1,50 m recomendável)' },
  { id: 'sem-amb-ventilacao-cruzada', nome: 'Sala/dormitório: ventilação cruzada', escopo: 'AMBIENTE', quando: "tipo == 'SALA_DORMITORIO'", expressao: 'ventilacao_cruzada', severidade: 'INFO', fonte: 'NBR 15575-1:2021', artigo: '11 (desempenho térmico)', descricao: 'Aberturas para fora em fachadas não paralelas' },
];

// ─── LEGISLAÇÃO COM LUGAR (F5 do gerador de escadas, 16/12/2026) ─────────────────────────────────────────────────────
//
// Decisão do usuário: a lei vale onde ela vale — a IT do Corpo de Bombeiros de MG em TODA planta de Minas, o código do
// município em toda planta do município. A semente acima é o que vale em qualquer lugar (genérico + NBR). O lugar da
// planta é a cidade/UF da zona aplicada ou da ficha do empreendimento; SEM lugar, só a semente — a tela diz que a lei
// do estado e do município não foi avaliada, nunca supõe MG.

/** Onde uma lei vale: `null` = o Brasil inteiro; `{ uf }` = um estado; `{ uf, cidade }` = um município. */
export type ValePara = { uf: string; cidade?: string | null } | null;

/** Uma lei transcrita, com o lugar onde vale. As regras dela só entram na planta desse lugar. */
export interface Legislacao {
  id: string;
  nome: string;
  valePara: ValePara;
  /** Onde está a transcrição (o teste relê). */
  transcricao: string;
  regras: readonly Regra[];
}

/** O lugar da planta: a cidade e a UF (sigla). Qualquer um pode faltar. */
export interface LugarDaPlanta {
  cidade: string | null;
  uf: string | null;
}

/** Os itens de escada estão transcritos em `docs/normas/incendio-mg/it08-escadas.txt` (o teste relê). */
const IT08_MG = 'IT 08 CBMMG';
const ESCADA_IT = "tipo == 'ESCADA' e nao casa";
const COLETIVA_IT = "tipo == 'ESCADA' e nao casa e nao acesso_restrito";
const RESTRITA = "tipo == 'ESCADA' e acesso_restrito";

/** Os itens de escada do Código de Edificações de Cambuí: `docs/normas/cambui/lc14-2020-escadas.txt` (o teste relê). */
const CAMBUI_LC14 = 'Código de Edificações de Cambuí (LC 14/2020)';

export const LEGISLACAO: readonly Legislacao[] = [
  {
    id: 'it08-cbmmg',
    nome: 'IT 08 CBMMG — saídas de emergência',
    valePara: { uf: 'MG' },
    transcricao: 'docs/normas/incendio-mg/it08-escadas.txt',
    // A faixa de Blondel da IT (63–64) vale também para a escada de acesso restrito (5.7.5.1 f); a restrita troca o
    // espelho de 16–18 pelo teto de 20 cm (5.7.5.2 a, A até G) e a largura de 1,10 m pela de 80 cm. A CASA (A-1) é
    // isenta da IT 08 pela IT 01 (A.4.1 a).
    regras: [
      { id: 'it08-escada-espelho', nome: 'Escada: espelho de 16 a 18 cm', escopo: 'ESCADA', quando: COLETIVA_IT, expressao: 'espelho >= 0.155 e espelho <= 0.185', severidade: 'ERRO', fonte: IT08_MG, artigo: '5.7.3.1 a', descricao: 'Altura do degrau entre 16,0 e 18,0 cm, com tolerância de 0,5 cm' },
      { id: 'it08-escada-blondel', nome: 'Escada: Blondel 63 a 64 cm', escopo: 'ESCADA', quando: ESCADA_IT, expressao: 'blondel >= 0.63 e blondel_max <= 0.64', severidade: 'ERRO', fonte: IT08_MG, artigo: '5.7.3.1 b', descricao: '63,0 cm ≤ 2 × espelho + piso ≤ 64,0 cm' },
      { id: 'it08-escada-lance', nome: 'Escada: lance de 3 degraus a 3,70 m', escopo: 'ESCADA', quando: ESCADA_IT, expressao: 'degraus_lance_min >= 3 e altura_lance_max <= 3.7', severidade: 'ERRO', fonte: IT08_MG, artigo: '5.7.3.2', descricao: 'Lance com ao menos três degraus e no máximo 3,70 m de altura entre patamares' },
      { id: 'it08-escada-vao-entre-lances', nome: 'Escada: 10 cm entre lanços paralelos', escopo: 'ESCADA', quando: `${COLETIVA_IT} e lances_paralelos > 0`, expressao: 'vao_entre_lances >= 0.1', severidade: 'ERRO', fonte: IT08_MG, artigo: '5.7.2.1 c', descricao: 'Lanços paralelos com espaço mínimo de 10,0 cm entre eles, para o guarda-corpo ou o corrimão' },
      { id: 'it08-escada-largura', nome: 'Escada: largura mínima de 1,10 m', escopo: 'ESCADA', quando: COLETIVA_IT, expressao: 'largura >= 1.1', severidade: 'ERRO', fonte: IT08_MG, artigo: '5.4.2.1 a', descricao: 'Largura ≥ 1,10 m (2 unidades de passagem); a exigida pela população está em Saídas de incêndio' },
      { id: 'it08-restrita-largura', nome: 'Escada privativa: largura mínima de 80 cm', escopo: 'ESCADA', quando: RESTRITA, expressao: 'largura >= 0.8', severidade: 'ERRO', fonte: IT08_MG, artigo: '5.7.5.1 b', descricao: 'Escada de acesso restrito (mezanino, área privativa, até 20 pessoas): largura ≥ 80 cm' },
      { id: 'it08-restrita-altura', nome: 'Escada privativa: até 3,70 m de altura', escopo: 'ESCADA', quando: RESTRITA, expressao: 'desnivel <= 3.7', severidade: 'ERRO', fonte: IT08_MG, artigo: '5.7.5.1 a', descricao: 'Escada de acesso restrito com altura ≤ 3,70 m' },
      { id: 'it08-restrita-espelho', nome: 'Escada privativa: espelho até 20 cm', escopo: 'ESCADA', quando: RESTRITA, expressao: 'espelho <= 0.2', severidade: 'ERRO', fonte: IT08_MG, artigo: '5.7.5.2 a', descricao: 'Ocupações A até G: h ≤ 20 cm (H: 19 cm; I até M: 23 cm — ajuste na regra da organização)' },
    ],
  },
  {
    id: 'cambui-lc14-2020',
    nome: CAMBUI_LC14,
    valePara: { uf: 'MG', cidade: 'Cambuí' },
    transcricao: 'docs/normas/cambui/lc14-2020-escadas.txt',
    // Art. 57 I vale para TODA escada ("ressalvadas as normas de segurança para as escadas coletivas": na coletiva a IT
    // e a NBR, mais estreitas, valem junto). Largura: Anexo VI (uso comum) e Anexo III (privativa da unidade).
    regras: [
      { id: 'cambui-escada-degrau', nome: 'Escada: espelho até 19 cm, piso de 27 cm, Blondel 62 a 64 cm', escopo: 'ESCADA', quando: "tipo == 'ESCADA'", expressao: 'espelho <= 0.19 e piso >= 0.27 e blondel >= 0.62 e blondel_max <= 0.64', severidade: 'ERRO', fonte: CAMBUI_LC14, artigo: 'Art. 57, I', descricao: 'Degrau com altura ≤ 19 cm e piso ≥ 27 cm; 62 cm ≤ piso + 2 × altura ≤ 64 cm' },
      { id: 'cambui-escada-comum-largura', nome: 'Escada de uso comum: largura mínima de 1,20 m', escopo: 'ESCADA', quando: "tipo == 'ESCADA' e nao casa e nao acesso_restrito", expressao: 'largura >= 1.2', severidade: 'ERRO', fonte: CAMBUI_LC14, artigo: 'Anexo VI', descricao: 'Escada das áreas de uso comum com dimensão mínima de 1,20 m' },
      { id: 'cambui-escada-privativa-largura', nome: 'Escada privativa: largura mínima de 80 cm', escopo: 'ESCADA', quando: RESTRITA, expressao: 'largura >= 0.8', severidade: 'ERRO', fonte: CAMBUI_LC14, artigo: 'Anexo III', descricao: 'Escada da unidade privativa com dimensão mínima de 0,80 m' },
      { id: 'cambui-elevador', nome: 'Elevador acima de 11 m de desnível', escopo: 'PAVIMENTO', quando: 'cota > 11', expressao: 'elevadores >= 1', severidade: 'ERRO', fonte: CAMBUI_LC14, artigo: 'Art. 56', descricao: 'Elevador obrigatório quando a circulação vertical passa de 11 m de desnível' },
    ],
  },
];

/** Sem acento, minúscula, sem espaço nas pontas — "Cambuí" e "CAMBUI " são a mesma cidade. */
function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}

/** A lei com este lugar vale na planta deste lugar? Sem UF na planta, só a lei do Brasil. */
export function valeNoLugar(valePara: ValePara, lugar: LugarDaPlanta | null): boolean {
  if (!valePara) return true;
  if (!lugar?.uf || semAcento(lugar.uf) !== semAcento(valePara.uf)) return false;
  if (!valePara.cidade) return true;
  return !!lugar.cidade && semAcento(lugar.cidade) === semAcento(valePara.cidade);
}

/**
 * O "Vale para" de um conjunto cadastrado, guardado no texto `municipio` de `blueprint_rule_sets`: vazio = todas as
 * plantas; "MG" = o estado; "Cambuí/MG" = o município. Uma cidade sem UF não tem como ser conferida: vale como vazio
 * seria mentira, então fica `undefined` (não vale em lugar nenhum) — a tela só grava as três formas.
 */
export function valeParaDoTexto(municipio: string | null | undefined): ValePara | undefined {
  const t = (municipio ?? '').trim();
  if (!t) return null;
  const barra = t.lastIndexOf('/');
  if (barra < 0) return /^[A-Za-z]{2}$/.test(t) ? { uf: t.toUpperCase() } : undefined;
  const uf = t.slice(barra + 1).trim();
  const cidade = t.slice(0, barra).trim();
  return /^[A-Za-z]{2}$/.test(uf) && cidade ? { uf: uf.toUpperCase(), cidade } : undefined;
}

/** O texto do "Vale para" para gravar e mostrar: "" (todas), "MG", "Cambuí/MG". */
export function textoDoValePara(v: ValePara): string {
  return !v ? '' : v.cidade ? `${v.cidade}/${v.uf}` : v.uf;
}

/**
 * O LUGAR da planta: a cidade escolhida no Mapa Regulatório (caminho do catálogo da zona) ou, sem ela, a da ficha do
 * empreendimento — cidade e UF do MESMO endereço (`dadosDoEmpreendimentoParaPlanta`); sem cidade, só a UF da ficha.
 * `null` = lugar desconhecido: só a semente vale (nada de MG suposto).
 */
export function lugarDaPlanta(
  daZona: { name: string; state_code?: string | null } | null | undefined,
  daFicha: { cidade: { nome: string; uf: string | null } | null; uf: string | null } | null | undefined,
): LugarDaPlanta | null {
  if (daZona?.name?.trim()) return { cidade: daZona.name.trim(), uf: daZona.state_code?.trim() || null };
  if (daFicha?.cidade?.nome?.trim()) return { cidade: daFicha.cidade.nome.trim(), uf: daFicha.cidade.uf?.trim() || null };
  if (daFicha?.uf?.trim()) return { cidade: null, uf: daFicha.uf.trim() };
  return null;
}

/** O conjunto onde a regra cadastrada mora, um por "Vale para" (F5b): "Regras cadastradas" (todas as plantas),
 * "Regras cadastradas — MG", "Regras cadastradas — Cambuí/MG". Um cadastro para todas as organizações (18/12/2026). */
export const NOME_DO_CONJUNTO = 'Regras cadastradas';
export function nomeDoConjunto(v: ValePara): string {
  return v ? `${NOME_DO_CONJUNTO} — ${textoDoValePara(v)}` : NOME_DO_CONJUNTO;
}

/** As leis transcritas que valem neste lugar. */
export function legislacaoDoLugar(lugar: LugarDaPlanta | null): Legislacao[] {
  return LEGISLACAO.filter((l) => valeNoLugar(l.valePara, lugar));
}

/**
 * TODAS as regras que valem na planta deste lugar: a semente, as leis transcritas do lugar e os conjuntos da
 * organização cujo "Vale para" bate. A fonte única do painel de Legislação, do painel da escada e dos geradores.
 */
export function regrasDoLugar(lugar: LugarDaPlanta | null, daOrganizacao: readonly { municipio: string | null; regras: readonly Regra[] }[] = []): Regra[] {
  const daOrg = daOrganizacao.filter((c) => {
    const v = valeParaDoTexto(c.municipio);
    return v !== undefined && valeNoLugar(v, lugar);
  });
  return [...REGRAS_SEMENTE, ...legislacaoDoLugar(lugar).flatMap((l) => l.regras), ...daOrg.flatMap((c) => c.regras)];
}

/** O que o motor precisa de fora do modelo (zona, lote, aproveitamento). Tudo opcional: o que falta vira NÃO AVALIADA. */
export interface ContextoDeRegras {
  lote?: { areaM2: number; perimetroM: number; testadaM: number | null } | null;
  taxaOcupacaoPct?: number | null;
  coeficiente?: number | null;
  alturaM?: number | null;
  zona?: {
    taxaOcupacaoMax?: number | null;
    coeficienteMax?: number | null;
    gabaritoAlturaMaxM?: number | null;
    gabaritoPavimentos?: number | null;
    taxaPermeabilidadeMin?: number | null;
    testadaMinimaMm?: number | null;
    areaMinimaDoLoteM2?: number | null;
    insolacaoMinimaH?: number | null;
    /** Vagas exigidas por unidade (E3.1) — P2.10: alimenta `vagas_exigidas` da EDIFICAÇÃO. */
    vagasPorUnidade?: number | null;
  } | null;
  /** Insolação por ambiente (E5.1): `insolacaoParaRegras`. Ausente = variáveis ausentes. */
  insolacaoPorAmbiente?: Record<ObjectId, { horasSolInverno: number; horasSolVerao: number; ventilacaoCruzada: boolean; temJanela: boolean }> | null;
  /** Envelope 3D por pavimento (E3.3): `envelopePorPavimentoParaRegras`. Ausente = variáveis ausentes. */
  envelopePorPavimento?: Record<ObjectId, { areaEnvelopeM2: number; areaForaM2: number | null; cabe: boolean; acimaDoGabarito: boolean }> | null;
}

/**
 * O LOTE para as regras: área, perímetro e testada (soma das divisas FRENTE). Uma conta só para o
 * painel de Legislação e para o gerador (casa automática F2, 14/10/2026). `null` sem lote fechado.
 */
export function loteParaRegras(terreno: Terreno | null, limites: readonly Boundary[]): ContextoDeRegras['lote'] {
  if (!terreno) return null;
  const frentes = limites.filter((b) => b.kind === 'TERRENO' && b.papel === 'FRENTE');
  const testadaM = frentes.length ? Math.round(frentes.reduce((s, b) => s + Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y), 0)) / 1000 : null;
  return { areaM2: terreno.areaMm2 / 1_000_000, perimetroM: terreno.perimetroMm / 1000, testadaM };
}

/** Os índices da ZONA para as regras, com os nomes do contexto (mesmas unidades de `ValoresDaZona`). */
export function zonaParaRegras(
  z: Pick<ValoresDaZona, 'taxaOcupacaoMax' | 'coeficienteMax' | 'gabaritoAlturaMaxM' | 'gabaritoPavimentos' | 'taxaPermeabilidadeMin' | 'testadaMinimaMm' | 'areaMinimaDoLoteM2' | 'insolacaoMinimaH' | 'vagasPorUnidade'>,
): NonNullable<ContextoDeRegras['zona']> {
  return {
    taxaOcupacaoMax: z.taxaOcupacaoMax,
    coeficienteMax: z.coeficienteMax,
    gabaritoAlturaMaxM: z.gabaritoAlturaMaxM,
    gabaritoPavimentos: z.gabaritoPavimentos,
    taxaPermeabilidadeMin: z.taxaPermeabilidadeMin,
    testadaMinimaMm: z.testadaMinimaMm,
    areaMinimaDoLoteM2: z.areaMinimaDoLoteM2,
    insolacaoMinimaH: z.insolacaoMinimaH,
    vagasPorUnidade: z.vagasPorUnidade,
  };
}

export type EstadoDaRegra = 'CONFORME' | 'VIOLADA' | 'NAO_AVALIADA';

export interface ResultadoDeRegra {
  regraId: string;
  regra: Regra;
  estado: EstadoDaRegra;
  /** O alvo: id de peça (ambiente, porta, pavimento, unidade) ou `null` para lote/edificação. */
  alvoId: ObjectId | null;
  alvoRotulo: string;
  levelId: ObjectId | null;
  /** Para o clique levar ao elemento: a etiqueta do ambiente, a porta, etc. */
  selecionarId: ObjectId | null;
  /** As variáveis citadas e os valores que tinham — "area = 3,2 · largura_min = 1,1". */
  valores: string;
  /** Por que não foi avaliada. */
  motivo: string | null;
}

interface Alvo {
  id: ObjectId | null;
  rotulo: string;
  levelId: ObjectId | null;
  selecionarId: ObjectId | null;
  vars: Variaveis;
}

const m2 = (mm2: number) => Math.round(mm2 / 10_000) / 100;
const m = (mm: number) => Math.round(mm) / 1000;

/** Só as variáveis com valor: `null`/`undefined` ficam de fora e a regra que as cita vira NÃO AVALIADA. */
function so(vars: Record<string, Valor | null | undefined>): Variaveis {
  const saida: Variaveis = {};
  for (const [k, v] of Object.entries(vars)) if (v !== null && v !== undefined) saida[k] = v;
  return saida;
}

/**
 * O menor lado da caixa do ambiente pela FACE INTERNA: o anel do arranjo corre
 * no eixo das paredes, e um banheiro de 1,35 m de eixo tem 1,20 m livres — é o
 * livre que a lei mede. Lado sem parede (contorno aberto) não recua.
 */
export function larguraMinimaMm(s: Space, paredes: Wall[]): number {
  const n = s.ring.length;
  const recuos = s.ring.map((a, i) => {
    const b = s.ring[(i + 1) % n];
    const w = paredes.find((x) => paredeContemLado(x, a, b));
    return w ? w.thicknessMm / 2 : 0;
  });
  const anel = anelRecuado(s.ring, recuos);
  const base = anel.length >= 3 ? anel : s.ring;
  // A caixa no quadro do LADO MAIS LONGO do ambiente (casa automática F3, 14/10/2026): alinhado aos
  // eixos, esse lado é horizontal ou vertical e a conta é a de sempre; num desenho girado a caixa
  // dos eixos do mundo dava uma largura MAIOR que a real.
  let u = { x: 1, y: 0 };
  let maior = 0;
  for (let i = 0; i < s.ring.length; i++) {
    const a = s.ring[i];
    const b = s.ring[(i + 1) % s.ring.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L > maior + 1e-9) {
      maior = L;
      u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    }
  }
  const pu = base.map((p) => p.x * u.x + p.y * u.y);
  const pv = base.map((p) => -p.x * u.y + p.y * u.x);
  return Math.max(0, Math.min(Math.max(...pu) - Math.min(...pu), Math.max(...pv) - Math.min(...pv)));
}


/** Aberturas nas paredes que compõem o contorno do ambiente (colineares e contidas num lado). */
function aberturasDoAmbiente(model: BlueprintModel, s: Space): Opening[] {
  const paredes = model.walls.filter((w) => w.levelId === s.levelId);
  const ids = new Set<string>();
  const n = s.ring.length;
  for (let i = 0; i < n; i++) {
    const a = s.ring[i];
    const b = s.ring[(i + 1) % n];
    for (const w of paredes) if (paredeContemLado(w, a, b)) ids.add(w.id);
  }
  return model.openings.filter((o) => ids.has(o.wallId));
}

/** Os alvos de um escopo, com as variáveis prontas. */
/**
 * O ALVO de uma escada no escopo ESCADA: as variáveis das regras, medidas por `medirEscada`. Também serve a uma escada
 * que ainda NÃO está no modelo (o candidato do gerador, F2): só lê os pavimentos, os ambientes e as unidades.
 * `indice` < 0 = fora da lista (o rótulo fica sem número).
 */
function alvoDaEscada(model: BlueprintModel, e: Escada, i: number, unidadeDe: ReturnType<typeof unidadePorEtiqueta>, semUnidade: boolean): Alvo {
  const med = medirEscada(model, e);
  const l = model.levels.find((x) => x.id === e.levelId);
  const partida = e.pontos[0];
  const ambiente = model.spaces.find((s) => s.levelId === e.levelId && dentroDoAmbiente(s, partida));
  const naUnidade = !!(ambiente?.labelUid && unidadeDe.has(ambiente.labelUid));
  const ehEscada = e.tipo === 'ESCADA';
  // LANCE A LANCE (0.128.0): com patamar, a pisada pode diferir entre lances (a contagem de cada um é inteira) —
  // `piso`/`blondel` são os do lance de MENOR pisada e `piso_max`/`blondel_max` os do de maior; a faixa se confere
  // pelas duas pontas. Sem patamar, um lance só e os dois iguais.
  const comPisada = med.lances.filter((x) => x.degraus > 1);
  const pisos = comPisada.length > 0 ? comPisada.map((x) => x.pisoMm) : [med.pisoMm];
  const pisoMin = Math.min(...pisos);
  const pisoMax = Math.max(...pisos);
  const lances = med.lances.length > 0 ? med.lances : [{ alturaMm: med.desnivelMm, degraus: med.degraus }];
  const vaos = vaosEntreLancesParalelos(e);
  return {
    id: e.id,
    rotulo: e.rotulo ? `${ehEscada ? 'Escada' : 'Rampa'} ${e.rotulo}` : (i >= 0 ? `${ehEscada ? 'Escada' : 'Rampa'} ${i + 1}` : ehEscada ? 'Escada' : 'Rampa'),
    levelId: e.levelId,
    selecionarId: e.id,
    vars: so({
      tipo: e.tipo,
      espelho: med.espelhoMm / 1000,
      piso: pisoMin / 1000,
      piso_max: pisoMax / 1000,
      blondel: (2 * med.espelhoMm + pisoMin) / 1000,
      blondel_max: (2 * med.espelhoMm + pisoMax) / 1000,
      degraus: med.degraus,
      desnivel: med.desnivelMm / 1000,
      largura: e.larguraMm / 1000,
      altura_lance_max: Math.max(...lances.map((x) => x.alturaMm)) / 1000,
      degraus_lance_min: Math.min(...lances.map((x) => x.degraus)),
      patamares: med.patamares.length,
      patamar_min: med.patamares.length > 0 ? Math.min(...med.patamares.map((p) => p.fimMm - p.inicioMm)) / 1000 : null,
      lances_paralelos: vaos.length,
      vao_entre_lances: vaos.length > 0 ? Math.min(...vaos) / 1000 : null,
      inclinacao: med.inclinacaoPct,
      veicular: !!e.veicular,
      protecao: e.protecao ?? '',
      acesso_restrito: !e.protecao && naUnidade,
      casa: !e.protecao && semUnidade,
      pavimento: l?.name ?? '',
    }),
  };
}

export function alvosDoEscopo(model: BlueprintModel, escopo: EscopoDaRegra, ctx: ContextoDeRegras): Alvo[] {
  const nivel = (id: ObjectId) => model.levels.find((l) => l.id === id);
  switch (escopo) {
    case 'LOTE':
      if (!ctx.lote) return [];
      return [
        {
          id: null,
          rotulo: 'Lote',
          levelId: null,
          selecionarId: null,
          vars: so({
            area: ctx.lote.areaM2,
            perimetro: ctx.lote.perimetroM,
            testada: ctx.lote.testadaM,
            taxa_ocupacao: ctx.taxaOcupacaoPct,
            coeficiente: ctx.coeficiente,
            to_max: ctx.zona?.taxaOcupacaoMax,
            ca_max: ctx.zona?.coeficienteMax,
            testada_min: ctx.zona?.testadaMinimaMm != null ? m(ctx.zona.testadaMinimaMm) : null,
            area_min: ctx.zona?.areaMinimaDoLoteM2,
            permeabilidade_min: ctx.zona?.taxaPermeabilidadeMin,
            // P2.19: só quando há sub-região desenhada — sem ela não se afirma permeabilidade zero.
            ...variaveisDePermeabilidade(model, ctx.lote.areaM2),
          }),
        },
      ];
    case 'EDIFICACAO': {
      if (model.levels.length === 0) return [];
      const areaConstruida = model.levels.reduce((s, l) => s + areaConstruidaMm2(model, l), 0);
      return [
        {
          id: null,
          rotulo: 'Edificação',
          levelId: null,
          selecionarId: null,
          vars: so({
            altura: ctx.alturaM,
            pavimentos: model.levels.length,
            gabarito_m: ctx.zona?.gabaritoAlturaMaxM,
            gabarito_pav: ctx.zona?.gabaritoPavimentos,
            area_construida: m2(areaConstruida),
            // P2.10
            unidades: (model.unidades ?? []).length,
            vagas: (model.vagas ?? []).filter((v) => !v.sugerida).length,
            vagas_pcd: (model.vagas ?? []).filter((v) => !v.sugerida && v.tipo === 'PCD').length,
            vagas_idoso: (model.vagas ?? []).filter((v) => !v.sugerida && v.tipo === 'IDOSO').length,
            vagas_por_unidade: ctx.zona?.vagasPorUnidade,
            vagas_exigidas:
              ctx.zona?.vagasPorUnidade != null && ctx.zona.vagasPorUnidade > 0 && (model.unidades ?? []).length > 0
                ? Math.ceil((model.unidades ?? []).length * ctx.zona.vagasPorUnidade)
                : undefined,
          }),
        },
      ];
    }
    case 'PAVIMENTO': {
      const quadro = (model.unidades ?? []).length > 0 ? quadroDeUnidades(model) : null;
      return model.levels.map((l) => {
        const env = ctx.envelopePorPavimento?.[l.id];
        const pav = quadro?.pavimentos.find((p) => p.levelId === l.id) ?? null;
        const construidaMm2 = areaConstruidaMm2(model, l);
        const banheiros = model.spaces.filter((s) => s.levelId === l.id && etiquetaDoAmbiente(s, model.labels)?.tipoDeAmbiente === 'BANHEIRO').length;
        return {
          id: l.id,
          rotulo: l.name,
          levelId: l.id,
          selecionarId: null,
          vars: so({
            nome: l.name,
            pe_direito: m(l.defaultHeightMm),
            cota: m(l.elevationMm),
            area_construida: m2(construidaMm2),
            ambientes: model.spaces.filter((s) => s.levelId === l.id).length,
            area_envelope: env?.areaEnvelopeM2,
            area_fora_envelope: env?.areaForaM2,
            cabe_no_envelope: env?.cabe,
            acima_do_gabarito: env?.acimaDoGabarito,
            // P2.9
            unidades: pav ? pav.unidades : 0,
            area_privativa: pav ? m2(pav.areaPrivativaMm2) : 0,
            area_comum: pav ? m2(pav.areaComumMm2) : m2(construidaMm2),
            eficiencia: pav && pav.unidades > 0 && construidaMm2 > 0 ? Math.round((pav.areaPrivativaMm2 / construidaMm2) * 1000) / 10 : undefined,
            escadas: (model.stairs ?? []).filter((e) => e.levelId === l.id).length,
            elevadores: nucleosDoNivel(model, l.id).filter((n) => n.tipo === 'ELEVADOR').length,
            vagas: (model.vagas ?? []).filter((v) => v.levelId === l.id && !v.sugerida).length,
            banheiros,
          }),
        };
      });
    }
    case 'UNIDADE':
      return (model.unidades ?? []).map((u) => {
        const med = medirUnidade(model, u);
        // P2.9: contagens por tipo NBR 5410 (o dormitório pelo NOME, porque o kernel
        // junta sala e dormitório num tipo só) e área útil pelo contorno recuado.
        const tipos = med.ambientes.map((s) => ({ s, tipo: etiquetaDoAmbiente(s, model.labels)?.tipoDeAmbiente ?? null }));
        const dormitorios = tipos.filter(({ s, tipo }) => tipo === 'SALA_DORMITORIO' && /dormit|quarto|su[ií]te/i.test(s.name ?? '')).length;
        const banheiros = tipos.filter(({ tipo }) => tipo === 'BANHEIRO').length;
        const cozinhas = tipos.filter(({ tipo }) => tipo === 'COZINHA_SERVICO').length;
        const varandas = tipos.filter(({ tipo }) => tipo === 'VARANDA').length;
        const areaUtilMm2 = med.ambientes.reduce((soma, s) => soma + areaUtilDoAmbiente(s, paredesDaArea(model)), 0);
        const areaPrivativaM2 = m2(med.areaPrivativaMm2);
        return {
          id: u.id,
          rotulo: `Un. ${u.numero}`,
          levelId: med.levelIds[0] ?? null,
          selecionarId: null,
          vars: so({
            numero: u.numero,
            tipologia: u.tipologia ?? '',
            pcd: u.pcd,
            area_privativa: areaPrivativaM2,
            ambientes: med.ambientes.length,
            area_util: m2(areaUtilMm2),
            dormitorios,
            banheiros,
            cozinhas,
            varandas,
            pavimentos: med.levelIds.length,
            geminada: med.geminadaCom.length > 0,
            area_por_dormitorio: dormitorios > 0 ? Math.round((areaPrivativaM2 / dormitorios) * 100) / 100 : undefined,
          }),
        };
      });
    case 'AMBIENTE': {
      const unidadeDe = unidadePorEtiqueta(model);
      return model.spaces.map((s, i) => {
        const etiqueta = etiquetaDoAmbiente(s, model.labels);
        const paredes = model.walls.filter((w) => w.levelId === s.levelId);
        const aberturas = aberturasDoAmbiente(model, s);
        const areaDe = (o: Opening) => (o.widthMm * o.heightMm) / 1_000_000;
        const unidade = s.labelUid ? unidadeDe.get(s.labelUid) : undefined;
        const l = nivel(s.levelId);
        return {
          id: s.id,
          rotulo: s.name ?? `Ambiente ${i + 1}`,
          levelId: s.levelId,
          selecionarId: etiqueta?.id ?? null,
          vars: so({
            nome: s.name ?? '',
            tipo: etiqueta?.tipoDeAmbiente ?? '',
            area: m2(areaUtilDoAmbiente(s, paredesDaArea(model))),
            largura_min: m(larguraMinimaMm(s, paredes)),
            pe_direito: l ? m(l.defaultHeightMm) : null,
            area_janelas: Math.round(aberturas.filter((o) => o.kind === 'window').reduce((t, o) => t + areaDe(o), 0) * 100) / 100,
            area_portas: Math.round(aberturas.filter((o) => o.kind !== 'window').reduce((t, o) => t + areaDe(o), 0) * 100) / 100,
            unidade_pcd: unidade?.pcd ?? false,
            pavimento: l?.name ?? '',
            horas_sol_inverno: ctx.insolacaoPorAmbiente?.[s.id]?.horasSolInverno,
            horas_sol_verao: ctx.insolacaoPorAmbiente?.[s.id]?.horasSolVerao,
            ventilacao_cruzada: ctx.insolacaoPorAmbiente?.[s.id]?.ventilacaoCruzada,
            insolacao_minima: ctx.zona?.insolacaoMinimaH,
          }),
        };
      });
    }
    case 'PORTA':
      return model.openings
        .filter((o) => o.kind !== 'window')
        .map((o) => {
          const w = model.walls.find((x) => x.id === o.wallId);
          const l = w ? nivel(w.levelId) : undefined;
          return {
            id: o.id,
            rotulo: `${o.kind === 'passage' ? 'Vão' : 'Porta'} ${m(o.widthMm).toFixed(2).replace('.', ',')} m`,
            levelId: w?.levelId ?? null,
            selecionarId: o.id,
            vars: so({ largura: m(o.widthMm), altura: m(o.heightMm), tipo: o.kind, pavimento: l?.name ?? '' }),
          };
        });
    case 'ESCADA': {
      const unidadeDe = unidadePorEtiqueta(model);
      const semUnidade = (model.unidades ?? []).length === 0;
      return (model.stairs ?? []).map((e, i) => alvoDaEscada(model, e, i, unidadeDe, semUnidade));
    }
    default:
      return [];
  }
}

function formatarValores(expr: string[], vars: Variaveis): string {
  const nomes = new Set<string>();
  for (const e of expr) {
    try {
      for (const v of variaveisCitadas(e)) nomes.add(v);
    } catch {
      /* expressão inválida: sem variáveis a mostrar */
    }
  }
  return [...nomes]
    .filter((n) => n in vars)
    .map((n) => `${n} = ${formatarValor(vars[n])}`)
    .join(' · ');
}

/** "Escada: Blondel 63 a 64 cm (IT 08 CBMMG, 5.7.3.1 b): blondel = 0,66" — a linha do painel e das pendências. */
export function fraseDoResultado(r: ResultadoDeRegra): string {
  const fonte = r.regra.artigo ? `${r.regra.fonte}, ${r.regra.artigo}` : r.regra.fonte;
  return `${r.regra.nome} (${fonte})${r.valores ? `: ${r.valores}` : ''}`;
}

/** As regras de UMA escada (o painel dela): só o escopo ESCADA, só o alvo dela. */
export function avaliarRegrasDaEscada(model: BlueprintModel, escada: Escada, regras: readonly Regra[], _ctx: ContextoDeRegras = {}): ResultadoDeRegra[] {
  // O alvo sai da PRÓPRIA escada (não da lista do modelo): vale para o candidato do gerador, que ainda não foi gravado.
  const i = (model.stairs ?? []).findIndex((x) => x.id === escada.id);
  const alvo = alvoDaEscada(model, escada, i, unidadePorEtiqueta(model), (model.unidades ?? []).length === 0);
  return regras.filter((r) => r.escopo === 'ESCADA').flatMap((r) => avaliarRegraNoAlvo(r, alvo));
}

/** Uma regra contra um alvo: nenhum resultado quando o `quando` não se aplica. */
function avaliarRegraNoAlvo(regra: Regra, alvo: Alvo): ResultadoDeRegra[] {
  const erroExpr = erroDeSintaxe(regra.expressao) ?? (regra.quando ? erroDeSintaxe(regra.quando) : null);
  const base = { regraId: regra.id, regra, alvoId: alvo.id, alvoRotulo: alvo.rotulo, levelId: alvo.levelId, selecionarId: alvo.selecionarId, valores: formatarValores([regra.expressao, regra.quando ?? ''], alvo.vars) };
  if (erroExpr) {
    return [{ ...base, estado: 'NAO_AVALIADA', motivo: `expressão inválida: ${erroExpr}` }];
  }
  try {
    if (regra.quando) {
      const aplica = avaliar(regra.quando, alvo.vars);
      if (aplica !== true) return [];
    }
    const v = avaliar(regra.expressao, alvo.vars);
    if (typeof v !== 'boolean') {
      return [{ ...base, estado: 'NAO_AVALIADA', motivo: `a expressão devolve ${formatarValor(v)}, não sim/não` }];
    }
    return [{ ...base, estado: v ? 'CONFORME' : 'VIOLADA', motivo: null }];
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Variável ausente = falta o DADO, dito pelo nome que o usuário conhece.
    const faltou = /Variável desconhecida "([^"]+)"/.exec(msg)?.[1];
    const descricao = faltou ? VARIAVEIS_DO_ESCOPO[regra.escopo].find((v) => v.nome === faltou)?.descricao : undefined;
    return [{ ...base, estado: 'NAO_AVALIADA', motivo: faltou ? `falta o dado "${faltou}"${descricao ? ` — ${descricao}` : ''}` : msg }];
  }
}

/** Avalia todas as regras contra o modelo. Puro; nada trava. */
export function avaliarRegras(model: BlueprintModel, regras: readonly Regra[], ctx: ContextoDeRegras = {}): ResultadoDeRegra[] {
  const saida: ResultadoDeRegra[] = [];
  const alvosPorEscopo = new Map<EscopoDaRegra, Alvo[]>();
  for (const regra of regras) {
    if (!alvosPorEscopo.has(regra.escopo)) alvosPorEscopo.set(regra.escopo, alvosDoEscopo(model, regra.escopo, ctx));
    for (const alvo of alvosPorEscopo.get(regra.escopo)!) saida.push(...avaliarRegraNoAlvo(regra, alvo));
  }
  return saida;
}

export interface ResumoDasRegras {
  violadas: number;
  erros: number;
  avisos: number;
  conformes: number;
  naoAvaliadas: number;
}

export function resumirRegras(resultados: readonly ResultadoDeRegra[]): ResumoDasRegras {
  const r = { violadas: 0, erros: 0, avisos: 0, conformes: 0, naoAvaliadas: 0 };
  for (const x of resultados) {
    if (x.estado === 'VIOLADA') {
      r.violadas++;
      if (x.regra.severidade === 'ERRO') r.erros++;
      else r.avisos++;
    } else if (x.estado === 'CONFORME') r.conformes++;
    else r.naoAvaliadas++;
  }
  return r;
}

/** Valida uma regra digitada: escopo conhecido, expressões que parseiam, variáveis do escopo. */
export function problemasDaRegra(regra: Pick<Regra, 'escopo' | 'expressao' | 'quando' | 'nome'>): string[] {
  const problemas: string[] = [];
  if (!regra.nome.trim()) problemas.push('Dê um nome à regra.');
  if (!ESCOPOS_DA_REGRA.includes(regra.escopo)) problemas.push('Escopo desconhecido.');
  const conhecidas = new Set((VARIAVEIS_DO_ESCOPO[regra.escopo] ?? []).map((v) => v.nome));
  for (const [rotulo, expr] of [
    ['expressão', regra.expressao],
    ['condição', regra.quando ?? ''],
  ] as const) {
    if (!expr.trim()) {
      if (rotulo === 'expressão') problemas.push('A expressão está vazia.');
      continue;
    }
    const erro = erroDeSintaxe(expr);
    if (erro) {
      problemas.push(`${rotulo}: ${erro}`);
      continue;
    }
    for (const v of variaveisCitadas(expr)) if (!conhecidas.has(v)) problemas.push(`${rotulo}: variável "${v}" não existe no escopo ${ROTULO_DO_ESCOPO[regra.escopo]}.`);
  }
  return problemas;
}
