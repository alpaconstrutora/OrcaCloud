/**
 * O LEVANTAMENTO DA PLANTA POR NÍVEL (14/12/2026, F1.1).
 *
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. Pedido do usuário: *"Faça um plano para que o
 * usuário possa escolher importar por 5 níveis. Global (incluso todas as torres) …; torres; pavimento; unidade; e por
 * ultimo por ambiente."* Até aqui o envio ao orçamento era sempre o TOTAL do desenho.
 *
 * Uma linha por MEDIDA × ELEMENTO, com as quatro chaves de que os níveis precisam: torre (com a fração, quando a peça
 * é dividida entre torres), pavimento (uid), unidade (chave do prédio) e ambiente. Global = a soma de tudo; cada nível
 * é a soma das linhas pela sua chave (`somarPorNivel`) — nenhuma conta nova, e por isso cada nível bate com o Global.
 *
 * ─── A MESMA CONTA DO ENVIO DE HOJE ─────────────────────────────────────────
 *
 * Os valores saem de `medir` (`utils/blueprintBudget.ts`), a função que o envio ao orçamento já usa. Duas contas para a
 * mesma área de piso, uma na tela do levantamento e outra no orçamento, discordariam na primeira mudança.
 *
 * ─── O NÍVEL MAIS FINO DE CADA MEDIDA ───────────────────────────────────────
 *
 *   - POR ELEMENTO: cada valor vem com o uid da peça (ambiente, parede, abertura, peça estrutural, escada…). A peça
 *     diz o pavimento; a torre vem de `torreDaPeca` (F0.5); o ambiente diz também a unidade. Ambiente chega ao nível
 *     AMBIENTE; as outras peças, ao PAVIMENTO (e à torre) — uma parede não é de um ambiente só.
 *   - AGREGADA (tubo por bitola, ponto por tipo, disjuntor, área construída…): o valor é uma soma por tipo, sem a
 *     peça. É RECALCULADA pavimento a pavimento (`modeloDoPavimento`); se a soma dos pavimentos bate com o total, chega
 *     ao PAVIMENTO (a torre, só no pavimento de uma torre só). Se não bate — a terraplenagem, que é do terreno —, fica
 *     no GLOBAL, com o motivo.
 *
 * Os andares COPIADOS do tipo entram sozinhos: a cópia viva tem as peças dela no modelo, com uid próprio.
 *
 * Puro: quem lê o Empreendimento e grava a versão é `services/blueprintSnapshotLevantamentoService.ts` (F1.2).
 *
 * C4 de `docs/planos/2026-12-16-materiais-em-composicoes.md` (16/12/2026, levantamento-2): uma medida por MODELO de
 * parede (`PAREDE~<nome>`), uma linha por parede nova desenhada com ele — a área da face, o comprimento e as camadas
 * da parede. É dela que sai cada camada com composição (`utils/blueprintCamadasNoEnvio.ts`). C4b (levantamento-3): o
 * mesmo para os modelos de PISO e FORRO (uma linha por ambiente) e de REVESTIMENTO (ambiente e trecho desenhado).
 */
import { computeQuantities, pointInPolygon, type BlueprintModel, type Point, type Quantitativos } from './blueprintKernel';
import { MEDIDAS, medir, type Dimensao, type ExtrasDaGeracao, type ValorMedido } from './blueprintBudget';
import { modeloDoPavimento } from './blueprintPranchas';
import { situacoesDosPavimentos, situacaoDoPavimento, type SituacaoDoPavimento, type TorreDosVinculos } from './blueprintAndaresNaPlanta';
import { unidadesDasEtiquetas, type ParteDaTorre } from './blueprintTorresDosAmbientes';
import { contextoDasTorres, fracaoDoPavimento, torreDaPeca, type MotivoDaTorre } from './blueprintTorreDaPeca';
import { unidadeNoPavimento } from './blueprintUnidadesDoPredio';
import { medidaDoModelo, pecasComModelo, ROTULO_DA_FAMILIA_NO_ENVIO, variaveisDasCamadas } from './blueprintCamadasNoEnvio';

/** Muda quando a regra muda: a versão gravada com outra regra é recalculada (F1.2). */
export const VERSAO_DO_LEVANTAMENTO = 'levantamento-5';

export type NivelDoLevantamento = 'GLOBAL' | 'TORRE' | 'PAVIMENTO' | 'UNIDADE' | 'AMBIENTE';
export const NIVEIS_DO_LEVANTAMENTO: readonly NivelDoLevantamento[] = ['GLOBAL', 'TORRE', 'PAVIMENTO', 'UNIDADE', 'AMBIENTE'];

/** Os vínculos com o Empreendimento: de qual torre é cada pavimento e cada unidade. Vazio = estudo sem torres. */
export interface VinculosDoLevantamento {
  torres: readonly TorreDosVinculos[];
  /** Chave da unidade do prédio → torre (`blueprint_unidade_chave` do Comercial). */
  torreDaUnidade: ReadonlyMap<string, string>;
}

export interface LinhaDoLevantamento {
  /** Id de `MEDIDAS`. */
  medida: string;
  /** O uid do elemento, ou a chave do agregado (`AGUA_FRIA-dn25`, `edificacao`…). */
  ref: string;
  rotulo: string;
  valor: number;
  formula: string | null;
  variaveis: Record<string, number | string>;
  /** uid do pavimento; null = a medida não se divide por pavimento. */
  pavimento: string | null;
  /** As torres e a fração de cada uma (somam 1). Vazio = sem torre. */
  torres: ParteDaTorre[];
  motivoDaTorre: MotivoDaTorre;
  /** Chave da unidade do prédio; null = área comum (ou peça que não é de ambiente). */
  unidade: string | null;
  /** O ambiente (o ref dele); null = peça que não é de ambiente. */
  ambiente: string | null;
}

export interface MedidaDoLevantamento {
  medida: string;
  rotulo: string;
  dimensao: Dimensao;
  /** A soma de todas as linhas — o Global. */
  total: number;
  /** O nível mais fino a que a medida chega. */
  nivel: NivelDoLevantamento;
  /** Por que não vai além de `nivel`; null = chega ao ambiente. */
  motivo: string | null;
}

export interface PavimentoDoLevantamento {
  uid: string;
  nome: string;
  elevacaoMm: number;
  /** De qual torre e andar do Comercial ele é (o vínculo do Empreendimento). */
  situacao: SituacaoDoPavimento;
}

export interface Levantamento {
  versao: typeof VERSAO_DO_LEVANTAMENTO;
  pavimentos: PavimentoDoLevantamento[];
  torres: { id: string; nome: string }[];
  unidades: { chave: string; numero: string; pavimento: string }[];
  /** Por que o nível Torre não existe neste estudo; null = existe. */
  motivoSemTorre: string | null;
  medidas: MedidaDoLevantamento[];
  linhas: LinhaDoLevantamento[];
}

/** Onde a peça está: o pavimento e, quando há, o ambiente, a parede ou um ponto dela. */
interface PecaNoDesenho {
  levelId: string;
  spaceId?: string;
  wallId?: string;
  ponto?: Point;
  ehAmbiente?: true;
}

const meio = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const media = (ps: readonly Point[]): Point | undefined =>
  ps.length === 0 ? undefined : { x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length };

/** Um ponto da peça, para achar o ambiente em que ela está: `at`, o meio de `a`–`b`, o centro de `pontos`/`ring`. */
function pontoDe(x: Record<string, unknown>): Point | undefined {
  const ehPonto = (p: unknown): p is Point => !!p && typeof (p as Point).x === 'number' && typeof (p as Point).y === 'number';
  if (ehPonto(x.at)) return x.at;
  if (ehPonto(x.a) && ehPonto(x.b)) return meio(x.a, x.b);
  for (const k of ['pontos', 'ring', 'contorno'] as const) {
    const v = x[k];
    if (Array.isArray(v) && v.every(ehPonto)) return media(v);
  }
  return undefined;
}

/**
 * uid (ou id, no ambiente sem etiqueta) → onde a peça está. As listas do modelo com `uid` e `levelId` entram todas —
 * uma peça nova do kernel entra sem mexer aqui; a abertura herda o pavimento e a parede da parede dela.
 */
function indiceDasPecas(model: BlueprintModel): Map<string, PecaNoDesenho> {
  const out = new Map<string, PecaNoDesenho>();
  for (const s of model.spaces) {
    const p: PecaNoDesenho = { levelId: s.levelId, spaceId: s.id, ehAmbiente: true };
    out.set(s.id, p);
    if (s.labelUid) out.set(s.labelUid, p);
  }
  const paredes = new Map(model.walls.map((w) => [w.id, w]));
  for (const w of model.walls) out.set(w.uid, { levelId: w.levelId, wallId: w.id, ponto: meio(w.a, w.b) });
  for (const o of model.openings) {
    const w = paredes.get(o.wallId);
    if (w) out.set(o.uid, { levelId: w.levelId, wallId: w.id });
  }
  for (const [chave, lista] of Object.entries(model)) {
    if (!Array.isArray(lista) || chave === 'levels' || chave === 'walls' || chave === 'openings' || chave === 'spaces') continue;
    for (const x of lista as unknown[]) {
      if (!x || typeof x !== 'object') continue;
      const r = x as Record<string, unknown>;
      if (typeof r.uid !== 'string' || typeof r.levelId !== 'string' || out.has(r.uid)) continue;
      out.set(r.uid, { levelId: r.levelId, ponto: pontoDe(r) });
    }
  }
  return out;
}

const iguais = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
const soma = (vs: readonly ValorMedido[]) => vs.reduce((s, v) => s + v.valor, 0);
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

export function levantamentoDaVersao(
  model: BlueprintModel,
  quant: Quantitativos,
  vinculos: VinculosDoLevantamento,
  /** O que acompanha o quantitativo (armadura, sub-regiões, terraplenagem, lajes descobertas): o mesmo do envio. */
  extras: ExtrasDaGeracao = {},
): Levantamento {
  const niveis = [...model.levels].sort((a, b) => a.elevationMm - b.elevationMm);
  const nivelPorId = new Map(niveis.map((l) => [l.id, l]));
  const situacoes = situacoesDosPavimentos(vinculos.torres);
  const comTorres = vinculos.torres.length > 0;

  // ── As torres de cada peça (F0) — o mesmo contexto de Vista › Colorir ambientes por › Torre ─────────────
  const ctx = contextoDasTorres(model, vinculos.torres, vinculos.torreDaUnidade);
  const torreDoNivel = (levelId: string): string | null => {
    const l = nivelPorId.get(levelId);
    const s = l ? situacaoDoPavimento(situacoes, l.uid) : null;
    return s?.tipo === 'TORRE' ? s.torreId : null;
  };

  // ── Onde cada peça está ──────────────────────────────────────────────────
  const indice = indiceDasPecas(model);
  const unidadesPorNivel = new Map<string, Map<string, string>>();
  const unidadeDoAmbiente = (levelId: string, spaceId: string): string | null => {
    const s = model.spaces.find((x) => x.id === spaceId);
    if (!s?.labelUid) return null;
    if (!unidadesPorNivel.has(levelId)) unidadesPorNivel.set(levelId, unidadesDasEtiquetas(model, levelId));
    return unidadesPorNivel.get(levelId)!.get(s.labelUid) ?? null;
  };
  const ambienteDoPonto = (levelId: string, p: Point): string | undefined =>
    model.spaces.find((s) => s.levelId === levelId && s.ring.length >= 3 && pointInPolygon(s.ring, p) && !s.holes.some((h) => pointInPolygon(h, p)))?.id;

  /**
   * A linha da peça; null = a peça é da OUTRA torre, desenhada no pavimento de uma torre só (17/12/2026: "A parte
   * bloqueada fica de fora" — ela entra no pavimento da torre dela). A parede da divisa entra pela metade.
   */
  const linhaDoElemento = (medida: string, v: ValorMedido, peca: PecaNoDesenho): LinhaDoLevantamento | null => {
    const nivel = nivelPorId.get(peca.levelId);
    const levelUid = nivel?.uid ?? null;
    const spaceId = peca.spaceId ?? (peca.ponto && !peca.wallId ? ambienteDoPonto(peca.levelId, peca.ponto) : undefined);
    const unidade = peca.ehAmbiente && peca.spaceId ? unidadeDoAmbiente(peca.levelId, peca.spaceId) : null;
    const torre = levelUid ? torreDaPeca({ levelUid, unidade, spaceId: spaceId ?? null, wallId: peca.wallId ?? null }, ctx) : { partes: [], motivo: 'SEM_TORRE' as const };
    const sit = levelUid ? situacaoDoPavimento(situacoes, levelUid) : null;
    const fracao = sit ? fracaoDoPavimento(torre, sit) : 1;
    if (fracao <= 0) return null;
    return {
      medida,
      ref: v.ref,
      rotulo: v.rotulo,
      valor: r6(v.valor * fracao),
      formula: v.formula ?? null,
      variaveis: v.variaveis,
      pavimento: levelUid,
      torres: sit?.tipo === 'TORRE' ? [{ torreId: sit.torreId, fracao: 1 }] : torre.partes,
      motivoDaTorre: torre.motivo,
      unidade,
      ambiente: peca.ehAmbiente ? v.ref : null,
    };
  };

  // ── O quantitativo de cada pavimento, para as medidas agregadas (calculado só se alguma precisar) ─────────────
  const quantPorNivel = new Map<string, Quantitativos | null>();
  const quantDoNivel = (levelId: string): Quantitativos | null => {
    if (!quantPorNivel.has(levelId)) {
      try {
        quantPorNivel.set(levelId, computeQuantities(modeloDoPavimento(model, levelId), quant.policy, quant.kernelVersion));
      } catch {
        // O recorte não é modelo válido para alguma conta: a medida fica no Global (a soma não vai bater).
        quantPorNivel.set(levelId, null);
      }
    }
    return quantPorNivel.get(levelId) ?? null;
  };
  /** Os valores da medida em cada pavimento, ou null quando a soma dos pavimentos não dá o total. */
  const porPavimento = (medida: string, total: number): { levelId: string; valores: ValorMedido[] }[] | null => {
    const out: { levelId: string; valores: ValorMedido[] }[] = [];
    for (const l of niveis) {
      const q = quantDoNivel(l.id);
      if (!q) return null;
      const valores = medir(q, medida, []);
      if (valores.length > 0) out.push({ levelId: l.id, valores });
    }
    return iguais(out.reduce((s, x) => s + soma(x.valores), 0), total) ? out : null;
  };

  // ── As linhas ────────────────────────────────────────────────────────────
  const linhas: LinhaDoLevantamento[] = [];
  const medidas: MedidaDoLevantamento[] = [];
  for (const def of MEDIDAS) {
    const valores = medir(quant, def.id, [], extras);
    const total = soma(valores);
    const resumo = { medida: def.id, rotulo: def.rotulo, dimensao: def.dimensao, total: r6(total) };
    if (valores.length === 0) {
      medidas.push({ ...resumo, nivel: 'GLOBAL', motivo: 'Nada desta medida no desenho.' });
      continue;
    }

    if (valores.every((v) => indice.has(v.ref))) {
      const daMedida = valores.map((v) => linhaDoElemento(def.id, v, indice.get(v.ref)!)).filter((l): l is LinhaDoLevantamento => l !== null);
      linhas.push(...daMedida);
      const ambiente = daMedida.every((l) => l.ambiente !== null);
      // O total é o que ficou nas linhas: a parte da outra torre fica no pavimento dela (cada nível soma o Global).
      medidas.push({
        ...resumo,
        total: r6(daMedida.reduce((t, l) => t + l.valor, 0)),
        nivel: ambiente ? 'AMBIENTE' : 'PAVIMENTO',
        motivo: ambiente ? null : 'A peça não é de um ambiente só: chega ao pavimento e à torre.',
      });
      continue;
    }

    const pavs = porPavimento(def.id, total);
    if (pavs) {
      for (const { levelId, valores: doNivel } of pavs) {
        const uid = nivelPorId.get(levelId)!.uid;
        const torre = torreDoNivel(levelId);
        for (const v of doNivel) {
          linhas.push({
            medida: def.id,
            ref: v.ref,
            rotulo: v.rotulo,
            valor: r6(v.valor),
            formula: v.formula ?? null,
            variaveis: v.variaveis,
            pavimento: uid,
            torres: torre ? [{ torreId: torre, fracao: 1 }] : [],
            motivoDaTorre: torre ? 'PAVIMENTO' : 'SEM_TORRE',
            unidade: null,
            ambiente: null,
          });
        }
      }
      medidas.push({ ...resumo, nivel: 'PAVIMENTO', motivo: 'É uma soma por tipo, sem a peça: chega ao pavimento (e à torre só no pavimento de uma torre).' });
      continue;
    }

    for (const v of valores) {
      linhas.push({
        medida: def.id,
        ref: v.ref,
        rotulo: v.rotulo,
        valor: r6(v.valor),
        formula: v.formula ?? null,
        variaveis: v.variaveis,
        pavimento: null,
        torres: [],
        motivoDaTorre: 'SEM_TORRE',
        unidade: null,
        ambiente: null,
      });
    }
    medidas.push({ ...resumo, nivel: 'GLOBAL', motivo: 'É do terreno ou da obra inteira: a soma dos pavimentos não dá o total.' });
  }

  // ── C4/C4b/C4c: uma medida por modelo (parede nova, piso e forro do ambiente, revestimento do ambiente e trecho, laje
  //    nova e água de telhado) ──
  const porModelo = new Map<string, { rotulo: string; linhas: LinhaDoLevantamento[] }>();
  for (const p of pecasComModelo(model, quant)) {
    // O trecho de revestimento de um ambiente chega ao AMBIENTE (e à unidade dele): mede-se pelo ambiente, e a linha
    // continua com o uid do trecho.
    const doAmbiente = p.ambienteRef ? indice.get(p.ambienteRef) : undefined;
    const peca = doAmbiente?.ehAmbiente ? doAmbiente : indice.get(p.ref);
    if (!peca) continue;
    const medida = medidaDoModelo(p.familia, p.modelo);
    const linha = linhaDoElemento(
      medida,
      {
        ref: doAmbiente?.ehAmbiente ? p.ambienteRef! : p.ref,
        rotulo: p.rotulo,
        valor: p.valor,
        formula: p.formula,
        variaveis: variaveisDasCamadas(p.comprimentoM, p.camadas, p.externaADireita),
      },
      peca,
    );
    if (!linha) continue; // da outra torre (17/12/2026): fica no pavimento dela
    const atual = porModelo.get(medida) ?? { rotulo: `${ROTULO_DA_FAMILIA_NO_ENVIO[p.familia]} · ${p.modelo}`, linhas: [] };
    atual.linhas.push({ ...linha, ref: p.ref });
    porModelo.set(medida, atual);
  }
  for (const [medida, { rotulo, linhas: daMedida }] of [...porModelo].sort(([a], [b]) => a.localeCompare(b))) {
    linhas.push(...daMedida);
    const ambiente = daMedida.every((l) => l.ambiente !== null);
    medidas.push({
      medida,
      rotulo,
      dimensao: 'M2',
      total: r6(daMedida.reduce((s, l) => s + l.valor, 0)),
      nivel: ambiente ? 'AMBIENTE' : 'PAVIMENTO',
      motivo: ambiente ? null : 'A peça não é de um ambiente só: chega ao pavimento e à torre.',
    });
  }

  // ── As unidades que aparecem, com o número do andar ──────────────────────
  const usadas = new Set(linhas.flatMap((l) => (l.unidade ? [l.unidade] : [])));
  const unidades: Levantamento['unidades'] = [];
  for (const l of niveis)
    for (const u of model.unidades ?? []) {
      const r = unidadeNoPavimento(model, u.id, l.id);
      if (r && usadas.has(r.chave) && !unidades.some((x) => x.chave === r.chave)) unidades.push({ chave: r.chave, numero: r.numero, pavimento: l.uid });
    }

  return {
    versao: VERSAO_DO_LEVANTAMENTO,
    pavimentos: niveis.map((l) => ({ uid: l.uid, nome: l.name, elevacaoMm: l.elevationMm, situacao: situacaoDoPavimento(situacoes, l.uid) })),
    torres: vinculos.torres.map((t) => ({ id: t.torreId, nome: t.nome })),
    unidades,
    motivoSemTorre: comTorres ? null : 'A planta não está ligada a um Empreendimento com torres.',
    medidas,
    linhas,
  };
}

/**
 * A soma de cada medida pela chave do nível: torre (pela fração), pavimento, unidade ou ambiente. A chave `null` é o
 * que fica de fora do nível ("Sem torre", "Áreas comuns", "Fora de ambiente") — com ela, cada nível soma o Global.
 */
export function somarPorNivel(lev: Pick<Levantamento, 'linhas'>, nivel: NivelDoLevantamento): Map<string, Map<string | null, number>> {
  const out = new Map<string, Map<string | null, number>>();
  const somar = (medida: string, chave: string | null, valor: number) => {
    const m = out.get(medida) ?? new Map<string | null, number>();
    m.set(chave, (m.get(chave) ?? 0) + valor);
    out.set(medida, m);
  };
  for (const l of lev.linhas) {
    if (nivel === 'GLOBAL') somar(l.medida, null, l.valor);
    else if (nivel === 'TORRE') {
      if (l.torres.length === 0) somar(l.medida, null, l.valor);
      else for (const p of l.torres) somar(l.medida, p.torreId, l.valor * p.fracao);
    } else if (nivel === 'PAVIMENTO') somar(l.medida, l.pavimento, l.valor);
    else if (nivel === 'UNIDADE') somar(l.medida, l.unidade, l.valor);
    else somar(l.medida, l.ambiente, l.valor);
  }
  return out;
}

// ── O formato gravado (F1.2) ──────────────────────────────────────────────────
//
// 16 pavimentos com 960 ambientes dão ~9 mil linhas e 3,6 MB de JSON, a maior parte repetida: a fórmula (7 textos
// distintos), o uid do pavimento e do ambiente, e o nome de cada campo em cada linha. Gravado, cada linha vira uma
// tupla com índices nos dicionários do cabeçalho — menos da metade do tamanho, e a tela lê o mesmo `Levantamento`.

/** [medida, ref, rótulo, valor, fórmula, variáveis, pavimento, torres [torre, fração][], motivo da torre, unidade, é ambiente]. Índice −1 = null. */
export type LinhaGravada = [number, string, string, number, number, Record<string, number | string>, number, [number, number][], MotivoDaTorre, number, 0 | 1];

export interface LevantamentoGravado extends Omit<Levantamento, 'linhas'> {
  formato: 1;
  formulas: string[];
  linhas: LinhaGravada[];
}

export function compactarLevantamento(lev: Levantamento): LevantamentoGravado {
  const indice = <T>(lista: readonly T[]) => new Map(lista.map((x, i) => [x, i]));
  const medidas = indice(lev.medidas.map((m) => m.medida));
  const pavimentos = indice(lev.pavimentos.map((p) => p.uid));
  const torres = indice(lev.torres.map((t) => t.id));
  const unidades = indice(lev.unidades.map((u) => u.chave));
  const formulas: string[] = [];
  const formulaIdx = new Map<string, number>();
  const daFormula = (f: string | null) => {
    if (f === null) return -1;
    if (!formulaIdx.has(f)) formulaIdx.set(f, formulas.push(f) - 1);
    return formulaIdx.get(f)!;
  };
  const idx = (m: Map<string, number>, chave: string | null, o_que: string) => {
    if (chave === null) return -1;
    const i = m.get(chave);
    if (i === undefined) throw new Error(`levantamento: ${o_que} "${chave}" fora do cabeçalho`);
    return i;
  };
  const { linhas, ...cabecalho } = lev;
  return {
    ...cabecalho,
    formato: 1,
    formulas,
    linhas: linhas.map((l): LinhaGravada => [
      idx(medidas, l.medida, 'medida'),
      l.ref,
      l.rotulo,
      l.valor,
      daFormula(l.formula),
      l.variaveis,
      idx(pavimentos, l.pavimento, 'pavimento'),
      l.torres.map((p) => [idx(torres, p.torreId, 'torre'), p.fracao]),
      l.motivoDaTorre,
      idx(unidades, l.unidade, 'unidade'),
      l.ambiente === null ? 0 : 1,
    ]),
  };
}

export function expandirLevantamento(g: LevantamentoGravado): Levantamento {
  const { formato: _formato, formulas, linhas, ...cabecalho } = g;
  const ou = <T>(lista: readonly T[], i: number) => (i < 0 ? null : lista[i]);
  return {
    ...cabecalho,
    linhas: linhas.map(([m, ref, rotulo, valor, f, variaveis, p, torres, motivoDaTorre, u, a]) => ({
      medida: g.medidas[m].medida,
      ref,
      rotulo,
      valor,
      formula: ou(formulas, f),
      variaveis,
      pavimento: ou(g.pavimentos, p)?.uid ?? null,
      torres: torres.map(([t, fracao]) => ({ torreId: g.torres[t].id, fracao })),
      motivoDaTorre,
      unidade: ou(g.unidades, u)?.chave ?? null,
      ambiente: a === 1 ? ref : null,
    })),
  };
}
