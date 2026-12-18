/**
 * O MODELO DE ESQUADRIA EM VÁRIAS PORTAS E JANELAS (18/12/2026, `docs/planos/2026-12-18-modelo-em-varias-pecas.md`):
 * quais aberturas recebem, quais já seguem o modelo, quais não comportam a medida dele, e o lote que aplica.
 * O modelo entra INTEIRO — medidas, folhas, vidro e material —, como ao aplicar numa só (`comandosParaAplicarTipo`).
 */
import { nomeDaAbertura, wallLength, type BlueprintModel, type Command, type ObjectId, type Opening } from './blueprintKernel';
import { leitorDeAmbientes, type LeituraDaPeca } from './blueprintAplicarEmVarias';
import { comandosParaAplicarTipo } from './blueprintAplicarTipoDeEsquadria';
import { flipsDoLado, ladoDaFolhaNoModelo } from './blueprintFolhas';
import { textoEmCm } from './blueprintMedidaCm';
import { pecaEditavel } from './blueprintModelosDeComposicao';

import { torreDaPeca, type ContextoDasTorres } from './blueprintTorreDaPeca';
import { unidadePorEtiqueta } from './blueprintUnidades';

export type ModeloDeEsquadria = Parameters<typeof comandosParaAplicarTipo>[1];

export interface LeituraDaAbertura extends LeituraDaPeca {
  abertura: Opening;
  /** "Janela · 120 × 120 cm": as de 1200 e 1201 mm (o vão medido na importação) são a mesma medida. */
  grupo: string;
}

const cm = (mm: number) => textoEmCm(Math.round(mm / 10) * 10);
export const medidaDaEsquadria = (o: Pick<Opening, 'widthMm' | 'heightMm'>) => `${cm(o.widthMm)} × ${cm(o.heightMm)} cm`;
const grupoDaAbertura = (o: Opening) => `${nomeDaAbertura(o)} · ${medidaDaEsquadria(o)}`;

/**
 * As aberturas do mesmo tipo (`kind`) que podem receber modelo: a da cópia do pavimento tipo ou de grupo segue a origem e
 * não entra. A unidade é a dos ambientes dos dois lados do meio do vão.
 */
export function lerAberturas(model: BlueprintModel, kind: Opening['kind'], torres: ContextoDasTorres | null = null): LeituraDaAbertura[] {
  const editavel = pecaEditavel(model);
  const daEtiqueta = unidadePorEtiqueta(model);
  const paredes = new Map(model.walls.map((w) => [w.id, w]));
  const uidDoNivel = new Map(model.levels.map((l) => [l.id, l.uid]));
  const leitores = new Map<ObjectId, ReturnType<typeof leitorDeAmbientes>>();
  return model.openings.flatMap((o): LeituraDaAbertura[] => {
    const w = paredes.get(o.wallId);
    if (o.kind !== kind || !w || !editavel({ levelId: w.levelId, uid: o.uid })) return [];
    if (!leitores.has(w.levelId)) leitores.set(w.levelId, leitorDeAmbientes(model, w.levelId));
    const em = leitores.get(w.levelId)!;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L };
    const t = o.offsetMm + o.widthMm / 2;
    const d = w.thicknessMm / 2 + 60;
    const meio = { x: w.a.x + u.x * t, y: w.a.y + u.y * t };
    const unidades = [1, -1].flatMap((s) => {
      const uid = em({ x: meio.x - u.y * d * s, y: meio.y + u.x * d * s })?.labelUid;
      const unidade = uid ? daEtiqueta.get(uid) : undefined;
      return unidade ? [unidade.id] : [];
    });
    return [
      {
        id: o.id,
        levelId: w.levelId,
        abertura: o,
        grupo: grupoDaAbertura(o),
        unidades: new Set(unidades),
        torres: new Set(torres ? torreDaPeca({ levelUid: uidDoNivel.get(w.levelId)!, wallId: w.id, openingId: o.id }, torres).partes.map((p) => p.torreId) : []),
      },
    ];
  });
}

/** Igual por valor: o banco devolve as chaves noutra ordem, e campo ausente é campo vazio. */
const texto = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter(([, y]) => y != null && y !== '').sort(([a], [b]) => (a < b ? -1 : 1))) : x));

function segueOModelo(o: Opening, m: ModeloDeEsquadria): boolean {
  return (
    o.kind === m.kind &&
    (o.kind !== 'sliding' || o.embutida === m.embutida) &&
    o.widthMm === m.widthMm &&
    o.heightMm === m.heightMm &&
    o.sillMm === m.sillMm &&
    texto({ nome: o.esquadria?.nome, itemCode: o.esquadria?.itemCode, descricao: o.esquadria?.descricao, materiais: o.esquadria?.materiais ?? {} }) ===
      texto({ nome: m.nome, itemCode: m.itemCode, descricao: m.descricao, materiais: m.materiais ?? {} }) &&
    texto(o.vidro) === texto(m.vidro) &&
    texto(o.configuracao) === texto(m.configuracao)
  );
}

export const mudaDeTamanho = (o: Opening, m: ModeloDeEsquadria) => o.widthMm !== m.widthMm || o.heightMm !== m.heightMm || o.sillMm !== m.sillMm;

export interface AlvoDaEsquadria {
  /** Já seguem este modelo, sem ajuste. */
  prontas: LeituraDaAbertura[];
  /** Têm outro modelo, ou este ajustado na peça: o usuário decide. */
  comOutra: LeituraDaAbertura[];
  livres: LeituraDaAbertura[];
  /** A medida do modelo não cabe ali (parede curta ou baixa, outra abertura no caminho): ficam como estão. */
  naoCabem: LeituraDaAbertura[];
}

export function separarEsquadrias(model: BlueprintModel, leituras: readonly LeituraDaAbertura[], m: ModeloDeEsquadria): AlvoDaEsquadria {
  const r: AlvoDaEsquadria = { prontas: [], comOutra: [], livres: [], naoCabem: [] };
  const paredes = new Map(model.walls.map((w) => [w.id, w]));
  const daParede = new Map<ObjectId, Opening[]>();
  for (const o of model.openings) daParede.set(o.wallId, [...(daParede.get(o.wallId) ?? []), o]);
  // O vão cresce a partir do começo dele (`SetOpeningSize`): o que o limita é o começo da abertura seguinte.
  const cabe = (o: Opening) => {
    const w = paredes.get(o.wallId)!;
    const fim = o.offsetMm + m.widthMm;
    return (
      fim <= wallLength(w) &&
      m.sillMm + m.heightMm <= w.heightMm &&
      !daParede.get(o.wallId)!.some((x) => x.id !== o.id && x.offsetMm >= o.offsetMm && x.offsetMm < fim)
    );
  };
  for (const l of leituras) {
    if (segueOModelo(l.abertura, m)) r.prontas.push(l);
    else if (!cabe(l.abertura)) r.naoCabem.push(l);
    else if (l.abertura.esquadria?.nome) r.comOutra.push(l);
    else r.livres.push(l);
  }
  return r;
}

/**
 * O lote: um comando só (`EditMany`). A folha recolhida da de deslizar e da embutida vai para o lado que cabe, como ao
 * aplicar numa só — lido com todas as aberturas já na medida nova.
 */
export function comandosParaAplicarEsquadriaEmVarias(model: BlueprintModel, ids: readonly ObjectId[], m: ModeloDeEsquadria): Command[] {
  const alvo = new Set(ids);
  const nova = (o: Opening): Opening => ({
    ...o,
    kind: m.kind,
    embutida: m.kind === 'sliding' && m.embutida,
    widthMm: m.widthMm,
    heightMm: m.heightMm,
    sillMm: m.sillMm,
    configuracao: m.configuracao ?? undefined,
  });
  const openings = model.openings.map((o) => (alvo.has(o.id) ? nova(o) : o));
  const edicoes = openings.flatMap((o) => {
    if (!alvo.has(o.id)) return [];
    const atual = { hingeAtStart: o.hingeAtStart ?? true, swingReversed: o.swingReversed ?? false };
    return [...comandosParaAplicarTipo(o.id, m), ...flipsDoLado(o.id, atual, ladoDaFolhaNoModelo({ walls: model.walls, openings }, o.wallId, o))];
  });
  return edicoes.length ? [{ type: 'EditMany', edicoes }] : [];
}
