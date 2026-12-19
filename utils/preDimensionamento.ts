/**
 * PRÉ-DIMENSIONAMENTO — F2 do plano docs/planos/2026-12-17-pre-dimensionamento-estrutural.md.
 *
 * Das cargas (`descidaDeCargas.ts`) às seções: pilar, viga e laje maciça pela NBR 6118. Função pura; devolve a proposta e
 * os comandos, e quem aplica é a tela.
 *
 * ─── AS REGRAS DA ESCOLHA ───────────────────────────────────────────────────
 *
 * 1. Parte do que está desenhado e só cresce. Diminui apenas a peça que o próprio pré-dimensionamento aumentou antes e
 *    que ninguém editou depois (`aplicadas`), ou todas, com a hipótese ligada.
 * 2. O pilar fica embutido: cresce ao longo da parede, até porta, janela ou fim dela, e só depois engrossa.
 * 3. O pilar de baixo nunca sai menor que o de cima.
 * 4. Pavimento tipo: viga e laje do tipo respondem pelas cópias, com o maior esforço entre elas. O pilar é dividido em
 *    TRECHOS de andares (F3), e cada trecho leva a seção do andar mais carregado dele.
 * 5. O bloco de fundação e as estacas dele respondem à carga que chega ao pé do prédio (F4,
 *    `preDimensionamentoDaFundacao.ts`).
 *
 * Só carga vertical, sem vento nem estabilidade global. Não substitui o projeto estrutural com responsável técnico.
 */
import {
  contornoEmPlanta, pointInPolygon, pontaNaFaceDoPilar, pontaRecuada, recuoAteAFace, uidDaCopia,
  type BlueprintModel, type Command, type ElementUid, type ObjectId, type Point, type PontaNaFace, type SecaoNoAndar, type Structural,
} from './blueprintKernel';
import type { ClasseDeAgressividade } from './blueprintArmadura';
import { usoDoAmbiente } from './blueprintPrograma';
import {
  AREA_MINIMA_PILAR_CM2, LADO_MINIMO_ABSOLUTO_PILAR_CM, X_SOBRE_D_MAX, coeficientesDePlacaApoiada, fatorDeFlechaDiferida, flexaoSimples, gamaNDoPilar,
  inerciaEquivalente, inerciaFissurada, moduloSecanteKnCm2, momentoDeFissuracao, momentoResistenteComNormal, momentosDoPilar, taxaMinimaDeFlexao, vrd1, vrd2,
} from './concretoArmado';
import { estacasDoBloco } from './blueprintGrupoDeFundacao';
import { proximoNumeroDoRotulo } from './blueprintPilaresAutomaticos';
import { acoDaViga, acoDoPilar, minimosDaLaje, type AcoCalculado, type AcoDaPeca, type MomentoNaPonta } from './acoDoCalculo';
import { HIPOTESES_DE_CARGAS_PADRAO, descerCargas, type CargaNaViga, type DescidaDeCargas, type HipotesesDeCargas } from './descidaDeCargas';
import { blocosSeSobrepoem, dimensionarBloco, tipoDaEstaca, type BlocoDimensionado, type TipoDeEstaca } from './preDimensionamentoDaFundacao';
import { getCobrimentoNominalCm } from './structuralMath';

export interface LimitesDeSecao {
  pilarComprimentoMaxMm: number;
  pilarLarguraMaxMm: number;
  /** Aço máximo aceito ao escolher a seção do pilar, % da área. A norma admite 4 %; 2 % deixa folga para o projeto. */
  taxaMaximaDoPilarPct: number;
  vigaAlturaMaxMm: number;
  /** De quantos em quantos andares repetidos o pilar pode mudar de seção. */
  andaresPorTrecho: number;
  /** Libera diminuir peça desenhada ou importada. */
  permitirReduzir: boolean;
}

export const LIMITES_DE_SECAO_PADRAO: LimitesDeSecao = {
  pilarComprimentoMaxMm: 800,
  pilarLarguraMaxMm: 400,
  taxaMaximaDoPilarPct: 2,
  vigaAlturaMaxMm: 700,
  andaresPorTrecho: 4,
  permitirReduzir: false,
};

/** A geometria que o pré-dimensionamento decide. `centro` só no pilar e no bloco. */
export interface SecaoDaPeca {
  larguraMm: number;
  profundidadeMm: number;
  alturaMm: number;
  baseMm: number;
  centro?: Point;
}

/**
 * O que o último Aplicar fez na peça do desenho (ou na do tipo); `antes` igual a `depois` quando ela já atendia.
 * `porAndar`: pelo uid da cópia, onde saiu diferente.
 */
export interface SecaoAplicada {
  antes: SecaoDaPeca;
  depois: SecaoDaPeca;
  porAndar?: Record<ElementUid, SecaoDaPeca>;
  /** Bloco: o centro das estacas antes e depois. */
  estacas?: { antes: Point[]; depois: Point[] };
}

/** O que fica gravado no estudo. */
export interface PreDimensionamentoGuardado {
  cargas: HipotesesDeCargas;
  limites: LimitesDeSecao;
  /** Carga admissível de cada tipo de estaca, kN. Sem valor padrão: sai da sondagem. */
  capacidadeDaEstacaKn: Record<TipoDeEstaca, number>;
  /** Peças que mantêm a seção do desenho. */
  travadas: ElementUid[];
  aplicadas: Record<ElementUid, SecaoAplicada>;
  /** Assinatura do desenho e das hipóteses quando foi aplicado; diferente da atual = desatualizado. */
  assinatura: string | null;
  /**
   * O aço das peças em `aplicadas` vem do cálculo (F5). Ausente = aplicado antes de existir: o orçamento desses estudos
   * não muda sozinho.
   */
  usarAco?: boolean;
}

export const PRE_DIMENSIONAMENTO_PADRAO: PreDimensionamentoGuardado = {
  cargas: HIPOTESES_DE_CARGAS_PADRAO,
  limites: LIMITES_DE_SECAO_PADRAO,
  capacidadeDaEstacaKn: {},
  travadas: [],
  aplicadas: {},
  assinatura: null,
};

const ehObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** O que cada limite aceita. A tela usa as mesmas faixas. */
export const FAIXA_DOS_LIMITES: Record<Exclude<keyof LimitesDeSecao, 'permitirReduzir'>, readonly [number, number]> = {
  pilarComprimentoMaxMm: [190, 3000],
  pilarLarguraMaxMm: [140, 1000],
  taxaMaximaDoPilarPct: [0.4, 4],
  vigaAlturaMaxMm: [250, 2000],
  andaresPorTrecho: [1, 100],
};
/** Carga declarada em kN/m² ou kN/m³. */
export const CARGA_MAXIMA = 100;
/** Carga admissível de uma estaca, kN. */
export const FAIXA_DA_CAPACIDADE: readonly [number, number] = [10, 20000];

/**
 * O JSON guardado no estudo, completado com o padrão campo a campo; valor fora da faixa cai no padrão. `null` quando o
 * estudo nunca usou o pré-dimensionamento.
 */
export function preDimensionamentoDaColuna(raw: unknown): PreDimensionamentoGuardado | null {
  if (!ehObjeto(raw)) return null;
  const num = (v: unknown, padrao: number, [min, max]: readonly [number, number] = [0, CARGA_MAXIMA]) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : padrao);
  const sim = (v: unknown, padrao: boolean) => (typeof v === 'boolean' ? v : padrao);
  const c = ehObjeto(raw.cargas) ? raw.cargas : {};
  const l = ehObjeto(raw.limites) ? raw.limites : {};
  const porUso = ehObjeto(c.sobrecargaKnM2) ? c.sobrecargaKnM2 : {};
  const C = HIPOTESES_DE_CARGAS_PADRAO;
  const L = LIMITES_DE_SECAO_PADRAO;
  const secao = (v: unknown): SecaoDaPeca | null => {
    if (!ehObjeto(v) || ![v.larguraMm, v.profundidadeMm, v.alturaMm, v.baseMm].every((n) => Number.isSafeInteger(n))) return null;
    const p = v.centro;
    const centro = ehObjeto(p) && Number.isSafeInteger(p.x) && Number.isSafeInteger(p.y) ? { x: p.x as number, y: p.y as number } : null;
    return { larguraMm: v.larguraMm as number, profundidadeMm: v.profundidadeMm as number, alturaMm: v.alturaMm as number, baseMm: v.baseMm as number, ...(centro ? { centro } : {}) };
  };
  const aplicadas: PreDimensionamentoGuardado['aplicadas'] = {};
  for (const [uid, par] of Object.entries(ehObjeto(raw.aplicadas) ? raw.aplicadas : {})) {
    const antes = ehObjeto(par) ? secao(par.antes) : null;
    const depois = ehObjeto(par) ? secao(par.depois) : null;
    if (!antes || !depois) continue;
    const centros = (v: unknown): Point[] | null =>
      Array.isArray(v) && v.every((p) => ehObjeto(p) && Number.isSafeInteger(p.x) && Number.isSafeInteger(p.y)) ? v.map((p) => ({ x: p.x as number, y: p.y as number })) : null;
    const doBloco = ehObjeto(par) && ehObjeto(par.estacas) ? { antes: centros(par.estacas.antes), depois: centros(par.estacas.depois) } : null;
    const andares = Object.entries(ehObjeto(par) && ehObjeto(par.porAndar) ? par.porAndar : {}).flatMap(([nivel, v]) => {
      const sec = secao(v);
      return sec ? [[nivel, sec] as const] : [];
    });
    aplicadas[uid] = {
      antes, depois,
      ...(andares.length ? { porAndar: Object.fromEntries(andares) } : {}),
      ...(doBloco?.antes && doBloco.depois ? { estacas: { antes: doBloco.antes, depois: doBloco.depois } } : {}),
    };
  }
  return {
    cargas: {
      concretoKnM3: num(c.concretoKnM3, C.concretoKnM3),
      revestimentoKnM2: num(c.revestimentoKnM2, C.revestimentoKnM2),
      sobrecargaKnM2: Object.fromEntries(Object.entries(C.sobrecargaKnM2).map(([uso, v]) => [uso, num(porUso[uso], v)])) as HipotesesDeCargas['sobrecargaKnM2'],
      coberturaKnM2: num(c.coberturaKnM2, C.coberturaKnM2),
      paredeKnM3: num(c.paredeKnM3, C.paredeKnM3),
      cortinaKnM2: num(c.cortinaKnM2, C.cortinaKnM2),
      telhadoKnM2: num(c.telhadoKnM2, C.telhadoKnM2),
      escadaKnM2: num(c.escadaKnM2, C.escadaKnM2),
      sobrecargaEscadaKnM2: num(c.sobrecargaEscadaKnM2, C.sobrecargaEscadaKnM2),
      reduzirSobrecargaNosPilares: sim(c.reduzirSobrecargaNosPilares, C.reduzirSobrecargaNosPilares),
    },
    limites: {
      pilarComprimentoMaxMm: num(l.pilarComprimentoMaxMm, L.pilarComprimentoMaxMm, FAIXA_DOS_LIMITES.pilarComprimentoMaxMm),
      pilarLarguraMaxMm: num(l.pilarLarguraMaxMm, L.pilarLarguraMaxMm, FAIXA_DOS_LIMITES.pilarLarguraMaxMm),
      taxaMaximaDoPilarPct: num(l.taxaMaximaDoPilarPct, L.taxaMaximaDoPilarPct, FAIXA_DOS_LIMITES.taxaMaximaDoPilarPct),
      vigaAlturaMaxMm: num(l.vigaAlturaMaxMm, L.vigaAlturaMaxMm, FAIXA_DOS_LIMITES.vigaAlturaMaxMm),
      andaresPorTrecho: Math.round(num(l.andaresPorTrecho, L.andaresPorTrecho, FAIXA_DOS_LIMITES.andaresPorTrecho)),
      permitirReduzir: sim(l.permitirReduzir, L.permitirReduzir),
    },
    capacidadeDaEstacaKn: Object.fromEntries(Object.entries(ehObjeto(raw.capacidadeDaEstacaKn) ? raw.capacidadeDaEstacaKn : {}).filter((c): c is [string, number] => {
      const v = c[1];
      return typeof v === 'number' && v >= FAIXA_DA_CAPACIDADE[0] && v <= FAIXA_DA_CAPACIDADE[1];
    })),
    travadas: Array.isArray(raw.travadas) ? [...new Set(raw.travadas.filter((u): u is string => typeof u === 'string'))] : [],
    aplicadas,
    assinatura: typeof raw.assinatura === 'string' ? raw.assinatura : null,
    ...(typeof raw.usarAco === 'boolean' ? { usarAco: raw.usarAco } : {}),
  };
}

/** `PENDENTE`: falta um dado que só o usuário tem (a capacidade da estaca). */
export type SituacaoDaPeca = 'PASSA' | 'ATENCAO' | 'REPROVADA' | 'PENDENTE';

export interface PecaPreDimensionada {
  id: ObjectId;
  uid: ElementUid;
  levelId: ObjectId;
  kind: Structural['kind'];
  rotulo: string | null;
  /** As peças do desenho que esta representa, de baixo para cima: o tipo e as cópias, ou as de um trecho do pilar. */
  ids: ObjectId[];
  /** Pilar: kN no pé. Bloco: kN nas estacas. Viga: kN/m. Laje: kN/m². */
  carga: number;
  atual: SecaoDaPeca;
  proposta: SecaoDaPeca;
  /** Só no bloco: as estacas dele, no desenho e na proposta. */
  estacas?: { diametroMm: number; atuais: number; propostas: Point[] };
  muda: boolean;
  travada: boolean;
  situacao: SituacaoDaPeca;
  /** Uma frase curta. Vazio quando passa sem nada a dizer. */
  motivo: string;
  /** Só com `conferir`: o aço da peça que passou. */
  aco?: AcoDaPeca;
}

export interface ResultadoDoPreDimensionamento {
  pecas: PecaPreDimensionada[];
  comandos: Command[];
  /** Cargas com as seções propostas. */
  descida: DescidaDeCargas;
  /** `aplicadas` a gravar depois de aplicar. */
  aplicadas: PreDimensionamentoGuardado['aplicadas'];
}

export interface OpcoesDoPreDimensionamento {
  fckMpa: number;
  caa: ClasseDeAgressividade;
  guardado?: PreDimensionamentoGuardado;
  /** Não escolhe seção: confere a do desenho e calcula o aço. */
  conferir?: boolean;
}

const GAMA_F = 1.4;
/** Fator quase permanente de edifício residencial (NBR 6118:2014, Tabela 11.2). */
const PSI_2 = 0.3;
const MAX_VOLTAS = 6;
/** Folga entre o pilar e a porta ou janela, a mesma do lançamento automático. */
const FOLGA_DA_ABERTURA = 50;
const PASSO = 50;
const LARGURAS_DE_PILAR = [190, 250, 300, 350, 400, 500, 600];
const ESPESSURAS_DE_LAJE = [80, 100, 120, 150];
const LADO_MINIMO_DA_VIGA = 120;

const secaoDe = (s: Structural): SecaoDaPeca => ({
  larguraMm: s.larguraMm, profundidadeMm: s.profundidadeMm, alturaMm: s.alturaMm, baseMm: s.baseMm, ...(s.kind === 'PILAR' ? { centro: { ...s.pontos[0] } } : {}),
});
const mesmaSecao = (a: SecaoDaPeca, b: SecaoDaPeca) =>
  a.larguraMm === b.larguraMm && a.profundidadeMm === b.profundidadeMm && a.alturaMm === b.alturaMm && a.baseMm === b.baseMm && a.centro?.x === b.centro?.x && a.centro?.y === b.centro?.y;
const comSecao = (s: Structural, { centro, ...medidas }: SecaoDaPeca): Structural => ({ ...s, ...medidas, pontos: centro ? [{ ...centro }] : s.pontos });
const ehViga = (s: Structural) => s.kind === 'VIGA' || s.kind === 'VIGA_FUNDACAO';

/**
 * Os trechos do pilar num tipo com cópias, de baixo para cima: de `n` em `n` andares. A sobra menor que meio trecho fica
 * com o último, para não haver seção nova por causa de um andar só.
 */
function trechosDoPilar(andares: Structural[], cotaDe: (s: Structural) => number, n: number): Structural[][] {
  const ordem = [...andares].sort((a, b) => cotaDe(a) - cotaDe(b));
  const quantos = Math.max(1, Math.round(ordem.length / n));
  return Array.from({ length: quantos }, (_, i) => ordem.slice(i * n, i === quantos - 1 ? undefined : (i + 1) * n));
}

/** Os andares seguidos em que o pilar está desenhado com a mesma seção. */
function andaresDeMesmaSecao(andares: Structural[], cotaDe: (s: Structural) => number): Structural[][] {
  const trechos: Structural[][] = [];
  for (const s of [...andares].sort((a, b) => cotaDe(a) - cotaDe(b))) {
    const ultimo = trechos[trechos.length - 1];
    if (ultimo && mesmaSecao(secaoDe(ultimo[0]), secaoDe(s))) ultimo.push(s);
    else trechos.push([s]);
  }
  return trechos;
}

/** Medidas a tentar: a atual e, acima dela, os múltiplos de 5 cm. O primeiro degrau tem pelo menos 4 cm. */
function degraus(atual: number, maximo: number): number[] {
  const saida = [atual];
  for (let v = Math.ceil((atual + 40) / PASSO) * PASSO; v <= maximo; v += PASSO) saida.push(v);
  return saida;
}

// ─── Verificações ───────────────────────────────────────────────────────────

export interface Veredito { passa: boolean; motivo: string }
const PASSA: Veredito = { passa: true, motivo: '' };
const falha = (motivo: string): Veredito => ({ passa: false, motivo });
const cm = (v: number) => v.toFixed(1).replace('.', ',');

/** ∫ M·peso em [de, ate], com M do diagrama na combinação quase permanente (kN·m) e `peso` reto no trecho. */
function integrar(d: CargaNaViga['diagrama'], de: number, ate: number, peso: (x: number) => number): number {
  let total = 0;
  for (let i = 0; i + 1 < d.length; i++) {
    const a = d[i];
    const b = d[i + 1];
    const x0 = Math.max(de, a.x);
    const x1 = Math.min(ate, b.x);
    if (x1 - x0 <= 1e-9) continue;
    const ma = a.g + PSI_2 * a.q;
    const mb = b.g + PSI_2 * b.q;
    const f = (x: number) => (ma + ((x - a.x) / (b.x - a.x)) * (mb - ma)) * peso(x);
    total += ((x1 - x0) / 6) * (f(x0) + 4 * f((x0 + x1) / 2) + f(x1));
  }
  return total;
}

/** Altura útil da viga, cm: estribo e meia barra abaixo do cobrimento. */
const alturaUtilDaViga = (alturaMm: number, caa: ClasseDeAgressividade) => alturaMm / 10 - getCobrimentoNominalCm(caa, 'viga') - 1.3;

/** Vãos entre pilares (ou blocos) e os balanços das pontas. Ponta segurada por outra viga conta como apoio. */
function vaosDaViga(v: CargaNaViga): { de: number; ate: number; balanco: 'INICIO' | 'FIM' | null }[] {
  if (v.diagrama.length < 2) return [];
  const ini = v.diagrama[0].x;
  const fim = v.diagrama[v.diagrama.length - 1].x;
  const naPonta = (x: number) => x - ini < 0.05 || fim - x < 0.05;
  let apoios = v.apoios.filter((a) => a.em !== 'VIGA' || naPonta(a.x));
  // Sem dois apoios firmes, as vigas do meio do caminho são o que a segura.
  if (apoios.length < 2) apoios = v.apoios;
  const xs = apoios.map((a) => a.x).sort((a, b) => a - b);
  if (xs.length === 0) return [];
  const saida: ReturnType<typeof vaosDaViga> = [];
  if (xs[0] - ini > 0.3) saida.push({ de: ini, ate: xs[0], balanco: 'INICIO' });
  for (let i = 0; i + 1 < xs.length; i++) if (xs[i + 1] - xs[i] > 0.05) saida.push({ de: xs[i], ate: xs[i + 1], balanco: null });
  if (fim - xs[xs.length - 1] > 0.3) saida.push({ de: xs[xs.length - 1], ate: fim, balanco: 'FIM' });
  return saida;
}

export function verificarViga(p: { larguraMm: number; alturaMm: number; carga: CargaNaViga; phi: number; fckMpa: number; caa: ClasseDeAgressividade }): Veredito {
  const { carga, fckMpa } = p;
  const b = p.larguraMm / 10;
  const h = p.alturaMm / 10;
  const d = alturaUtilDaViga(p.alturaMm, p.caa);
  if (d <= 0) return falha('altura menor que o cobrimento');
  const mk = carga.diagrama.reduce((t, m) => Math.max(t, Math.abs(m.g + p.phi * m.q)), 0);
  const flexao = flexaoSimples({ bCm: b, dCm: d, mdKnCm: GAMA_F * mk * 100, fckMpa });
  if (!flexao || flexao.xSobreD > X_SOBRE_D_MAX) return falha('não passa na flexão');
  const total = carga.g + carga.q;
  const vd = GAMA_F * carga.vMaxKn * (total > 0 ? (carga.g + p.phi * carga.q) / total : 1);
  if (vd > vrd2({ bCm: b, dCm: d, fckMpa })) return falha('não passa no cortante');
  const ecs = moduloSecanteKnCm2(fckMpa);
  const ic = (b * h ** 3) / 12;
  const mr = momentoDeFissuracao({ alfa: 1.5, fckMpa, icCm4: ic, ytCm: h / 2 });
  for (const { de, ate, balanco } of vaosDaViga(carga)) {
    const meio = (de + ate) / 2;
    // Trabalhos virtuais. No vão: carga unitária no meio, flecha em relação à linha dos apoios. No balanço: na ponta.
    const mm = balanco === 'INICIO' ? integrar(carga.diagrama, de, ate, (x) => de - x)
      : balanco === 'FIM' ? integrar(carga.diagrama, de, ate, (x) => x - ate)
        : integrar(carga.diagrama, de, meio, (x) => (x - de) / 2) + integrar(carga.diagrama, meio, ate, (x) => (ate - x) / 2);
    const maiorMomento = (psi: number) => carga.diagrama.reduce((t, m) => (m.x >= de - 1e-6 && m.x <= ate + 1e-6 ? Math.max(t, Math.abs(m.g + psi * m.q)) : t), 0) * 100;
    const ma = maiorMomento(PSI_2);
    const as = Math.max(flexaoSimples({ bCm: b, dCm: d, mdKnCm: GAMA_F * maiorMomento(p.phi), fckMpa })?.asCm2 ?? 0, taxaMinimaDeFlexao(fckMpa) * b * h);
    const ie = inerciaEquivalente({ icCm4: ic, iiiCm4: inerciaFissurada({ bCm: b, dCm: d, asCm2: as, ecsKnCm2: ecs }), mrKnCm: mr, maKnCm: ma });
    // kN·m³ → kN·cm³: 10⁶.
    const flecha = ((mm * 1e6) / (ecs * ie)) * (1 + fatorDeFlechaDiferida());
    const limite = ((ate - de) * 100) / (balanco ? 125 : 250);
    if (flecha > limite) return falha(`flecha de ${cm(flecha)} cm, limite ${cm(limite)}`);
  }
  return PASSA;
}

export interface EsforcoNoPilar {
  nKn: number;
  comprimentoMm: number;
  /** Vigas que TERMINAM neste pilar: momento de engastamento perfeito, rigidez I/ℓ e direção. */
  extremas: { mEngKnM: number; rigidezCm3: number; u: { x: number; y: number }; vigaId?: ObjectId; x?: number; vaoM?: number }[];
  continuaAcima: boolean;
}

/** Lados em mm; `xMm` é o da largura, no eixo girado de `giroRad`. */
interface PilarAVerificar { xMm: number; yMm: number; giroRad: number; esforcos: readonly EsforcoNoPilar[]; fckMpa: number; caa: ClasseDeAgressividade }

const dLinhaDoPilar = (caa: ClasseDeAgressividade) => getCobrimentoNominalCm(caa, 'pilar') + 1.3;

/** Normal e momento de cálculo em cada andar, nas duas direções. */
function casosDoPilar(p: PilarAVerificar): { ladoCm: number; outroLadoCm: number; lambda: number; ndKn: number; mdKnCm: number; camadas: number }[] {
  const x = p.xMm / 10;
  const y = p.yMm / 10;
  const gamaN = gamaNDoPilar(Math.min(x, y));
  const dLinha = dLinhaDoPilar(p.caa);
  const [cos, sen] = [Math.cos(p.giroRad), Math.sin(p.giroRad)];
  return p.esforcos.flatMap((e) => {
    const nd = gamaN * GAMA_F * Math.max(0, e.nKn);
    const le = e.comprimentoMm / 10;
    return [[x, y, cos, sen], [y, x, -sen, cos]].map(([lado, outro, ex, ey]) => {
      const base = momentosDoPilar({ ladoCm: lado, outroLadoCm: outro, leCm: le, fckMpa: p.fckMpa, ndKn: nd });
      // 14.6.6.1 c, com a rigidez do pilar pela metade da altura (Figura 14.8).
      const rp = (outro * lado ** 3) / 12 / (le / 2);
      const me = GAMA_F * gamaN * Math.abs(e.extremas.reduce((t, v) => t + (v.mEngKnM * 100 * (v.u.x * ex + v.u.y * ey) * rp) / (v.rigidezCm3 + rp * (e.continuaAcima ? 2 : 1)), 0));
      return {
        ladoCm: lado, outroLadoCm: outro, lambda: base.lambda, ndKn: nd,
        // No meio da altura o momento de extremidade entra com αb = 0,4 (curvatura dupla, 15.8.2).
        mdKnCm: Math.max(base.mdTotKnCm, me, 0.4 * me + nd * base.e2Cm),
        camadas: lado <= outro ? 2 : Math.max(2, Math.ceil((lado - 2 * dLinha) / Math.min(40, 2 * outro)) + 1),
      };
    });
  });
}

export function verificarPilar(p: PilarAVerificar & { taxaMaximaPct: number }): Veredito {
  const x = p.xMm / 10;
  const y = p.yMm / 10;
  const menor = Math.min(x, y);
  if (menor < LADO_MINIMO_ABSOLUTO_PILAR_CM) return falha(`lado menor que ${LADO_MINIMO_ABSOLUTO_PILAR_CM} cm`);
  if (x * y < AREA_MINIMA_PILAR_CM2) return falha(`área menor que ${AREA_MINIMA_PILAR_CM2} cm²`);
  const asCm2 = (p.taxaMaximaPct / 100) * x * y;
  for (const { lambda, mdKnCm, ...caso } of casosDoPilar(p)) {
    if (lambda > 90) return falha(`esbelto demais (λ = ${lambda.toFixed(0)}, máximo 90)`);
    const mr = momentoResistenteComNormal({ ...caso, dLinhaCm: dLinhaDoPilar(p.caa), fckMpa: p.fckMpa, asCm2 });
    if (mr === null || mr < mdKnCm) return falha(`precisa de mais de ${p.taxaMaximaPct.toLocaleString('pt-BR')} % de aço`);
  }
  return PASSA;
}

/** Um painel da laje, em m. `apoiadoX` = há apoio nas duas pontas de `lx`. */
export interface PainelDeLaje {
  lx: number;
  ly: number;
  apoiadoX: boolean;
  apoiadoY: boolean;
  centro: { x: number; y: number };
  /** Os lados com apoio: o comprimento dele e um ponto logo depois, para saber se há laje do outro lado. */
  apoios: { comprimento: number; depois: { x: number; y: number } }[];
}

interface LajeAVerificar { alturaMm: number; gKnM2: number; qKnM2: number; painel: PainelDeLaje; garagem: boolean; fckMpa: number; caa: ClasseDeAgressividade }

/** Vão, carga e os coeficientes de momento (na direção do vão e na outra) e de flecha do painel. */
function esforcosDaLaje(p: LajeAVerificar) {
  const { painel } = p;
  const h = p.alturaMm / 10;
  const balanco = !painel.apoiadoX && !painel.apoiadoY;
  const d = h - getCobrimentoNominalCm(p.caa, 'laje') - 0.4;
  const umaDirecao = painel.apoiadoX !== painel.apoiadoY;
  const vao = umaDirecao ? (painel.apoiadoX ? painel.lx : painel.ly) : Math.min(painel.lx, painel.ly);
  // 6120:1980, 2.2.1.6: garagem com vão menor que 3 m.
  const carga = p.gKnM2 + (p.garagem ? Math.min(1.43, Math.max(1, 3 / vao)) : 1) * p.qKnM2;
  let [m, mNaOutra, w] = [1 / 8, 0, 5 / 384];
  if (balanco) [m, w] = [1 / 2, 1 / 8];
  else if (!umaDirecao) {
    const placa = coeficientesDePlacaApoiada(Math.min(5, Math.max(painel.lx, painel.ly) / vao));
    [m, mNaOutra, w] = [Math.max(placa.mx, placa.my), Math.min(placa.mx, placa.my), placa.flecha * (1 - 0.2 ** 2)];
  }
  // Balanço: γn da Tabela 13.2.
  const gama = GAMA_F * (balanco ? Math.max(1, 1.95 - 0.05 * h) : 1);
  return { h, d, balanco, umaDirecao, vao, carga, m, mNaOutra, w, gama };
}

export function verificarLaje(p: LajeAVerificar): Veredito {
  const { fckMpa } = p;
  const { h, d, balanco, vao, carga, m, w, gama } = esforcosDaLaje(p);
  const minimo = balanco || p.garagem ? 10 : 8;
  if (h < minimo) return falha(`mínimo de ${minimo} cm (13.2.4.1)`);
  const flexao = flexaoSimples({ bCm: 100, dCm: d, mdKnCm: gama * m * carga * vao ** 2 * 100, fckMpa });
  if (!flexao || flexao.xSobreD > X_SOBRE_D_MAX) return falha('não passa na flexão');
  const asCm2 = Math.max(flexao.asCm2, taxaMinimaDeFlexao(fckMpa) * 100 * h);
  if (gama * carga * (balanco ? vao : vao / 2) > vrd1({ bwCm: 100, dCm: d, asCm2, fckMpa })) return falha('não passa no cortante');
  const ecs = moduloSecanteKnCm2(fckMpa);
  const ic = (100 * h ** 3) / 12;
  const servico = p.gKnM2 + PSI_2 * p.qKnM2;
  const ie = inerciaEquivalente({
    icCm4: ic, iiiCm4: inerciaFissurada({ bCm: 100, dCm: d, asCm2, ecsKnCm2: ecs }),
    mrKnCm: momentoDeFissuracao({ alfa: 1.5, fckMpa, icCm4: ic, ytCm: h / 2 }), maKnCm: m * servico * vao ** 2 * 100,
  });
  // Faixa de 1 m: kN/m ÷ 100 = kN/cm.
  const flecha = ((w * (servico / 100) * (vao * 100) ** 4) / (ecs * ie)) * (1 + fatorDeFlechaDiferida());
  const limite = (vao * 100) / (balanco ? 125 : 250);
  if (flecha > limite) return falha(`flecha de ${cm(flecha)} cm, limite ${cm(limite)}`);
  return PASSA;
}

// ─── Painéis da laje ────────────────────────────────────────────────────────

interface P2 { x: number; y: number }
interface Segmento { a: P2; b: P2 }
function aoSegmento(s: Segmento, p: P2): { d: number; ux: number; uy: number } {
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const l = Math.hypot(dx, dy) || 1;
  const t = Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / (l * l)));
  return { d: Math.hypot(s.a.x + t * dx - p.x, s.a.y + t * dy - p.y), ux: dx / l, uy: dy / l };
}
/** Distância de `p` até o segmento na direção `u` (∞ = não cruza). */
function cruzar(s: Segmento, p: P2, ux: number, uy: number): number {
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const det = dx * uy - dy * ux;
  if (Math.abs(det) < 1e-9) return Infinity;
  const ax = s.a.x - p.x;
  const ay = s.a.y - p.y;
  const t = (dx * ay - dy * ax) / det;
  const k = (ux * ay - uy * ax) / det;
  return t > 1e-6 && k >= -0.02 && k <= 1.02 ? t : Infinity;
}

/**
 * Painéis entre apoios: dos pontos mais afastados das vigas, quanto a laje anda para cada lado até achar uma. Só os que
 * podem governar a espessura; com `todos`, também os pequenos, que contam no aço.
 */
export function paineisDaLaje(anel: readonly Point[], vigas: readonly Segmento[], todos = false): PainelDeLaje[] {
  if (anel.length < 3 || vigas.length === 0) return [];
  const pts = anel.map((p) => ({ x: p.x / 1000, y: p.y / 1000 }));
  const bordas: Segmento[] = pts.map((p, i) => ({ a: p, b: pts[(i + 1) % pts.length] }));
  const [x0, x1] = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x))];
  const [y0, y1] = [Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))];
  const passo = Math.max(0.25, Math.sqrt(((x1 - x0) * (y1 - y0)) / 4000));
  const pontos: (P2 & { d: number })[] = [];
  for (let x = x0 + passo / 2; x < x1; x += passo) {
    for (let y = y0 + passo / 2; y < y1; y += passo) {
      if (!pointInPolygon([...anel], { x: Math.round(x * 1000), y: Math.round(y * 1000) })) continue;
      pontos.push({ x, y, d: vigas.reduce((t, s) => Math.min(t, aoSegmento(s, { x, y }).d), Infinity) });
    }
  }
  pontos.sort((a, b) => b.d - a.d);
  const achados: { painel: PainelDeLaje; u: P2; x: [number, number]; y: [number, number] }[] = [];
  for (const p of pontos) {
    if (achados.length >= (todos ? 300 : 60) || (achados.length && p.d < (todos ? 0.4 : pontos[0].d * 0.5))) break;
    const coberto = achados.some(({ painel, u, x, y }) => {
      const ax = (p.x - painel.centro.x) * u.x + (p.y - painel.centro.y) * u.y;
      const ay = (p.y - painel.centro.y) * u.x - (p.x - painel.centro.x) * u.y;
      return ax > -x[0] && ax < x[1] && ay > -y[0] && ay < y[1];
    });
    if (coberto) continue;
    const perto = vigas.map((s) => aoSegmento(s, p)).sort((a, b) => a.d - b.d)[0];
    const lado = (ux: number, uy: number) => {
      const viga = Math.min(...vigas.map((s) => cruzar(s, p, ux, uy)));
      const borda = Math.min(...bordas.map((s) => cruzar(s, p, ux, uy)));
      const apoiado = viga <= borda + 0.35;
      return { ate: apoiado ? viga : borda, apoiado };
    };
    const [w, e, s, n] = [lado(-perto.ux, -perto.uy), lado(perto.ux, perto.uy), lado(perto.uy, -perto.ux), lado(-perto.uy, perto.ux)];
    if (![w, e, s, n].every((k) => Number.isFinite(k.ate))) continue;
    const apoiadoX = w.apoiado && e.apoiado;
    const apoiadoY = s.apoiado && n.apoiado;
    const [lx, ly] = [w.ate + e.ate, s.ate + n.ate];
    const temX = w.apoiado || e.apoiado;
    const temY = s.apoiado || n.apoiado;
    // Balanço: o vão é do apoio até a borda livre, na direção que tem apoio.
    const so = apoiadoX || apoiadoY || temX === temY ? null : temX ? lx : ly;
    const apoio = (k: { ate: number; apoiado: boolean }, ux: number, uy: number, comprimento: number) => (k.apoiado ? [{ comprimento, depois: { x: p.x + (k.ate + 0.4) * ux, y: p.y + (k.ate + 0.4) * uy } }] : []);
    const apoios = [...apoio(w, -perto.ux, -perto.uy, ly), ...apoio(e, perto.ux, perto.uy, ly), ...apoio(s, perto.uy, -perto.ux, lx), ...apoio(n, -perto.uy, perto.ux, lx)];
    achados.push({ painel: { lx: so ?? lx, ly: so ?? ly, apoiadoX, apoiadoY, centro: { x: p.x, y: p.y }, apoios }, u: { x: perto.ux, y: perto.uy }, x: [w.ate, e.ate], y: [s.ate, n.ate] });
  }
  return achados.map((a) => a.painel);
}

// ─── Espaço do pilar ────────────────────────────────────────────────────────

/** Até onde o pilar pode ir a partir do centro, em mm, para os dois lados de um eixo. */
interface Espaco { menos: number; mais: number }
interface LugarDoPilar {
  /** Ao longo do eixo local x (y). `null` = não há parede nessa direção. */
  x: Espaco | null;
  y: Espaco | null;
  /** Para onde engrossar quando o comprido é x (y): −1, +1 ou 0 (os dois lados). */
  engrossaX: -1 | 0 | 1;
  engrossaY: -1 | 0 | 1;
}

function lugarDoPilar(model: BlueprintModel, s: Structural): LugarDoPilar {
  const c = s.pontos[0];
  const rad = (s.rotacaoDeg * Math.PI) / 180;
  const eixoX = { x: Math.cos(rad), y: Math.sin(rad) };
  const eixoY = { x: -Math.sin(rad), y: Math.cos(rad) };
  const paredes = model.walls.filter((w) => w.levelId === s.levelId && !w.arco && w.fase !== 'DEMOLIR');
  const medir = (u: P2, meia: number, meiaTransversal: number): { espaco: Espaco; meiaParede: number } | null => {
    const trechos: { de: number; ate: number }[] = [];
    const vaos: { de: number; ate: number }[] = [];
    let meiaParede = 0;
    for (const w of paredes) {
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      if (L < 1) continue;
      const paralela = ((w.b.x - w.a.x) * u.x + (w.b.y - w.a.y) * u.y) / L;
      if (Math.abs(paralela) < 0.998) continue;
      if (Math.abs((w.a.y - c.y) * u.x - (w.a.x - c.x) * u.y) > w.thicknessMm / 2 + meiaTransversal - 20) continue;
      const a = (w.a.x - c.x) * u.x + (w.a.y - c.y) * u.y;
      const sinal = paralela > 0 ? 1 : -1;
      trechos.push({ de: Math.min(a, a + sinal * L), ate: Math.max(a, a + sinal * L) });
      for (const o of model.openings) {
        if (o.wallId !== w.id || o.fase === 'DEMOLIR') continue;
        const [p, q] = [a + sinal * o.offsetMm, a + sinal * (o.offsetMm + o.widthMm)];
        vaos.push({ de: Math.min(p, q) - FOLGA_DA_ABERTURA, ate: Math.max(p, q) + FOLGA_DA_ABERTURA });
      }
      meiaParede = Math.max(meiaParede, w.thicknessMm / 2);
    }
    // Só a parede que passa pelo pilar, emendada trecho a trecho.
    let [de, ate] = [-meia, meia];
    for (let mudou = true; mudou;) {
      mudou = false;
      for (const t of trechos) {
        if (t.ate < de - 100 || t.de > ate + 100 || (t.de >= de && t.ate <= ate)) continue;
        [de, ate] = [Math.min(de, t.de), Math.max(ate, t.ate)];
        mudou = true;
      }
    }
    if (ate - de < 2 * meia + 100) return null;
    for (const v of vaos) {
      if (v.ate > meia) ate = Math.min(ate, Math.max(meia, v.de));
      if (v.de < -meia) de = Math.max(de, Math.min(-meia, v.ate));
    }
    return { espaco: { menos: -de, mais: ate }, meiaParede };
  };
  const x = medir(eixoX, s.larguraMm / 2, s.profundidadeMm / 2);
  const y = medir(eixoY, s.profundidadeMm / 2, s.larguraMm / 2);
  // Parede externa: engrossa para o lado que tem ambiente.
  const espacos = model.spaces.filter((e) => e.levelId === s.levelId);
  const engrossa = (perp: P2, r: ReturnType<typeof medir>): -1 | 0 | 1 => {
    if (!r) return 0;
    const temAmbiente = (k: number) => {
      const p = { x: Math.round(c.x + perp.x * k * (r.meiaParede + 250)), y: Math.round(c.y + perp.y * k * (r.meiaParede + 250)) };
      return espacos.some((e) => pointInPolygon(e.ring, p) && !e.holes.some((h) => pointInPolygon(h, p)));
    };
    const [mais, menos] = [temAmbiente(1), temAmbiente(-1)];
    return mais === menos ? 0 : mais ? 1 : -1;
  };
  return { x: x?.espaco ?? null, y: y?.espaco ?? null, engrossaX: engrossa(eixoY, x), engrossaY: engrossa(eixoX, y) };
}

/** Retângulo do pilar no sistema local, a partir do centro de onde ele partiu. */
interface Ret { x0: number; x1: number; y0: number; y1: number }

/** Estica [de, ate] até `alvo`, meio a meio ou para `lado`, dentro do espaço (`null` = livre). `null` = não cabe. */
function esticar(de: number, ate: number, alvo: number, espaco: Espaco | null, lado: -1 | 0 | 1): [number, number] | null {
  const falta = alvo - (ate - de);
  if (falta <= 0) return [de, ate];
  const capMenos = espaco ? Math.max(0, espaco.menos + de) : Infinity;
  const capMais = espaco ? Math.max(0, espaco.mais - ate) : Infinity;
  if (capMenos + capMais < falta) return null;
  const quer = lado === 0 ? falta / 2 : lado > 0 ? 0 : falta;
  const menos = Math.min(capMenos, Math.max(falta - capMais, quer));
  return [de - menos, ate + falta - menos];
}

/**
 * O trecho que cresceu de `antes` para [de, ate], arredondado a múltiplo de 5 cm: para cima, se couber no espaço; senão,
 * para baixo, cortando do lado que cresceu. Nunca menor que `antes`.
 */
function arredondar([de0, ate0]: readonly [number, number], [de, ate]: readonly [number, number], espaco: Espaco | null): [number, number] {
  const lado = Math.round(ate - de);
  if (lado === Math.round(ate0 - de0) || lado % PASSO === 0) return [de, ate];
  const acima = esticar(de, ate, Math.ceil(lado / PASSO) * PASSO, espaco, 0);
  if (acima) return acima;
  const alvo = Math.floor(lado / PASSO) * PASSO;
  if (alvo < ate0 - de0) return [de0, ate0];
  const sobra = ate - de - alvo;
  const doInicio = Math.min(sobra, Math.max(0, de0 - de));
  return [de + doInicio, ate - (sobra - doInicio)];
}

// ─── Assinatura ─────────────────────────────────────────────────────────────

/** Muda quando muda algo que o cálculo lê. Serve só para dizer "desatualizado". */
export function assinaturaDoPreDimensionamento(model: BlueprintModel, o: { fckMpa: number; caa: string; guardado: Pick<PreDimensionamentoGuardado, 'cargas' | 'limites' | 'travadas' | 'capacidadeDaEstacaKn'> }): string {
  const capacidades = Object.entries(o.guardado.capacidadeDaEstacaKn).sort(([a], [b]) => (a < b ? -1 : 1));
  const texto = JSON.stringify([
    o.fckMpa, o.caa, o.guardado.cargas, o.guardado.limites, [...o.guardado.travadas].sort(),
    model.levels.map((l) => [l.uid, l.elevationMm, l.defaultHeightMm]),
    (model.structures ?? []).map((s) => [s.uid, s.kind, s.pontos, s.larguraMm, s.profundidadeMm, s.alturaMm, s.baseMm, s.rotacaoDeg, s.circular, s.secaoT, s.fase]),
    model.walls.map((w) => [w.uid, w.a, w.b, w.thicknessMm, w.heightMm, w.fase, !!w.cortina]),
    model.openings.map((a) => [a.uid, a.offsetMm, a.widthMm, a.sillMm, a.heightMm, a.fase]),
    (model.labels ?? []).map((l) => [l.uid, l.tipoDeAmbiente, l.uso, l.semPiso]),
    (model.stairs ?? []).map((e) => [e.uid, e.pontos]),
    (model.roofs ?? []).map((r) => [r.uid, r.pontos]),
    (model.terminais ?? []).filter((t) => t.tipoHidraulico === 'RESERVATORIO').map((t) => [t.uid, t.volumeL, t.at]),
    // Só quando há: a assinatura gravada antes da F4 continua valendo.
    ...(capacidades.length ? [capacidades] : []),
  ]);
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 33) + c) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`;
}

// ─── O cálculo ──────────────────────────────────────────────────────────────

export function preDimensionar(model: BlueprintModel, o: OpcoesDoPreDimensionamento): ResultadoDoPreDimensionamento {
  const guardado = o.guardado ?? PRE_DIMENSIONAMENTO_PADRAO;
  const { limites } = guardado;
  const todas = (model.structures ?? []).filter((s) => s.fase !== 'DEMOLIR');
  const porId = new Map(todas.map((s) => [s.id, s]));
  const cota = new Map(model.levels.map((l) => [l.id, l.elevationMm]));
  const baseDe = (s: Structural) => (cota.get(s.levelId) ?? 0) + s.baseMm;
  const topoDe = (s: Structural) => baseDe(s) + s.alturaMm;

  // ─── Quem responde por quem: a peça do tipo e as cópias dela ──────────────
  const porUid = new Map(todas.map((s) => [s.uid, s]));
  const membros = new Map<ObjectId, Structural[]>();
  const chefeDe = new Map<ObjectId, ObjectId>();
  /** A peça do tipo e o uid da cópia em que cada peça copiada está. */
  const origem = new Map<ObjectId, { tipo: Structural; andar: ElementUid; levelId: ObjectId }>();
  for (const n of model.levels) {
    if (n.tipoDeId !== undefined) continue;
    const copias = model.levels.filter((l) => l.tipoDeId === n.id);
    for (const s of todas) {
      if (s.levelId !== n.id || !(s.kind === 'PILAR' || s.kind === 'LAJE' || ehViga(s))) continue;
      const grupo = [s];
      for (const l of copias) {
        const copia = porUid.get(uidDaCopia(l.uid, s.uid));
        if (!copia) continue;
        grupo.push(copia);
        origem.set(copia.id, { tipo: s, andar: l.uid, levelId: l.id });
      }
      const trechos = s.kind !== 'PILAR' ? [grupo] : o.conferir ? andaresDeMesmaSecao(grupo, baseDe) : trechosDoPilar(grupo, baseDe, limites.andaresPorTrecho);
      for (const trecho of trechos) {
        membros.set(trecho[0].id, trecho);
        for (const m of trecho) chefeDe.set(m.id, trecho[0].id);
      }
    }
  }
  const chefes = todas.filter((s) => membros.has(s.id));

  // ─── De onde cada peça parte ──────────────────────────────────────────────
  const uidsTravados = new Set(guardado.travadas);
  const travada = (s: Structural) => o.conferir || s.fase === 'EXISTENTE' || (membros.get(s.id) ?? [s]).some((m) => uidsTravados.has(m.uid));
  const menorPossivel = (s: Structural, a: SecaoDaPeca): SecaoDaPeca => {
    if (s.kind === 'LAJE') return { ...a, alturaMm: Math.min(a.alturaMm, 80) };
    if (s.kind !== 'PILAR') {
      const alturaMm = Math.min(a.alturaMm, 300);
      return { ...a, alturaMm, baseMm: a.baseMm + a.alturaMm - alturaMm };
    }
    if (s.circular) return { ...a, larguraMm: Math.min(a.larguraMm, 250) };
    return a.larguraMm >= a.profundidadeMm ? { ...a, larguraMm: Math.min(a.larguraMm, 190) } : { ...a, profundidadeMm: Math.min(a.profundidadeMm, 190) };
  };
  const partida = new Map<ObjectId, SecaoDaPeca>();
  /** A seção de antes do último Aplicar, se ninguém editou a peça depois; senão a do desenho. */
  const propria = (m: Structural): SecaoDaPeca => {
    const o = origem.get(m.id);
    const aplicada = guardado.aplicadas[(o?.tipo ?? m).uid];
    const atual = secaoDe(m);
    return aplicada && mesmaSecao((o && aplicada.porAndar?.[o.andar]) ?? aplicada.depois, atual) ? aplicada.antes : atual;
  };
  const areaEmPlanta = (a: SecaoDaPeca) => a.larguraMm * a.profundidadeMm;
  for (const s of chefes) {
    // Trecho que mudou de tamanho desde o último Aplicar pode juntar andares de seção diferente: vale a maior.
    const sec = travada(s) ? secaoDe(s) : membros.get(s.id)!.map(propria).reduce((a, b) => (areaEmPlanta(b) > areaEmPlanta(a) ? b : a));
    partida.set(s.id, !travada(s) && limites.permitirReduzir ? menorPossivel(s, sec) : sec);
  }

  // ─── Pontas de viga que encostam em pilar ─────────────────────────────────
  //
  // O desenho para a viga na face do pilar. Quando ele muda de tamanho ou de lugar, a ponta acompanha a face.
  const pilares = todas.filter((s) => s.kind === 'PILAR');
  const vinculos: { viga: Structural; i: 0 | 1; pilar: Structural; ponta: PontaNaFace }[] = [];
  for (const viga of todas.filter(ehViga)) {
    for (const i of [0, 1] as const) {
      for (const pilar of pilares) {
        if (topoDe(pilar) < baseDe(viga) - 100 || baseDe(pilar) > topoDe(viga) + 100) continue;
        const ponta = pontaNaFaceDoPilar(viga, i, pilar);
        if (ponta) vinculos.push({ viga, i, pilar, ponta });
      }
    }
  }
  // ─── Fundação ─────────────────────────────────────────────────────────────
  //
  // Um bloco por vez, com as estacas e os pilares dele. No andar repetido, quem responde é o bloco do tipo.
  const copiada = new Set(model.levels.filter((l) => l.tipoDeId !== undefined).map((l) => l.id));
  const mesmosCentros = (a: readonly Point[], b: readonly Point[]) => {
    const chave = (pts: readonly Point[]) => pts.map((p) => `${p.x},${p.y}`).sort().join(';');
    return a.length === b.length && chave(a) === chave(b);
  };
  const blocos = todas.filter((s) => s.kind === 'BLOCO_COROAMENTO' && !copiada.has(s.levelId));
  // Em blocos sobrepostos no desenho, a estaca é do bloco de centro mais perto.
  const donoDaEstaca = new Map<ObjectId, { bloco: ObjectId; d: number }>();
  const candidatas = new Map(blocos.map((b) => [b.id, estacasDoBloco(model, b).filter((e) => e.fase !== 'DEMOLIR')]));
  for (const b of blocos) {
    for (const e of candidatas.get(b.id)!) {
      const d = Math.hypot(e.pontos[0].x - b.pontos[0].x, e.pontos[0].y - b.pontos[0].y);
      if (d < (donoDaEstaca.get(e.id)?.d ?? Infinity)) donoDaEstaca.set(e.id, { bloco: b.id, d });
    }
  }
  const fundacoes = blocos.map((bloco) => {
    const estacas = candidatas.get(bloco.id)!.filter((e) => donoDaEstaca.get(e.id)!.bloco === bloco.id);
    const anel = contornoEmPlanta(bloco);
    const noDesenho = { secao: { ...secaoDe(bloco), centro: { ...bloco.pontos[0] } }, estacas: estacas.map((e) => ({ ...e.pontos[0] })) };
    const ap = guardado.aplicadas[bloco.uid];
    const intocado = !travada(bloco) && ap?.estacas && mesmaSecao(ap.depois, noDesenho.secao) && mesmosCentros(ap.estacas.depois, noDesenho.estacas);
    const sobre = pilares.filter((p) => p.levelId === bloco.levelId && pointInPolygon(anel, p.pontos[0])).map((p) => p.id);
    const partida = intocado ? { secao: ap.antes, estacas: ap.estacas!.antes } : noDesenho;
    const { centro, ...medidas } = partida.secao;
    return {
      bloco, estacas, noDesenho, partida,
      pilares: sobre,
      cargaKn: 0,
      /** O bloco sobre o qual este cresceria. */
      barradoPor: null as Structural | null,
      // Começa no mesmo ponto antes e depois de aplicar, para a conta repetida dar o mesmo.
      proposta: { medidas: { ...medidas, centro: centro! }, estacas: partida.estacas, cargaKn: 0, situacao: 'PENDENTE', motivo: '' } as BlocoDimensionado,
    };
  });
  const secaoDoBloco = ({ medidas: { centro, ...m } }: BlocoDimensionado): SecaoDaPeca => ({ ...m, centro });

  const montar = (secoes: Map<ObjectId, SecaoDaPeca>): BlueprintModel => {
    const nova = new Map<ObjectId, Structural>();
    for (const s of chefes) {
      const sec = secoes.get(s.id)!;
      if (!travada(s)) for (const m of membros.get(s.id)!) if (!mesmaSecao(sec, secaoDe(m))) nova.set(m.id, comSecao(m, sec));
    }
    const recuos = new Map<string, number>();
    const pontos = new Map<ObjectId, Point[]>();
    const semEstas = new Set<ObjectId>();
    const estacasNovas: Structural[] = [];
    for (const { bloco, estacas, proposta } of fundacoes) {
      nova.set(bloco.id, comSecao(bloco, secaoDoBloco(proposta)));
      if (!estacas.length) continue;
      for (const e of estacas) semEstas.add(e.id);
      proposta.estacas.forEach((at, i) => estacasNovas.push({ ...estacas[0], id: `${bloco.id}:${i}`, pontos: [at], baseMm: estacas[0].baseMm + proposta.medidas.baseMm - bloco.baseMm }));
    }
    for (const { viga, i, pilar, ponta } of vinculos) {
      const novo = nova.get(pilar.id);
      const t = novo ? recuoAteAFace(ponta, novo) : null;
      if (t === null) continue;
      const k = `${viga.id}:${i}`;
      const recuo = Math.max(recuos.get(k) ?? -Infinity, t);
      recuos.set(k, recuo);
      const lista = pontos.get(viga.id) ?? viga.pontos.map((x) => ({ ...x }));
      lista[i] = pontaRecuada(ponta, recuo);
      pontos.set(viga.id, lista);
    }
    return {
      ...model,
      structures: (model.structures ?? []).filter((s) => !semEstas.has(s.id)).map((s) => {
        const base = nova.get(s.id) ?? s;
        const pts = pontos.get(s.id);
        return pts ? { ...base, pontos: pts } : base;
      }).concat(estacasNovas),
    };
  };

  // ─── O que só depende do desenho ──────────────────────────────────────────
  const lugares = new Map<ObjectId, LugarDoPilar>();
  const lugarDe = (s: Structural) => {
    let l = lugares.get(s.id);
    if (!l) lugares.set(s.id, (l = lugarDoPilar(model, comSecao(s, partida.get(s.id)!))));
    return l;
  };
  const etiquetas = new Map((model.labels ?? []).map((l) => [l.uid, l]));
  const garagens = model.spaces.filter((e) => {
    const et = e.labelUid ? etiquetas.get(e.labelUid) : undefined;
    return usoDoAmbiente(e.name, et?.tipoDeAmbiente, et?.uso) === 'GARAGEM';
  });
  /** Há garagem sobre esta peça, neste ponto (m)? */
  const sobGaragem = (s: Structural, p: P2) =>
    garagens.some((e) => Math.abs(cota.get(e.levelId)! - topoDe(s)) <= 500 && pointInPolygon(e.ring, { x: Math.round(p.x * 1000), y: Math.round(p.y * 1000) }));
  const paineis = new Map<ObjectId, PainelDeLaje[]>();
  /** Os pilares que nascem sobre cada um, de qualquer andar que ele represente. */
  const emCima = new Map<ObjectId, Set<ObjectId>>();
  for (const p of pilares) {
    for (const b of pilares) {
      const [cp, cb] = [chefeDe.get(p.id), chefeDe.get(b.id)];
      if (!cp || !cb || cp === cb || Math.abs(topoDe(b) - baseDe(p)) > 1000 || baseDe(b) >= baseDe(p) - 300) continue;
      if (Math.hypot(p.pontos[0].x - b.pontos[0].x, p.pontos[0].y - b.pontos[0].y) > 1500) continue;
      if (!pointInPolygon(contornoEmPlanta(b), p.pontos[0]) && !pointInPolygon(contornoEmPlanta(p), b.pontos[0])) continue;
      emCima.set(cb, (emCima.get(cb) ?? new Set()).add(cp));
    }
  }
  const pilaresDeCimaParaBaixo = chefes.filter((s) => s.kind === 'PILAR')
    .map((s) => ({ s, z: Math.max(...membros.get(s.id)!.map(topoDe)) })).sort((a, b) => b.z - a.z).map((k) => k.s);

  // ─── Voltas: carga → seção → carga ────────────────────────────────────────
  const secoes = new Map(partida);
  const vereditos = new Map<ObjectId, Veredito>();
  const acos = new Map<ObjectId, AcoDaPeca>();
  const guardarAco = (s: Structural, aco: AcoDaPeca | null) => {
    if (aco) acos.set(s.id, aco);
  };
  const cargas = new Map<ObjectId, number>();
  let desenho = montar(secoes);
  let descida = descerCargas(desenho, guardado.cargas);
  // Pilar fora do bloco, mas ainda apoiado nele: o que a descida de cargas achou.
  for (const f of fundacoes) {
    const apoiado = f.pilares.length ? null : descida.fundacoes.find((c) => c.blocoId === f.bloco.id)?.pilarId;
    if (apoiado) f.pilares = [apoiado];
  }
  let mudou = false;
  const guardar = (s: Structural, nova: SecaoDaPeca, v: Veredito) => {
    vereditos.set(s.id, v);
    if (mesmaSecao(nova, secoes.get(s.id)!)) return;
    secoes.set(s.id, nova);
    mudou = true;
  };
  /** A primeira medida que passa, ou a última tentada. */
  const menorQuePassa = (medidas: number[], conferir: (v: number) => Veredito): [number, Veredito] => {
    let saida: [number, Veredito] = [medidas[0], conferir(medidas[0])];
    for (const v of medidas.slice(1)) {
      if (saida[1].passa) break;
      saida = [v, conferir(v)];
    }
    return saida;
  };

  const dimensionarVigas = () => {
    const daViga = new Map(descida.vigas.map((v) => [v.id, v]));
    const pontas = o.conferir ? momentosNasPontas() : null;
    for (const s of chefes.filter(ehViga)) {
      const base = secoes.get(s.id)!;
      const esforcos = membros.get(s.id)!.flatMap((m) => daViga.get(m.id) ?? []);
      const L = Math.hypot(s.pontos[1].x - s.pontos[0].x, s.pontos[1].y - s.pontos[0].y) / 1000 || 1;
      cargas.set(s.id, Math.max(0, ...esforcos.map((e) => (e.g + e.q) / L)));
      const meio = { x: (s.pontos[0].x + s.pontos[1].x) / 2000, y: (s.pontos[0].y + s.pontos[1].y) / 2000 };
      const phi = membros.get(s.id)!.some((m) => sobGaragem(m, meio)) ? Math.min(1.43, Math.max(1, 5 / L)) : 1;
      const larguraMm = travada(s) || s.secaoT ? base.larguraMm : Math.max(LADO_MINIMO_DA_VIGA, base.larguraMm);
      const [alturaMm, v] = menorQuePassa(travada(s) ? [base.alturaMm] : degraus(base.alturaMm, limites.vigaAlturaMaxMm), (altura) => {
        for (const carga of esforcos) {
          const r = verificarViga({ larguraMm: s.secaoT?.almaLarguraMm ?? larguraMm, alturaMm: altura, carga, phi, fckMpa: o.fckMpa, caa: o.caa });
          if (!r.passa) return falha(`${r.motivo}: falta pilar no vão`);
        }
        return PASSA;
      });
      guardar(s, { ...base, larguraMm, alturaMm, baseMm: base.baseMm + base.alturaMm - alturaMm }, v);
      if (pontas && v.passa) {
        guardarAco(s, acoDaViga({
          larguraMm: s.secaoT?.almaLarguraMm ?? larguraMm, alturaMm, dCm: alturaUtilDaViga(alturaMm, o.caa), fckMpa: o.fckMpa, phi,
          esforcos: esforcos.map((carga) => ({ carga, vaos: vaosDaViga(carga), pontas: pontas.get(carga.id) ?? [] })),
        }));
      }
    }
  };

  const dimensionarLajes = () => {
    const daLaje = new Map(descida.lajes.map((l) => [l.id, l]));
    for (const s of chefes.filter((c) => c.kind === 'LAJE')) {
      const base = secoes.get(s.id)!;
      const esforcos = membros.get(s.id)!.flatMap((m) => daLaje.get(m.id) ?? []);
      if (!esforcos.length) continue;
      let lista = paineis.get(s.id);
      if (!lista) paineis.set(s.id, (lista = paineisDaLaje(s.pontos, esforcos[0].vigas, o.conferir)));
      const area = Math.abs(s.pontos.reduce((t, p, i) => {
        const k = s.pontos[(i + 1) % s.pontos.length];
        return t + p.x * k.y - k.x * p.y;
      }, 0)) / 2e6 || 1;
      const g = Math.max(...esforcos.map((e) => e.g)) / area;
      const q = Math.max(...esforcos.map((e) => e.q)) / area;
      cargas.set(s.id, g + q);
      if (lista.length === 0) {
        // Sem viga em volta não há painel: ou está no chão, ou é lisa, que esta versão não cobre.
        vereditos.set(s.id, esforcos[0].pilares.length ? falha('laje sem vigas: não verificada') : PASSA);
        continue;
      }
      const garagem = membros.get(s.id)!.some((m) => lista!.some((p) => sobGaragem(m, p.centro)));
      const [alturaMm, v] = menorQuePassa(travada(s) ? [base.alturaMm] : [base.alturaMm, ...ESPESSURAS_DE_LAJE.filter((e) => e > base.alturaMm)], (altura) => {
        const gKnM2 = g + (guardado.cargas.concretoKnM3 * (altura - base.alturaMm)) / 1000;
        for (const painel of lista!) {
          const r = verificarLaje({ alturaMm: altura, gKnM2, qKnM2: q, painel, garagem, fckMpa: o.fckMpa, caa: o.caa });
          if (r.passa) continue;
          const medida = painel.apoiadoX && painel.apoiadoY ? `vão de ${cm(painel.lx)} × ${cm(painel.ly)} m` : painel.apoiadoX || painel.apoiadoY ? `vão de ${cm(painel.apoiadoX ? painel.lx : painel.ly)} m` : `balanço de ${cm(Math.min(painel.lx, painel.ly))} m`;
          return falha(`${medida}, ${r.motivo}: falta viga`);
        }
        return PASSA;
      });
      guardar(s, { ...base, alturaMm }, v);
      if (o.conferir && v.passa) guardarAco(s, acoDaLaje(s, alturaMm, lista.map((painel) => ({ alturaMm, gKnM2: g, qKnM2: q, painel, garagem, fckMpa: o.fckMpa, caa: o.caa }))));
    }
  };

  const lajes = todas.filter((s) => s.kind === 'LAJE');
  const acoDaLaje = (s: Structural, alturaMm: number, doPainel: LajeAVerificar[]): AcoDaPeca => {
    const minimo = minimosDaLaje(alturaMm, o.fckMpa);
    const vizinhas = lajes.filter((l) => Math.abs(topoDe(l) - topoDe(s)) <= 100);
    const haLaje = (p: P2) => vizinhas.some((l) => pointInPolygon(l.pontos, { x: Math.round(p.x * 1000), y: Math.round(p.y * 1000) }));
    const negativos: Extract<AcoDaPeca, { kind: 'LAJE' }>['negativos'] = [];
    const saida = doPainel.map((p) => {
      const { painel } = p;
      const { d, balanco, umaDirecao, vao, carga, m, mNaOutra, gama } = esforcosDaLaje(p);
      const area = (coef: number) => flexaoSimples({ bCm: 100, dCm: d, mdKnCm: gama * coef * carga * vao ** 2 * 100, fckMpa: o.fckMpa })?.asCm2 ?? 0;
      const principal = Math.max(area(m), umaDirecao || balanco ? minimo.principal : minimo.duasDirecoes);
      const outra = umaDirecao || balanco ? minimo.secundaria(principal) : Math.max(area(mNaOutra), minimo.duasDirecoes);
      for (const a of painel.apoios) {
        // O positivo é o da placa apoiada. Sobre o apoio com laje dos dois lados, a mesma área por metro.
        const asCm2PorM = balanco ? principal : haLaje(a.depois) ? Math.max(principal, minimo.principal) : minimo.bordaSemContinuidade;
        negativos.push({ apoioM: a.comprimento, alcanceM: balanco ? vao * 2 : 0.25 * Math.min(painel.lx, painel.ly), asCm2PorM });
      }
      const noX = umaDirecao ? painel.apoiadoX : painel.lx <= painel.ly;
      // No balanço a barra principal é a de cima; embaixo fica só a secundária.
      return { lx: painel.lx, ly: painel.ly, asX: balanco ? outra : noX ? principal : outra, asY: balanco ? outra : noX ? outra : principal };
    });
    return { kind: 'LAJE', paineis: saida, negativos };
  };

  /** Por pilar, as vigas que terminam nele sem que outra siga do lado oposto. */
  const vigasDeExtremidade = (): Map<ObjectId, EsforcoNoPilar['extremas']> => {
    const peca = new Map(desenho.structures.map((s) => [s.id, s]));
    const eixo = (s: Structural) => {
      const L = Math.hypot(s.pontos[1].x - s.pontos[0].x, s.pontos[1].y - s.pontos[0].y) || 1;
      return { L: L / 1000, x: (s.pontos[1].x - s.pontos[0].x) / L, y: (s.pontos[1].y - s.pontos[0].y) / L };
    };
    const direcoes = new Map<ObjectId, P2[]>();
    for (const v of descida.vigas) {
      const u = eixo(peca.get(v.id)!);
      for (const a of v.apoios) {
        if (!a.pilarId) continue;
        const lista = direcoes.get(a.pilarId) ?? [];
        if (a.x > 0.5) lista.push({ x: -u.x, y: -u.y });
        if (a.x < u.L - 0.5) lista.push({ x: u.x, y: u.y });
        direcoes.set(a.pilarId, lista);
      }
    }
    const saida = new Map<ObjectId, EsforcoNoPilar['extremas']>();
    for (const v of descida.vigas) {
      const s = peca.get(v.id)!;
      const u = eixo(s);
      const firmes = v.apoios.filter((a) => a.em !== 'VIGA');
      const n = firmes.length;
      for (const [a, vizinho, sentido] of [[firmes[0], firmes[1], 1], [firmes[n - 1], firmes[n - 2], -1]] as const) {
        if (!a?.pilarId) continue;
        const para = { x: u.x * sentido, y: u.y * sentido };
        if ((direcoes.get(a.pilarId) ?? []).some((d) => d.x * para.x + d.y * para.y < -0.9)) continue;
        const vao = vizinho ? Math.abs(vizinho.x - a.x) : u.L;
        if (vao < 0.3) continue;
        const b = (s.secaoT?.almaLarguraMm ?? s.larguraMm) / 10;
        saida.set(a.pilarId, [...(saida.get(a.pilarId) ?? []), { mEngKnM: (((v.g + v.q) / u.L) * vao ** 2) / 12, rigidezCm3: (b * (s.alturaMm / 10) ** 3) / 12 / (vao * 100), u: para, vigaId: v.id, x: a.x, vaoM: vao }]);
      }
    }
    return saida;
  };
  /** Por viga, o momento que o pilar de extremidade devolve a ela (14.6.6.1 c). */
  const momentosNasPontas = (): Map<ObjectId, MomentoNaPonta[]> => {
    const saida = new Map<ObjectId, MomentoNaPonta[]>();
    const peca = new Map(desenho.structures.map((s) => [s.id, s]));
    const pisos = new Map(descida.pilares.map((p) => [p.id, p.pisos]));
    for (const [pilarId, extremas] of vigasDeExtremidade()) {
      const s = peca.get(pilarId)!;
      const [x, y] = s.circular ? [s.larguraMm / 10, s.larguraMm / 10].map((d) => (d * Math.sqrt(Math.PI)) / 2) : [s.larguraMm / 10, s.profundidadeMm / 10];
      const giro = (s.rotacaoDeg * Math.PI) / 180;
      for (const { mEngKnM, rigidezCm3, u, vigaId, x: ponto, vaoM } of extremas) {
        const [nx, ny] = [u.x * Math.cos(giro) + u.y * Math.sin(giro), u.y * Math.cos(giro) - u.x * Math.sin(giro)];
        const rp = (((y * x ** 3) * nx ** 2 + (x * y ** 3) * ny ** 2) / 12 / (s.alturaMm / 20)) * ((pisos.get(pilarId) ?? 1) > 1 ? 2 : 1);
        saida.set(vigaId!, [...(saida.get(vigaId!) ?? []), { x: ponto!, vaoM: vaoM!, mKnM: (mEngKnM * rp) / (rigidezCm3 + rp) }]);
      }
    }
    return saida;
  };

  const dimensionarPilares = () => {
    const doPilar = new Map(descida.pilares.map((p) => [p.id, p]));
    const extremas = vigasDeExtremidade();
    for (const s of pilaresDeCimaParaBaixo) {
      const base = secoes.get(s.id)!;
      const esforcos = membros.get(s.id)!.flatMap((m): EsforcoNoPilar[] => {
        const p = doPilar.get(m.id);
        return p ? [{ nKn: p.g + p.qReduzida, comprimentoMm: s.alturaMm, extremas: extremas.get(m.id) ?? [], continuaAcima: p.pisos > 1 }] : [];
      });
      cargas.set(s.id, Math.max(0, ...esforcos.map((e) => e.nKn)));
      const giroRad = (s.rotacaoDeg * Math.PI) / 180;
      const conferir = (xMm: number, yMm: number) => verificarPilar({ xMm, yMm, giroRad, esforcos, fckMpa: o.fckMpa, caa: o.caa, taxaMaximaPct: limites.taxaMaximaDoPilarPct });
      const aco = (xMm: number, yMm: number) =>
        acoDoPilar({ areaCm2: (xMm * yMm) / 100, dLinhaCm: dLinhaDoPilar(o.caa), fckMpa: o.fckMpa, casos: casosDoPilar({ xMm, yMm, giroRad, esforcos, fckMpa: o.fckMpa, caa: o.caa }) });
      if (s.circular) {
        // Pelo quadrado de mesma área.
        const lado = (d: number) => (d * Math.sqrt(Math.PI)) / 2;
        const [larguraMm, v] = menorQuePassa(travada(s) ? [base.larguraMm] : degraus(base.larguraMm, limites.pilarComprimentoMaxMm), (d) => conferir(lado(d), lado(d)));
        guardar(s, { ...base, larguraMm }, v);
        if (o.conferir && v.passa) guardarAco(s, aco(lado(larguraMm), lado(larguraMm)));
        continue;
      }
      if (travada(s)) {
        const v = conferir(base.larguraMm, base.profundidadeMm);
        guardar(s, base, v);
        if (o.conferir && v.passa) guardarAco(s, aco(base.larguraMm, base.profundidadeMm));
        continue;
      }
      const c0 = partida.get(s.id)!.centro!;
      const [cos, sen] = [Math.cos(giroRad), Math.sin(giroRad)];
      const local = (p: Point): P2 => ({ x: (p.x - c0.x) * cos + (p.y - c0.y) * sen, y: (p.y - c0.y) * cos - (p.x - c0.x) * sen });
      const m = local(base.centro!);
      const lugar = lugarDe(s);
      const antes: Ret = { x0: m.x - base.larguraMm / 2, x1: m.x + base.larguraMm / 2, y0: m.y - base.profundidadeMm / 2, y1: m.y + base.profundidadeMm / 2 };
      const ret = { ...antes };
      // O de baixo cobre o de cima, até onde houver espaço.
      for (const id of emCima.get(s.id) ?? []) {
        const acima = porId.get(id)!;
        const sec = secoes.get(id)!;
        if (acima.circular || mesmaSecao(sec, partida.get(id)!)) continue;
        const cantos = contornoEmPlanta(comSecao(acima, sec)).map(local);
        const limitar = (v: number, e: Espaco | null) => (e ? Math.max(-e.menos, Math.min(e.mais, v)) : v);
        ret.x0 = Math.min(ret.x0, limitar(Math.min(...cantos.map((k) => k.x)), lugar.x));
        ret.x1 = Math.max(ret.x1, limitar(Math.max(...cantos.map((k) => k.x)), lugar.x));
        ret.y0 = Math.min(ret.y0, limitar(Math.min(...cantos.map((k) => k.y)), lugar.y));
        ret.y1 = Math.max(ret.y1, limitar(Math.max(...cantos.map((k) => k.y)), lugar.y));
      }
      [ret.x0, ret.x1] = arredondar([antes.x0, antes.x1], [ret.x0, ret.x1], lugar.x);
      [ret.y0, ret.y1] = arredondar([antes.y0, antes.y1], [ret.y0, ret.y1], lugar.y);
      const w0 = Math.round(ret.x1 - ret.x0);
      const h0 = Math.round(ret.y1 - ret.y0);
      // Cresce no lado maior; no quadrado, ao longo da parede que houver (ou nas duas direções).
      const eixos: ('x' | 'y')[] = Math.abs(w0 - h0) > 20 ? [w0 > h0 ? 'x' : 'y'] : lugar.x && !lugar.y ? ['x'] : lugar.y && !lugar.x ? ['y'] : ['x', 'y'];
      let escolhido = { ret, v: conferir(w0, h0), area: w0 * h0 };
      const curto0 = Math.min(w0, h0);
      const longo0 = Math.max(w0, h0);
      busca: for (const largura of [curto0, ...LARGURAS_DE_PILAR.filter((l) => l > curto0 + 20 && l <= limites.pilarLarguraMaxMm)]) {
        for (const comprimento of degraus(longo0, limites.pilarComprimentoMaxMm)) {
          if (escolhido.v.passa) break busca;
          for (const eixo of eixos) {
            const x = eixo === 'x' ? esticar(ret.x0, ret.x1, comprimento, lugar.x, 0) : esticar(ret.x0, ret.x1, largura, null, lugar.engrossaY);
            const y = eixo === 'y' ? esticar(ret.y0, ret.y1, comprimento, lugar.y, 0) : esticar(ret.y0, ret.y1, largura, null, lugar.engrossaX);
            if (!x || !y) continue;
            const [w, h] = [Math.round(x[1] - x[0]), Math.round(y[1] - y[0])];
            const v = conferir(w, h);
            if (v.passa || w * h > escolhido.area) escolhido = { ret: { x0: x[0], x1: x[1], y0: y[0], y1: y[1] }, v, area: w * h };
            if (v.passa) break busca;
          }
        }
      }
      const r = escolhido.ret;
      const [mx, my] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
      const [larguraMm, profundidadeMm] = [Math.round(r.x1 - r.x0), Math.round(r.y1 - r.y0)];
      const parado = larguraMm === base.larguraMm && profundidadeMm === base.profundidadeMm && Math.hypot(mx - m.x, my - m.y) < 1;
      guardar(s, parado ? base : { ...base, larguraMm, profundidadeMm, centro: { x: Math.round(c0.x + mx * cos - my * sen), y: Math.round(c0.y + mx * sen + my * cos) } }, escolhido.v);
    }
  };

  /** Depois dos pilares: o bloco acompanha a seção proposta. */
  const dimensionarFundacoes = () => {
    if (!fundacoes.length) return;
    const chega = new Map(descida.fundacoes.map((f) => [f.blocoId, f.g + f.qReduzida]));
    const comPilar = new Map(montar(secoes).structures.map((s) => [s.id, s]));
    /** `nivel`: 0 cresce o que precisar; 1 só acompanha o pilar; 2 fica como está. */
    const dimensionar = (f: (typeof fundacoes)[number], nivel: number): BlocoDimensionado => {
      const { bloco, estacas, partida: p } = f;
      const tipos = new Set(estacas.map(tipoDaEstaca));
      const capacidadeKn = tipos.size === 1 ? guardado.capacidadeDaEstacaKn[[...tipos][0]] ?? null : null;
      const r = dimensionarBloco({
        bloco: comSecao(bloco, p.secao), estacas: p.estacas, diametroMm: estacas[0]?.larguraMm ?? 0, pilares: f.pilares.map((id) => comPilar.get(id)!),
        cargaKn: f.cargaKn, capacidadeKn, concretoKnM3: guardado.cargas.concretoKnM3, travado: nivel === 2 || travada(bloco) || tipos.size > 1, mesmaQuantidade: nivel === 1,
      });
      return tipos.size > 1 ? { ...r, situacao: 'ATENCAO', motivo: 'Estacas de medidas diferentes no mesmo bloco: não verificado.' } : r;
    };
    const novas = fundacoes.map((f) => {
      f.cargaKn = chega.get(f.bloco.id) ?? 0;
      f.barradoPor = null;
      const nova = dimensionar(f, 0);
      return { f, nova, nivel: 0, anel: contornoEmPlanta(comSecao(f.bloco, secaoDoBloco(nova))) };
    });
    // Um bloco não cresce sobre outro: os dois mantêm a quantidade de estacas, para quem projeta unir.
    const parou = (x: (typeof novas)[number]) => x.nivel === 2 || mesmaSecao(secaoDoBloco(x.nova), x.f.partida.secao);
    for (let barrou = true; barrou; ) {
      barrou = false;
      for (const a of novas) {
        if (parou(a)) continue;
        const vizinho = novas.find((b) => b !== a && b.f.bloco.levelId === a.f.bloco.levelId && blocosSeSobrepoem(a.anel, b.anel));
        if (!vizinho) continue;
        for (const [x, outro] of [[a, vizinho], [vizinho, a]] as const) {
          if (parou(x)) continue;
          x.f.barradoPor = outro.f.bloco;
          x.nova = dimensionar(x.f, ++x.nivel);
          x.anel = contornoEmPlanta(comSecao(x.f.bloco, secaoDoBloco(x.nova)));
        }
        barrou = true;
      }
    }
    for (const { f, nova } of novas) {
      if (!mesmaSecao(secaoDoBloco(f.proposta), secaoDoBloco(nova)) || !mesmosCentros(f.proposta.estacas, nova.estacas)) mudou = true;
      f.proposta = nova;
    }
  };

  // Os pilares só entram com vigas e lajes assentadas: viga ainda baixa é pouco rígida, joga momento demais no pilar, e
  // ele cresceria à toa, porque aqui nada encolhe de uma volta para a outra.
  for (let volta = 0, comPilares = false; volta < MAX_VOLTAS; volta++) {
    mudou = false;
    dimensionarVigas();
    dimensionarLajes();
    if (comPilares || !mudou || volta >= MAX_VOLTAS / 2) {
      comPilares = true;
      dimensionarPilares();
      if (!o.conferir) dimensionarFundacoes();
    }
    if (!mudou) break;
    desenho = montar(secoes);
    descida = descerCargas(desenho, guardado.cargas);
  }

  // ─── A saída ──────────────────────────────────────────────────────────────
  const mudancas = new Map<ObjectId, Extract<Command, { type: 'SetStructuralSections' }>['pecas'][number]>();
  const aplicadas: PreDimensionamentoGuardado['aplicadas'] = {};
  const repetidos = new Set(descida.pendencias.filter((p) => p.tipo === 'FUNDACAO_REPETIDA').flatMap((p) => p.ids));
  /** Quantos andares de cima levaram uma cópia deste bloco. */
  const copiasNoAr = (b: Structural) => model.levels.filter((l) => l.tipoDeId === b.levelId && repetidos.has(porUid.get(uidDaCopia(l.uid, b.uid))?.id ?? '')).length;
  const doDesenho = new Map<ObjectId, string>();
  for (const p of descida.pendencias) {
    if (!['VIGA_EM_BALANCO', 'TRANSICAO', 'ARRANCAMENTO', 'PILAR_SEM_APOIO', 'VIGA_SEM_APOIO', 'LAJE_SEM_APOIO'].includes(p.tipo)) continue;
    for (const id of p.ids) doDesenho.set(chefeDe.get(id) ?? id, p.texto);
  }
  const paredeDe = new Map(model.walls.map((w) => [w.id, w]));
  const desceSobreVao = (s: Structural, baseMm: number) => model.openings.some((a) => {
    const w = paredeDe.get(a.wallId);
    if (!w || w.levelId !== s.levelId || a.sillMm + a.heightMm <= baseMm) return false;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    const t = (a.offsetMm + a.widthMm / 2) / L;
    const d = aoSegmento({ a: s.pontos[0], b: s.pontos[1] }, { x: w.a.x + (w.b.x - w.a.x) * t, y: w.a.y + (w.b.y - w.a.y) * t });
    return d.d < (s.larguraMm + w.thicknessMm) / 2 && Math.abs((w.b.x - w.a.x) * d.ux + (w.b.y - w.a.y) * d.uy) / L > 0.98;
  });
  const passaDaParede = (s: Structural, sec: SecaoDaPeca) => {
    const [antes, depois] = [Math.min(s.larguraMm, s.profundidadeMm), Math.min(sec.larguraMm, sec.profundidadeMm)];
    return depois > antes && model.walls.some((w) => w.levelId === s.levelId && depois > w.thicknessMm + 5 && antes <= w.thicknessMm + 5 && aoSegmento(w, s.pontos[0]).d < w.thicknessMm / 2);
  };
  /** A seção final de cada peça do desenho. */
  const final = (m: Structural): SecaoDaPeca => {
    const chefe = porId.get(chefeDe.get(m.id)!)!;
    return travada(chefe) ? secaoDe(m) : secoes.get(chefe.id)!;
  };
  const copias = new Map<ObjectId, Structural[]>();
  for (const m of todas) {
    const o = origem.get(m.id);
    if (o) copias.set(o.tipo.id, [...(copias.get(o.tipo.id) ?? []), m]);
  }
  // Um comando por peça própria; as cópias seguem o tipo, e o pilar leva junto a seção dos andares que saem diferentes.
  for (const s of todas) {
    if (!membros.has(chefeDe.get(s.id) ?? '') || origem.has(s.id)) continue;
    const nova = final(s);
    const andares = s.kind === 'PILAR' ? (copias.get(s.id) ?? []).filter((m) => !mesmaSecao(final(m), nova)) : [];
    const livre = [s, ...(copias.get(s.id) ?? [])].some((m) => !travada(porId.get(chefeDe.get(m.id)!)!));
    if (s.fase !== 'EXISTENTE') {
      aplicadas[s.uid] = { antes: livre ? propria(s) : nova, depois: nova, ...(andares.length ? { porAndar: Object.fromEntries(andares.map((m) => [origem.get(m.id)!.andar, final(m)])) } : {}) };
    }
    const porAndar = andares.map((m): SecaoNoAndar => {
      const f = final(m);
      return { levelId: origem.get(m.id)!.levelId, larguraMm: f.larguraMm, profundidadeMm: f.profundidadeMm, dx: f.centro!.x - nova.centro!.x, dy: f.centro!.y - nova.centro!.y };
    });
    const chave = (a: readonly SecaoNoAndar[]) => a.map((x) => [x.levelId, x.larguraMm, x.profundidadeMm, x.dx, x.dy].join()).sort().join(';');
    if (mesmaSecao(secaoDe(s), nova) && chave(porAndar) === chave(s.porAndar ?? [])) continue;
    const { centro, ...medidas } = nova;
    mudancas.set(s.id, { structuralId: s.id, ...medidas, ...(centro ? { pontos: [centro] } : {}), ...(porAndar.length || s.porAndar ? { porAndar } : {}) });
  }
  // Fundação: a estaca que já existe muda de lugar e mantém o uid; só o que falta é criado, e só o que sobra é apagado.
  const trocaDeEstacas: Command[] = [];
  let proximaEstaca = proximoNumeroDoRotulo(model, 'E');
  const aneis = fundacoes.map((f) => ({ f, anel: contornoEmPlanta(comSecao(f.bloco, secaoDoBloco(f.proposta))) }));
  const dosBlocos = aneis.map(({ f, anel }): PecaPreDimensionada => {
    const { bloco, estacas, noDesenho, partida: p, proposta } = f;
    const secao = secaoDoBloco(proposta);
    const mudaSecao = !mesmaSecao(noDesenho.secao, secao);
    const muda = mudaSecao || !mesmosCentros(noDesenho.estacas, proposta.estacas);
    if (mudaSecao) {
      const { centro, ...medidas } = secao;
      mudancas.set(bloco.id, { structuralId: bloco.id, ...medidas, pontos: [centro!] });
    }
    if (muda && estacas.length) {
      const desce = secao.baseMm - bloco.baseMm;
      const livres = [...proposta.estacas];
      const semLugar = estacas.filter((e) => {
        const i = livres.findIndex((q) => q.x === e.pontos[0].x && q.y === e.pontos[0].y);
        if (i >= 0) livres.splice(i, 1);
        if (i >= 0 && desce) mudancas.set(e.id, { structuralId: e.id, baseMm: e.baseMm + desce });
        return i < 0;
      });
      for (const e of semLugar) {
        const at = livres.shift();
        if (at) mudancas.set(e.id, { structuralId: e.id, baseMm: e.baseMm + desce, pontos: [at] });
        else trocaDeEstacas.push({ type: 'DeleteStructural', structuralId: e.id });
      }
      const { levelId, larguraMm, profundidadeMm, alturaMm, baseMm, circular, rotacaoDeg, modelo, itemCode, descricao } = estacas[0];
      for (const at of livres) {
        trocaDeEstacas.push({
          type: 'AddStructural', levelId, kind: 'ESTACA', pontos: [at], larguraMm, profundidadeMm, alturaMm, baseMm: baseMm + desce, circular, rotacaoDeg,
          rotulo: `E${proximaEstaca++}`, modelo, itemCode, descricao,
        });
      }
    }
    if (!travada(bloco) && (!mesmaSecao(p.secao, secao) || !mesmosCentros(p.estacas, proposta.estacas))) {
      aplicadas[bloco.uid] = { antes: p.secao, depois: secao, estacas: { antes: p.estacas, depois: proposta.estacas } };
    }
    const vizinho = aneis.find((o) => o.f !== f && o.f.bloco.levelId === bloco.levelId && blocosSeSobrepoem(anel, o.anel))?.f.bloco;
    const juntar = f.barradoPor ? `Cresceria sobre o bloco ${f.barradoPor.rotulo ?? 'vizinho'}: una os dois à mão.` : vizinho ? `Sobrepõe o bloco ${vizinho.rotulo ?? 'vizinho'}: una os dois à mão.` : '';
    const noAr = copiasNoAr(bloco);
    const repetido = noAr ? `Está no pavimento tipo e se repete em ${noAr} ${noAr === 1 ? 'andar' : 'andares'} de cima, onde não há fundação: o quantitativo conta ${noAr === 1 ? 'essa cópia' : 'essas cópias'}.` : '';
    return {
      id: bloco.id, uid: bloco.uid, levelId: bloco.levelId, kind: bloco.kind, rotulo: bloco.rotulo ?? null, ids: [bloco.id], carga: Math.max(0, proposta.cargaKn),
      atual: noDesenho.secao, proposta: secao, estacas: { diametroMm: estacas[0]?.larguraMm ?? 0, atuais: estacas.length, propostas: proposta.estacas }, muda, travada: travada(bloco),
      situacao: (juntar || repetido) && proposta.situacao !== 'REPROVADA' ? 'ATENCAO' : proposta.situacao,
      motivo: [juntar, proposta.motivo, repetido].filter(Boolean).join(' '),
    };
  });
  const pecas = chefes.map((s): PecaPreDimensionada => {
    const grupo = membros.get(s.id)!;
    const proposta = secoes.get(s.id)!;
    const diferente = travada(s) ? undefined : grupo.find((m) => !mesmaSecao(secaoDe(m), proposta));
    const muda = !!diferente;
    const atual = secaoDe(diferente ?? s);
    const v = vereditos.get(s.id) ?? PASSA;
    const avisos = [
      s.kind === 'VIGA' && proposta.baseMm < atual.baseMm && desceSobreVao(s, proposta.baseMm) ? 'Desce sobre porta ou janela.' : '',
      s.kind === 'PILAR' && muda && !s.circular && passaDaParede(s, proposta) ? 'Mais largo que a parede.' : '',
      doDesenho.get(s.id) ?? '',
    ].filter(Boolean);
    return {
      id: s.id, uid: s.uid, levelId: s.levelId, kind: s.kind, rotulo: s.rotulo ?? null, ids: grupo.map((m) => m.id), carga: cargas.get(s.id) ?? 0,
      atual, proposta, muda, travada: travada(s),
      situacao: !v.passa ? 'REPROVADA' : avisos.length ? 'ATENCAO' : 'PASSA',
      motivo: !v.passa ? `${v.motivo[0].toUpperCase()}${v.motivo.slice(1)}.` : avisos.join(' '),
      ...(acos.has(s.id) ? { aco: acos.get(s.id) } : {}),
    };
  });
  // As pontas de viga que acompanharam a face do pilar.
  for (const s of desenho.structures) {
    const antes = porId.get(s.id);
    if (!antes || !ehViga(s) || !membros.has(s.id)) continue;
    if (s.pontos.some((p, i) => p.x !== antes.pontos[i].x || p.y !== antes.pontos[i].y)) mudancas.set(s.id, { structuralId: s.id, ...mudancas.get(s.id), pontos: s.pontos });
  }
  const secoesNovas: Command[] = mudancas.size ? [{ type: 'SetStructuralSections', pecas: [...mudancas.values()] }] : [];
  // Um comando só: aplicar estaca por estaca levaria meio minuto num prédio de 12 andares.
  return { pecas: [...pecas, ...dosBlocos], comandos: trocaDeEstacas.length ? [{ type: 'EditMany', edicoes: [...secoesNovas, ...trocaDeEstacas] }] : secoesNovas, descida, aplicadas };
}

// ─── O aço ──────────────────────────────────────────────────────────────────

/**
 * O aço de cada pilar, viga e laje que ainda está com a seção que o Aplicar deixou, pelo id. Peça editada depois não
 * entra, e o mapa sai vazio no estudo que nunca aplicou: as duas seguem com o aço que já tinham.
 */
export function acoDoPreDimensionamento(model: BlueprintModel, o: OpcoesDoPreDimensionamento): Map<ObjectId, AcoCalculado> {
  const saida = new Map<ObjectId, AcoCalculado>();
  const { guardado } = o;
  if (!guardado?.usarAco || !Object.keys(guardado.aplicadas).length) return saida;
  const aplicada = new Map<ObjectId, SecaoDaPeca>();
  const porUid = new Map((model.structures ?? []).map((s) => [s.uid, s]));
  const copias = model.levels.filter((l) => l.tipoDeId !== undefined);
  for (const [uid, { depois, porAndar, estacas }] of Object.entries(guardado.aplicadas)) {
    const s = porUid.get(uid);
    if (!s || estacas) continue;
    aplicada.set(s.id, depois);
    for (const l of copias) {
      const copia = l.tipoDeId === s.levelId ? porUid.get(uidDaCopia(l.uid, uid)) : undefined;
      if (copia) aplicada.set(copia.id, porAndar?.[l.uid] ?? depois);
    }
  }
  const porId = new Map((model.structures ?? []).map((s) => [s.id, s]));
  const { pecas, descida } = preDimensionar(model, { ...o, conferir: true });
  // Pilar do pé do prédio: a barra vai até embaixo do bloco (60 cm quando não há bloco desenhado). Só nesse andar,
  // mesmo quando o trecho inteiro tem a mesma armadura.
  const naFundacao = new Map(descida.fundacoes.flatMap((f) => (f.pilarId ? [[f.pilarId, (f.blocoId ? porId.get(f.blocoId)!.alturaMm : 600) / 1000] as const] : [])));
  for (const { ids, aco, situacao, motivo } of pecas) {
    for (const id of ids) {
      const s = porId.get(id)!;
      const secao = aplicada.get(id);
      if (!secao || !mesmaSecao(secao, secaoDe(s))) continue;
      const naFundacaoM = naFundacao.get(id);
      if (aco) saida.set(id, { aco: aco.kind === 'PILAR' && naFundacaoM ? { ...aco, naFundacaoM } : aco });
      else if (situacao === 'REPROVADA') saida.set(id, { reprovada: motivo });
    }
  }
  return saida;
}
