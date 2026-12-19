import type { BlueprintModel, Structural, StructuralKind } from './blueprintKernel';
import { secaoTValida } from './blueprintKernel/secaoT';
import type { QuantidadeEstrutural, Quantitativos } from './blueprintKernel';
import { getCobrimentoNominalCm } from './structuralMath';
import { theoreticalLinearWeight } from './rebarEngine';
import type { AcoCalculado, AcoDaPeca, AcoDaViga } from './acoDoCalculo';
import { espacamentoDeEstribo, taxaMinimaDeFlexao } from './concretoArmado';
import { acoDoPreDimensionamento, preDimensionamentoDaColuna, type PreDimensionamentoGuardado } from './preDimensionamento';

/**
 * ARMADURA ESQUEMÁTICA — o pré-quantitativo de aço da Planta (16/09/2026).
 *
 * Pedido: *"implementar armadura em vigas, lajes, pilares, blocos e estacas"*.
 * Decisões com o usuário: taxa de aço por família + armadura esquemática por
 * regra; hipóteses gravadas no ESTUDO; o aço entra no orçamento em kg.
 *
 * ─── O QUE ISTO É, E O QUE NÃO É ───────────────────────────────────────────
 *
 * Duas contas. Na peça que o pré-dimensionamento aplicou e ninguém editou depois,
 * as barras vêm do CÁLCULO, sem piso (F5, 18/12/2026, ver `barrasDoCalculo`). Nas
 * outras não há esforço, e o que cabe é um PRÉ-QUANTITATIVO: para
 * cada peça, o ESQUEMA pelos mínimos da NBR 6118 (barras, bitola, estribos ou
 * malha) e, por cima dele, um PISO empírico por família (taxa de referência,
 * kg/m³). O kg da peça é `max(kg do esquema × (1 + perda), taxa × volume)`, e a
 * linha diz de onde veio (`origem`). Não é dimensionamento (sem esforço, sem
 * verificação), não é detalhamento (sem dobras, sem lista de barras, sem
 * emenda por posição) e não desenha barra em lugar nenhum — o IFC continua
 * declarando que não contém armadura, porque não contém.
 *
 * O módulo Estrutural fora da planta (`structuralMath.ts`, `rebarEngine.ts`)
 * dimensiona COM cargas e quantifica armadura já definida. Daqui se reutiliza
 * só o que é tabela: o cobrimento por CAA (`getCobrimentoNominalCm`) e o peso
 * linear NBR 7480 (`theoreticalLinearWeight`).
 *
 * ─── AS REGRAS, POR PEÇA (mínimos) ─────────────────────────────────────────
 *
 *  Pilar     As,min = 0,4 % Ac (17.3.5.3.1); ≥ 4 barras (6 na seção circular);
 *            barra = altura + 40 Ø (emenda por pé-direito); estribo Øt,
 *            s = min(20 cm, menor lado, 12 Øl) (18.4.3); perímetro do estribo
 *            = 2(b + h) − 8c + 2 ganchos de 10 Øt.
 *  Viga      ρmin = 0,15 % (fck ≤ 30; +0,008 %/MPa acima — 17.3.5.2.1, a
 *  Baldrame  regra de `structuralMath.dimensionarViga`); inferior ≥ 2 barras;
 *            superior: viga → 2 porta-estribos; baldrame → max(2, ½ As,inf,
 *            As,min) (a baldrame trabalha nos dois sentidos, como em
 *            `dimensionarVigaBaldrame`); barra = L + 2 × 30 Ø (ancoragem);
 *            estribos: Asw/s,min = 0,2 fctm/fywk · bw (17.4.1.1.1), s ≤ min(30
 *            cm, 0,6 d) (18.3.3.2, Vd ≤ 0,67 Vrd2 assumido). Seção T usa a alma.
 *  Laje      malha inferior nas DUAS direções, As,min = 0,15 % · 100 · h por
 *            metro (19.3.3.2, tabela 19.1 simplificada), s ≤ min(20 cm, 2h);
 *            negativos de apoio NÃO entram (o piso da taxa cobre).
 *  Bloco     malha inferior 0,15 % · b · h por direção (≥ 3 barras) com
 *            ganchos de 10 Ø + estribos verticais Ø 8 c/20 pelo perímetro.
 *            Bloco rígido de Bastos leva TIRANTES por carga; sem carga fica o
 *            mínimo, e a taxa de referência cobre o resto.
 *  Estaca    As = 0,5 % Ac no trecho armado (NBR 6122 §8.6 para estaca moldada
 *            in loco), ≥ 6 barras; barra = trecho armado + 40 Ø (arranque no
 *            bloco); espiral Øt com passo 20 cm, perímetro π(Ø − 2c).
 *
 * Ø 5,0 mm é CA-60; as demais bitolas são CA-50 — é como o mercado vende e como
 * o orçamento compra.
 */

export type ClasseDeAgressividade = 'I' | 'II' | 'III' | 'IV';

export interface HipotesesDeArmadura {
  fckMpa: number;
  caa: ClasseDeAgressividade;
  /** Perdas e emendas sobre o esquema, em % (10). */
  perdaPct: number;
  /** Bitola longitudinal por família, em mm. */
  bitolaPilarMm: number;
  bitolaVigaMm: number;
  bitolaLajeMm: number;
  bitolaBlocoMm: number;
  bitolaEstacaMm: number;
  /** Bitola do estribo / espiral, em mm (5,0 = CA-60; 6,3 = CA-50). */
  bitolaEstriboMm: number;
  /** Trecho armado da estaca, em m; `null` = todo o comprimento. */
  trechoArmadoDaEstacaM: number | null;
  /** Taxas de referência — o piso, em kg/m³. `0` desliga o piso da família. */
  taxaPilarKgM3: number;
  taxaVigaKgM3: number;
  taxaLajeKgM3: number;
  taxaBlocoKgM3: number;
  taxaEstacaKgM3: number;
  /** Armadura MANUAL por peça, pelo `uid` — sobrepõe o esquema automático daquela peça. */
  porPeca?: Record<string, ArmaduraManual>;
  /**
   * O pré-dimensionamento do estudo (cargas, limites, peças travadas e o que ele já aplicou). Mora aqui porque usa o
   * mesmo fck e a mesma CAA da armadura. Ausente = nunca usado.
   */
  preDimensionamento?: PreDimensionamentoGuardado;
}

export const HIPOTESES_ARMADURA_PADRAO: HipotesesDeArmadura = {
  fckMpa: 25,
  caa: 'II',
  perdaPct: 10,
  bitolaPilarMm: 12.5,
  bitolaVigaMm: 10,
  bitolaLajeMm: 8,
  bitolaBlocoMm: 12.5,
  bitolaEstacaMm: 10,
  bitolaEstriboMm: 5,
  trechoArmadoDaEstacaM: 6,
  taxaPilarKgM3: 100,
  taxaVigaKgM3: 90,
  taxaLajeKgM3: 70,
  taxaBlocoKgM3: 70,
  taxaEstacaKgM3: 50,
};

export const FCKS_MPA = [20, 25, 30, 35, 40] as const;
export const CLASSES_DE_AGRESSIVIDADE: readonly ClasseDeAgressividade[] = ['I', 'II', 'III', 'IV'];
export const BITOLAS_LONGITUDINAIS_MM = [6.3, 8, 10, 12.5, 16, 20] as const;
export const BITOLAS_DE_ESTRIBO_MM = [5, 6.3] as const;
export const PERDAS_PCT = [0, 5, 10, 15] as const;
export const TRECHOS_ARMADOS_DA_ESTACA_M: readonly (number | null)[] = [4, 6, 8, null];

/** O tipo de aço pela bitola: 5,0 mm é CA-60, o resto CA-50. */
export const tipoDeAco = (bitolaMm: number): 'CA-50' | 'CA-60' => (bitolaMm <= 5 ? 'CA-60' : 'CA-50');
/** Peso linear NBR 7480, kg/m. */
export const pesoLinearKgM = (bitolaMm: number) => theoreticalLinearWeight(bitolaMm);
/** Área da barra, cm². */
const areaDaBarraCm2 = (bitolaMm: number) => (Math.PI * (bitolaMm / 10) ** 2) / 4;

const arredonda = (v: number, casas: number) => Math.round(v * 10 ** casas) / 10 ** casas;

/**
 * ρmin de flexão (17.3.5.2.1), como `structuralMath.dimensionarViga`: 0,15 % até
 * fck 30 e +0,008 % por MPa acima.
 */
export function rhoMinDeFlexao(fckMpa: number): number {
  return fckMpa > 30 ? 0.0015 + (fckMpa - 30) * 0.00008 : 0.0015;
}

export interface CamadaDeArmadura {
  /** 'longitudinal' | 'superior' | 'estribo' | 'malha' | 'espiral' | 'tirante' | 'reforco' | 'reforco-superior' | 'pele' | 'negativo' | 'gancho' */
  papel: string;
  bitolaMm: number;
  aco: 'CA-50' | 'CA-60';
  /** Número de barras (ou de estribos/voltas). */
  n: number;
  /** Comprimento de cada uma, em m. */
  comprimentoUnitM: number;
  /** Espaçamento, em cm, quando faz sentido (estribo, malha, espiral). */
  espacamentoCm: number | null;
  /** Barra ou estribo que não percorre a viga toda: de onde a onde, em m a partir de `pontos[0]`. */
  trechosM?: [number, number][];
  kg: number;
}

export interface ArmaduraDaPeca {
  structuralId: string;
  uid: string;
  kind: StructuralKind;
  rotulo: string;
  volumeConcretoM3: number;
  camadas: CamadaDeArmadura[];
  /** kg do esquema já com a perda. */
  kgEsquema: number;
  /** taxa de referência × volume. */
  kgPiso: number;
  /** O kg que vale: max(esquema, piso); no cálculo e no manual, o das barras. */
  kg: number;
  origem: 'ESQUEMA' | 'TAXA' | 'MANUAL' | 'CALCULO';
  kgCa50: number;
  kgCa60: number;
  taxaEfetivaKgM3: number;
  /** "4 Ø 12,5 + estribos Ø 5,0 c/15" */
  descricao: string;
  avisos: string[];
  /** Cobrimento nominal usado (mm) — quem desenha a seção precisa dele. */
  cobrimentoMm: number;
  /** A seção da peça como se lê na prancha: "19 × 19 cm", "Ø 30 cm", "h 10 cm". */
  secao: string;
  /** Comprimento TOTAL das barras longitudinais/malha (n × comprimento), em m. */
  comprimentoLongitudinalM: number;
  /** Comprimento TOTAL dos estribos/espiral (n × perímetro), em m. */
  comprimentoTransversalM: number;
}

export interface TotaisDeArmadura {
  pilarKg: number;
  vigaKg: number;
  lajeKg: number;
  fundacaoKg: number;
  totalKg: number;
  ca50Kg: number;
  ca60Kg: number;
  taxaPilarKgM3: number;
  taxaVigaKgM3: number;
  taxaLajeKgM3: number;
  taxaFundacaoKgM3: number;
}

export interface ArmaduraQuantificada {
  pecas: ArmaduraDaPeca[];
  totais: TotaisDeArmadura;
}

const fmtBitola = (mm: number) => mm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Família de totais e de taxa da peça. */
export function familiaDaPeca(kind: StructuralKind): 'PILAR' | 'VIGA' | 'LAJE' | 'FUNDACAO' {
  if (kind === 'PILAR') return 'PILAR';
  if (kind === 'VIGA') return 'VIGA';
  if (kind === 'LAJE') return 'LAJE';
  return 'FUNDACAO';
}

function taxaDeReferencia(kind: StructuralKind, hip: HipotesesDeArmadura): number {
  switch (kind) {
    case 'PILAR':
      return hip.taxaPilarKgM3;
    case 'VIGA':
    case 'VIGA_FUNDACAO':
      return hip.taxaVigaKgM3;
    case 'LAJE':
      return hip.taxaLajeKgM3;
    case 'BLOCO_COROAMENTO':
      return hip.taxaBlocoKgM3;
    case 'ESTACA':
      return hip.taxaEstacaKgM3;
  }
}

function camada(papel: string, bitolaMm: number, n: number, comprimentoUnitM: number, espacamentoCm: number | null): CamadaDeArmadura {
  const nInt = Math.max(0, Math.round(n));
  return {
    papel,
    bitolaMm,
    aco: tipoDeAco(bitolaMm),
    n: nInt,
    comprimentoUnitM: arredonda(Math.max(0, comprimentoUnitM), 3),
    espacamentoCm,
    kg: arredonda(nInt * Math.max(0, comprimentoUnitM) * pesoLinearKgM(bitolaMm), 3),
  };
}

/** Gancho de estribo por ponta: max(10 Ø, 7,5 cm) — 9.4.5 (`rebarEngine` tem a mesma regra). */
const ganchoCm = (bitolaMm: number) => Math.max(bitolaMm, 7.5);

/**
 * ARMADURA MANUAL de uma peça (16/09/2026: *"implemente lançamento manual de
 * armadura"*): o projetista fixa barras, bitolas e espaçamento, e o esquema
 * automático sai de cena para ESTA peça. O kg vem do que foi lançado (com a
 * perda); o piso da taxa NÃO se aplica — quem lançou, decidiu. O que ficar
 * abaixo do mínimo da norma vira aviso, não impedimento.
 *
 * Um formato só para as cinco famílias, cada uma lendo o que lhe cabe:
 *  - pilar/estaca: `nLongitudinal` barras Ø `bitolaLongitudinalMm`; estribo/espiral
 *    Ø `bitolaTransversalMm` c/ `espacamentoTransversalCm`;
 *  - viga/baldrame: inferiores (`nLongitudinal`), superiores (`nSuperior`,
 *    `bitolaSuperiorMm`), estribos;
 *  - laje: malha Ø `bitolaTransversalMm` c/ `espacamentoTransversalCm` nas duas direções;
 *  - bloco: `nLongitudinal` ao longo da largura e `nSuperior` ao longo da
 *    profundidade, Ø `bitolaLongitudinalMm`; estribos.
 * Gravada nas hipóteses do estudo por `uid` (`porPeca`), porque o uid é a
 * identidade estável da peça entre publicações.
 */
export interface ArmaduraManual {
  nLongitudinal: number;
  bitolaLongitudinalMm: number;
  nSuperior?: number;
  bitolaSuperiorMm?: number;
  bitolaTransversalMm: number;
  espacamentoTransversalCm: number;
}

/** Como a origem do kg se lê nas tabelas e no orçamento. */
export const ROTULO_DA_ORIGEM: Record<ArmaduraDaPeca['origem'], string> = {
  ESQUEMA: 'esquema mínimo',
  TAXA: 'taxa de referência',
  MANUAL: 'manual',
  CALCULO: 'cálculo',
};

/** A armadura manual de uma peça, ou `null` quando ela segue o automático. */
export function armaduraManualDe(hip: HipotesesDeArmadura, uid: string): ArmaduraManual | null {
  return hip.porPeca?.[uid] ?? null;
}

/** Os trechos do perfil em que a necessidade passa do que já corre a viga toda. */
function trechosAcimaDe(perfil: AcoDaViga['perfil'], campo: 'inferior' | 'superior' | 'estribo', limite: number, folgaM: number): { de: number; ate: number; maior: number }[] {
  const [ini, fim] = [perfil[0].x, perfil[perfil.length - 1].x];
  const trechos: { de: number; ate: number; maior: number }[] = [];
  for (const p of perfil) {
    if (p[campo] <= limite + 1e-9) continue;
    const ultimo = trechos[trechos.length - 1];
    const de = Math.max(ini, p.x - folgaM);
    const ate = Math.min(fim, p.x + folgaM);
    if (ultimo && de <= ultimo.ate + 0.11) {
      ultimo.ate = ate;
      ultimo.maior = Math.max(ultimo.maior, p[campo]);
    } else trechos.push({ de, ate, maior: p[campo] });
  }
  return trechos;
}

/**
 * Do aço necessário às barras. A bitola da hipótese é a MENOR usada: sobe quando a quantidade não cabe na seção. Na viga,
 * o que passa das barras corridas vira reforço só no trecho que precisa, ancorado dos dois lados.
 */
function barrasDoCalculo(s: Structural, aco: AcoDaPeca, quant: Pick<QuantidadeEstrutural, 'comprimentoM' | 'areaPlantaM2'>, hip: HipotesesDeArmadura): { camadas: CamadaDeArmadura[]; descricao: string; cobrimentoMm: number } {
  const bt = hip.bitolaEstriboMm;
  if (aco.kind === 'PILAR') {
    const bCm = s.larguraMm / 10;
    const hCm = s.circular ? bCm : s.profundidadeMm / 10;
    const c = getCobrimentoNominalCm(hip.caa, 'pilar');
    const [b, h] = [bCm, hCm].map((l) => Math.max(0, l - 2 * c - 2));
    // 18.4.2.2: no máximo 2 b ou 40 cm entre eixos; no mínimo, 4 cm livres para a emenda.
    const maximo = Math.min(40, 2 * Math.min(bCm, hCm));
    const minimo = s.circular ? 6 : 4 + 2 * [b, h].reduce((t, l) => t + Math.max(0, Math.ceil(l / maximo) - 1), 0);
    const cabem = (bit: number) => (s.circular ? Math.floor((Math.PI * b) / (bit / 10 + 4)) : 2 * [b, h].reduce((t, l) => t + Math.floor(l / (bit / 10 + 4)), 0));
    const opcoes = BITOLAS_LONGITUDINAIS_MM.filter((k) => k >= hip.bitolaPilarMm).map((bit) => {
      const n = Math.max(minimo, Math.ceil(aco.asCm2 / areaDaBarraCm2(bit) - 1e-9));
      return { bit, n: n + (s.circular ? 0 : n % 2) };
    });
    const possiveis = opcoes.filter((k) => k.n <= Math.max(minimo, cabem(k.bit)));
    // Até 8 barras, a bitola da hipótese. Acima disso, a de menos barras entre as que gastam até 5 % a mais que a mais econômica.
    const gasto = (k: { bit: number; n: number }) => k.n * areaDaBarraCm2(k.bit);
    const menor = Math.min(...possiveis.map(gasto));
    const { bit, n } = possiveis[0] === opcoes[0] && opcoes[0].n <= 8 ? opcoes[0] : possiveis.filter((k) => gasto(k) <= 1.05 * menor).pop() ?? opcoes[opcoes.length - 1];
    const alturaM = s.alturaMm / 1000;
    const passo = Math.max(5, Math.floor(Math.min(20, bCm, hCm, 1.2 * bit)));
    const perimetro = s.circular ? Math.PI * (bCm - 2 * c) : 2 * (bCm + hCm) - 8 * c;
    const niveis = Math.floor((alturaM * 100) / passo) + 1;
    // 18.2.4: barra a mais de 20 Øt do canto precisa de um gancho que a segure contra a flambagem.
    const internas = s.circular ? 0 : (n - 4) / 2;
    const soltas = Array.from({ length: internas }, (_, i) => Math.min(i + 1, internas - i) * (Math.max(b, h) / (internas + 1))).filter((d) => d > 2 * bt).length;
    return {
      cobrimentoMm: c * 10,
      camadas: [
        camada('longitudinal', bit, n, alturaM + (40 * bit) / 1000 + (aco.naFundacaoM ?? 0), null),
        camada('estribo', bt, niveis, (Math.max(0, perimetro) + 2 * ganchoCm(bt)) / 100, passo),
        ...(soltas ? [camada('gancho', bt, niveis * soltas, (Math.min(bCm, hCm) - 2 * c + 2 * ganchoCm(bt)) / 100, passo)] : []),
      ],
      descricao: `${n} Ø ${fmtBitola(bit)} + estribos Ø ${fmtBitola(bt)} c/${passo}${soltas ? ` + ${soltas} ${soltas === 1 ? 'gancho' : 'ganchos'}` : ''}`,
    };
  }
  if (aco.kind === 'VIGA') {
    const { perfil, dCm } = aco;
    const bCm = (secaoTValida(s)?.almaLarguraMm ?? s.larguraMm) / 10;
    const hCm = s.alturaMm / 10;
    const c = getCobrimentoNominalCm(hip.caa, 'viga');
    const LM = quant.comprimentoM;
    const asMin = taxaMinimaDeFlexao(hip.fckMpa) * bCm * hCm;
    // Até duas camadas, com 2 cm ou uma bitola entre barras.
    const cabem = (bit: number) => 2 * Math.max(2, Math.floor((bCm - 2 * c - (2 * bt) / 10 + Math.max(2, bit / 10)) / (bit / 10 + Math.max(2, bit / 10))));
    const camadas: CamadaDeArmadura[] = [];
    const linha = (papel: 'longitudinal' | 'superior', campo: 'inferior' | 'superior') => {
      const maior = Math.max(...perfil.map((p) => p[campo]));
      const total = Math.max(maior, maior > 0 ? asMin : 0);
      const bit = BITOLAS_LONGITUDINAIS_MM.find((k) => k >= hip.bitolaVigaMm && Math.ceil(total / areaDaBarraCm2(k) - 1e-9) <= cabem(k)) ?? BITOLAS_LONGITUDINAIS_MM[BITOLAS_LONGITUDINAIS_MM.length - 1];
      const area = areaDaBarraCm2(bit);
      const corridas = Math.max(2, Math.ceil((maior > 0 ? asMin : 0) / area - 1e-9));
      camadas.push(camada(papel, bit, corridas, LM + (2 * 30 * bit) / 1000, null));
      let reforco = 0;
      for (const t of trechosAcimaDe(perfil, campo, corridas * area, (dCm + bit) / 100)) {
        const n = Math.ceil((t.maior - corridas * area) / area - 1e-9);
        reforco = Math.max(reforco, n);
        camadas.push({ ...camada(papel === 'superior' ? 'reforco-superior' : 'reforco', bit, n, Math.max(t.ate - t.de, (76 * bit) / 1000), null), trechosM: [[t.de, t.ate]] });
      }
      return `${corridas} Ø ${fmtBitola(bit)}${reforco ? ` + até ${reforco} de reforço` : ''} ${papel === 'superior' ? 'sup.' : 'inf.'}`;
    };
    const textos = [linha('longitudinal', 'inferior'), linha('superior', 'superior')];
    if (hCm > 60) {
      // 17.3.5.2.3: 0,10 % da alma em cada face, a no máximo 20 cm.
      const n = 2 * Math.max(Math.ceil(dCm / 20) - 1, Math.ceil((0.001 * bCm * hCm) / areaDaBarraCm2(6.3)));
      camadas.push(camada('pele', 6.3, n, LM, null));
      textos.push(`${n} Ø 6,3 de pele`);
    }
    const maior = Math.max(...perfil.map((p) => p.estribo));
    const ramos = (bit: number) => 2 * areaDaBarraCm2(bit);
    const bit = [bt, 6.3, 8, 10].find((b) => b >= bt && ramos(b) / maior >= 7) ?? 10;
    const passo = Math.max(5, espacamentoDeEstribo({ bCm, dCm, fckMpa: hip.fckMpa, vdKn: 0, bitolaMm: bit }).adotadoCm);
    const perimetroM = (Math.max(0, 2 * (bCm + hCm) - 8 * c) + 2 * ganchoCm(bit)) / 100;
    const apertados = trechosAcimaDe(perfil, 'estribo', ramos(bit) / passo, 0);
    const apertadoM = Math.min(LM, apertados.reduce((t, k) => t + k.ate - k.de, 0));
    camadas.push(camada('estribo', bit, Math.floor(((LM - apertadoM) * 100) / passo) + 1, perimetroM, passo));
    let menor = passo;
    for (const t of apertados) {
      const p = Math.max(5, Math.floor(ramos(bit) / t.maior));
      menor = Math.min(menor, p);
      camadas.push({ ...camada('estribo', bit, Math.ceil(((t.ate - t.de) * 100) / p), perimetroM, p), trechosM: [[t.de, t.ate]] });
    }
    textos.push(`estribos Ø ${fmtBitola(bit)} c/${passo}${menor < passo ? ` (c/${menor} junto ao apoio)` : ''}`);
    return { cobrimentoMm: c * 10, camadas, descricao: textos.join(' + ') };
  }
  const bit = hip.bitolaLajeMm;
  const area = areaDaBarraCm2(bit);
  const hCm = s.alturaMm / 10;
  const maximo = Math.min(20, 2 * hCm);
  const passoPara = (as: number) => Math.max(5, Math.floor(Math.min(maximo, (area * 100) / Math.max(1e-6, as))));
  const passo = passoPara(Math.min(...aco.paineis.flatMap((p) => [p.asX, p.asY])));
  const base = (area * 100) / passo;
  // Painéis medidos no desenho podem passar um pouco da área da laje.
  const cobre = Math.min(1, quant.areaPlantaM2 / Math.max(1e-6, aco.paineis.reduce((t, p) => t + p.lx * p.ly, 0)));
  const somar = (itens: { as: number; larguraM: number; barraM: number }[]) => {
    const barras = itens.flatMap(({ as, larguraM, barraM }) => (as > 1e-6 ? [{ n: (as * larguraM * cobre) / area, barraM }] : []));
    const n = barras.reduce((t, b) => t + b.n, 0);
    return { n: Math.ceil(n), barraM: n > 0 ? barras.reduce((t, b) => t + b.n * b.barraM, 0) / Math.ceil(n) : 0 };
  };
  const reforco = somar(aco.paineis.flatMap((p) => [{ as: p.asX - base, larguraM: p.ly, barraM: p.lx }, { as: p.asY - base, larguraM: p.lx, barraM: p.ly }]));
  // Em cima do apoio a barra tem dobra nas pontas, do tamanho da espessura.
  const negativos = somar(aco.negativos.map((n) => ({ as: (area * 100) / passoPara(n.asCm2PorM), larguraM: n.apoioM, barraM: n.alcanceM + (hCm - 4) / 100 })));
  return {
    cobrimentoMm: getCobrimentoNominalCm(hip.caa, 'laje') * 10,
    camadas: [
      camada('malha', bit, 2, (quant.areaPlantaM2 * 100) / passo, passo),
      ...(reforco.n ? [camada('reforco', bit, reforco.n, reforco.barraM, null)] : []),
      ...(negativos.n ? [camada('negativo', bit, negativos.n, negativos.barraM, null)] : []),
    ],
    descricao: `malha inferior Ø ${fmtBitola(bit)} c/${passo}${reforco.n ? ` + ${reforco.n} de reforço` : ''}${negativos.n ? ` + ${negativos.n} sobre os apoios` : ''}`,
  };
}

/**
 * O esquema de UMA peça. `quant` traz o volume LÍQUIDO (já com sobreposição
 * descontada) — é o que o piso multiplica; a geometria do esquema sai da própria
 * peça (b, h, L), que é a forma antes de qualquer desconto. Com armadura MANUAL
 * (`hip.porPeca[uid]`), os números vêm dela e o automático só serve de régua
 * para os avisos. Com `calculado` (e sem manual), as barras são as do pré-dimensionamento.
 */
export function armaduraDaPeca(
  s: Structural, quant: Pick<QuantidadeEstrutural, 'volumeConcretoM3' | 'comprimentoM' | 'areaPlantaM2'>, hip: HipotesesDeArmadura, calculado?: AcoCalculado,
): ArmaduraDaPeca {
  const avisos: string[] = [];
  const camadas: CamadaDeArmadura[] = [];
  const fck = Math.max(15, hip.fckMpa);
  const fctmMpa = 0.3 * fck ** (2 / 3);
  const perda = 1 + Math.max(0, hip.perdaPct) / 100;
  const manual = armaduraManualDe(hip, s.uid);
  const doCalculo = !manual && calculado && 'aco' in calculado ? barrasDoCalculo(s, calculado.aco, quant, hip) : null;
  if (!manual && calculado && 'reprovada' in calculado) avisos.push(`não passa no pré-dimensionamento, aço estimado: ${calculado.reprovada}`);
  let descricao = '';
  let cobrimentoMm = 0;
  const n1 = (v: number | undefined, padrao: number) => (v != null && Number.isFinite(v) && v >= 1 ? Math.round(v) : padrao);
  const pos = (v: number | undefined, padrao: number) => (v != null && Number.isFinite(v) && v > 0 ? v : padrao);
  const abaixoDoMinimo = (asCm2: number, asMinCm2: number, oQue: string) => {
    if (asCm2 + 1e-9 < asMinCm2) avisos.push(`${oQue} abaixo do mínimo NBR 6118 (${asCm2.toFixed(2).replace('.', ',')} < ${asMinCm2.toFixed(2).replace('.', ',')} cm²)`);
  };

  if (doCalculo) {
    camadas.push(...doCalculo.camadas);
    ({ descricao, cobrimentoMm } = doCalculo);
  } else if (s.kind === 'PILAR') {
    const bCm = s.larguraMm / 10;
    const hCm = s.circular ? bCm : s.profundidadeMm / 10;
    const c = getCobrimentoNominalCm(hip.caa, 'pilar');
    cobrimentoMm = c * 10;
    const acCm2 = s.circular ? (Math.PI * bCm ** 2) / 4 : bCm * hCm;
    const asMin = 0.004 * acCm2;
    const nMin = s.circular ? 6 : 4;
    const bit = manual ? pos(manual.bitolaLongitudinalMm, hip.bitolaPilarMm) : hip.bitolaPilarMm;
    const n = manual ? n1(manual.nLongitudinal, nMin) : Math.max(nMin, Math.ceil(asMin / areaDaBarraCm2(bit)));
    const alturaM = s.alturaMm / 1000;
    camadas.push(camada('longitudinal', bit, n, alturaM + (40 * bit) / 1000, null));
    const bt = manual ? pos(manual.bitolaTransversalMm, hip.bitolaEstriboMm) : hip.bitolaEstriboMm;
    const sAuto = Math.max(5, Math.floor(Math.min(20, Math.min(bCm, hCm), 1.2 * bit)));
    const sCm = manual ? Math.max(1, Math.round(pos(manual.espacamentoTransversalCm, sAuto))) : sAuto;
    const nEst = Math.floor((alturaM * 100) / sCm) + 1;
    const perimetroCm = s.circular ? Math.PI * (bCm - 2 * c) : 2 * (bCm + hCm) - 8 * c;
    if (perimetroCm <= 0) avisos.push('seção menor que o cobrimento — estribo não fecha');
    camadas.push(camada('estribo', bt, nEst, (Math.max(0, perimetroCm) + 2 * ganchoCm(bt)) / 100, sCm));
    if (manual) {
      abaixoDoMinimo(n * areaDaBarraCm2(bit), asMin, 'armadura longitudinal');
      if (n < nMin) avisos.push(`menos de ${nMin} barras (mínimo da seção)`);
      if (sCm > sAuto) avisos.push(`estribo c/${sCm} acima do máximo da norma (${sAuto} cm)`);
    }
    descricao = `${n} Ø ${fmtBitola(bit)} + estribos Ø ${fmtBitola(bt)} c/${sCm}`;
  } else if (s.kind === 'VIGA' || s.kind === 'VIGA_FUNDACAO') {
    const secaoT = secaoTValida(s);
    const bCm = (secaoT ? secaoT.almaLarguraMm : s.larguraMm) / 10;
    const hCm = s.alturaMm / 10;
    const c = getCobrimentoNominalCm(hip.caa, 'viga');
    cobrimentoMm = c * 10;
    const bit = manual ? pos(manual.bitolaLongitudinalMm, hip.bitolaVigaMm) : hip.bitolaVigaMm;
    const bt = manual ? pos(manual.bitolaTransversalMm, hip.bitolaEstriboMm) : hip.bitolaEstriboMm;
    const dCm = hCm - c - bt / 10 - bit / 20;
    const asMin = rhoMinDeFlexao(fck) * bCm * hCm;
    const nInfAuto = Math.max(2, Math.ceil(asMin / areaDaBarraCm2(bit)));
    const nInf = manual ? n1(manual.nLongitudinal, nInfAuto) : nInfAuto;
    const LM = quant.comprimentoM;
    camadas.push(camada('longitudinal', bit, nInf, LM + (2 * 30 * bit) / 1000, null));
    const nSupAuto = s.kind === 'VIGA_FUNDACAO' ? Math.max(2, Math.ceil(Math.max(0.5 * nInfAuto * areaDaBarraCm2(bit), asMin) / areaDaBarraCm2(bit))) : 2;
    const bitSup = manual ? pos(manual.bitolaSuperiorMm, bit) : bit;
    const nSup = manual ? n1(manual.nSuperior, nSupAuto) : nSupAuto;
    camadas.push(camada('superior', bitSup, nSup, LM + (2 * 30 * bitSup) / 1000, null));
    // Estribos: taxa mínima transversal; s pelo Asw de DOIS ramos.
    const aswSMin = (0.2 * fctmMpa * bCm) / 500; // cm²/cm
    const sPorTaxa = (2 * areaDaBarraCm2(bt)) / Math.max(1e-6, aswSMin);
    const sAuto = Math.max(5, Math.floor(Math.min(30, 0.6 * Math.max(dCm, 1), sPorTaxa)));
    const sCm = manual ? Math.max(1, Math.round(pos(manual.espacamentoTransversalCm, sAuto))) : sAuto;
    const nEst = Math.floor((LM * 100) / sCm) + 1;
    const perimetroCm = 2 * (bCm + hCm) - 8 * c;
    if (perimetroCm <= 0) avisos.push('seção menor que o cobrimento — estribo não fecha');
    camadas.push(camada('estribo', bt, nEst, (Math.max(0, perimetroCm) + 2 * ganchoCm(bt)) / 100, sCm));
    if (manual) {
      abaixoDoMinimo(nInf * areaDaBarraCm2(bit), asMin, 'armadura inferior');
      if (sCm > sAuto) avisos.push(`estribo c/${sCm} acima do máximo da norma (${sAuto} cm)`);
    }
    descricao = `${nInf} Ø ${fmtBitola(bit)} inf. + ${nSup} Ø ${fmtBitola(bitSup)} sup. + estribos Ø ${fmtBitola(bt)} c/${sCm}`;
  } else if (s.kind === 'LAJE') {
    const hCm = s.alturaMm / 10;
    cobrimentoMm = getCobrimentoNominalCm(hip.caa, 'laje') * 10;
    const asMinPorM = rhoMinDeFlexao(fck) * 100 * hCm; // cm²/m por direção
    const bit = manual ? pos(manual.bitolaTransversalMm, hip.bitolaLajeMm) : hip.bitolaLajeMm;
    const sAuto = Math.max(5, Math.floor(Math.min(20, 2 * hCm, (areaDaBarraCm2(bit) * 100) / Math.max(1e-6, asMinPorM))));
    const sCm = manual ? Math.max(1, Math.round(pos(manual.espacamentoTransversalCm, sAuto))) : sAuto;
    const areaM2 = quant.areaPlantaM2;
    // Cada direção: (100 / s) barras por metro de largura, cada uma com 1 m por metro de comprimento → área × 100/s metros.
    const comprimentoPorDirecaoM = (areaM2 * 100) / sCm;
    camadas.push(camada('malha', bit, 2, comprimentoPorDirecaoM, sCm));
    if (manual) abaixoDoMinimo((areaDaBarraCm2(bit) * 100) / sCm, asMinPorM, 'malha (cm²/m)');
    descricao = `malha inferior Ø ${fmtBitola(bit)} c/${sCm} nas duas direções`;
    avisos.push('negativos de apoio fora do esquema — o piso da taxa cobre');
  } else if (s.kind === 'BLOCO_COROAMENTO') {
    const bCm = s.larguraMm / 10;
    const pCm = s.circular ? bCm : s.profundidadeMm / 10;
    const hCm = s.alturaMm / 10;
    const c = getCobrimentoNominalCm(hip.caa, 'sapata');
    cobrimentoMm = c * 10;
    const bit = manual ? pos(manual.bitolaLongitudinalMm, hip.bitolaBlocoMm) : hip.bitolaBlocoMm;
    const aphi = areaDaBarraCm2(bit);
    // Malha inferior: em cada direção, As,min = 0,15 % × (largura transversal) × h.
    const nBAuto = Math.max(3, Math.ceil((0.0015 * pCm * hCm) / aphi));
    const nPAuto = Math.max(3, Math.ceil((0.0015 * bCm * hCm) / aphi));
    const nAoLongoDeB = manual ? n1(manual.nLongitudinal, nBAuto) : nBAuto;
    const nAoLongoDeP = manual ? n1(manual.nSuperior, nPAuto) : nPAuto;
    const gancho = (10 * bit) / 10; // cm
    camadas.push(camada('malha', bit, nAoLongoDeB, (bCm - 2 * c + 2 * gancho) / 100, null));
    camadas.push(camada('malha', bit, nAoLongoDeP, (pCm - 2 * c + 2 * gancho) / 100, null));
    const bt = manual ? pos(manual.bitolaTransversalMm, 8) : 8;
    const sCm = manual ? Math.max(1, Math.round(pos(manual.espacamentoTransversalCm, 20))) : 20;
    const nEst = Math.floor((Math.max(bCm, pCm) * 1) / sCm) + 1;
    const perimetroCm = 2 * (Math.min(bCm, pCm) + hCm) - 8 * c;
    camadas.push(camada('estribo', bt, nEst, (Math.max(0, perimetroCm) + 2 * ganchoCm(bt)) / 100, sCm));
    if (manual) {
      abaixoDoMinimo(nAoLongoDeB * aphi, 0.0015 * pCm * hCm, 'malha ao longo da largura');
      abaixoDoMinimo(nAoLongoDeP * aphi, 0.0015 * bCm * hCm, 'malha ao longo da profundidade');
    }
    descricao = `malha inferior ${nAoLongoDeB} + ${nAoLongoDeP} Ø ${fmtBitola(bit)} + estribos Ø ${fmtBitola(bt)} c/${sCm}`;
    avisos.push('tirantes por carga fora do esquema — o piso da taxa cobre');
  } else {
    // ESTACA
    const dCm = s.larguraMm / 10;
    const c = getCobrimentoNominalCm(hip.caa, 'sapata');
    cobrimentoMm = c * 10;
    const bit = manual ? pos(manual.bitolaLongitudinalMm, hip.bitolaEstacaMm) : hip.bitolaEstacaMm;
    const acCm2 = (Math.PI * dCm ** 2) / 4;
    const as = 0.005 * acCm2;
    const nAuto = Math.max(6, Math.ceil(as / areaDaBarraCm2(bit)));
    const n = manual ? n1(manual.nLongitudinal, nAuto) : nAuto;
    const LM = s.alturaMm / 1000;
    const trechoM = hip.trechoArmadoDaEstacaM == null ? LM : Math.min(LM, Math.max(0, hip.trechoArmadoDaEstacaM));
    camadas.push(camada('longitudinal', bit, n, trechoM + (40 * bit) / 1000, null));
    const bt = manual ? pos(manual.bitolaTransversalMm, hip.bitolaEstriboMm) : hip.bitolaEstriboMm;
    const passoCm = manual ? Math.max(1, Math.round(pos(manual.espacamentoTransversalCm, 20))) : 20;
    const voltas = Math.floor((trechoM * 100) / passoCm) + 1;
    const perimetroCm = Math.PI * (dCm - 2 * c);
    if (perimetroCm <= 0) avisos.push('diâmetro menor que o cobrimento — espiral não fecha');
    camadas.push(camada('espiral', bt, voltas, Math.max(0, perimetroCm) / 100, passoCm));
    if (manual) {
      abaixoDoMinimo(n * areaDaBarraCm2(bit), as, 'armadura longitudinal');
      if (n < 6) avisos.push('menos de 6 barras (mínimo da estaca)');
    }
    descricao = `${n} Ø ${fmtBitola(bit)} no trecho armado de ${trechoM.toFixed(1).replace('.', ',')} m + espiral Ø ${fmtBitola(bt)} passo ${passoCm}`;
  }

  const kgBruto = camadas.reduce((acc, cm) => acc + cm.kg, 0);
  const kgEsquema = arredonda(kgBruto * perda, 2);
  const taxa = Math.max(0, taxaDeReferencia(s.kind, hip));
  const volume = Math.max(0, quant.volumeConcretoM3);
  const kgPiso = arredonda(taxa * volume, 2);
  // Manual e cálculo: valem as barras — o piso é régua do esquema mínimo.
  const origem: ArmaduraDaPeca['origem'] = manual ? 'MANUAL' : doCalculo ? 'CALCULO' : kgPiso > kgEsquema ? 'TAXA' : 'ESQUEMA';
  const kg = origem === 'TAXA' ? kgPiso : kgEsquema;
  if (origem === 'TAXA') avisos.unshift(`piso da taxa (${taxa} kg/m³) acima do esquema mínimo (${kgEsquema.toFixed(1).replace('.', ',')} kg)`);
  // A divisão por tipo de aço segue a proporção do esquema — o piso não sabe de bitola.
  const ca60Bruto = camadas.filter((cm) => cm.aco === 'CA-60').reduce((a, cm) => a + cm.kg, 0);
  const fracaoCa60 = kgBruto > 0 ? ca60Bruto / kgBruto : 0;
  const kgCa60 = arredonda(kg * fracaoCa60, 2);
  const kgCa50 = arredonda(kg - kgCa60, 2);
  return {
    structuralId: s.id,
    uid: s.uid,
    kind: s.kind,
    rotulo: s.rotulo?.trim() ?? '',
    volumeConcretoM3: volume,
    camadas,
    kgEsquema,
    kgPiso,
    kg,
    origem,
    kgCa50,
    kgCa60,
    taxaEfetivaKgM3: volume > 0 ? arredonda(kg / volume, 1) : 0,
    descricao,
    avisos,
    cobrimentoMm,
    secao: secaoDaPeca(s),
    comprimentoLongitudinalM: arredonda(
      camadas.filter((cm) => !ehTransversalPapel(cm.papel)).reduce((acc, cm) => acc + cm.n * cm.comprimentoUnitM, 0),
      2,
    ),
    comprimentoTransversalM: arredonda(
      camadas.filter((cm) => ehTransversalPapel(cm.papel)).reduce((acc, cm) => acc + cm.n * cm.comprimentoUnitM, 0),
      2,
    ),
  };
}

/** Estribo e espiral são a armadura TRANSVERSAL; barras, superiores e malha são a longitudinal. */
const ehTransversalPapel = (papel: string) => papel === 'estribo' || papel === 'espiral' || papel === 'gancho';

const cmTxt = (mm: number) => (mm / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** A seção como a prancha escreve: pilar/bloco b × h; viga b × h (alma na seção T); laje h; estaca Ø. */
export function secaoDaPeca(s: Structural): string {
  if (s.kind === 'LAJE') return `h ${cmTxt(s.alturaMm)} cm`;
  if (s.circular) return `Ø ${cmTxt(s.larguraMm)} cm`;
  if (s.kind === 'VIGA' || s.kind === 'VIGA_FUNDACAO') {
    const t = secaoTValida(s);
    return `${cmTxt(t ? t.almaLarguraMm : s.larguraMm)} × ${cmTxt(s.alturaMm)} cm`;
  }
  if (s.kind === 'BLOCO_COROAMENTO') return `${cmTxt(s.larguraMm)} × ${cmTxt(s.profundidadeMm)} × ${cmTxt(s.alturaMm)} cm`;
  return `${cmTxt(s.larguraMm)} × ${cmTxt(s.profundidadeMm)} cm`;
}

/** O aço do pré-dimensionamento com estas hipóteses. Vazio quando o estudo não o usa. */
export const acoDoEstudo = (model: BlueprintModel, hip: Pick<HipotesesDeArmadura, 'fckMpa' | 'caa' | 'preDimensionamento'>): ReadonlyMap<string, AcoCalculado> =>
  acoDoPreDimensionamento(model, { fckMpa: hip.fckMpa, caa: hip.caa, guardado: hip.preDimensionamento });

/**
 * A armadura de TODAS as peças do quantitativo, com os totais por família e por aço. O editor passa `calculado` pronto do
 * worker; os outros deixam calcular aqui.
 */
export function armaduraDoModelo(
  model: BlueprintModel, quant: Pick<Quantitativos, 'estruturas'>, hip: HipotesesDeArmadura, calculado: ReadonlyMap<string, AcoCalculado> = acoDoEstudo(model, hip),
): ArmaduraQuantificada {
  const porId = new Map((model.structures ?? []).map((s) => [s.id, s]));
  const pecas: ArmaduraDaPeca[] = [];
  for (const q of quant.estruturas) {
    const s = porId.get(q.structuralId);
    if (!s) continue;
    pecas.push(armaduraDaPeca(s, q, hip, calculado.get(s.id)));
  }
  const soma = (f: (p: ArmaduraDaPeca) => boolean, campo: 'kg' | 'volumeConcretoM3' | 'kgCa50' | 'kgCa60') =>
    arredonda(pecas.filter(f).reduce((a, p) => a + p[campo], 0), 3);
  const fam = (nome: ReturnType<typeof familiaDaPeca>) => (p: ArmaduraDaPeca) => familiaDaPeca(p.kind) === nome;
  const taxa = (kg: number, vol: number) => (vol > 0 ? arredonda(kg / vol, 1) : 0);
  const pilarKg = soma(fam('PILAR'), 'kg');
  const vigaKg = soma(fam('VIGA'), 'kg');
  const lajeKg = soma(fam('LAJE'), 'kg');
  const fundacaoKg = soma(fam('FUNDACAO'), 'kg');
  return {
    pecas,
    totais: {
      pilarKg,
      vigaKg,
      lajeKg,
      fundacaoKg,
      totalKg: arredonda(pilarKg + vigaKg + lajeKg + fundacaoKg, 3),
      ca50Kg: soma(() => true, 'kgCa50'),
      ca60Kg: soma(() => true, 'kgCa60'),
      taxaPilarKgM3: taxa(pilarKg, soma(fam('PILAR'), 'volumeConcretoM3')),
      taxaVigaKgM3: taxa(vigaKg, soma(fam('VIGA'), 'volumeConcretoM3')),
      taxaLajeKgM3: taxa(lajeKg, soma(fam('LAJE'), 'volumeConcretoM3')),
      taxaFundacaoKgM3: taxa(fundacaoKg, soma(fam('FUNDACAO'), 'volumeConcretoM3')),
    },
  };
}

/**
 * Completa um JSON parcial (a coluna `hipoteses` do estudo) com o padrão, campo
 * a campo, aceitando só valores válidos — o mesmo molde de
 * `hipotesesDaColuna` da elétrica.
 */
export function hipotesesDeArmaduraDaColuna(raw: unknown): HipotesesDeArmadura {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, padrao: number, min = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= min ? v : padrao);
  const em = <T,>(lista: readonly T[], v: unknown, padrao: T): T => (lista.includes(v as T) ? (v as T) : padrao);
  const P = HIPOTESES_ARMADURA_PADRAO;
  const trecho = r.trechoArmadoDaEstacaM;
  const preDimensionamento = preDimensionamentoDaColuna(r.preDimensionamento);
  return {
    fckMpa: em(FCKS_MPA, r.fckMpa, P.fckMpa),
    caa: em(CLASSES_DE_AGRESSIVIDADE, r.caa, P.caa),
    perdaPct: num(r.perdaPct, P.perdaPct),
    bitolaPilarMm: em(BITOLAS_LONGITUDINAIS_MM, r.bitolaPilarMm, P.bitolaPilarMm),
    bitolaVigaMm: em(BITOLAS_LONGITUDINAIS_MM, r.bitolaVigaMm, P.bitolaVigaMm),
    bitolaLajeMm: em(BITOLAS_LONGITUDINAIS_MM, r.bitolaLajeMm, P.bitolaLajeMm),
    bitolaBlocoMm: em(BITOLAS_LONGITUDINAIS_MM, r.bitolaBlocoMm, P.bitolaBlocoMm),
    bitolaEstacaMm: em(BITOLAS_LONGITUDINAIS_MM, r.bitolaEstacaMm, P.bitolaEstacaMm),
    bitolaEstriboMm: em(BITOLAS_DE_ESTRIBO_MM, r.bitolaEstriboMm, P.bitolaEstriboMm),
    trechoArmadoDaEstacaM: trecho === null ? null : num(trecho, P.trechoArmadoDaEstacaM ?? 6, 0.5),
    taxaPilarKgM3: num(r.taxaPilarKgM3, P.taxaPilarKgM3),
    taxaVigaKgM3: num(r.taxaVigaKgM3, P.taxaVigaKgM3),
    taxaLajeKgM3: num(r.taxaLajeKgM3, P.taxaLajeKgM3),
    taxaBlocoKgM3: num(r.taxaBlocoKgM3, P.taxaBlocoKgM3),
    taxaEstacaKgM3: num(r.taxaEstacaKgM3, P.taxaEstacaKgM3),
    ...(porPecaDaColuna(r.porPeca) ? { porPeca: porPecaDaColuna(r.porPeca)! } : {}),
    ...(preDimensionamento ? { preDimensionamento } : {}),
  };
}

/** `porPeca` saneado: só entradas com números válidos; vazio vira ausente. */
function porPecaDaColuna(raw: unknown): Record<string, ArmaduraManual> | null {
  if (!raw || typeof raw !== 'object') return null;
  const out: Record<string, ArmaduraManual> = {};
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
  for (const [uid, spec] of Object.entries(raw as Record<string, unknown>)) {
    if (!spec || typeof spec !== 'object') continue;
    const m = spec as Record<string, unknown>;
    const nLong = n(m.nLongitudinal);
    const bit = n(m.bitolaLongitudinalMm);
    const bt = n(m.bitolaTransversalMm);
    const sCm = n(m.espacamentoTransversalCm);
    if (nLong == null || bit == null || bt == null || sCm == null) continue;
    out[uid] = {
      nLongitudinal: Math.round(nLong),
      bitolaLongitudinalMm: bit,
      bitolaTransversalMm: bt,
      espacamentoTransversalCm: sCm,
      ...(n(m.nSuperior) != null ? { nSuperior: Math.round(n(m.nSuperior)!) } : {}),
      ...(n(m.bitolaSuperiorMm) != null ? { bitolaSuperiorMm: n(m.bitolaSuperiorMm)! } : {}),
    };
  }
  return Object.keys(out).length ? out : null;
}
