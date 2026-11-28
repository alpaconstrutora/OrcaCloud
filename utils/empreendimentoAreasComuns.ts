/**
 * ÁREAS COMUNS DO EMPREENDIMENTO (28/11/2026, plano `docs/planos/2026-11-28-areas-comuns-circulacao.md`).
 *
 * - A área de uma área comum ligada a um pavimento-modelo (`floor_id`) é a de UM andar: o total multiplica
 *   pelas repetições do pavimento (`repeat_count`).
 * - Rateio automático nas unidades (decisão do usuário: "as duas opções manualmente e rateio automatico"):
 *   proporcional à área privativa, por escopo — área com torre vai para as unidades daquela torre; área sem
 *   torre vai para todas as unidades do empreendimento. Área vendável não entra. Arredonda em centésimos pelo
 *   maior resto, então a soma rateada fecha com a cadastrada. Quem grava é a tela (updateUnit por unidade);
 *   o rateio oficial de cartório continua sendo o da NBR 12721.
 *
 * Puro: sem banco, sem React.
 */
import type { CommonAreaCategory, EmpreendimentoCommonArea, EmpreendimentoFloor, EmpreendimentoUnit } from '../types/empreendimento';

export const CATEGORIAS_DE_AREA_COMUM: { id: CommonAreaCategory; rotulo: string; cor: string }[] = [
  { id: 'CIRCULACAO_HORIZONTAL', rotulo: 'Circulação horizontal', cor: 'text-sky-600' },
  { id: 'CIRCULACAO_VERTICAL', rotulo: 'Circulação vertical', cor: 'text-indigo-600' },
  { id: 'LAZER', rotulo: 'Lazer', cor: 'text-emerald-600' },
  { id: 'COMUM', rotulo: 'Comum', cor: 'text-blue-600' },
  { id: 'TECNICA', rotulo: 'Técnica', cor: 'text-amber-600' },
  { id: 'GARAGEM', rotulo: 'Garagem', cor: 'text-slate-500' },
  { id: 'OUTRO', rotulo: 'Outro', cor: 'text-gray-500' },
];

export const rotuloDaCategoria = (c: CommonAreaCategory | string): string =>
  CATEGORIAS_DE_AREA_COMUM.find((x) => x.id === c)?.rotulo ?? String(c);

/** Atalhos da tela: nome + categoria de uso comum em torre. */
export const ATALHOS_DE_AREA_COMUM: { nome: string; categoria: CommonAreaCategory }[] = [
  { nome: 'Hall', categoria: 'CIRCULACAO_HORIZONTAL' },
  { nome: 'Corredor', categoria: 'CIRCULACAO_HORIZONTAL' },
  { nome: 'Escada', categoria: 'CIRCULACAO_VERTICAL' },
  { nome: 'Elevador', categoria: 'CIRCULACAO_VERTICAL' },
  { nome: 'Shaft', categoria: 'CIRCULACAO_VERTICAL' },
];

type AreaComum = Pick<EmpreendimentoCommonArea, 'id' | 'tower_id' | 'floor_id' | 'area' | 'is_vendavel' | 'name' | 'category'>;
type Pavimento = Pick<EmpreendimentoFloor, 'id' | 'repeat_count'>;

/** Quantos andares a área cobre: as repetições do pavimento-modelo; sem pavimento, 1. */
export function repeticoesDaAreaComum(area: Pick<AreaComum, 'floor_id'>, pavimentos: ReadonlyMap<string, Pavimento>): number {
  const p = area.floor_id ? pavimentos.get(area.floor_id) : undefined;
  return p ? Math.max(1, p.repeat_count || 1) : 1;
}

/** Área total da linha (m²): área de um andar × repetições. Sem metragem, 0. */
export function areaTotalDaAreaComum(area: Pick<AreaComum, 'floor_id' | 'area'>, pavimentos: ReadonlyMap<string, Pavimento>): number {
  const a = Number(area.area ?? 0);
  if (!(Number.isFinite(a) && a > 0)) return 0;
  return a * repeticoesDaAreaComum(area, pavimentos);
}

/** Total por categoria (m²), na ordem de CATEGORIAS_DE_AREA_COMUM, só as que têm área. */
export function totaisPorCategoria(areas: readonly AreaComum[], pavimentos: ReadonlyMap<string, Pavimento>): { categoria: CommonAreaCategory; total: number }[] {
  const soma = new Map<CommonAreaCategory, number>();
  for (const a of areas) soma.set(a.category, (soma.get(a.category) ?? 0) + areaTotalDaAreaComum(a, pavimentos));
  return CATEGORIAS_DE_AREA_COMUM.filter((c) => (soma.get(c.id) ?? 0) > 0).map((c) => ({ categoria: c.id, total: soma.get(c.id)! }));
}

/**
 * Divide `totalCentesimos` proporcionalmente aos pesos, em inteiros, pelo maior resto: a soma das partes é
 * exatamente o total. Empate no resto: a ordem de entrada decide.
 */
export function dividirPeloMaiorResto(totalCentesimos: number, pesos: readonly number[]): number[] {
  const somaPesos = pesos.reduce((s, p) => s + p, 0);
  if (!(somaPesos > 0) || totalCentesimos <= 0) return pesos.map(() => 0);
  const brutas = pesos.map((p) => (totalCentesimos * p) / somaPesos);
  const partes = brutas.map(Math.floor);
  let sobra = totalCentesimos - partes.reduce((s, p) => s + p, 0);
  const ordem = brutas.map((b, i) => ({ i, resto: b - Math.floor(b) })).sort((a, b) => b.resto - a.resto || a.i - b.i);
  for (let k = 0; sobra > 0; k = (k + 1) % ordem.length, sobra--) partes[ordem[k].i]++;
  return partes;
}

export interface LinhaDoRateio {
  unitId: string;
  torreId: string;
  torre: string;
  unidade: string;
  privativa: number;
  antes: number | null;
  depois: number;
}

export interface Rateio {
  linhas: LinhaDoRateio[];
  avisos: string[];
  /** Soma das áreas que entram no rateio (m², não vendáveis, com torre conhecida ou do empreendimento). */
  totalARatear: number;
}

type Unidade = Pick<EmpreendimentoUnit, 'id' | 'name' | 'private_area' | 'common_area'>;

/**
 * Rateio das áreas comuns nas unidades. Só entram as unidades que recebem alguma parte: unidade de uma torre sem
 * área comum (e sem área do empreendimento) fica como está — o rateio não zera o que foi digitado à mão.
 */
export function ratearAreasComuns(params: {
  areas: readonly AreaComum[];
  torres: readonly { id: string; name: string }[];
  unidadesPorTorre: Readonly<Record<string, readonly Unidade[] | undefined>>;
  pavimentos: ReadonlyMap<string, Pavimento>;
}): Rateio {
  const { areas, torres, unidadesPorTorre, pavimentos } = params;
  const avisos: string[] = [];
  const idsDasTorres = new Set(torres.map((t) => t.id));

  const centesimosPorEscopo = new Map<string | null, number>();
  let semMetragem = 0;
  let vendaveis = 0;
  let torreDesconhecida = 0;
  for (const a of areas) {
    if (a.is_vendavel) { vendaveis++; continue; }
    const total = areaTotalDaAreaComum(a, pavimentos);
    if (total <= 0) { semMetragem++; continue; }
    const escopo = a.tower_id ?? null;
    if (escopo && !idsDasTorres.has(escopo)) { torreDesconhecida++; continue; }
    centesimosPorEscopo.set(escopo, (centesimosPorEscopo.get(escopo) ?? 0) + Math.round(total * 100));
  }
  if (vendaveis) avisos.push(`${vendaveis} área(s) vendável(is) não entram no rateio.`);
  if (semMetragem) avisos.push(`${semMetragem} área(s) sem metragem não entram no rateio.`);
  if (torreDesconhecida) avisos.push(`${torreDesconhecida} área(s) de uma torre que não existe mais não entram no rateio.`);

  // Unidades com privativa (as que podem receber), na ordem das torres.
  const todas: { u: Unidade; t: { id: string; name: string }; privativa: number }[] = [];
  const semPrivativa: string[] = [];
  for (const t of torres) {
    for (const u of unidadesPorTorre[t.id] ?? []) {
      const privativa = Number(u.private_area ?? 0);
      if (Number.isFinite(privativa) && privativa > 0) todas.push({ u, t, privativa });
      else semPrivativa.push(u.name);
    }
  }

  const recebido = new Map<string, number>(); // unitId → centésimos
  const distribuir = (centesimos: number, destino: typeof todas) => {
    const partes = dividirPeloMaiorResto(centesimos, destino.map((d) => d.privativa));
    destino.forEach((d, i) => recebido.set(d.u.id, (recebido.get(d.u.id) ?? 0) + partes[i]));
  };

  let totalCentesimos = 0;
  for (const [escopo, centesimos] of centesimosPorEscopo) {
    const destino = escopo === null ? todas : todas.filter((d) => d.t.id === escopo);
    if (!destino.length) {
      const nome = escopo === null ? 'do empreendimento' : `da torre "${torres.find((t) => t.id === escopo)?.name ?? ''}"`;
      avisos.push(`As áreas comuns ${nome} não têm unidade com área privativa para receber o rateio.`);
      continue;
    }
    distribuir(centesimos, destino);
    totalCentesimos += centesimos;
  }

  if (semPrivativa.length && recebido.size) {
    avisos.push(`${semPrivativa.length} unidade(s) sem área privativa ficam como estão: ${semPrivativa.slice(0, 8).join(', ')}${semPrivativa.length > 8 ? '…' : ''}.`);
  }
  for (const t of torres) {
    const daTorre = todas.filter((d) => d.t.id === t.id);
    if (daTorre.length && !daTorre.some((d) => recebido.has(d.u.id))) {
      avisos.push(`Torre "${t.name}" sem área comum cadastrada: as unidades dela ficam como estão.`);
    }
  }

  const linhas: LinhaDoRateio[] = todas
    .filter((d) => recebido.has(d.u.id))
    .map((d) => ({
      unitId: d.u.id,
      torreId: d.t.id,
      torre: d.t.name,
      unidade: d.u.name,
      privativa: d.privativa,
      antes: d.u.common_area ?? null,
      depois: recebido.get(d.u.id)! / 100,
    }));

  return { linhas, avisos, totalARatear: totalCentesimos / 100 };
}
