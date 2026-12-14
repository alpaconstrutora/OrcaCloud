/**
 * APARÊNCIA DA PARTE DA ESQUADRIA (frente 3a, 2º passo, 10/12/2026 — `docs/planos/2026-12-10-material-por-parte-aparencia.md`).
 *
 * A peça guarda só o CÓDIGO do material de cada parte (`esquadria.materiais`); a aparência mora no material da
 * biblioteca (cor, hachura, opacidade) e é lida AQUI, na hora de desenhar. Mudou o material, mudam todos os desenhos.
 *
 * ⚠️ UMA função para tela, PDF e 3D: duas contas da mesma aparência divergem na primeira correção.
 *
 * Sem material (sem código, código fora da biblioteca, sem biblioteca): o desenho de hoje — na fachada nada é pintado
 * (fica o vão branco), no corte o NEUTRO, no 3D as cores fixas por parte. Cor e hachura valem cada uma sozinha.
 * Material INATIVO continua valendo: desativar é "não oferecer para escolhas novas", não apagar a cor das peças.
 */
import type { CamadaParede, FuncaoCamada, HachuraDaCamada, MateriaisDaEsquadria, ParteDaEsquadria, Point } from './blueprintKernel';
import type { ParteNaVista } from './blueprintFolhas';
import type { Segmento } from './blueprintHumanizada';
import { hachuraDeSuperficieDoMaterial, hachuraDoMaterial, opacidadeDoMaterial, type Material } from './blueprintMateriais';
import { linhasDoPadrao } from './blueprintPadroes';

export interface AparenciaDaParte {
  cor: string | null;
  hachura: HachuraDaCamada | null;
  /** 0–1. */
  opacidade: number | null;
  /** Achou o material na biblioteca. */
  doMaterial: boolean;
}

const NADA: AparenciaDaParte = { cor: null, hachura: null, opacidade: null, doMaterial: false };

export function aparenciaDaParte(
  _parte: ParteDaEsquadria,
  codigo: string | undefined,
  porCodigo: ReadonlyMap<string, Material> | undefined,
): AparenciaDaParte {
  const m = codigo && porCodigo ? porCodigo.get(codigo) : undefined;
  if (!m) return { ...NADA };
  return { cor: m.cor ?? null, hachura: hachuraDoMaterial(m), opacidade: opacidadeDoMaterial(m), doMaterial: true };
}

/**
 * A COR POR FUNÇÃO da camada — a paleta de sempre da planta e do 3D (o que vale quando o material não diz).
 * A vedação é a mais escura: numa planta, o que está "cheio" lê mais pesado que o acabamento; a câmara de ar é vazio.
 */
export const COR_DA_FUNCAO_DE_CAMADA: Record<FuncaoCamada, string> = {
  ESTRUTURAL: '#94a3b8',
  VEDACAO: '#cbd5e1',
  REVESTIMENTO: '#e2e8f0',
  ISOLAMENTO: '#fde68a',
  ACABAMENTO: '#f1f5f9',
  CAMARA_AR: '#ffffff',
};

export interface AparenciaDaCamada {
  cor: string;
  /** Padrão de CORTE (planta e corte). */
  hachura: HachuraDaCamada | null;
  /** Padrão de SUPERFÍCIE (fachada/elevação). */
  superficie: HachuraDaCamada | null;
  opacidade: number | null;
  doMaterial: boolean;
}

/**
 * APARÊNCIA DA CAMADA (13/12/2026, modelos de parede) — parede, piso, laje e cobertura. A ordem: 1) a hachura própria
 * gravada na camada (desenhos antigos e ajustes); 2) a cor e as hachuras do material da biblioteca; 3) a cor por função.
 * Tela, PDF e 3D chamam esta — nunca a sua conta.
 */
export function aparenciaDaCamada(c: Pick<CamadaParede, 'itemCode' | 'funcao' | 'hachura'>, porCodigo: ReadonlyMap<string, Material> | undefined): AparenciaDaCamada {
  const m = c.itemCode && porCodigo ? porCodigo.get(c.itemCode) : undefined;
  const daFuncao = COR_DA_FUNCAO_DE_CAMADA[c.funcao] ?? COR_DA_FUNCAO_DE_CAMADA.REVESTIMENTO;
  if (!m) return { cor: daFuncao, hachura: c.hachura ?? null, superficie: null, opacidade: null, doMaterial: false };
  return {
    cor: m.cor ?? daFuncao,
    hachura: c.hachura ?? hachuraDoMaterial(m),
    superficie: hachuraDeSuperficieDoMaterial(m),
    opacidade: opacidadeDoMaterial(m),
    doMaterial: true,
  };
}

/**
 * A FACE DA PAREDE na fachada (13/12/2026, modelos de parede): o padrão de SUPERFÍCIE do material da camada que olha
 * para quem vê, recortado no retângulo da parede. Sem padrão de superfície (ou sem material, sem biblioteca): `null` —
 * o desenho de hoje. O padrão de CORTE nunca vai para a fachada. Tela e PDF chamam esta.
 */
export function pinturaDaFaceDaParede(
  p: { uMin: number; uMax: number; vMin: number; vMax: number; camadaDaFace?: Pick<CamadaParede, 'itemCode' | 'funcao' | 'hachura'> },
  porCodigo: ReadonlyMap<string, Material> | undefined,
): PinturaNaVista | null {
  if (!p.camadaDaFace) return null;
  const superficie = aparenciaDaCamada(p.camadaDaFace, porCodigo).superficie;
  if (!superficie) return null;
  const anel = [
    { x: p.uMin, y: p.vMin },
    { x: p.uMax, y: p.vMin },
    { x: p.uMax, y: p.vMax },
    { x: p.uMin, y: p.vMax },
  ] as Point[];
  return { uMin: p.uMin, uMax: p.uMax, vMin: p.vMin, vMax: p.vMax, preenchimento: null, linhas: linhasDoPadrao(superficie, anel, [], 0), contorno: false };
}

/** O preenchimento da parte CORTADA sem material — próximo dos tons do 3D de hoje. */
export const NEUTRO_DE_CORTE: Record<ParteDaEsquadria, string> = { CAIXILHO: '#475569', TRAVESSA: '#334155', FOLHA: '#94a3b8', VIDRO: '#bae6fd' };

/** As cores do 3D de hoje, por parte — o que vale quando o material não diz. */
const PADRAO_3D: Record<ParteDaEsquadria, { cor: string; opacidade: number }> = {
  VIDRO: { cor: '#bae6fd', opacidade: 0.4 },
  FOLHA: { cor: '#a16207', opacidade: 1 },
  TRAVESSA: { cor: '#0f172a', opacidade: 1 },
  CAIXILHO: { cor: '#475569', opacidade: 1 },
};

/** Ordem de pintura: o pano primeiro, o marco por cima nas bordas. */
const ORDEM: Record<ParteDaEsquadria, number> = { VIDRO: 0, FOLHA: 1, TRAVESSA: 2, CAIXILHO: 3 };

/** Um retângulo pintado numa vista (fachada ou corte): o que a tela e o PDF desenham — esquadria e guarda-corpo. */
export interface PinturaNaVista {
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
  preenchimento: string | null;
  /** A hachura já recortada no retângulo, em `(u, v)` como `{x: u, y: v}`. */
  linhas: Segmento[];
  contorno: boolean;
}

export interface PinturaDaParte extends ParteNaVista, PinturaNaVista {}

export function pinturasDasPartes(
  partes: readonly ParteNaVista[],
  codigos: MateriaisDaEsquadria | undefined,
  porCodigo: ReadonlyMap<string, Material> | undefined,
  modo: 'FACHADA' | 'CORTE',
): PinturaDaParte[] {
  const saida: PinturaDaParte[] = [];
  for (const p of [...partes].sort((a, b) => ORDEM[a.parte] - ORDEM[b.parte])) {
    const ap = aparenciaDaParte(p.parte, codigos?.[p.parte], porCodigo);
    if (modo === 'FACHADA' && !ap.cor && !ap.hachura) continue;
    const anel = [
      { x: p.uMin, y: p.vMin },
      { x: p.uMax, y: p.vMin },
      { x: p.uMax, y: p.vMax },
      { x: p.uMin, y: p.vMax },
    ] as Point[];
    saida.push({
      ...p,
      preenchimento: ap.cor ?? (modo === 'CORTE' ? NEUTRO_DE_CORTE[p.parte] : null),
      linhas: ap.hachura ? linhasDoPadrao(ap.hachura, anel, [], 0) : [],
      contorno: true,
    });
  }
  return saida;
}

/** Cor e opacidade da peça no 3D: as do material; o que ele não declara, as de hoje. */
export function corDaPeca3d(parte: ParteDaEsquadria, ap: AparenciaDaParte): { cor: string; opacidade: number } {
  const padrao = PADRAO_3D[parte];
  return { cor: ap.cor ?? padrao.cor, opacidade: ap.opacidade ?? padrao.opacidade };
}
