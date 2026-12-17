/**
 * DE QUAL TORRE É CADA AMBIENTE E CADA PAREDE DE UM PAVIMENTO (14/12/2026, F0.4).
 *
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. Pedido do usuário (14/12), no lugar de desenhar o
 * contorno de cada torre: *"Outra maneira de também criar as torres é na tela de ambientes, veja que já temos uma
 * linha pontilhada separando as unidades. Ao importar do empreendimento já vem a informação da torre."*
 *
 * Num pavimento com torres coladas desenhadas juntas (caso real Garden, 0 m entre as torres), a torre sai do que a
 * Planta já sabe:
 *
 *   - AMBIENTE DE UNIDADE ligada ao Empreendimento: a torre da unidade (`blueprint_unidade_chave` → `tower_id`);
 *   - AMBIENTE ESCOLHIDO pelo usuário na tela de Ambientes (o corredor que encosta nas duas torres);
 *   - PELA PRUMADA (revisão de 14/12, caso Garden: o "Pavimento 1" repete o Térreo e não tem unidade nenhuma): a torre
 *     é vertical — o ambiente que está, em planta, sobre (ou sob) um ambiente de unidade ligada ou escolhido de OUTRO
 *     pavimento é da torre dele. A "linha pontilhada" das unidades de um andar vale para os outros;
 *   - AMBIENTE COMUM (ou de unidade não ligada): a torre das VIZINHAS — quem encosta nele por parede ou porta. Todas
 *     da mesma torre → essa; de torres diferentes → dividido em partes iguais e marcado (o usuário escolhe);
 *   - PAREDE: a torre dos ambientes dos dois lados, pelo comprimento de cada trecho — a parede entre a Torre A e a
 *     Torre B fica meio a meio (a DIVISA), a fachada que corre pelas duas fica na proporção do que dá para cada uma.
 *
 * A unidade não ligada é UM nó só (os ambientes dela não se separam em torres diferentes). Nada aqui é gravado nem
 * mexe no kernel: a escolha do usuário mora no Empreendimento (`andares_na_planta.ambientes`).
 *
 * Puro: o grafo de vizinhança vem de `construirGrafoEspacial` (`entradaDoGrafo`).
 */
import { interiorPoint, pointInPolygon, uidDaCopia, type BlueprintModel, type Point } from './blueprintKernel';
import { construirGrafoEspacial, type GrafoEspacial } from './blueprintGrafoEspacial';
import { unidadeNoPavimento } from './blueprintUnidadesDoPredio';

export interface ParteDaTorre {
  torreId: string;
  /** Fração da peça nesta torre; as partes somam 1. */
  fracao: number;
}

export type MotivoDoAmbiente = 'UNIDADE' | 'ESCOLHA' | 'PRUMADA' | 'VIZINHAS' | 'DIVIDIDO' | 'SEM_TORRE';
export type MotivoDaParede = 'AMBIENTES' | 'DIVISA' | 'SEM_TORRE';

export interface TorreDoAmbiente {
  partes: ParteDaTorre[];
  motivo: MotivoDoAmbiente;
}

export interface TorreDaParede {
  partes: ParteDaTorre[];
  motivo: MotivoDaParede;
}

export interface AmbienteParaTorre {
  spaceId: string;
  /** A etiqueta que nomeia o ambiente (identidade estável) — é nela que a escolha do usuário fica. */
  etiquetaUid: string | null;
  /** A chave da unidade do prédio (`unidadeNoPavimento`), ou null = sem unidade. */
  unidade: string | null;
}

/** Quem encosta em quem: por parede (com o comprimento dividido), porta ou passagem; `para` null = o exterior. */
export interface Encosto {
  de: string;
  para: string | null;
  tipo: 'PAREDE' | 'PORTA' | 'PASSAGEM';
  wallId: string;
  comprimentoMm: number;
}

export interface EntradaDasTorres {
  ambientes: readonly AmbienteParaTorre[];
  encostos: readonly Encosto[];
  /** A torre da unidade pela ligação com o Empreendimento; null = não ligada. */
  torreDaUnidade: (chave: string) => string | null;
  /** A torre que o usuário escolheu para o ambiente (pela etiqueta); null = automática. */
  torreEscolhida: (etiquetaUid: string) => string | null;
  /** A torre pela prumada (o ambiente de outro pavimento na mesma posição); null/ausente = nenhuma. */
  torrePelaPrumada?: (spaceId: string) => string | null;
}

export interface TorresDoPavimento {
  ambientes: Map<string, TorreDoAmbiente>;
  paredes: Map<string, TorreDaParede>;
}

const SEM_TORRE_AMBIENTE: TorreDoAmbiente = { partes: [], motivo: 'SEM_TORRE' };

/** As vizinhanças do grafo espacial: paredes divididas, portas e passagens, e as fachadas (parede para fora). */
export function encostosDoGrafo(g: GrafoEspacial): Encosto[] {
  const out: Encosto[] = g.arestas.map((a) => ({ de: a.de, para: a.para, tipo: a.tipo, wallId: a.wallId, comprimentoMm: a.comprimentoMm }));
  for (const n of g.nos) for (const f of n.fachadas) out.push({ de: n.spaceId, para: null, tipo: 'PAREDE', wallId: f.wallId, comprimentoMm: f.comprimentoMm });
  return out;
}

/** Uma torre só, inteira. */
const inteira = (torreId: string): ParteDaTorre[] => [{ torreId, fracao: 1 }];

/** Partes iguais entre as torres dadas (ordenadas, para o resultado não depender da ordem de chegada). */
function iguais(torres: Iterable<string>): ParteDaTorre[] {
  const lista = [...new Set(torres)].sort();
  return lista.map((torreId) => ({ torreId, fracao: 1 / lista.length }));
}

export function torresDoPavimento(e: EntradaDasTorres): TorresDoPavimento {
  // Os nós: a unidade (todos os ambientes dela juntos) ou o ambiente avulso.
  const noDoAmbiente = new Map<string, string>();
  const ambientesDoNo = new Map<string, AmbienteParaTorre[]>();
  for (const a of e.ambientes) {
    const no = a.unidade ? `u:${a.unidade}` : `a:${a.spaceId}`;
    noDoAmbiente.set(a.spaceId, no);
    ambientesDoNo.set(no, [...(ambientesDoNo.get(no) ?? []), a]);
  }

  // O que já se sabe: unidade ligada ao Empreendimento; ambiente avulso escolhido pelo usuário.
  const doNo = new Map<string, TorreDoAmbiente>();
  for (const [no, lista] of ambientesDoNo) {
    const unidade = lista[0].unidade;
    if (unidade) {
      const t = e.torreDaUnidade(unidade);
      if (t) doNo.set(no, { partes: inteira(t), motivo: 'UNIDADE' });
      continue;
    }
    const etiqueta = lista[0].etiquetaUid;
    const t = etiqueta ? e.torreEscolhida(etiqueta) : null;
    if (t) doNo.set(no, { partes: inteira(t), motivo: 'ESCOLHA' });
  }
  // Pela prumada: o que não tem unidade ligada nem escolha. O nó (unidade não ligada) vai pela maioria dos ambientes.
  if (e.torrePelaPrumada) {
    for (const [no, lista] of ambientesDoNo) {
      if (doNo.has(no)) continue;
      const votos = new Map<string, number>();
      for (const a of lista) {
        const t = e.torrePelaPrumada(a.spaceId);
        if (t) votos.set(t, (votos.get(t) ?? 0) + 1);
      }
      const melhor = [...votos].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      if (melhor) doNo.set(no, { partes: inteira(melhor[0]), motivo: 'PRUMADA' });
    }
  }

  // Vizinhos de cada nó (sem o exterior e sem ele mesmo).
  const vizinhos = new Map<string, Set<string>>();
  const ligar = (a: string, b: string) => vizinhos.set(a, (vizinhos.get(a) ?? new Set()).add(b));
  for (const x of e.encostos) {
    if (x.para === null) continue;
    const a = noDoAmbiente.get(x.de);
    const b = noDoAmbiente.get(x.para);
    if (!a || !b || a === b) continue;
    ligar(a, b);
    ligar(b, a);
  }

  // Pelas vizinhas, em rodadas: quem está mais perto de uma torre decide antes. Só passa adiante quem é de UMA torre
  // (o dividido não contamina o resto do pavimento).
  for (;;) {
    const novos = new Map<string, TorreDoAmbiente>();
    for (const no of ambientesDoNo.keys()) {
      if (doNo.has(no)) continue;
      const torres = new Set<string>();
      for (const v of vizinhos.get(no) ?? []) {
        const t = doNo.get(v);
        if (t && t.motivo !== 'DIVIDIDO') torres.add(t.partes[0].torreId);
      }
      if (torres.size === 1) novos.set(no, { partes: inteira([...torres][0]), motivo: 'VIZINHAS' });
      else if (torres.size > 1) novos.set(no, { partes: iguais(torres), motivo: 'DIVIDIDO' });
    }
    if (novos.size === 0) break;
    for (const [no, t] of novos) doNo.set(no, t);
  }

  const ambientes = new Map<string, TorreDoAmbiente>();
  for (const a of e.ambientes) ambientes.set(a.spaceId, doNo.get(noDoAmbiente.get(a.spaceId)!) ?? SEM_TORRE_AMBIENTE);

  // Paredes: o comprimento de cada face vai para a torre do ambiente daquele lado (meio para cada lado na parede entre
  // dois ambientes; inteiro na fachada). Lado sem torre não conta.
  const porParede = new Map<string, Map<string, number>>();
  const somar = (wallId: string, spaceId: string, mm: number) => {
    const t = ambientes.get(spaceId);
    if (!t || t.partes.length === 0 || mm <= 0) return;
    const m = porParede.get(wallId) ?? new Map<string, number>();
    for (const p of t.partes) m.set(p.torreId, (m.get(p.torreId) ?? 0) + mm * p.fracao);
    porParede.set(wallId, m);
  };
  const paredesVistas = new Set<string>();
  for (const x of e.encostos) {
    if (x.tipo !== 'PAREDE') continue;
    paredesVistas.add(x.wallId);
    if (x.para === null) somar(x.wallId, x.de, x.comprimentoMm);
    else {
      somar(x.wallId, x.de, x.comprimentoMm / 2);
      somar(x.wallId, x.para, x.comprimentoMm / 2);
    }
  }
  const paredes = new Map<string, TorreDaParede>();
  for (const wallId of paredesVistas) {
    const m = porParede.get(wallId);
    const total = m ? [...m.values()].reduce((s, v) => s + v, 0) : 0;
    if (!m || total <= 0) {
      paredes.set(wallId, { partes: [], motivo: 'SEM_TORRE' });
      continue;
    }
    const partes = [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([torreId, mm]) => ({ torreId, fracao: mm / total }));
    paredes.set(wallId, { partes, motivo: partes.length === 1 ? 'AMBIENTES' : 'DIVISA' });
  }
  return { ambientes, paredes };
}

/** "Torre A" · "Torre A (pelas vizinhas)" · "Dividido: Torre A e Torre B" · "Sem torre" — para a tela. */
export function textoDaTorreDoAmbiente(t: TorreDoAmbiente, nomeDaTorre: (torreId: string) => string): string {
  if (t.partes.length === 0) return 'Sem torre';
  const nomes = t.partes.map((p) => nomeDaTorre(p.torreId));
  if (t.motivo === 'DIVIDIDO') return `Dividido: ${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
  if (t.motivo === 'VIZINHAS') return `${nomes[0]} (pelas vizinhas)`;
  if (t.motivo === 'ESCOLHA') return `${nomes[0]} (escolhida)`;
  if (t.motivo === 'PRUMADA') return `${nomes[0]} (pela prumada)`;
  return nomes[0];
}

/**
 * A chave da unidade do prédio de cada etiqueta do pavimento: a da própria unidade, ou — no andar COPIADO do tipo — a
 * da unidade derivada daquele andar (`unidadeNoPavimento`; as etiquetas da cópia têm `uidDaCopia`).
 */
export function unidadesDasEtiquetas(model: BlueprintModel, levelId: string): Map<string, string> {
  const nivel = model.levels.find((l) => l.id === levelId);
  const out = new Map<string, string>();
  if (!nivel) return out;
  for (const u of model.unidades ?? []) {
    const chave = unidadeNoPavimento(model, u.id, levelId)?.chave ?? u.uid;
    for (const uid of u.etiquetaUids) {
      out.set(uid, u.uid);
      if (nivel.tipoDeId !== undefined) out.set(uidDaCopia(nivel.uid, uid), chave);
    }
  }
  return out;
}

/** Os ambientes do pavimento, cada um com a unidade (chave do prédio) e a etiqueta. */
function ambientesDoPavimento(model: BlueprintModel, levelId: string): (AmbienteParaTorre & { ring: Point[]; holes: Point[][] })[] {
  const unidadeDe = unidadesDasEtiquetas(model, levelId);
  return model.spaces
    .filter((s) => s.levelId === levelId && s.ring.length >= 3)
    .map((s) => ({ spaceId: s.id, etiquetaUid: s.labelUid ?? null, unidade: s.labelUid ? (unidadeDe.get(s.labelUid) ?? null) : null, ring: s.ring, holes: s.holes }));
}

/**
 * As PEGADAS das torres nos outros pavimentos: o contorno de cada ambiente cuja torre é certa (unidade ligada ao
 * Empreendimento ou escolhida) — o que a prumada usa. Uma torre por ambiente; nos pavimentos de uma torre só, o
 * ambiente sem unidade ligada fica com a torre do pavimento.
 */
export function pegadasDasTorres(
  model: BlueprintModel,
  excetoLevelId: string,
  torreDaUnidade: (chave: string) => string | null,
  torreEscolhida: (etiquetaUid: string) => string | null,
  torreDoPavimento: (levelId: string) => string | null = () => null,
): { ring: Point[]; holes: Point[][]; torreId: string }[] {
  const out: { ring: Point[]; holes: Point[][]; torreId: string }[] = [];
  for (const l of model.levels) {
    if (l.id === excetoLevelId) continue;
    const doPavimento = torreDoPavimento(l.id);
    for (const a of ambientesDoPavimento(model, l.id)) {
      // A unidade ligada ao Empreendimento vale antes da torre do pavimento (16/12/2026, Garden: pavimento ligado só à
      // Torre B com a 101–104 da Torre A).
      const t = (a.unidade ? torreDaUnidade(a.unidade) : null) ?? doPavimento ?? (a.etiquetaUid ? torreEscolhida(a.etiquetaUid) : null);
      if (t) out.push({ ring: a.ring, holes: a.holes, torreId: t });
    }
  }
  return out;
}

/**
 * Os ambientes de um pavimento ligado a UMA torre (16/12/2026). Pedido: *"A fonte deve ser empreendimento"* — no
 * Garden, "Torre B · Pavimento 1" (ligado só ao andar 1 da Torre B) tem a 101–104, que no Empreendimento são da
 * Torre A, e a tela dava Torre B a todas. O ambiente de unidade ligada fica com a torre DA UNIDADE; os outros, com a
 * do pavimento.
 */
export function torresNoPavimentoDeUmaTorre(
  model: BlueprintModel,
  levelId: string,
  torreDoPavimento: string,
  torreDaUnidade: (chave: string) => string | null,
): Map<string, TorreDoAmbiente> {
  const out = new Map<string, TorreDoAmbiente>();
  for (const a of ambientesDoPavimento(model, levelId)) {
    const t = (a.unidade ? torreDaUnidade(a.unidade) : null) ?? torreDoPavimento;
    out.set(a.spaceId, { partes: [{ torreId: t, fracao: 1 }], motivo: 'UNIDADE' });
  }
  return out;
}

/**
 * As torres dos ambientes e paredes de um pavimento do modelo (o grafo espacial dele). `torreDoPavimento` (pavimento
 * de uma torre só, pelo vínculo com os andares) alimenta a prumada dos outros.
 */
export function torresDoPavimentoDoModelo(
  model: BlueprintModel,
  levelId: string,
  torreDaUnidade: (chave: string) => string | null,
  torreEscolhida: (etiquetaUid: string) => string | null,
  torreDoPavimento: (levelId: string) => string | null = () => null,
): TorresDoPavimento {
  const ambientes = ambientesDoPavimento(model, levelId);
  const pegadas = pegadasDasTorres(model, levelId, torreDaUnidade, torreEscolhida, torreDoPavimento);
  const torrePelaPrumada = (spaceId: string): string | null => {
    const a = ambientes.find((x) => x.spaceId === spaceId);
    if (!a || pegadas.length === 0) return null;
    const p = interiorPoint(a.ring, a.holes);
    const torres = new Set(pegadas.filter((g) => pointInPolygon(g.ring, p) && !g.holes.some((h) => pointInPolygon(h, p))).map((g) => g.torreId));
    // Duas torres no mesmo ponto (pavimentos desencontrados): sem palpite.
    return torres.size === 1 ? [...torres][0] : null;
  };
  return torresDoPavimento({
    ambientes: ambientes.map(({ spaceId, etiquetaUid, unidade }) => ({ spaceId, etiquetaUid, unidade })),
    encostos: encostosDoGrafo(construirGrafoEspacial(model, levelId)),
    torreDaUnidade,
    torreEscolhida,
    torrePelaPrumada,
  });
}

/**
 * Os andares do Empreendimento que um pavimento desenha, PELAS UNIDADES ligadas que estão nele (14/12/2026, caso
 * Garden: o "Térreo" da Planta tem a 101–104 e a 305–308, que no Empreendimento são o andar 1 das torres A e B). É a
 * sugestão de "Ligar aos andares do Empreendimento" — o usuário confirma.
 */
export function andaresPelasUnidades(
  model: BlueprintModel,
  levelId: string,
  torres: readonly { id: string; units?: readonly { name?: string | null; floor?: number | null; blueprint_unidade_chave?: string | null }[] | null }[],
): { torreId: string; andar: number; unidades: string[] }[] {
  const chaves = new Set(ambientesDoPavimento(model, levelId).flatMap((a) => (a.unidade ? [a.unidade] : [])));
  const porAndar = new Map<string, { torreId: string; andar: number; unidades: string[] }>();
  for (const t of torres)
    for (const u of t.units ?? []) {
      if (!u.blueprint_unidade_chave || !chaves.has(u.blueprint_unidade_chave) || u.floor == null || !Number.isInteger(Number(u.floor))) continue;
      const k = `${t.id}:${u.floor}`;
      const g = porAndar.get(k) ?? { torreId: t.id, andar: Number(u.floor), unidades: [] };
      g.unidades.push(u.name ?? '?');
      porAndar.set(k, g);
    }
  return [...porAndar.values()].map((g) => ({ ...g, unidades: g.unidades.sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })) }));
}

/** Chave da unidade na Planta → torre, pela ligação de cada unidade do Empreendimento (`blueprint_unidade_chave`). */
export function torresDasUnidadesDoEmpreendimento(torres: readonly { id: string; units?: readonly { blueprint_unidade_chave?: string | null }[] | null }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of torres) for (const u of t.units ?? []) if (u.blueprint_unidade_chave) out.set(u.blueprint_unidade_chave, t.id);
  return out;
}
