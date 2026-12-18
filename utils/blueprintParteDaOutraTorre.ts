/**
 * A PARTE DA PAREDE QUE É DA OUTRA TORRE (17/12/2026).
 *
 * Pedido do usuário (Garden, torres coladas desenhadas numa planta só): *"a parede que atravessa de uma torre para a
 * outra, a parte que está em uma torre que não está selecionada aparece ativa"*; depois, olhando o tracejado das
 * unidades: *"como a parede já se divide pelo eixo, o corte na divisa não deveria ser necessário"*. Então não se corta
 * nada: no pavimento ligado a UMA torre, o app mostra em cinza o TRECHO de cada parede que está do lado da outra torre —
 *   - a parede que atravessa (a fachada que corre pela unidade da Torre A e pelo corredor da Torre B): o trecho da A,
 *     até o eixo da parede da divisa que chega ali;
 *   - a parede da divisa (Torre A de um lado, Torre B do outro): a MEIA espessura do lado da outra torre, pelo eixo —
 *     o mesmo eixo em que corre o tracejado entre as unidades.
 * O levantamento já conta só a parte deste pavimento (`fracaoDoPavimento`); portas e janelas vão pela posição.
 *
 * Como: cada lado de ambiente que corre sobre a parede (`paredeDoLado`, o mesmo do grafo espacial) dá ao trecho e ao
 * LADO da parede em que está a torre do ambiente. Lado sem ambiente (fachada) segue o outro lado; trecho sem ambiente
 * nenhum (o encontro com a parede que chega) divide-se ao meio entre os vizinhos. A parede INTEIRA da outra torre não
 * entra aqui: ela já fica cinza e travada por `idsDaOutraTorre`. Puro.
 */
import { pointInPolygon, wallLength, type BlueprintModel, type ObjectId, type Point } from './blueprintKernel';
import { paredeDoLado } from './blueprintLadoDaParede';
import type { ContextoDasTorres } from './blueprintTorreDaPeca';

/** O lado da parede, olhando de `a` para `b`: ESQ, DIR ou a espessura inteira. */
export type LadoDaParede = 'ESQ' | 'DIR' | 'AMBOS';

export interface TrechoDaOutraTorre {
  wallId: ObjectId;
  /** De onde até onde, em mm ao longo do eixo a partir da ponta `a`. */
  t0: number;
  t1: number;
  lado: LadoDaParede;
}

/** Torre de um lado num pedaço: uma torre, nenhuma (null) ou mais de uma ('MISTO' — não fica cinza). */
type Rotulo = string | null;
const MISTO = '\u0000misto';

const EPS_DO_LADO_MM = 20;

export function trechosDaOutraTorre(model: BlueprintModel, levelId: string, ctx: ContextoDasTorres): TrechoDaOutraTorre[] {
  const nivel = model.levels.find((l) => l.id === levelId);
  if (!nivel) return [];
  const sit = ctx.situacaoDoPavimento(nivel.uid);
  if (sit.tipo !== 'TORRE') return [];
  const torres = ctx.torresDoPavimento(nivel.uid);
  if (!torres) return [];
  const desta = sit.torreId;
  const paredes = model.walls.filter((w) => w.levelId === levelId);

  // As faces: trecho do eixo, lado da parede e a torre do ambiente que corre ali.
  const faces = new Map<ObjectId, { t0: number; t1: number; esq: boolean; torre: string }[]>();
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
        const ux = (w.b.x - w.a.x) / L;
        const uy = (w.b.y - w.a.y) / L;
        const proj = (p: Point) => Math.min(L, Math.max(0, (p.x - w.a.x) * ux + (p.y - w.a.y) * uy));
        const t0 = Math.min(proj(a), proj(b));
        const t1 = Math.max(proj(a), proj(b));
        if (t1 - t0 < 1) continue;
        // De que lado da parede está o ambiente: o ponto à esquerda do eixo (a → b), perto do meio do lado.
        const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const esq = dentro(s, { x: meio.x - uy * EPS_DO_LADO_MM, y: meio.y + ux * EPS_DO_LADO_MM });
        faces.set(w.id, [...(faces.get(w.id) ?? []), { t0, t1, esq, torre: t.partes[0].torreId }]);
      }
    }
  }

  const out: TrechoDaOutraTorre[] = [];
  for (const w of paredes) {
    const fs = faces.get(w.id);
    if (!fs || fs.every((f) => f.torre === desta)) continue;
    // A parede inteira da outra torre já fica cinza e travada (idsDaOutraTorre).
    const daParede = torres.paredes.get(w.id);
    if (daParede && !daParede.partes.some((p) => p.torreId === desta)) continue;
    const L = wallLength(w);
    const marcos = [...new Set([0, L, ...fs.flatMap((f) => [f.t0, f.t1])])].sort((x, y) => x - y);
    const rotulo = (meio: number, esq: boolean): Rotulo => {
      const aqui = new Set(fs.filter((f) => f.esq === esq && f.t0 <= meio && meio <= f.t1).map((f) => f.torre));
      return aqui.size === 0 ? null : aqui.size === 1 ? [...aqui][0] : MISTO;
    };
    // Os pedaços, com a torre de cada lado; lado vazio (fachada) segue o outro.
    const pedacos: { ini: number; fim: number; esq: Rotulo; dir: Rotulo }[] = [];
    for (let i = 0; i + 1 < marcos.length; i++) {
      const [ini, fim] = [marcos[i], marcos[i + 1]];
      if (fim - ini < 1) continue;
      const meio = (ini + fim) / 2;
      const e = rotulo(meio, true);
      const d = rotulo(meio, false);
      pedacos.push({ ini, fim, esq: e ?? d, dir: d ?? e });
    }
    // Pedaço sem ambiente nenhum (o encontro com a parede que chega): metade para cada vizinho.
    const comLado: typeof pedacos = [];
    for (let i = 0; i < pedacos.length; i++) {
      const p = pedacos[i];
      if (p.esq !== null) {
        comLado.push(p);
        continue;
      }
      let j = i;
      while (j + 1 < pedacos.length && pedacos[j + 1].esq === null) j++;
      const antes = comLado[comLado.length - 1];
      const depois = pedacos[j + 1];
      const [ini, fim] = [p.ini, pedacos[j].fim];
      if (antes && depois) {
        const meio = (ini + fim) / 2;
        comLado.push({ ini, fim: meio, esq: antes.esq, dir: antes.dir }, { ini: meio, fim, esq: depois.esq, dir: depois.dir });
      } else if (antes || depois) comLado.push({ ini, fim, esq: (antes ?? depois)!.esq, dir: (antes ?? depois)!.dir });
      i = j;
    }
    const daOutra = (r: Rotulo) => r !== null && r !== MISTO && r !== desta;
    for (const p of comLado) {
      const e = daOutra(p.esq);
      const d = daOutra(p.dir);
      if (!e && !d) continue;
      const lado: LadoDaParede = e && d ? 'AMBOS' : e ? 'ESQ' : 'DIR';
      const ultimo = out[out.length - 1];
      if (ultimo && ultimo.wallId === w.id && ultimo.lado === lado && Math.abs(ultimo.t1 - p.ini) < 1e-6) ultimo.t1 = p.fim;
      else out.push({ wallId: w.id, t0: p.ini, t1: p.fim, lado });
    }
  }
  return out;
}

function dentro(s: BlueprintModel['spaces'][number], p: Point): boolean {
  return pointInPolygon(s.ring, p) && !s.holes.some((h) => pointInPolygon(h, p));
}
