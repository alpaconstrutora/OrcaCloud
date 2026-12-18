/**
 * QUAIS PAREDES recebem o modelo (18/12/2026, `docs/planos/2026-12-18-modelo-em-varias-paredes.md`): a leitura de cada
 * parede do desenho — o que há dos dois lados, de que unidades e torres é — e a escolha por lugar, tipo e espessura.
 * Puro; quem aplica é `comandosParaAplicarModeloDeParede`.
 */
import type { BlueprintModel, CamadaParede, ObjectId, Space, Wall } from './blueprintKernel';
import { ambienteAberto, noAmbiente } from './blueprintAmbienteAberto';
import { paredeIgualAoModelo, pecaEditavel } from './blueprintModelosDeComposicao';
import { torreDaPeca, type ContextoDasTorres } from './blueprintTorreDaPeca';
import { unidadePorEtiqueta } from './blueprintUnidades';

export type TipoPeloLado = 'EXTERNA' | 'ENTRE_UNIDADES' | 'UNIDADE_COMUM' | 'INTERNA' | 'SOLTA';

export const ROTULO_DO_TIPO_PELO_LADO: Record<TipoPeloLado, string> = {
  EXTERNA: 'Externas (fachada)',
  ENTRE_UNIDADES: 'Entre unidades',
  UNIDADE_COMUM: 'Entre unidade e área comum',
  INTERNA: 'Internas',
  SOLTA: 'Sem ambiente dos lados',
};
export const TIPOS_PELO_LADO = Object.keys(ROTULO_DO_TIPO_PELO_LADO) as TipoPeloLado[];

export interface LeituraDaParede {
  wall: Wall;
  tipo: TipoPeloLado;
  unidades: ReadonlySet<ObjectId>;
  torres: ReadonlySet<string>;
}

export type LugarDasParedes =
  | { tipo: 'PAVIMENTO'; levelId: ObjectId }
  | { tipo: 'UNIDADE'; unidadeId: ObjectId }
  | { tipo: 'TORRE'; torreId: string }
  | { tipo: 'PROJETO' };

/** O lado da parede: `''` = fora (nada, ou ambiente aberto), `comum` = área comum, senão o id da unidade. */
type Lado = string;
const FORA = '';
const COMUM = 'comum';
const PASSO_MM = 250;
/** A unidade que encosta em menos que isto da parede (a ponta no T) não é "da parede". */
const PARTE_MINIMA = 0.1;

function tipoDosLados(a: Lado, b: Lado, temAmbiente: boolean): TipoPeloLado {
  if (a === FORA || b === FORA) return a === b && !temAmbiente ? 'SOLTA' : 'EXTERNA';
  if (a === COMUM && b === COMUM) return 'INTERNA';
  if (a === COMUM || b === COMUM) return 'UNIDADE_COMUM';
  return a === b ? 'INTERNA' : 'ENTRE_UNIDADES';
}

/**
 * As paredes que podem receber modelo, lidas: cópia de pavimento tipo ou de grupo segue a origem, parede curva e
 * cortina de vidro não levam camadas — nenhuma delas entra.
 */
export function lerParedes(model: BlueprintModel, torres: ContextoDasTorres | null = null): LeituraDaParede[] {
  const editavel = pecaEditavel(model);
  const daEtiqueta = unidadePorEtiqueta(model);
  const saida: LeituraDaParede[] = [];
  for (const nivel of model.levels) {
    const paredes = model.walls.filter((w) => w.levelId === nivel.id && !w.arco && !w.cortina && editavel(w));
    if (!paredes.length) continue;
    const espacos = model.spaces
      .filter((s) => s.levelId === nivel.id)
      .map((s) => ({
        s,
        x0: Math.min(...s.ring.map((p) => p.x)),
        x1: Math.max(...s.ring.map((p) => p.x)),
        y0: Math.min(...s.ring.map((p) => p.y)),
        y1: Math.max(...s.ring.map((p) => p.y)),
      }));
    const abertos = new Map<ObjectId, boolean>();
    const aberto = (s: Space) => {
      if (!abertos.has(s.id)) abertos.set(s.id, ambienteAberto(model, s));
      return abertos.get(s.id)!;
    };
    const em = (p: { x: number; y: number }) => espacos.find((e) => p.x >= e.x0 && p.x <= e.x1 && p.y >= e.y0 && p.y <= e.y1 && noAmbiente(e.s, p))?.s ?? null;
    for (const w of paredes) {
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      if (L === 0) continue;
      const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L };
      const d = w.thicknessMm / 2 + 60;
      const n = Math.max(1, Math.ceil(L / PASSO_MM));
      const votos = new Map<TipoPeloLado, number>();
      const porUnidade = new Map<ObjectId, number>();
      for (let k = 0; k < n; k++) {
        const t = ((k + 0.5) * L) / n;
        const p = { x: w.a.x + u.x * t, y: w.a.y + u.y * t };
        const dos = [em({ x: p.x - u.y * d, y: p.y + u.x * d }), em({ x: p.x + u.y * d, y: p.y - u.x * d })];
        const unidade = dos.map((s) => (s?.labelUid ? (daEtiqueta.get(s.labelUid)?.id ?? null) : null));
        for (const id of new Set(unidade)) if (id) porUnidade.set(id, (porUnidade.get(id) ?? 0) + 1);
        // Duas varandas de unidades diferentes: a parede entre elas separa unidades, não é fachada.
        const entreAbertos = dos[0] && dos[1] && aberto(dos[0]) && aberto(dos[1]) && unidade[0] !== unidade[1];
        const [a, b] = dos.map((s, i): Lado => (!s || (!entreAbertos && aberto(s)) ? FORA : (unidade[i] ?? COMUM)));
        const tipo = tipoDosLados(a, b, !!(dos[0] || dos[1]));
        votos.set(tipo, (votos.get(tipo) ?? 0) + 1);
      }
      // O tipo do trecho mais longo; no empate, a ordem da lista (a fachada primeiro).
      const tipo = TIPOS_PELO_LADO.reduce((m, t) => ((votos.get(t) ?? 0) > (votos.get(m) ?? 0) ? t : m));
      saida.push({
        wall: w,
        tipo,
        unidades: new Set([...porUnidade].filter(([, c]) => c / n >= PARTE_MINIMA).map(([id]) => id)),
        torres: new Set(torres ? torreDaPeca({ levelUid: nivel.uid, wallId: w.id }, torres).partes.map((x) => x.torreId) : []),
      });
    }
  }
  return saida;
}

/** As paredes do lugar. `travadas`: as da outra torre no pavimento aberto, que a planta não deixa editar. */
export function paredesDoLugar(leituras: readonly LeituraDaParede[], lugar: LugarDasParedes, travadas?: ReadonlySet<string> | null): LeituraDaParede[] {
  switch (lugar.tipo) {
    case 'PAVIMENTO':
      return leituras.filter((l) => l.wall.levelId === lugar.levelId && !travadas?.has(l.wall.id));
    case 'UNIDADE':
      return leituras.filter((l) => l.unidades.has(lugar.unidadeId));
    case 'TORRE':
      return leituras.filter((l) => l.torres.has(lugar.torreId));
    case 'PROJETO':
      return [...leituras];
  }
}

export interface AlvoDoModelo {
  /** Já estão com este modelo, sem ajuste: nada a fazer. */
  prontas: Wall[];
  /** Têm outra composição (outro modelo, camadas à mão ou este modelo ajustado na peça): o usuário decide. */
  comOutra: Wall[];
  /** Homogêneas. */
  livres: Wall[];
}

export function separarPeloModelo(paredes: readonly Wall[], nome: string, camadas: readonly CamadaParede[]): AlvoDoModelo {
  const r: AlvoDoModelo = { prontas: [], comOutra: [], livres: [] };
  for (const w of paredes) {
    if (!w.camadas?.length) r.livres.push(w);
    else if (w.modelo === nome && paredeIgualAoModelo(w, camadas)) r.prontas.push(w);
    else r.comOutra.push(w);
  }
  return r;
}
