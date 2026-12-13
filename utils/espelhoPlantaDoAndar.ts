/**
 * A PLANTA DO ANDAR NO ESPELHO DE VENDAS (P2 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md, 12/12/2026).
 *
 * A Planta Inteligente envia, por torre (`empreendimento_towers.espelho_planta`), a planta de cada pavimento nos três
 * estilos e o polígono de cada unidade LIGADA em fração (0–1) da imagem. O pavimento-tipo vai com UMA imagem para os
 * andares dele; cada unidade leva o próprio andar. Aqui mora só a LEITURA, para os portais (o desenho fica na Planta,
 * em `espelhoPlantaDaPlanta.ts`): nunca derruba o Espelho — o que vier torto sai, e sem nada o botão fica desligado
 * com o motivo. Puro, sem o kernel da Planta.
 */
import type { EstiloDaPlanta } from './espelhoPlantaDaTipologia';

export const VERSAO_DA_PLANTA_DO_PREDIO = 1;

export const MOTIVO_SEM_PLANTA_DO_PREDIO = 'A planta dos andares deste prédio ainda não foi enviada pela Planta Inteligente.';
export const MOTIVO_SEM_PLANTA_DESTE_ANDAR = 'A planta enviada pela Planta Inteligente não tem a planta deste andar (o andar não está desenhado, ou as unidades dele não estão ligadas).';

/** As imagens de um pavimento, como gravadas: a chave `cotas` é o estilo "Com medidas". */
export interface ImagensDoPavimento {
  humanizada: string;
  tecnica?: string;
  cotas?: string;
}

/** Um anel em fração (0–1) da imagem: [[x, y], …]. */
export type AnelNaImagem = [number, number][];

/** Um ponto em mm do desenho da Planta — o referencial do contorno da torre. */
export interface PontoMm {
  x: number;
  y: number;
}

export interface UnidadeNaPlantaDoAndar {
  /** O id da unidade no DESENHO de quem lê (o do Empreendimento, ou o traduzido por quem chama). */
  unitId: string;
  andar: number;
  /** Os cômodos da unidade — pintados juntos pela situação dela. */
  poligonos: AnelNaImagem[];
  /** P3: o contorno da unidade em mm do desenho (o prédio exato no 3D). Ausente no envio de antes da P3. */
  anelMm?: PontoMm[];
}

export interface ComumNaPlanta {
  nome: string;
  poligono: AnelNaImagem;
}

export interface PavimentoDaPlanta {
  andares: number[];
  nome: string;
  elevacaoMm: number | null;
  alturaMm: number | null;
  imagens: ImagensDoPavimento;
  unidades: UnidadeNaPlantaDoAndar[];
  comuns: ComumNaPlanta[];
  /** P3: o resto do andar em mm do desenho — neutro no 3D. */
  comunsMm?: PontoMm[][];
  /**
   * P3: a forma das unidades que não se mostram a quem lê (sem tradução de id). Saem da planta do andar, mas guardam
   * o lugar delas no 3D, neutras — como a fatia da unidade oculta na forma simplificada.
   */
  ocultasMm?: { andar: number; anel: PontoMm[] }[];
}

export interface PlantaDoPredio {
  pavimentos: PavimentoDaPlanta[];
}

const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const fracao = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const inteiro = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) ? v : null);
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Um anel válido (3+ pontos, todos em fração), ou null. */
function anelDaColuna(v: unknown): AnelNaImagem | null {
  if (!Array.isArray(v) || v.length < 3) return null;
  const out: AnelNaImagem = [];
  for (const p of v) {
    if (!Array.isArray(p) || p.length !== 2 || !fracao(p[0]) || !fracao(p[1])) return null;
    out.push([p[0], p[1]]);
  }
  return out;
}

/** Um anel em mm (3+ pontos, todos números), ou null. */
function anelMmDaColuna(v: unknown): PontoMm[] | null {
  if (!Array.isArray(v) || v.length < 3) return null;
  const out: PontoMm[] = [];
  for (const p of v) {
    const x = Array.isArray(p) && p.length === 2 ? numero(p[0]) : null;
    const y = Array.isArray(p) && p.length === 2 ? numero(p[1]) : null;
    if (x === null || y === null) return null;
    out.push({ x, y });
  }
  return out;
}

/**
 * A planta do prédio como veio do banco (a coluna crua, ou o que a RPC devolve). `idDaUnidade` traduz o id da unidade
 * do Empreendimento para o do desenho de quem lê (no Estoque, o imóvel); devolver null = a unidade não se mostra a quem
 * olha, e sai da planta (fica sem cor e sem toque). Sem pavimento com imagem = null.
 */
export function plantaDoPredioDaColuna(v: unknown, idDaUnidade: (unitId: string) => string | null = (id) => id): PlantaDoPredio | null {
  const raiz = objeto(v);
  if (!raiz || raiz.versao !== VERSAO_DA_PLANTA_DO_PREDIO || !Array.isArray(raiz.pavimentos)) return null;
  const pavimentos: PavimentoDaPlanta[] = [];
  for (const cru of raiz.pavimentos) {
    const p = objeto(cru);
    const imagens = objeto(p?.imagens);
    const humanizada = texto(imagens?.humanizada);
    if (!p || !imagens || !humanizada || !Array.isArray(p.andares)) continue;
    const andares = [...new Set(p.andares.map(inteiro).filter((a): a is number => a !== null))].sort((a, b) => a - b);
    if (andares.length === 0) continue;
    const unidades: UnidadeNaPlantaDoAndar[] = [];
    const ocultasMm: { andar: number; anel: PontoMm[] }[] = [];
    for (const u of Array.isArray(p.unidades) ? p.unidades : []) {
      const o = objeto(u);
      const id = texto(o?.unit_id);
      const andar = inteiro(o?.andar);
      if (!o || !id || andar === null || !Array.isArray(o.poligonos)) continue;
      const aneis = o.poligonos.map(anelDaColuna);
      if (aneis.length === 0 || aneis.some((a) => !a)) continue;
      const unitId = idDaUnidade(id);
      const anelMm = anelMmDaColuna(o.anelMm);
      if (unitId) unidades.push({ unitId, andar, poligonos: aneis as AnelNaImagem[], ...(anelMm ? { anelMm } : {}) });
      else if (anelMm) ocultasMm.push({ andar, anel: anelMm });
    }
    const comunsMm = (Array.isArray(p.comunsMm) ? p.comunsMm : []).map(anelMmDaColuna).filter((a): a is PontoMm[] => !!a);
    const comuns: ComumNaPlanta[] = [];
    for (const c of Array.isArray(p.comuns) ? p.comuns : []) {
      const o = objeto(c);
      const nome = texto(o?.nome);
      const poligono = anelDaColuna(o?.poligono);
      if (nome && poligono) comuns.push({ nome, poligono });
    }
    pavimentos.push({
      andares,
      nome: texto(p.nome) ?? '',
      elevacaoMm: numero(p.elevacaoMm),
      alturaMm: numero(p.alturaMm),
      imagens: {
        humanizada,
        ...(texto(imagens.tecnica) ? { tecnica: texto(imagens.tecnica)! } : {}),
        ...(texto(imagens.cotas) ? { cotas: texto(imagens.cotas)! } : {}),
      },
      unidades,
      comuns,
      ...(comunsMm.length ? { comunsMm } : {}),
      ...(ocultasMm.length ? { ocultasMm } : {}),
    });
  }
  return pavimentos.length > 0 ? { pavimentos } : null;
}

/** A planta traz a forma exata do prédio (P3)? O envio de antes da P3 só tem as imagens e os polígonos em fração. */
export function temFormaExata(planta: PlantaDoPredio | null | undefined): boolean {
  return !!planta?.pavimentos.some((p) => p.unidades.some((u) => u.anelMm) || (p.ocultasMm?.length ?? 0) > 0);
}

/** A planta de um andar: o pavimento que o cobre e só as unidades DAQUELE andar. Sem planta, ou andar fora = null. */
export function plantaDoAndar(planta: PlantaDoPredio | null | undefined, andar: number): { pavimento: PavimentoDaPlanta; unidades: UnidadeNaPlantaDoAndar[] } | null {
  const pavimento = planta?.pavimentos.find((p) => p.andares.includes(andar));
  return pavimento ? { pavimento, unidades: pavimento.unidades.filter((u) => u.andar === andar) } : null;
}

/** Por que o andar não tem planta (null = tem). Botão desligado sempre diz o motivo. */
export function motivoSemPlantaDoAndar(planta: PlantaDoPredio | null | undefined, andar: number): string | null {
  if (!planta) return MOTIVO_SEM_PLANTA_DO_PREDIO;
  return plantaDoAndar(planta, andar) ? null : MOTIVO_SEM_PLANTA_DESTE_ANDAR;
}

/** As imagens do pavimento pelo estilo da ficha (o mesmo seletor da planta da unidade). Sempre com a humanizada. */
export function estilosDoPavimento(p: PavimentoDaPlanta): Partial<Record<EstiloDaPlanta, string>> & { HUMANIZADA: string } {
  return {
    HUMANIZADA: p.imagens.humanizada,
    ...(p.imagens.tecnica ? { TECNICA: p.imagens.tecnica } : {}),
    ...(p.imagens.cotas ? { COM_MEDIDAS: p.imagens.cotas } : {}),
  };
}

/** O selo da planta do andar: é o desenho do projeto, mas continua ilustração. */
export const SELO_DA_PLANTA_DO_ANDAR = 'Gerada do projeto · imagem ilustrativa';
