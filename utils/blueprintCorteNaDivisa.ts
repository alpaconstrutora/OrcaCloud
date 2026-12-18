/**
 * PAREDES QUE ATRAVESSAM A DIVISA ENTRE TORRES (17/12/2026).
 *
 * Pedido do usuário (Garden, torres coladas desenhadas numa planta só): *"a parede que atravessa de uma torre para a
 * outra, a parte que está em uma torre que não está selecionada aparece ativa"* — opção A: cortar a parede onde os
 * ambientes encostados nela mudam de torre; *"botão, aviso e visualmente na parede"*. Depois do corte, a parte da outra
 * torre fica cinza e travada como as outras peças dela (`idsDaOutraTorre`).
 *
 * Onde cortar: cada lado de ambiente que corre sobre a parede (`paredeDoLado`, o mesmo do grafo espacial) marca o
 * trecho dela com a torre do ambiente. Onde um trecho de uma torre dá lugar a um de OUTRA, o corte fica no meio do vão
 * entre os dois (o eixo da parede da divisa que chega ali). Trecho com as duas torres (a própria parede da divisa,
 * ambiente A de um lado e B do outro) não é cortado: é meio a meio.
 *
 * Só no pavimento ligado a UMA torre — é nele que a outra torre fica travada. Puro.
 */
import { applyBatch, wallLength, type BlueprintModel, type Command, type ObjectId, type Point, type Wall } from './blueprintKernel';
import { paredeDoLado } from './blueprintLadoDaParede';
import type { ContextoDasTorres } from './blueprintTorreDaPeca';

export interface PontoRecusado {
  ponto: Point;
  motivo: string;
}

export interface CorteNaDivisa {
  wallId: ObjectId;
  /** Onde cortar, a partir da ponta `a` da parede. */
  pontos: Point[];
  /** Pontos da divisa que não dá para cortar (abertura no caminho, parede inclinada sem ponto inteiro no eixo). */
  recusados: PontoRecusado[];
}

/** Na parede inclinada, o ponto inteiro do eixo mais perto do corte pode ficar longe: além disto, recusa. */
const DESVIO_MAXIMO_MM = 50;

const NOME_DA_ABERTURA: Record<string, string> = { door: 'uma porta', window: 'uma janela', passage: 'uma passagem' };

const mdc = (a: number, b: number): number => (b === 0 ? a : mdc(b, a % b));

/** O ponto de coordenadas inteiras sobre o eixo a→b mais perto da distância `t` de `a` (o `SplitWall` exige o eixo exato). */
function pontoInteiroNoEixo(w: Pick<Wall, 'a' | 'b'>, t: number): Point | null {
  const dx = w.b.x - w.a.x;
  const dy = w.b.y - w.a.y;
  if (![w.a.x, w.a.y, dx, dy].every(Number.isInteger)) return null;
  const g = mdc(Math.abs(dx), Math.abs(dy));
  if (g === 0) return null;
  const passo = Math.hypot(dx, dy) / g;
  const k = Math.round(t / passo);
  if (k <= 0 || k >= g || Math.abs(k * passo - t) > DESVIO_MAXIMO_MM) return null;
  return { x: w.a.x + (k * dx) / g, y: w.a.y + (k * dy) / g };
}

export function cortesNaDivisa(model: BlueprintModel, levelId: string, ctx: ContextoDasTorres): CorteNaDivisa[] {
  const nivel = model.levels.find((l) => l.id === levelId);
  if (!nivel || ctx.situacaoDoPavimento(nivel.uid).tipo !== 'TORRE') return [];
  const torres = ctx.torresDoPavimento(nivel.uid);
  if (!torres) return [];
  const paredes = model.walls.filter((w) => w.levelId === levelId);

  // Os trechos de cada parede, com a torre do ambiente que corre sobre eles.
  const trechos = new Map<ObjectId, { t0: number; t1: number; torre: string }[]>();
  for (const s of model.spaces) {
    if (s.levelId !== levelId || s.ring.length < 3) continue;
    const t = torres.ambientes.get(s.id);
    if (!t || t.partes.length !== 1) continue;
    for (const anel of [s.ring, ...s.holes]) {
      for (let i = 0; i < anel.length; i++) {
        const a = anel[i];
        const b = anel[(i + 1) % anel.length];
        const w = paredeDoLado(paredes, a, b);
        if (!w) continue;
        const L = wallLength(w);
        const proj = (p: Point) => Math.min(L, Math.max(0, ((p.x - w.a.x) * (w.b.x - w.a.x) + (p.y - w.a.y) * (w.b.y - w.a.y)) / L));
        const t0 = Math.min(proj(a), proj(b));
        const t1 = Math.max(proj(a), proj(b));
        if (t1 - t0 < 1) continue;
        trechos.set(w.id, [...(trechos.get(w.id) ?? []), { t0, t1, torre: t.partes[0].torreId }]);
      }
    }
  }

  const out: CorteNaDivisa[] = [];
  for (const w of paredes) {
    const ts = trechos.get(w.id);
    if (!ts || new Set(ts.map((x) => x.torre)).size < 2) continue;
    const L = wallLength(w);
    const marcos = [...new Set(ts.flatMap((x) => [x.t0, x.t1]))].sort((a, b) => a - b);
    // Anda pelos pedaços elementares: uma torre só, as duas (a parede da divisa — interrompe) ou nenhuma (vão).
    const cortes: number[] = [];
    let ultimo: { torre: string; fim: number } | null = null;
    for (let i = 0; i + 1 < marcos.length; i++) {
      const [ini, fim] = [marcos[i], marcos[i + 1]];
      if (fim - ini < 1) continue;
      const meio = (ini + fim) / 2;
      const aqui = new Set(ts.filter((x) => x.t0 <= meio && meio <= x.t1).map((x) => x.torre));
      if (aqui.size === 0) continue;
      if (aqui.size > 1) {
        ultimo = null;
        continue;
      }
      const torre = [...aqui][0];
      if (ultimo && ultimo.torre !== torre) cortes.push((ultimo.fim + ini) / 2);
      ultimo = { torre, fim };
    }
    const pontos: Point[] = [];
    const recusados: PontoRecusado[] = [];
    for (const t of cortes) {
      if (t < 1 || t > L - 1) continue;
      const p = pontoInteiroNoEixo(w, t);
      if (!p) {
        const ux = (w.b.x - w.a.x) / L;
        const uy = (w.b.y - w.a.y) / L;
        recusados.push({ ponto: { x: Math.round(w.a.x + ux * t), y: Math.round(w.a.y + uy * t) }, motivo: 'parede inclinada sem ponto exato no eixo: corte à mão' });
        continue;
      }
      const corteMm = Math.round(Math.hypot(p.x - w.a.x, p.y - w.a.y));
      const ab = model.openings.find((o) => o.wallId === w.id && o.offsetMm < corteMm && corteMm < o.offsetMm + o.widthMm);
      if (ab) recusados.push({ ponto: p, motivo: `${NOME_DA_ABERTURA[ab.kind] ?? 'uma abertura'} passa pelo ponto da divisa` });
      else pontos.push(p);
    }
    if (pontos.length || recusados.length) out.push({ wallId: w.id, pontos, recusados });
  }
  return out;
}

/**
 * Os `SplitWall` dos cortes, para um lote só (um Ctrl+Z). Na parede com mais de um ponto, corta do mais longe da ponta
 * `a` para o mais perto: a parte que fica com a ponta `a` (e com os pontos que faltam) é a que o kernel cria primeiro —
 * o id dela sai de aplicar o que veio antes.
 */
export function comandosDoCorteNaDivisa(model: BlueprintModel, cortes: readonly CorteNaDivisa[]): Command[] {
  const out: Command[] = [];
  let m = model;
  let pendentes: Command[] = [];
  for (const c of cortes) {
    if (c.pontos.length === 0) continue;
    const original = model.walls.find((w) => w.id === c.wallId);
    if (!original) continue;
    let wallId = c.wallId;
    const pontos = [...c.pontos].reverse();
    pontos.forEach((p, i) => {
      const cmd: Command = { type: 'SplitWall', wallId, at: p };
      out.push(cmd);
      pendentes.push(cmd);
      if (i === pontos.length - 1) return;
      m = applyBatch(m, pendentes).model;
      pendentes = [];
      wallId = m.walls.find((w) => w.levelId === original.levelId && w.a.x === original.a.x && w.a.y === original.a.y && w.b.x === p.x && w.b.y === p.y)!.id;
    });
  }
  return out;
}

/** O aviso ao abrir o pavimento (uma vez por pavimento): o que está errado e onde se resolve. */
export function textoDoAvisoDaDivisa(r: { paredes: number }): string {
  const n = r.paredes === 1 ? '1 parede atravessa' : `${r.paredes} paredes atravessam`;
  return `${n} a divisa entre as torres neste pavimento (tracejado laranja): a parte da outra torre fica ativa até cortar. Corte em Ambientes › Cortar paredes na divisa.`;
}

/** Quantas paredes e quantos pontos — para o botão, o aviso e a confirmação. */
export function resumoDosCortes(cortes: readonly CorteNaDivisa[]): { paredes: number; pontos: number; recusados: number } {
  return {
    paredes: cortes.filter((c) => c.pontos.length > 0).length,
    pontos: cortes.reduce((s, c) => s + c.pontos.length, 0),
    recusados: cortes.reduce((s, c) => s + c.recusados.length, 0),
  };
}
