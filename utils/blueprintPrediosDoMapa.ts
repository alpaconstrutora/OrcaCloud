/**
 * OS PRÉDIOS DO MAPA NO ENTORNO DO ESTUDO (13/12/2026, fase 1 de docs/planos/2026-12-13-vizinhos-do-mapa-overture.md).
 *
 * Puro. O formato gravado em `blueprint_study_entorno.predios_do_mapa`, a leitura da camada `building` dos ladrilhos
 * do Overture Maps, a regra da altura e o "buscar de novo" que não perde a altura corrigida à mão.
 *
 * ─── POR QUE O OVERTURE, E NÃO SÓ O OPENSTREETMAP ───────────────────────────
 *
 * Medido em Cambuí-MG (Garden, 12/12/2026): o OpenStreetMap tinha 8 prédios num raio de 1 km; o Overture, 6.275 — os
 * contornos do Google Open Buildings e do Microsoft ML Buildings somados aos do OSM. Nenhum com altura, então a
 * altura é ESTIMADA quando o mapa não a traz, e cada prédio grava de onde veio a dele.
 *
 * Os contornos ficam em latitude/longitude (não em mm do desenho): a georreferência do estudo pode mudar depois, e a
 * conversão para o desenho é feita na hora de usar (`geoParaLocal`).
 *
 * Licença: ODbL (a de cada fonte vem no próprio prédio). A atribuição aparece onde os prédios aparecem.
 */

import type { Georreferencia, Point } from './blueprintKernel';
import { areaNoLadrilho, geoDoLadrilho, recortarNoLadrilho, type CaixaGeo, type Ladrilho } from './blueprintMaqueteOsm';
import { geoParaLocal, metrosPorGrauLatitude, metrosPorGrauLongitude, type LatLon } from './blueprintTopografia';
import type { CamadaMvt, ValorMvt } from './geo/mvt';

/** Raio da busca em volta do terreno: o quarteirão e a vista de quem está no prédio, sem pesar no portal. */
export const RAIO_DOS_PREDIOS_M = 250;
/**
 * Até onde os prédios do mapa entram no SOL da Planta (horas de sol por ambiente, sol da massa, sombra no 3D): a
 * sombra de um sobrado de 6 m com o sol a 10° chega a ~35 m; 60 m cobre o quarteirão sem encher a conta de prismas.
 */
export const RAIO_NO_SOL_DA_PLANTA_M = 60;
/** Até onde vão ao Espelho de Vendas 3D: a vizinhança que o comprador reconhece, sem pesar no portal. */
export const RAIO_NO_ESPELHO_M = 200;
export const ATRIBUICAO_OVERTURE = '© Overture Maps Foundation · © colaboradores do OpenStreetMap';

/** A altura estimada (quando o mapa não traz altura nem andares), pela área do contorno. */
export const ALTURA_ESTIMADA_M = 6;
export const ALTURA_ESTIMADA_PEQUENO_M = 3.5;
export const ALTURA_ESTIMADA_GRANDE_M = 8.5;
export const AREA_PEQUENO_M2 = 70;
export const AREA_GRANDE_M2 = 350;
export const PE_DIREITO_DO_MAPA_M = 3;

/** De onde veio a altura: do mapa, dos andares do mapa, estimada pela área, ou corrigida à mão (fase 3). */
export type OrigemDaAltura = 'MAPA' | 'ANDARES' | 'ESTIMADA' | 'MANUAL';
const ORIGENS: readonly OrigemDaAltura[] = ['MAPA', 'ANDARES', 'ESTIMADA', 'MANUAL'];

export interface PredioDoMapa {
  /** Id do Overture. O prédio que cruza a borda de dois ladrilhos vem em dois pedaços com o mesmo id. */
  id: string;
  /** Contorno, sem repetir o primeiro ponto no fim. */
  anel: LatLon[];
  alturaM: number;
  origemDaAltura: OrigemDaAltura;
  nome: string | null;
  /** `class` do Overture (church, house, …), quando há. */
  classe: string | null;
  /**
   * Só na altura corrigida à mão (MANUAL, fase 3): a altura que o mapa dava, para "Voltar à do mapa". Buscar de novo
   * a atualiza com a do mapa novo e mantém a corrigida.
   */
  alturaDoMapa?: { alturaM: number; origem: Exclude<OrigemDaAltura, 'MANUAL'> };
}

/** O que mora em `blueprint_study_entorno.predios_do_mapa`. */
export interface PrediosDoMapa {
  versao: 1;
  fonte: 'OVERTURE';
  /** A versão do Overture de onde vieram (ex.: "2026-11-18.0"). */
  release: string;
  /** ISO. */
  buscadoEm: string;
  centro: LatLon;
  raioM: number;
  atribuicao: string;
  predios: PredioDoMapa[];
}

// ── Geometria em latitude/longitude ─────────────────────────────────────────

/** Área (m²) de um anel em lat/lon — projeção plana local, de sobra para um prédio. */
export function areaM2DoAnel(anel: readonly LatLon[]): number {
  if (anel.length < 3) return 0;
  const kx = metrosPorGrauLongitude(anel[0].lat);
  const ky = metrosPorGrauLatitude(anel[0].lat);
  let s = 0;
  for (let i = 0; i < anel.length; i++) {
    const a = anel[i];
    const b = anel[(i + 1) % anel.length];
    s += (a.lon - anel[0].lon) * kx * ((b.lat - anel[0].lat) * ky) - (b.lon - anel[0].lon) * kx * ((a.lat - anel[0].lat) * ky);
  }
  return Math.abs(s) / 2;
}

/** Distância (m) do centro do contorno (média dos vértices) a um ponto. */
export function distanciaAoCentroM(anel: readonly LatLon[], ponto: LatLon): number {
  const lat = anel.reduce((s, p) => s + p.lat, 0) / anel.length;
  const lon = anel.reduce((s, p) => s + p.lon, 0) / anel.length;
  return Math.hypot((lon - ponto.lon) * metrosPorGrauLongitude(ponto.lat), (lat - ponto.lat) * metrosPorGrauLatitude(ponto.lat));
}

/** A caixa geográfica do círculo de busca. */
export function caixaDoRaio(centro: LatLon, raioM: number): CaixaGeo {
  const dLat = raioM / metrosPorGrauLatitude(centro.lat);
  const dLon = raioM / metrosPorGrauLongitude(centro.lat);
  return { sul: centro.lat - dLat, norte: centro.lat + dLat, oeste: centro.lon - dLon, leste: centro.lon + dLon };
}

// ── A altura ────────────────────────────────────────────────────────────────

const numeroPositivo = (v: ValorMvt | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/** Altura do mapa → andares × 3 m → estimada pela área. */
export function alturaDoPredio(propriedades: Record<string, ValorMvt>, areaM2: number): { alturaM: number; origem: OrigemDaAltura } {
  const altura = numeroPositivo(propriedades.height);
  if (altura != null) return { alturaM: altura, origem: 'MAPA' };
  const andares = numeroPositivo(propriedades.num_floors);
  if (andares != null) return { alturaM: andares * PE_DIREITO_DO_MAPA_M, origem: 'ANDARES' };
  const estimada = areaM2 < AREA_PEQUENO_M2 ? ALTURA_ESTIMADA_PEQUENO_M : areaM2 > AREA_GRANDE_M2 ? ALTURA_ESTIMADA_GRANDE_M : ALTURA_ESTIMADA_M;
  return { alturaM: estimada, origem: 'ESTIMADA' };
}

// ── O ladrilho ──────────────────────────────────────────────────────────────

const arred = (v: number) => Math.round(v * 1e7) / 1e7;
const texto = (v: ValorMvt | undefined): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * A camada `building` de um ladrilho do Overture → prédios (um por anel externo, recortado no ladrilho — o ladrilho
 * traz margem além da borda, e sem o recorte o prédio da divisa sairia duas vezes, sobreposto). Subsolo fica de fora.
 */
export function prediosDaCamadaOverture(camada: CamadaMvt, t: Ladrilho): PredioDoMapa[] {
  const out: PredioDoMapa[] = [];
  camada.feicoes.forEach((f, i) => {
    if (f.tipo !== 3 || f.propriedades.is_underground === true) return;
    const id = texto(f.propriedades.id) ?? (f.id != null ? String(f.id) : `${t.z}/${t.x}/${t.y}/${i}`);
    f.geometria.forEach((anelDoLadrilho, k) => {
      if (areaNoLadrilho(anelDoLadrilho) <= 0) return; // furo (pátio interno): o bloco não o abre
      const recortado = recortarNoLadrilho(anelDoLadrilho, camada.extent);
      if (recortado.length < 3 || Math.abs(areaNoLadrilho(recortado)) < 1) return;
      const anel = recortado.map((p) => {
        const g = geoDoLadrilho(t, p.x, p.y, camada.extent);
        return { lat: arred(g.lat), lon: arred(g.lon) };
      });
      const { alturaM, origem } = alturaDoPredio(f.propriedades, areaM2DoAnel(anel));
      out.push({
        id: k === 0 ? id : `${id}#${k}`,
        anel,
        alturaM,
        origemDaAltura: origem,
        nome: texto(f.propriedades['@name']),
        classe: texto(f.propriedades.class),
      });
    });
  });
  return out;
}

// ── Montar o que se grava ───────────────────────────────────────────────────

/**
 * O que se grava depois de uma busca: só os prédios cujo centro cai no raio, e a altura corrigida à mão (MANUAL) da
 * busca anterior volta para o mesmo id — buscar de novo atualiza o mapa sem desfazer o trabalho de quem corrigiu.
 */
export function montarPrediosDoMapa(e: {
  release: string;
  buscadoEm: string;
  centro: LatLon;
  raioM: number;
  predios: readonly PredioDoMapa[];
  anteriores?: PrediosDoMapa | null;
}): PrediosDoMapa {
  const manuais = new Map((e.anteriores?.predios ?? []).filter((p) => p.origemDaAltura === 'MANUAL').map((p) => [p.id, p.alturaM]));
  const predios = e.predios
    .filter((p) => p.anel.length >= 3 && distanciaAoCentroM(p.anel, e.centro) <= e.raioM)
    .map((p): PredioDoMapa => {
      const manual = manuais.get(p.id);
      if (manual == null || p.origemDaAltura === 'MANUAL') return p;
      return { ...p, alturaM: manual, origemDaAltura: 'MANUAL', alturaDoMapa: { alturaM: p.alturaM, origem: p.origemDaAltura } };
    });
  return {
    versao: 1,
    fonte: 'OVERTURE',
    release: e.release,
    buscadoEm: e.buscadoEm,
    centro: { lat: arred(e.centro.lat), lon: arred(e.centro.lon) },
    raioM: e.raioM,
    atribuicao: ATRIBUICAO_OVERTURE,
    predios,
  };
}

// ── Corrigir a altura à mão (fase 3) ────────────────────────────────────────

export const ALTURA_MINIMA_M = 1;
export const ALTURA_MAXIMA_M = 300;

/**
 * A altura corrigida à mão de UM prédio (todas as peças com o id — o prédio cortado na divisa de dois ladrilhos vem em
 * duas): `alturaM` = a nova (MANUAL, ao décimo de metro); `null` = volta à do mapa (a guardada; sem ela, a estimada
 * pela área). Lança com a frase para a tela quando a altura está fora da faixa ou o prédio não está na lista.
 */
export function corrigirAlturaDoPredio(d: PrediosDoMapa, id: string, alturaM: number | null): PrediosDoMapa {
  if (alturaM != null && !(Number.isFinite(alturaM) && alturaM >= ALTURA_MINIMA_M && alturaM <= ALTURA_MAXIMA_M)) {
    throw new Error(`a altura precisa estar entre ${ALTURA_MINIMA_M} e ${ALTURA_MAXIMA_M} m`);
  }
  if (!d.predios.some((p) => p.id === id)) throw new Error('este prédio não está mais na lista gravada (alguém buscou de novo?)');
  const predios = d.predios.map((p): PredioDoMapa => {
    if (p.id !== id) return p;
    const { alturaDoMapa, ...resto } = p;
    const doMapa = p.origemDaAltura === 'MANUAL' ? alturaDoMapa : { alturaM: p.alturaM, origem: p.origemDaAltura as Exclude<OrigemDaAltura, 'MANUAL'> };
    if (alturaM == null) {
      if (p.origemDaAltura !== 'MANUAL') return p;
      if (doMapa) return { ...resto, alturaM: doMapa.alturaM, origemDaAltura: doMapa.origem };
      const est = alturaDoPredio({}, areaM2DoAnel(p.anel));
      return { ...resto, alturaM: est.alturaM, origemDaAltura: est.origem };
    }
    return { ...resto, alturaM: Math.round(alturaM * 10) / 10, origemDaAltura: 'MANUAL', ...(doMapa ? { alturaDoMapa: doMapa } : {}) };
  });
  return { ...d, predios };
}

// ── Ler do banco ────────────────────────────────────────────────────────────

const ehLatLon = (p: unknown): p is LatLon =>
  !!p && typeof p === 'object' && typeof (p as LatLon).lat === 'number' && typeof (p as LatLon).lon === 'number' && Number.isFinite((p as LatLon).lat) && Number.isFinite((p as LatLon).lon);

/** Do banco (jsonb) para o app. Fora do formato = null (nunca buscado); prédio torto fica de fora sozinho. */
export function prediosDoMapaDaColuna(raw: unknown): PrediosDoMapa | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.versao !== 1 || r.fonte !== 'OVERTURE' || typeof r.release !== 'string' || typeof r.buscadoEm !== 'string' || !ehLatLon(r.centro)) return null;
  const raioM = Number(r.raioM);
  if (!(raioM > 0)) return null;
  const predios: PredioDoMapa[] = [];
  for (const v of Array.isArray(r.predios) ? r.predios : []) {
    const p = v as Partial<PredioDoMapa> | null;
    const alturaM = Number(p?.alturaM);
    if (!p || typeof p.id !== 'string' || !Array.isArray(p.anel) || p.anel.length < 3 || !p.anel.every(ehLatLon) || !(alturaM > 0)) continue;
    const origemDaAltura = ORIGENS.includes(p.origemDaAltura as OrigemDaAltura) ? (p.origemDaAltura as OrigemDaAltura) : 'ESTIMADA';
    const doMapa = p.alturaDoMapa as { alturaM?: unknown; origem?: unknown } | undefined;
    const alturaDoMapa =
      origemDaAltura === 'MANUAL' && doMapa && Number(doMapa.alturaM) > 0 && ORIGENS.includes(doMapa.origem as OrigemDaAltura) && doMapa.origem !== 'MANUAL'
        ? { alturaM: Number(doMapa.alturaM), origem: doMapa.origem as Exclude<OrigemDaAltura, 'MANUAL'> }
        : undefined;
    predios.push({
      id: p.id,
      anel: p.anel.map((q) => ({ lat: q.lat, lon: q.lon })),
      alturaM,
      origemDaAltura,
      nome: typeof p.nome === 'string' ? p.nome : null,
      classe: typeof p.classe === 'string' ? p.classe : null,
      ...(alturaDoMapa ? { alturaDoMapa } : {}),
    });
  }
  return {
    versao: 1,
    fonte: 'OVERTURE',
    release: r.release,
    buscadoEm: r.buscadoEm,
    centro: { lat: r.centro.lat, lon: r.centro.lon },
    raioM,
    atribuicao: typeof r.atribuicao === 'string' && r.atribuicao ? r.atribuicao : ATRIBUICAO_OVERTURE,
    predios,
  };
}

/** Quantos prédios por origem da altura (o resumo da gaveta). */
export function contarPorOrigem(p: PrediosDoMapa): Record<OrigemDaAltura, number> {
  const c: Record<OrigemDaAltura, number> = { MAPA: 0, ANDARES: 0, ESTIMADA: 0, MANUAL: 0 };
  for (const x of p.predios) c[x.origemDaAltura]++;
  return c;
}

// ── No desenho ──────────────────────────────────────────────────────────────

/** Um prédio do mapa no desenho do estudo (mm). */
export interface PredioDoMapaNoDesenho {
  /** O id do PRÉDIO no Overture — repetido nas peças do prédio cortado na divisa de dois ladrilhos (a altura é uma só). */
  id: string;
  /** Única por PEÇA (o id, e `id~2`, `id~3`… nas peças seguintes): a chave do desenho. */
  chave: string;
  rotulo: string;
  anel: Point[];
  alturaM: number;
  origemDaAltura: OrigemDaAltura;
}

function dentroDoPoligono(p: Point, poli: readonly Point[]): boolean {
  let dentro = false;
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const a = poli[i];
    const b = poli[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dentro = !dentro;
  }
  return dentro;
}

export const centroDoAnel = (anel: readonly Point[]): Point => ({ x: anel.reduce((s, p) => s + p.x, 0) / anel.length, y: anel.reduce((s, p) => s + p.y, 0) / anel.length });

const metros = (v: number) => `${String(Math.round(v * 10) / 10).replace('.', ',')} m`;

/**
 * Os prédios gravados → o desenho do estudo (pela georreferência de AGORA). O prédio cujo centro cai DENTRO DO LOTE
 * sai: é o que existe hoje no terreno, e ali o projeto o substitui (no Garden, 4 contornos).
 */
export function prediosDoMapaNoDesenho(d: PrediosDoMapa, geo: Georreferencia, lote: readonly Point[] | null = null): PredioDoMapaNoDesenho[] {
  const out: PredioDoMapaNoDesenho[] = [];
  const vistos = new Map<string, number>();
  for (const p of d.predios) {
    const anel = p.anel.map((c) => geoParaLocal(c, geo));
    if (anel.length < 3) continue;
    if (lote && lote.length >= 3 && dentroDoPoligono(centroDoAnel(anel), lote)) continue;
    const quanto = `${metros(p.alturaM)}${p.origemDaAltura === 'ESTIMADA' ? ' (estimada)' : ''}`;
    const n = (vistos.get(p.id) ?? 0) + 1;
    vistos.set(p.id, n);
    out.push({ id: p.id, chave: n === 1 ? p.id : `${p.id}~${n}`, rotulo: `${p.nome ?? 'Prédio do mapa'} · ${quanto}`, anel, alturaM: p.alturaM, origemDaAltura: p.origemDaAltura });
  }
  return out;
}

/** Só os que têm o centro a até `raioM` do ponto (mm do desenho). */
export function prediosNoRaio<T extends { anel: readonly Point[] }>(predios: readonly T[], centro: Point, raioM: number): T[] {
  const r = raioM * 1000;
  return predios.filter((p) => {
    const c = centroDoAnel(p.anel);
    return Math.hypot(c.x - centro.x, c.y - centro.y) <= r;
  });
}

/** No formato dos prismas do entorno (sol da Planta, 3D, Espelho): contorno em mm e altura em mm. */
export const prismasDosPrediosDoMapa = (predios: readonly PredioDoMapaNoDesenho[]): { id: string; rotulo: string; anel: Point[]; alturaMm: number }[] =>
  predios.map((p) => ({ id: `mapa:${p.chave}`, rotulo: p.rotulo, anel: p.anel.map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) })), alturaMm: Math.round(p.alturaM * 1000) }));
