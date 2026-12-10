/**
 * PRÉVIA DA ESQUADRIA NO EDITOR DE MODELOS — frente 3b (09/12/2026).
 *
 * O editor mostra a variação selecionada em planta, elevação e 3D enquanto se edita. Nada de desenho próprio: a
 * variação vira um desenho de UMA parede com a esquadria (`desenhoDaEsquadria`) — a planta sai do mesmo
 * `desenharPlanta` das pranchas e o 3D monta o mesmo desenho no `Blueprint3DViewer` —, e a elevação das folhas sai do
 * mesmo `simboloDaElevacao` da fachada. Assim a prévia é o que o desenho vai mostrar.
 */
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type MateriaisDaEsquadria } from './blueprintKernel';
import { retangulosDasPartes, simboloDaElevacao, trechosDasFolhas, type ParteNaVista, type SegmentoDeElevacao } from './blueprintFolhas';
import type { TipoDeEsquadria } from '../services/blueprintOpeningTypeService';

export type EsquadriaDaPrevia = Pick<TipoDeEsquadria, 'nome' | 'kind' | 'widthMm' | 'heightMm' | 'sillMm' | 'embutida' | 'vidro' | 'configuracao'> & {
  /** Frente 3a, aparência: o material por parte do modelo — a prévia pinta pelas cores dele. */
  materiais?: MateriaisDaEsquadria;
};

/** Parede de cada lado da esquadria, para a planta e o 3D terem contexto. */
const FOLGA_MM = 600;
const ESPESSURA_MM = 150;

/** O desenho de uma parede com a esquadria; `null` quando a medida (no meio da digitação) não forma uma esquadria. */
export function desenhoDaEsquadria(e: EsquadriaDaPrevia): BlueprintModel | null {
  // O kernel aceita uma abertura de largura 0 — na prévia, isso é medida ainda sendo digitada.
  const medida = (mm: number) => Number.isFinite(mm) && mm > 0;
  if (!medida(e.widthMm) || !medida(e.heightMm) || !Number.isFinite(e.sillMm) || e.sillMm < 0) return null;
  try {
    const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Prévia', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const nivel = n.levels[0].id;
    const comprimento = e.widthMm + 2 * FOLGA_MM;
    const altura = Math.max(2800, e.sillMm + e.heightMm + 300);
    const w = applyCommand(n, { type: 'AddWall', levelId: nivel, a: point(0, 0), b: point(comprimento, 0), thicknessMm: ESPESSURA_MM, heightMm: altura }).model;
    const folhas = e.configuracao && !(e.kind === 'sliding' && e.embutida) ? { configuracao: e.configuracao } : {};
    return applyBatch(w, [
      {
        type: 'AddOpening',
        wallId: w.walls[0].id,
        kind: e.kind,
        offsetMm: FOLGA_MM,
        widthMm: e.widthMm,
        heightMm: e.heightMm,
        sillMm: e.sillMm,
        embutida: e.embutida,
        esquadria: { nome: e.nome || 'Esquadria', itemCode: '', descricao: '', ...(e.materiais && Object.keys(e.materiais).length ? { materiais: { ...e.materiais } } : {}) },
        ...folhas,
        ...(e.vidro ? { vidro: e.vidro } : {}),
      },
    ]).model;
  } catch {
    return null;
  }
}

/**
 * A elevação da esquadria vista de frente: o vão (u ao longo, v a cota) e o símbolo das folhas. A dobradiça segue a
 * regra da fachada (`folhasNaFachada` em `blueprintElevation.ts`): a primeira metade das folhas gira pela ponta
 * inicial, a segunda pela final.
 */
export function elevacaoDaEsquadria(e: EsquadriaDaPrevia): { vao: { uMin: number; uMax: number; vMin: number; vMax: number }; segmentos: SegmentoDeElevacao[]; partes: ParteNaVista[] } {
  const vao = { uMin: 0, uMax: e.widthMm, vMin: e.sillMm, vMax: e.sillMm + e.heightMm };
  const c = e.configuracao;
  if (!c || (e.kind === 'sliding' && e.embutida)) return { vao, segmentos: [], partes: [] };
  // As partes (frente 3a): dobradiça no início, como a prévia desenha — `u` é a própria distância ao longo do vão.
  const partes = retangulosDasPartes({ kind: e.kind, offsetMm: 0, widthMm: e.widthMm, heightMm: e.heightMm, sillMm: e.sillMm, hingeAtStart: true, swingReversed: false, configuracao: c }, ESPESSURA_MM).map(
    (r) => ({ parte: r.parte, uMin: r.u0, uMax: r.u1, vMin: r.v0, vMax: r.v1 }),
  );
  const trechos = trechosDasFolhas(c.folhas, e.widthMm);
  const N = trechos.length;
  const folhas = trechos.map(({ folha, de, ate }, i) => ({ uMin: de, uMax: ate, mecanismo: folha.mecanismo, uDobradica: i < N / 2 ? de : ate }));
  const bandeira = c.bandeira ? { v: vao.vMax - c.bandeira.alturaMm, mecanismo: c.bandeira.mecanismo } : undefined;
  return { vao, segmentos: simboloDaElevacao({ ...vao, folhas, ...(bandeira ? { bandeira } : {}) }), partes };
}
