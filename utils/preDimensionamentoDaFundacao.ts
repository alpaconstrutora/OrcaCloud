/**
 * FUNDAÇÃO PELA CARGA — F4 do plano docs/planos/2026-12-17-pre-dimensionamento-estrutural.md.
 *
 * Quantas estacas cada bloco leva e o tamanho do bloco, a partir da carga que chega nele. Função pura.
 *
 * ─── AS REGRAS ──────────────────────────────────────────────────────────────
 *
 * 1. A CAPACIDADE DA ESTACA NÃO TEM VALOR PADRÃO: sai da sondagem (NBR 6122) e vale para um tipo de estaca (Ø e
 *    comprimento). Sem ela a quantidade de estacas não muda, e a situação é PENDENTE.
 * 2. Carga característica: permanente + uso (reduzido pelo número de pisos) + peso do bloco, dividida igualmente.
 * 3. O bloco acompanha o pilar: cobre-o com 10 cm de folga por lado, e o centro das estacas fica no eixo dele (desvio de
 *    até 10 % do Ø é aceito).
 * 4. Bloco rígido (NBR 6118:2014, 22.7.1 e 22.6.1): h ≥ (lado do bloco − lado do pilar) / 3, nas duas direções. O topo
 *    fica onde está; a base desce, e as estacas com ela.
 * 5. Só cresce a partir do que está desenhado. O arranjo desenhado à mão se mantém enquanto a quantidade servir.
 *
 * Não verifica o concreto nem o aço do bloco.
 */
import { contornoEmPlanta, type Point, type Structural } from './blueprintKernel';
import { QUANTIDADE_MAXIMA_DE_ESTACAS, arranjoDeEstacas, dimensoesDoBloco, posicionarEstacas } from './blueprintGrupoDeFundacao';

/** A capacidade é de um tipo de estaca: "300x8000" = Ø 30 cm com 8 m. */
export type TipoDeEstaca = string;
export const tipoDaEstaca = (e: Pick<Structural, 'larguraMm' | 'alturaMm'>): TipoDeEstaca => `${e.larguraMm}x${e.alturaMm}`;

export interface TipoDeEstacaNoDesenho { tipo: TipoDeEstaca; diametroMm: number; comprimentoMm: number; quantidade: number }

/** Os tipos de estaca do desenho, do menor Ø para o maior. */
export function tiposDeEstaca(structures: readonly Structural[]): TipoDeEstacaNoDesenho[] {
  const tipos = new Map<TipoDeEstaca, TipoDeEstacaNoDesenho>();
  for (const s of structures) {
    if (s.kind !== 'ESTACA' || s.fase === 'DEMOLIR') continue;
    const t = tipos.get(tipoDaEstaca(s)) ?? { tipo: tipoDaEstaca(s), diametroMm: s.larguraMm, comprimentoMm: s.alturaMm, quantidade: 0 };
    t.quantidade++;
    tipos.set(t.tipo, t);
  }
  return [...tipos.values()].sort((a, b) => a.diametroMm - b.diametroMm || a.comprimentoMm - b.comprimentoMm);
}

export interface MedidasDoBloco { larguraMm: number; profundidadeMm: number; alturaMm: number; baseMm: number; centro: Point }

export interface EntradaDoBloco {
  /** De onde ele parte: medidas, centro e giro. */
  bloco: Structural;
  /** Centro das estacas de onde ele parte. */
  estacas: readonly Point[];
  diametroMm: number;
  /** Os pilares sobre ele, já com a seção proposta. */
  pilares: readonly Structural[];
  /** Carga característica que chega ao bloco, kN, sem o peso dele. */
  cargaKn: number;
  capacidadeKn: number | null;
  concretoKnM3: number;
  /** Fica como está; só é verificado. */
  travado: boolean;
  /** Acompanha o pilar, sem ganhar estaca. */
  mesmaQuantidade?: boolean;
}

export type SituacaoDoBloco = 'PASSA' | 'ATENCAO' | 'REPROVADA' | 'PENDENTE';

export interface BlocoDimensionado {
  medidas: MedidasDoBloco;
  estacas: Point[];
  /** Com o peso do bloco, kN. */
  cargaKn: number;
  situacao: SituacaoDoBloco;
  motivo: string;
}

const PASSO = 50;
const FOLGA_DO_PILAR = 100;
const DESVIO_ACEITO = 0.1;
const acima5 = (mm: number) => Math.ceil(mm / PASSO - 1e-9) * PASSO;
const kn = (v: number) => Math.round(v).toLocaleString('pt-BR');

export function dimensionarBloco(e: EntradaDoBloco): BlocoDimensionado {
  const { bloco, pilares, diametroMm: phi, capacidadeKn } = e;
  const centro0 = bloco.pontos[0];
  const rad = (bloco.rotacaoDeg * Math.PI) / 180;
  const [cos, sen] = [Math.cos(rad), Math.sin(rad)];
  const local = (p: Point, o: Point) => ({ u: (p.x - o.x) * cos + (p.y - o.y) * sen, v: (p.y - o.y) * cos - (p.x - o.x) * sen });
  const topo = bloco.baseMm + bloco.alturaMm;
  const pilar = pilares.length === 1 ? pilares[0] : null;
  const cantos = pilares.flatMap((p) => contornoEmPlanta(p));
  const n0 = e.estacas.length;
  const centroDasEstacas = { x: e.estacas.reduce((t, p) => t + p.x, 0) / Math.max(1, n0), y: e.estacas.reduce((t, p) => t + p.y, 0) / Math.max(1, n0) };

  /** O bloco e as estacas para `n` estacas, com o pilar proposto. */
  const montar = (n: number): { medidas: MedidasDoBloco; estacas: Point[] } => {
    let centro = centro0;
    let estacas = [...e.estacas];
    let largura = bloco.larguraMm;
    let profundidade = bloco.profundidadeMm;
    if (pilar && n !== n0) {
      const doPilar = cantos.map((k) => local(k, pilar.pontos[0]));
      const [pu, pv] = [2 * Math.max(...doPilar.map((k) => Math.abs(k.u))), 2 * Math.max(...doPilar.map((k) => Math.abs(k.v)))];
      const alcance = (pts: readonly Point[], eixo: 'x' | 'y') => Math.max(...pts.map((p) => p[eixo])) - Math.min(...pts.map((p) => p[eixo]));
      let offsets = arranjoDeEstacas(n, phi).offsets;
      // O lado comprido do arranjo acompanha o lado comprido do pilar.
      const [du, dv] = [alcance(offsets, 'x'), alcance(offsets, 'y')];
      if ((pv - pu) * (dv - du) < 0) offsets = offsets.map((p) => ({ x: p.y, y: p.x }));
      const d = dimensoesDoBloco(offsets, phi, { larguraMm: Math.round(pu), profundidadeMm: Math.round(pv), circular: false });
      centro = pilar.pontos[0];
      estacas = posicionarEstacas(centro, bloco.rotacaoDeg, offsets);
      [largura, profundidade] = [d.larguraMm, d.profundidadeMm];
    } else {
      if (pilar && n0 > 0 && Math.hypot(pilar.pontos[0].x - centroDasEstacas.x, pilar.pontos[0].y - centroDasEstacas.y) > DESVIO_ACEITO * phi) {
        const [dx, dy] = [Math.round(pilar.pontos[0].x - centroDasEstacas.x), Math.round(pilar.pontos[0].y - centroDasEstacas.y)];
        centro = { x: centro0.x + dx, y: centro0.y + dy };
        estacas = estacas.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      }
      const dentro = cantos.map((k) => local(k, centro));
      const precisa = (atual: number, meia: number) => (2 * meia + 2 * FOLGA_DO_PILAR > atual + 1 ? acima5(2 * meia + 2 * FOLGA_DO_PILAR) : atual);
      if (dentro.length) {
        largura = precisa(largura, Math.max(...dentro.map((k) => Math.abs(k.u))));
        profundidade = precisa(profundidade, Math.max(...dentro.map((k) => Math.abs(k.v))));
      }
    }
    // Rigidez: cada direção pelo lado do pilar nela.
    let alturaMm = bloco.alturaMm;
    if (cantos.length) {
      const us = cantos.map((k) => local(k, centro));
      const lado = (f: (k: { u: number; v: number }) => number) => Math.max(...us.map(f)) - Math.min(...us.map(f));
      const h = Math.max((largura - lado((k) => k.u)) / 3, (profundidade - lado((k) => k.v)) / 3);
      if (h > alturaMm) alturaMm = acima5(h);
    }
    return { medidas: { larguraMm: largura, profundidadeMm: profundidade, alturaMm, baseMm: topo - alturaMm, centro }, estacas };
  };
  const comoEsta = { medidas: { larguraMm: bloco.larguraMm, profundidadeMm: bloco.profundidadeMm, alturaMm: bloco.alturaMm, baseMm: bloco.baseMm, centro: centro0 }, estacas: [...e.estacas] };
  const carga = (m: MedidasDoBloco) => e.cargaKn + (m.larguraMm * m.profundidadeMm * m.alturaMm * e.concretoKnM3) / 1e9;
  const sair = (f: typeof comoEsta, situacao: SituacaoDoBloco, motivo: string): BlocoDimensionado => ({ ...f, cargaKn: carga(f.medidas), situacao, motivo });

  if (n0 === 0) return sair(e.travado ? comoEsta : montar(0), 'ATENCAO', 'Bloco sem estaca.');
  const atual = e.travado ? comoEsta : montar(n0);
  if (e.cargaKn < -1) return sair(atual, 'ATENCAO', 'A carga chega para cima: a estaca trabalharia à tração.');
  if (capacidadeKn === null) return sair(atual, 'PENDENTE', 'Falta a capacidade da estaca.');

  const cabe = (f: typeof comoEsta) => carga(f.medidas) <= f.estacas.length * capacidadeKn * (1 + 1e-9);
  const passa = (f: typeof comoEsta) => sair(f, 'PASSA', `${kn(carga(f.medidas) / f.estacas.length)} kN por estaca, de ${kn(capacidadeKn)}.`);
  if (cabe(atual)) return passa(atual);
  const pede = Math.ceil(carga(atual.medidas) / capacidadeKn);
  if (e.travado || e.mesmaQuantidade) return sair(atual, 'REPROVADA', `Pede ${pede} estacas.`);
  if (!pilar) return sair(atual, 'REPROVADA', `Pede ${pede} estacas, e ${pilares.length ? `há ${pilares.length} pilares neste bloco` : 'não há pilar sobre o bloco'}: refaça à mão.`);
  let maior = atual;
  for (let n = n0 + 1; n <= QUANTIDADE_MAXIMA_DE_ESTACAS; n++) {
    if (arranjoDeEstacas(n, phi).aviso) continue;
    maior = montar(n);
    if (cabe(maior)) return passa(maior);
  }
  return sair(maior, 'REPROVADA', `Pede ${Math.ceil(carga(maior.medidas) / capacidadeKn)} estacas, e o bloco leva até ${QUANTIDADE_MAXIMA_DE_ESTACAS}: use estaca de maior capacidade.`);
}

/** Dois retângulos girados se sobrepõem (mais de 1 cm)? */
export function blocosSeSobrepoem(a: readonly Point[], b: readonly Point[]): boolean {
  for (const anel of [a, b]) {
    for (let i = 0; i < anel.length; i++) {
      const [p, q] = [anel[i], anel[(i + 1) % anel.length]];
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < 1) continue;
      const eixo = { x: (p.y - q.y) / L, y: (q.x - p.x) / L };
      const faixa = (pts: readonly Point[]) => {
        const v = pts.map((k) => k.x * eixo.x + k.y * eixo.y);
        return [Math.min(...v), Math.max(...v)];
      };
      const [a0, a1] = faixa(a);
      const [b0, b1] = faixa(b);
      if (Math.min(a1, b1) - Math.max(a0, b0) <= 10) return false;
    }
  }
  return true;
}
