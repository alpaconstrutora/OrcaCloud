/**
 * DE QUAL TORRE É CADA AMBIENTE E CADA PAREDE DE UM PAVIMENTO (14/12/2026, F0.4).
 *
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. Pedido do usuário (14/12), no lugar de desenhar o
 * contorno de cada torre: *"Outra maneira de também criar as torres é na tela de ambientes, veja que já temos uma
 * linha pontilhada separando as unidades. Ao importar do empreendimento já vem a informação da torre."*
 *
 * Num pavimento com torres coladas desenhadas juntas (caso real Garden, 0 m entre as torres), a torre sai do que o
 * usuário INFORMOU — e de mais nada (17/12/2026: *"para de adivinhar. Na verdade ele não adivinha nada, ele só informa a
 * torre"*; saíram as vizinhas, a prumada e o dividido):
 *
 *   - AMBIENTE DE UNIDADE ligada ao Empreendimento: a torre da unidade (`blueprint_unidade_chave` → `tower_id`);
 *   - AMBIENTE ESCOLHIDO pelo usuário na tela de Ambientes (o corredor, o hall, a escada);
 *   - os outros: SEM TORRE, até o usuário dizer;
 *   - PAREDE: a torre dos ambientes dos dois lados, pelo comprimento de cada trecho — a parede entre a Torre A e a
 *     Torre B fica meio a meio (a DIVISA), a fachada que corre pelas duas fica na proporção do que dá para cada uma.
 *
Nada aqui é gravado nem
 * mexe no kernel: a escolha do usuário mora no Empreendimento (`andares_na_planta.ambientes`).
 *
 * Puro: o grafo de vizinhança vem de `construirGrafoEspacial` (`entradaDoGrafo`).
 */
import { uidDaCopia, wallLength, type BlueprintModel } from './blueprintKernel';
import { ambienteDoPontoNoPavimento } from './blueprintOndeEstaAPeca';
import { construirGrafoEspacial, type GrafoEspacial } from './blueprintGrafoEspacial';
import { unidadeNoPavimento } from './blueprintUnidadesDoPredio';

export interface ParteDaTorre {
  torreId: string;
  /** Fração da peça nesta torre; as partes somam 1. */
  fracao: number;
}

/** PAVIMENTO (17/12/2026): no pavimento ligado a UMA torre, o ambiente sem unidade nem escolha é dela. */
export type MotivoDoAmbiente = 'UNIDADE' | 'ESCOLHA' | 'PAVIMENTO' | 'SEM_TORRE';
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
  /** A torre que o usuário escolheu para o ambiente (pela etiqueta); null = nenhuma (sem torre). */
  torreEscolhida: (etiquetaUid: string) => string | null;
  /**
   * A torre do pavimento, quando ele é ligado a UMA torre (17/12/2026: Torre A · Pavimento 1 e Torre B · Pavimento 1
   * "continuam separados"): o ambiente sem unidade nem escolha é dela. null/ausente = pavimento sem torre ou de duas.
   */
  torreDoPavimento?: string | null;
  /** Os ambientes dos dois lados de cada porta/janela (null = fora de ambiente) — a torre da abertura pela POSIÇÃO. */
  aberturas?: readonly LadosDaAbertura[];
}

export interface LadosDaAbertura {
  openingId: string;
  lados: readonly (string | null)[];
}

export interface TorresDoPavimento {
  ambientes: Map<string, TorreDoAmbiente>;
  paredes: Map<string, TorreDaParede>;
  /**
   * A torre de cada porta e janela pelos ambientes dos LADOS dela (17/12/2026: "inclusive portas e janelas" — a
   * abertura seguia a parede inteira, e a parede que atravessa a divisa é meio a meio). Ausente = não calculado.
   */
  aberturas?: Map<string, TorreDaParede>;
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

export function torresDoPavimento(e: EntradaDasTorres): TorresDoPavimento {
  // Só o que foi INFORMADO: a unidade ligada ao Empreendimento, ou a escolha do usuário para o ambiente sem unidade.
  const ambientes = new Map<string, TorreDoAmbiente>();
  for (const a of e.ambientes) {
    const daUnidade = a.unidade ? e.torreDaUnidade(a.unidade) : null;
    const escolhida = !a.unidade && a.etiquetaUid ? e.torreEscolhida(a.etiquetaUid) : null;
    const t = daUnidade ?? escolhida ?? e.torreDoPavimento ?? null;
    const motivo: MotivoDoAmbiente = daUnidade ? 'UNIDADE' : escolhida ? 'ESCOLHA' : 'PAVIMENTO';
    ambientes.set(a.spaceId, t ? { partes: inteira(t), motivo } : SEM_TORRE_AMBIENTE);
  }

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

  // Aberturas: a torre do ambiente de cada lado, por igual (a porta entre a Torre A e a Torre B fica meio a meio).
  const aberturas = new Map<string, TorreDaParede>();
  for (const ab of e.aberturas ?? []) {
    const m = new Map<string, number>();
    for (const spaceId of ab.lados) {
      const t = spaceId ? ambientes.get(spaceId) : undefined;
      if (!t || t.partes.length === 0) continue;
      for (const p of t.partes) m.set(p.torreId, (m.get(p.torreId) ?? 0) + p.fracao);
    }
    const total = [...m.values()].reduce((s, v) => s + v, 0);
    if (total <= 0) {
      aberturas.set(ab.openingId, { partes: [], motivo: 'SEM_TORRE' });
      continue;
    }
    const partes = [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([torreId, v]) => ({ torreId, fracao: v / total }));
    aberturas.set(ab.openingId, { partes, motivo: partes.length === 1 ? 'AMBIENTES' : 'DIVISA' });
  }
  return { ambientes, paredes, aberturas };
}

/** "Torre A" · "Torre B (escolhida)" · "Sem torre" — para a tela. */
export function textoDaTorreDoAmbiente(t: TorreDoAmbiente, nomeDaTorre: (torreId: string) => string): string {
  if (t.partes.length === 0) return 'Sem torre';
  const nome = nomeDaTorre(t.partes[0].torreId);
  return t.motivo === 'ESCOLHA' ? `${nome} (escolhida)` : t.motivo === 'PAVIMENTO' ? `${nome} (pelo pavimento)` : nome;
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
function ambientesDoPavimento(model: BlueprintModel, levelId: string): AmbienteParaTorre[] {
  const unidadeDe = unidadesDasEtiquetas(model, levelId);
  return model.spaces
    .filter((s) => s.levelId === levelId && s.ring.length >= 3)
    .map((s) => ({ spaceId: s.id, etiquetaUid: s.labelUid ?? null, unidade: s.labelUid ? (unidadeDe.get(s.labelUid) ?? null) : null }));
}

/** Os ambientes dos dois lados de cada abertura do pavimento: a meia espessura + 50 mm do centro do vão, para cada lado. */
export function ladosDasAberturas(model: BlueprintModel, levelId: string): LadosDaAbertura[] {
  const paredes = new Map(model.walls.filter((w) => w.levelId === levelId).map((w) => [w.id, w]));
  const out: LadosDaAbertura[] = [];
  for (const o of model.openings) {
    const w = paredes.get(o.wallId);
    if (!w) continue;
    const comp = wallLength(w) || 1;
    const ux = (w.b.x - w.a.x) / comp;
    const uy = (w.b.y - w.a.y) / comp;
    const meio = o.offsetMm + o.widthMm / 2;
    const c = { x: w.a.x + ux * meio, y: w.a.y + uy * meio };
    const off = w.thicknessMm / 2 + 50;
    out.push({
      openingId: o.id,
      lados: [
        ambienteDoPontoNoPavimento(model, levelId, { x: c.x - uy * off, y: c.y + ux * off }) ?? null,
        ambienteDoPontoNoPavimento(model, levelId, { x: c.x + uy * off, y: c.y - ux * off }) ?? null,
      ],
    });
  }
  return out;
}

/** As torres dos ambientes e paredes de um pavimento do modelo (o grafo espacial dele). */
export function torresDoPavimentoDoModelo(
  model: BlueprintModel,
  levelId: string,
  torreDaUnidade: (chave: string) => string | null,
  torreEscolhida: (etiquetaUid: string) => string | null,
  /** A torre do pavimento ligado a UMA torre; null = sem torre ou de duas. */
  torreDoPavimento: string | null = null,
): TorresDoPavimento {
  return torresDoPavimento({
    ambientes: ambientesDoPavimento(model, levelId),
    encostos: encostosDoGrafo(construirGrafoEspacial(model, levelId)),
    torreDaUnidade,
    torreEscolhida,
    torreDoPavimento,
    aberturas: ladosDasAberturas(model, levelId),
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
