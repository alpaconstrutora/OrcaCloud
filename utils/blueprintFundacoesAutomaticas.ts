import {
  applyBatch,
  contornoEmPlanta,
  pointInPolygon,
  DEFAULT_TOLERANCE_MM,
  type BlueprintModel,
  type Command,
  type ObjectId,
  type Point,
  type Structural,
} from './blueprintKernel';
import {
  cadeiasDeParedes,
  estruturasCriadasForaDasCopias,
  idsPrevistosDeEstrutura,
  nosDeParede,
  paredesDoNivel,
  pilaresExistentesNoNivel,
  proximoNumeroDoRotulo,
} from './blueprintPilaresAutomaticos';
import { cadeiaJaTemViga, pontasDaCadeia, recuarAteAFaceDoPilar } from './blueprintVigasLajesAutomaticas';
import { QUANTIDADE_MAXIMA_DE_ESTACAS, arranjoDeEstacas, dimensoesDoBloco, nomeDoArranjo, posicionarEstacas } from './blueprintGrupoDeFundacao';

/**
 * LANÇAMENTO AUTOMÁTICO DE FUNDAÇÕES — blocos de coroamento e estacas (16/09/2026).
 *
 * Pedido: *"Implemente também estacas e blocos de coroamento"*.
 *
 * O mesmo molde dos pilares, vigas e lajes: o sistema PROPÕE, quem projeta
 * confirma, Ctrl+Z desfaz o lote inteiro; prévia na gaveta e tracejada no
 * desenho; um `runBatch` provado antes por simulação; "Relançar" apaga as
 * fundações do pavimento e lança de novo. Sem campo novo no kernel.
 *
 * ─── O QUE SE PROPÕE (decidido com o usuário em 16/09/2026) ───────────────
 *
 *  1. UM BLOCO por pilar do pavimento ativo, centrado no pilar e girado com
 *     ele. Sem pilar, não há o que fundar — lance os pilares antes.
 *  2. Uma estaca por bloco (padrão) no centro; ou duas, com o bloco alongado
 *     ao longo do eixo do pilar e as estacas a 3Ø uma da outra.
 *  3. Lado do bloco = o maior entre Ø + 30 cm e lado do pilar + 20 cm, a cada
 *     5 cm. Bloco de duas estacas: comprimento 4Ø + 30 cm.
 *  4. Cotas: topo do bloco no ARRASAMENTO (50 cm abaixo do piso, hipótese);
 *     a estaca começa na base do bloco e desce o comprimento declarado.
 *  5. Peça enterrada não cruza o piso: não sobrepõe parede (nada cede) e não
 *     entra no arranjo dos ambientes.
 *  6. O PILAR DESCE até o topo do bloco (16/09/2026, print do 3D do usuário:
 *     a casa flutuava 50 cm acima dos blocos). O lote acrescenta um
 *     `SetStructuralProps` por pilar cujo pé está acima do arrasamento: base =
 *     −arrasamento, altura = topo − base. O pilar continua cruzando o piso
 *     (base ≤ 0 < topo), então nada muda no arranjo nem no desconto da parede.
 *  7. VIGA BALDRAME (16/09/2026, print do 3D do usuário: *"faltou a viga
 *     baldrame"*): UMA por cadeia de paredes do pavimento — a mesma cadeia das
 *     vigas —, apoiada no topo dos blocos e subindo até o piso (base =
 *     −arrasamento, altura = arrasamento): é ela que recebe a alvenaria. Largura
 *     = espessura da parede, nunca abaixo de 15 cm. Recua até a face do pilar
 *     em cada ponta (o pilar desce até o bloco e ocuparia o mesmo volume) e
 *     nasce cedendo, como a viga: o que ainda cruza um pilar intermediário sai
 *     do concreto dela. Topo no piso (base + altura = 0) → não cruza o piso,
 *     não entra no perfil da parede, parede nenhuma cede.
 *
 * ─── O QUE É NORMA E O QUE É HIPÓTESE ───────────────────────────────────────
 *
 * Aqui é tudo hipótese nomeada na gaveta: Ø, comprimento, altura do bloco,
 * arrasamento, estacas por bloco. Fundação se dimensiona com a sondagem na mão
 * (NBR 6122) — capacidade de carga, comprimento útil e armadura são do
 * responsável técnico. O lançamento só marca ONDE a fundação fica e com que
 * dimensões declaradas o quantitativo vai contar.
 */

export interface HipotesesDeFundacoes {
  /** 1 a 12 — arranjo pelo critério de distribuição (`blueprintGrupoDeFundacao`). */
  estacasPorBloco: number;
  diametroDaEstacaMm: number;
  comprimentoDaEstacaMm: number;
  alturaDoBlocoMm: number;
  /** Quanto o TOPO do bloco fica abaixo do piso (cota de arrasamento), em mm. */
  arrasamentoMm: number;
  /** Viga baldrame ao longo de cada parede. */
  vigaBaldrame: boolean;
  /**
   * Onde a baldrame fica em relação ao bloco (16/09/2026: *"pode ser inserida
   * sobre ou dentro (no mesmo nível) do bloco de coroamento"*):
   *  - `SOBRE_O_BLOCO`: apoiada no topo do bloco e subindo até o piso
   *    (base = −arrasamento, h = arrasamento); recua até a face do pilar.
   *  - `NO_NIVEL_DO_BLOCO`: topo da baldrame E do bloco no PISO (a casa assenta
   *    na face superior da viga; o arrasamento não se aplica), descendo
   *    `alturaDaBaldrameMm`; entra no bloco (cede o volume) e vai até o eixo do
   *    encontro — o pilar começa acima dela.
   */
  posicaoDaBaldrame: PosicaoDaBaldrame;
  /** Altura da baldrame quando está no nível do bloco (sobre o bloco, h = arrasamento). */
  alturaDaBaldrameMm: number;
}

export type PosicaoDaBaldrame = 'SOBRE_O_BLOCO' | 'NO_NIVEL_DO_BLOCO';
export const POSICOES_DA_BALDRAME: readonly PosicaoDaBaldrame[] = ['SOBRE_O_BLOCO', 'NO_NIVEL_DO_BLOCO'];
export const ROTULO_DA_POSICAO_DA_BALDRAME: Record<PosicaoDaBaldrame, string> = {
  SOBRE_O_BLOCO: 'Sobre o bloco',
  NO_NIVEL_DO_BLOCO: 'No nível do bloco',
};
export const ALTURAS_DE_BALDRAME = [300, 400, 500, 600] as const;

export const HIPOTESES_FUNDACOES_PADRAO: HipotesesDeFundacoes = {
  estacasPorBloco: 1,
  diametroDaEstacaMm: 300,
  comprimentoDaEstacaMm: 8000,
  vigaBaldrame: true,
  posicaoDaBaldrame: 'SOBRE_O_BLOCO',
  alturaDaBaldrameMm: 400,
  alturaDoBlocoMm: 600,
  arrasamentoMm: 500,
};
export const ESTACAS_POR_BLOCO: readonly number[] = Array.from({ length: QUANTIDADE_MAXIMA_DE_ESTACAS }, (_, i) => i + 1);
export { nomeDoArranjo };
export const DIAMETROS_DE_ESTACA = [250, 300, 400] as const;
export const COMPRIMENTOS_DE_ESTACA = [6000, 8000, 10000, 12000] as const;
export const ALTURAS_DE_BLOCO = [400, 500, 600, 800] as const;
export const ARRASAMENTOS = [300, 500, 800] as const;

/**
 * Lado do bloco de UMA estaca sob um pilar de lado `ladoMaiorDoPilarMm`: o
 * maior entre Ø + 30 cm e pilar + 20 cm, a cada 5 cm — o caso n = 1 de
 * `dimensoesDoBloco`, mantido pelo nome.
 */
export function ladoDoBloco(diametroMm: number, ladoMaiorDoPilarMm: number): number {
  return dimensoesDoBloco([{ x: 0, y: 0 }], diametroMm, { larguraMm: ladoMaiorDoPilarMm, profundidadeMm: ladoMaiorDoPilarMm, circular: false }).larguraMm;
}

export interface EstacaPrevista {
  idPrevisto: ObjectId;
  rotulo: string;
  at: Point;
  diametroMm: number;
  comprimentoMm: number;
  baseMm: number;
}

export interface BlocoPrevisto {
  idPrevisto: ObjectId;
  rotulo: string;
  pilarId: ObjectId;
  pilarRotulo: string | null;
  at: Point;
  /** Ao longo do eixo do pilar (`rotacaoDeg`). */
  larguraMm: number;
  profundidadeMm: number;
  rotacaoDeg: number;
  alturaMm: number;
  baseMm: number;
  estacas: EstacaPrevista[];
  aviso: string | null;
}

export interface BaldramePrevista {
  idPrevisto: ObjectId;
  rotulo: string;
  a: Point;
  b: Point;
  comprimentoMm: number;
  larguraMm: number;
  alturaMm: number;
  baseMm: number;
  wallIds: ObjectId[];
}

export interface PlanoDeFundacoes {
  levelId: ObjectId;
  blocos: BlocoPrevisto[];
  /** Todas as estacas, na ordem dos comandos. */
  estacas: EstacaPrevista[];
  /** Vigas baldrame, uma por cadeia de paredes (vazio quando a hipótese está desligada). */
  baldrames: BaldramePrevista[];
  /**
   * Todos os `AddStructural` de BLOCO (ordem de `blocos`), depois os de ESTACA,
   * depois os de VIGA_FUNDACAO; um `SetCedeSobreposicao` por baldrame; depois
   * os pilares que descem.
   */
  comandos: Command[];
  /** Pilares cujo pé desce até o topo do bloco (`SetStructuralProps`). */
  pilaresQueDescem: ObjectId[];
  /** Pilares que já têm bloco — mantidos. */
  pilaresComBloco: number;
  /** Cadeias de parede que já tinham baldrame — mantidas. */
  cadeiasComBaldrame: number;
  avisos: string[];
  motivo: string | null;
}

export function fundacoesExistentesNoNivel(model: BlueprintModel, levelId: ObjectId): Structural[] {
  return (model.structures ?? []).filter(
    (s) => s.levelId === levelId && (s.kind === 'ESTACA' || s.kind === 'BLOCO_COROAMENTO' || s.kind === 'VIGA_FUNDACAO'),
  );
}

/** A baldrame nunca é mais estreita que isto (obra corrente: 15 cm). */
export const LARGURA_MINIMA_DA_BALDRAME_MM = 150;

const dist = (p: Point, q: Point) => Math.hypot(q.x - p.x, q.y - p.y);

export function planejarFundacoes(
  model: BlueprintModel,
  levelId: ObjectId,
  hip: HipotesesDeFundacoes = HIPOTESES_FUNDACOES_PADRAO,
): PlanoDeFundacoes {
  const vazio = (motivo: string, extras: Partial<PlanoDeFundacoes> = {}): PlanoDeFundacoes => ({
    levelId,
    blocos: [],
    estacas: [],
    baldrames: [],
    comandos: [],
    pilaresQueDescem: [],
    pilaresComBloco: 0,
    cadeiasComBaldrame: 0,
    avisos: [],
    motivo,
    ...extras,
  });
  const level = model.levels.find((l) => l.id === levelId);
  if (!level) return vazio('pavimento não encontrado');
  const pilares = [...pilaresExistentesNoNivel(model, levelId)].sort(
    (p, q) => p.pontos[0].x - q.pontos[0].x || p.pontos[0].y - q.pontos[0].y,
  );
  if (pilares.length === 0) return vazio('lance os pilares antes');

  const avisos: string[] = [];
  const maisBaixo = Math.min(...model.levels.map((l) => l.elevationMm));
  if (level.elevationMm > maisBaixo) avisos.push('fundação sob pavimento que não é o mais baixo');

  const diametro = Math.max(100, Math.round(hip.diametroDaEstacaMm));
  const comprimento = Math.max(1000, Math.round(hip.comprimentoDaEstacaMm));
  const hBloco = Math.max(200, Math.round(hip.alturaDoBlocoMm));
  // NO NÍVEL DO BLOCO (16/09/2026, print do 3D: *"ficou um espaço entre a viga e
  // o piso"* → *"tudo move até a face superior da viga"*): a casa assenta na face
  // superior da baldrame, então o topo da baldrame — e o do bloco, que é o
  // mesmo — fica NO PISO. O arrasamento não se aplica nesse modo: com ele, a
  // parede começaria 50 cm acima da viga, no ar.
  const noNivelDoBloco = hip.posicaoDaBaldrame === 'NO_NIVEL_DO_BLOCO';
  const arrasamento = noNivelDoBloco ? 0 : Math.max(0, Math.round(hip.arrasamentoMm));
  const porBloco = Math.max(1, Math.min(QUANTIDADE_MAXIMA_DE_ESTACAS, Math.round(hip.estacasPorBloco)));
  // O arranjo é o mesmo para todos os blocos: centro de carga no pilar, 3Ø, simétrico.
  const arranjo = arranjoDeEstacas(porBloco, diametro);
  if (arranjo.aviso) avisos.push(arranjo.aviso);
  const baseDoBloco = -(arrasamento + hBloco);
  const baseDaEstaca = baseDoBloco - comprimento;

  const blocosExistentes = fundacoesExistentesNoNivel(model, levelId).filter((s) => s.kind === 'BLOCO_COROAMENTO');
  let pilaresComBloco = 0;
  type Candidato = Omit<BlocoPrevisto, 'idPrevisto' | 'rotulo' | 'estacas'> & { estacas: Omit<EstacaPrevista, 'idPrevisto' | 'rotulo'>[] };
  const candidatos: Candidato[] = [];
  for (const p of pilares) {
    const centro = p.pontos[0];
    if (blocosExistentes.some((b) => pointInPolygon(contornoEmPlanta(b), centro))) {
      pilaresComBloco++;
      continue;
    }
    const { larguraMm: lc, profundidadeMm: lb } = dimensoesDoBloco(arranjo.offsets, diametro, p);
    const estacas = posicionarEstacas(centro, p.rotacaoDeg, arranjo.offsets).map((at) => ({
      at,
      diametroMm: diametro,
      comprimentoMm: comprimento,
      baseMm: baseDaEstaca,
    }));
    // Dois pilares mais perto que um bloco: os blocos se sobrepõem — avisado, não impedido.
    const vizinho = pilares.find((q) => q !== p && dist(q.pontos[0], centro) < Math.max(lb, lc));
    candidatos.push({
      pilarId: p.id,
      pilarRotulo: p.rotulo ?? null,
      at: { x: centro.x, y: centro.y },
      larguraMm: lc,
      profundidadeMm: lb,
      rotacaoDeg: p.rotacaoDeg,
      alturaMm: hBloco,
      baseMm: baseDoBloco,
      estacas,
      aviso: vizinho ? `bloco sobrepõe o do pilar ${vizinho.rotulo ?? 'vizinho'} — unifique à mão` : null,
    });
  }
  // ─── Vigas baldrame: uma por cadeia de paredes, de face a face de pilar ────
  type CandidataBaldrame = Omit<BaldramePrevista, 'idPrevisto' | 'rotulo'>;
  const baldramesCandidatas: CandidataBaldrame[] = [];
  let cadeiasComBaldrame = 0;
  const alturaDaBaldrame = noNivelDoBloco ? Math.max(100, Math.round(hip.alturaDaBaldrameMm)) : arrasamento;
  if (hip.vigaBaldrame && alturaDaBaldrame > 0) {
    const walls = paredesDoNivel(model, levelId, true);
    const tol = DEFAULT_TOLERANCE_MM;
    const { nos } = nosDeParede(model, levelId, tol, walls);
    const existentes = (model.structures ?? []).filter((s) => s.levelId === levelId && s.kind === 'VIGA_FUNDACAO');
    for (const c of cadeiasDeParedes(walls, nos)) {
      if (c.comprimentoMm <= tol) continue;
      if (cadeiaJaTemViga(c, existentes, tol)) {
        cadeiasComBaldrame++;
        continue;
      }
      const { a, b } = pontasDaCadeia(c);
      // Sobre o bloco ela divide a faixa do pilar (−arrasamento..0) e recua até a
      // face dele; no nível do bloco o pilar acaba no piso, onde ela também
      // acaba, e a baldrame vai até o eixo, morrendo dentro do bloco.
      const a2 = noNivelDoBloco ? a : recuarAteAFaceDoPilar(pilares, a, b);
      const b2 = noNivelDoBloco ? b : recuarAteAFaceDoPilar(pilares, b, a);
      const comprimento = Math.round(dist(a2, b2));
      if (comprimento <= tol) continue;
      const larguraMm = Math.max(LARGURA_MINIMA_DA_BALDRAME_MM, ...c.elos.map((e) => e.wall.thicknessMm));
      baldramesCandidatas.push({
        a: a2,
        b: b2,
        comprimentoMm: comprimento,
        larguraMm,
        alturaMm: alturaDaBaldrame,
        baseMm: -arrasamento - (noNivelDoBloco ? alturaDaBaldrame : 0),
        wallIds: c.elos.map((e) => e.wall.id),
      });
    }
    baldramesCandidatas.sort((p, q) => p.a.x - q.a.x || p.a.y - q.a.y || p.b.x - q.b.x || p.b.y - q.b.y);
  }

  if (candidatos.length === 0 && baldramesCandidatas.length === 0) {
    return vazio('todos os pilares já têm bloco', { pilaresComBloco, cadeiasComBaldrame, avisos });
  }

  const nB = proximoNumeroDoRotulo(model, 'B');
  const nE = proximoNumeroDoRotulo(model, 'E');
  const nVB = proximoNumeroDoRotulo(model, 'VB');
  const totalEstacas = candidatos.reduce((n, c) => n + c.estacas.length, 0);
  const ids = idsPrevistosDeEstrutura(model, candidatos.length + totalEstacas + baldramesCandidatas.length, levelId);
  let kE = 0;
  const blocos: BlocoPrevisto[] = candidatos.map((c, k) => ({
    ...c,
    idPrevisto: ids[k],
    rotulo: `B${nB + k}`,
    estacas: c.estacas.map((e) => {
      const previsto: EstacaPrevista = { ...e, idPrevisto: ids[candidatos.length + kE], rotulo: `E${nE + kE}` };
      kE++;
      return previsto;
    }),
  }));
  const estacas = blocos.flatMap((b) => b.estacas);
  const baldrames: BaldramePrevista[] = baldramesCandidatas.map((c, k) => ({
    ...c,
    idPrevisto: ids[candidatos.length + totalEstacas + k],
    rotulo: `VB${nVB + k}`,
  }));
  // O pé do pilar vai ao topo do bloco (todos os do pavimento, inclusive os que
  // já tinham bloco): desce até −arrasamento, ou VOLTA ao piso quando o modo é
  // "no nível do bloco" e ele tinha descido antes. Topo onde estava.
  const topoDoBloco = -arrasamento;
  const descem = pilares.filter((p) => p.baseMm !== topoDoBloco && p.baseMm <= 0);
  const comandos: Command[] = [
    ...blocos.map(
      (b): Command => ({
        type: 'AddStructural',
        levelId,
        kind: 'BLOCO_COROAMENTO',
        pontos: [b.at],
        larguraMm: b.larguraMm,
        profundidadeMm: b.profundidadeMm,
        alturaMm: b.alturaMm,
        baseMm: b.baseMm,
        circular: false,
        rotacaoDeg: b.rotacaoDeg,
        rotulo: b.rotulo,
      }),
    ),
    ...estacas.map(
      (e): Command => ({
        type: 'AddStructural',
        levelId,
        kind: 'ESTACA',
        pontos: [e.at],
        larguraMm: e.diametroMm,
        profundidadeMm: e.diametroMm,
        alturaMm: e.comprimentoMm,
        baseMm: e.baseMm,
        circular: true,
        rotulo: e.rotulo,
      }),
    ),
    ...baldrames.map(
      (v): Command => ({
        type: 'AddStructural',
        levelId,
        kind: 'VIGA_FUNDACAO',
        pontos: [v.a, v.b],
        larguraMm: v.larguraMm,
        alturaMm: v.alturaMm,
        baseMm: v.baseMm,
        rotulo: v.rotulo,
      }),
    ),
    // A baldrame CEDE ao pilar intermediário que ela ainda cruza (o pilar é contínuo).
    ...baldrames.map((v): Command => ({ type: 'SetCedeSobreposicao', id: v.idPrevisto, cede: true })),
    ...descem.map(
      (p): Command => ({
        type: 'SetStructuralProps',
        structuralId: p.id,
        baseMm: topoDoBloco,
        alturaMm: p.baseMm + p.alturaMm - topoDoBloco,
      }),
    ),
  ];
  return {
    levelId,
    blocos,
    estacas,
    baldrames,
    comandos,
    pilaresQueDescem: descem.map((p) => p.id),
    pilaresComBloco,
    cadeiasComBaldrame,
    avisos,
    motivo: null,
  };
}

/** Apaga blocos, estacas e baldrames do pavimento e lança de novo — ver `relancarPilares`. */
export function relancarFundacoes(
  model: BlueprintModel,
  levelId: ObjectId,
  hip: HipotesesDeFundacoes = HIPOTESES_FUNDACOES_PADRAO,
): PlanoDeFundacoes & { apagados: ObjectId[] } {
  const apagados = fundacoesExistentesNoNivel(model, levelId).map((s) => s.id);
  if (apagados.length === 0) return { ...planejarFundacoes(model, levelId, hip), apagados };
  const sem: BlueprintModel = { ...model, structures: (model.structures ?? []).filter((s) => !apagados.includes(s.id)) };
  const plano = planejarFundacoes(sem, levelId, hip);
  const deletes: Command[] = apagados.map((structuralId) => ({ type: 'DeleteStructural', structuralId }));
  return { ...plano, comandos: plano.comandos.length > 0 ? [...deletes, ...plano.comandos] : [], apagados };
}

export function conferirPlanoDeFundacoes(
  model: BlueprintModel,
  plano: PlanoDeFundacoes,
): { ok: true } | { ok: false; motivo: string } {
  if (plano.comandos.length === 0) return { ok: false, motivo: plano.motivo ?? 'nada a lançar' };
  try {
    const r = applyBatch(model, plano.comandos);
    const criados = estruturasCriadasForaDasCopias(r.model, r.diff.created);
    const previstos = [
      ...plano.blocos.map((b) => b.idPrevisto),
      ...plano.estacas.map((e) => e.idPrevisto),
      ...plano.baldrames.map((v) => v.idPrevisto),
    ];
    if (criados.length !== previstos.length || criados.some((id, i) => id !== previstos[i])) {
      return { ok: false, motivo: `ids previstos (${previstos.join(', ')}) diferem dos criados (${criados.join(', ')})` };
    }
    for (const v of plano.baldrames) {
      if (r.model.structures.find((x) => x.id === v.idPrevisto)?.cedeSobreposicao !== true) {
        return { ok: false, motivo: `baldrame ${v.idPrevisto} não nasceu cedendo` };
      }
    }
    for (const id of plano.pilaresQueDescem) {
      const p = r.model.structures.find((x) => x.id === id);
      if (!p || p.baseMm > 0) return { ok: false, motivo: `pilar ${id} não desceu até o bloco` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, motivo: e instanceof Error ? e.message : String(e) };
  }
}
