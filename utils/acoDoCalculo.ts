/**
 * AÇO DO CÁLCULO — F5 do plano docs/planos/2026-12-17-pre-dimensionamento-estrutural.md.
 *
 * Dos esforços da descida de cargas à área de aço de cada peça que passou no pré-dimensionamento. Aqui só há cm²: virar
 * barra, com a bitola das hipóteses, é de `blueprintArmadura.ts`.
 *
 * Cobre flexão e cortante da viga, flexão composta do pilar e flexão da laje maciça. Não cobre torção, abertura de
 * fissuras nem aço de bloco e estaca.
 */
import { armaduraPilarRetangular, aswPorCm, FYD, flexaoSimples, taxaMinimaDeFlexao } from './concretoArmado';
import type { CargaNaViga } from './descidaDeCargas';

const GAMA_F = 1.4;
/** Passo do perfil da viga, m. */
const PASSO_DO_PERFIL = 0.1;

/** Aço necessário ao longo da viga: `x` em m a partir de `pontos[0]`; barras em cm², estribo em cm²/cm. */
export interface AcoDaViga {
  kind: 'VIGA';
  dCm: number;
  perfil: { x: number; inferior: number; superior: number; estribo: number }[];
}
export interface AcoDoPilar {
  kind: 'PILAR';
  asCm2: number;
  /** Quanto a barra desce na fundação, m. Zero no pilar que continua o de baixo. */
  naFundacaoM?: number;
}
export interface AcoDaLaje {
  kind: 'LAJE';
  /** Por painel, o aço por metro (cm²/m) ao longo de cada lado, e os lados em m. */
  paineis: { lx: number; ly: number; asX: number; asY: number }[];
  /** Barras em cima dos apoios: comprimento do apoio e quanto a barra entra na laje, em m. */
  negativos: { apoioM: number; alcanceM: number; asCm2PorM: number }[];
}
export type AcoDaPeca = AcoDaViga | AcoDoPilar | AcoDaLaje;
/** O que o cálculo diz de uma peça aplicada: o aço, ou por que não há. */
export type AcoCalculado = { aco: AcoDaPeca } | { reprovada: string };

/** Momento negativo que a viga leva do pilar de extremidade (14.6.6.1 c), kN·m característico. */
export interface MomentoNaPonta { x: number; mKnM: number; vaoM: number }

export function acoDaViga(p: {
  larguraMm: number; alturaMm: number; dCm: number; fckMpa: number; phi: number;
  /** Os andares que a viga representa: vale o maior em cada ponto. */
  esforcos: readonly { carga: CargaNaViga; vaos: readonly { de: number; ate: number; balanco: 'INICIO' | 'FIM' | null }[]; pontas: readonly MomentoNaPonta[] }[];
}): AcoDaViga | null {
  const bCm = p.larguraMm / 10;
  const validos = p.esforcos.filter((e) => e.carga.diagrama.length >= 2);
  if (!validos.length) return null;
  const ini = Math.min(...validos.map((e) => e.carga.diagrama[0].x));
  const fim = Math.max(...validos.map((e) => e.carga.diagrama[e.carga.diagrama.length - 1].x));
  const n = Math.max(1, Math.ceil((fim - ini) / PASSO_DO_PERFIL));
  const perfil = Array.from({ length: n + 1 }, (_, i) => ({ x: ini + ((fim - ini) * i) / n, positivo: 0, negativo: 0, cortante: 0 }));
  for (const { carga, vaos, pontas } of validos) {
    const d = carga.diagrama;
    const m = d.map((k) => k.g + p.phi * k.q);
    let j = 0;
    const em = perfil.map(({ x }) => {
      while (j + 2 < d.length && d[j + 1].x < x) j++;
      const dx = d[j + 1].x - d[j].x;
      const t = dx > 1e-9 ? Math.max(0, Math.min(1, (x - d[j].x) / dx)) : 0;
      return { m: m[j] + t * (m[j + 1] - m[j]), v: dx > 1e-9 ? Math.abs((m[j + 1] - m[j]) / dx) : 0 };
    });
    // 14.6.6.1 a: o positivo do vão não fica abaixo do da viga engastada nos apoios internos (1/3 ou 9/16 do isostático).
    const acrescimo = perfil.map(() => 0);
    vaos.forEach(({ de, ate, balanco }, k) => {
      if (balanco) return;
      const internos = (vaos[k - 1] ? 1 : 0) + (vaos[k + 1] ? 1 : 0);
      if (!internos) return;
      const dentro = perfil.flatMap((q, i) => (q.x >= de - 1e-6 && q.x <= ate + 1e-6 ? [i] : []));
      if (dentro.length < 3) return;
      const [a, b] = [em[dentro[0]].m, em[dentro[dentro.length - 1]].m];
      const isostatico = Math.max(...dentro.map((i) => em[i].m - (a + ((b - a) * (perfil[i].x - de)) / (ate - de))));
      const falta = isostatico * (internos === 2 ? 1 / 3 : 9 / 16) - Math.max(...dentro.map((i) => em[i].m));
      if (falta > 0) for (const i of dentro) acrescimo[i] = falta;
    });
    perfil.forEach((q, i) => {
      q.positivo = Math.max(q.positivo, em[i].m + acrescimo[i]);
      q.negativo = Math.max(q.negativo, -em[i].m, ...pontas.map((k) => k.mKnM * (1 - Math.abs(q.x - k.x) / (0.25 * k.vaoM))));
      q.cortante = Math.max(q.cortante, em[i].v);
    });
  }
  const area = (mKnM: number) => (mKnM > 0 ? flexaoSimples({ bCm, dCm: p.dCm, mdKnCm: GAMA_F * mKnM * 100, fckMpa: p.fckMpa })?.asCm2 ?? 0 : 0);
  return {
    kind: 'VIGA', dCm: p.dCm,
    perfil: perfil.map((q) => ({
      x: q.x, inferior: area(q.positivo), superior: area(q.negativo),
      estribo: aswPorCm({ bCm, dCm: p.dCm, fckMpa: p.fckMpa, vdKn: GAMA_F * q.cortante }).adotada,
    })),
  };
}

/** A pior das combinações de normal e momento, com os mínimos de 17.3.5.3.1. */
export function acoDoPilar(p: { areaCm2: number; dLinhaCm: number; fckMpa: number; casos: readonly { ladoCm: number; outroLadoCm: number; camadas: number; ndKn: number; mdKnCm: number }[] }): AcoDoPilar | null {
  let asCm2 = 0.004 * p.areaCm2;
  for (const { ladoCm, outroLadoCm, camadas, ndKn, mdKnCm } of p.casos) {
    const as = armaduraPilarRetangular({ ladoCm, outroLadoCm, camadas, dLinhaCm: p.dLinhaCm, fckMpa: p.fckMpa, ndKn, mdKnCm });
    if (as === null) return null;
    asCm2 = Math.max(asCm2, as, (0.15 * ndKn) / FYD);
  }
  return { kind: 'PILAR', asCm2 };
}

/** Os mínimos da laje maciça (Tabela 19.1), cm²/m. */
export function minimosDaLaje(alturaMm: number, fckMpa: number) {
  const rho = taxaMinimaDeFlexao(fckMpa) * 10 * alturaMm;
  return { principal: rho, duasDirecoes: 0.67 * rho, bordaSemContinuidade: 0.67 * rho, secundaria: (principal: number) => Math.max(0.2 * principal, 0.9, 0.5 * rho) };
}
