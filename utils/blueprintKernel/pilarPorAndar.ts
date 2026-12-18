/**
 * SEÇÃO DO PILAR POR ANDAR (0.138.0, 18/12/2026 — F3 do pré-dimensionamento).
 *
 * O pilar do pavimento TIPO guarda, em `porAndar`, a seção de cada cópia que sai diferente da dele. A cópia viva recebe
 * essa seção na sincronização (`sincronizarPavimentosVinculados`), e a ponta da viga que morre na face do pilar
 * acompanha a face daquele andar. Sem `porAndar`, a cópia é igual ao tipo, como sempre.
 */
import type { Point } from './geom';
import { contornoEmPlanta, type BlueprintModel, type ObjectId, type Structural } from './model';
import { roundToMm } from './units';

/** Distância da ponta à face para ela contar como "na face", mm. */
const FOLGA_DA_FACE_MM = 60;
/** Viga não encurta a menos disto, mm. */
const VIGA_MINIMA_MM = 100;

/** A ponta da viga que morre na face de um pilar: o ponto, a direção para o meio da viga e o comprimento dela. */
export interface PontaNaFace {
  p: Point;
  u: Point;
  comprimentoMm: number;
}

/** Até onde o contorno vai a partir de `p`, na direção `u`. `null` = a reta não passa por ele. */
function saidaDoContorno(anel: readonly Point[], p: Point, u: Point): number | null {
  let maior: number | null = null;
  for (let i = 0; i < anel.length; i++) {
    const a = anel[i];
    const b = anel[(i + 1) % anel.length];
    const da = (a.y - p.y) * u.x - (a.x - p.x) * u.y;
    const db = (b.y - p.y) * u.x - (b.x - p.x) * u.y;
    if (da * db > 0 || da === db) continue;
    const k = da / (da - db);
    const t = (a.x + k * (b.x - a.x) - p.x) * u.x + (a.y + k * (b.y - a.y) - p.y) * u.y;
    maior = Math.max(maior ?? -Infinity, t);
  }
  return maior;
}

/** A ponta `i` da viga está na face do pilar? A viga que atravessa o pilar não conta. Não olha a cota. */
export function pontaNaFaceDoPilar(viga: Structural, i: 0 | 1, pilar: Structural): PontaNaFace | null {
  const p = viga.pontos[i];
  const q = viga.pontos[1 - i];
  const comprimentoMm = Math.hypot(q.x - p.x, q.y - p.y);
  if (comprimentoMm < 1) return null;
  if (Math.hypot(pilar.pontos[0].x - p.x, pilar.pontos[0].y - p.y) > Math.hypot(pilar.larguraMm, pilar.profundidadeMm) / 2 + FOLGA_DA_FACE_MM) return null;
  const u = { x: (q.x - p.x) / comprimentoMm, y: (q.y - p.y) / comprimentoMm };
  const face = saidaDoContorno(contornoEmPlanta(pilar), p, u);
  return face !== null && Math.abs(face) <= FOLGA_DA_FACE_MM ? { p, u, comprimentoMm } : null;
}

/** Quanto a ponta anda (positivo = encurta a viga) para ficar na face de `pilar`. `null` = não passa por ele ou não sobra viga. */
export function recuoAteAFace(ponta: PontaNaFace, pilar: Structural): number | null {
  const t = saidaDoContorno(contornoEmPlanta(pilar), ponta.p, ponta.u);
  return t === null || ponta.comprimentoMm - t < VIGA_MINIMA_MM ? null : t;
}

export const pontaRecuada = ({ p, u }: PontaNaFace, recuo: number): Point => ({ x: roundToMm(p.x + u.x * recuo), y: roundToMm(p.y + u.y * recuo) });

/** O pilar do tipo como ele é no andar `levelId`: a seção declarada para lá, ou a própria. */
export function pilarNoAndar(s: Structural, levelId: ObjectId): Structural {
  const a = s.porAndar?.find((x) => x.levelId === levelId);
  if (!a) return s;
  return { ...s, larguraMm: a.larguraMm, profundidadeMm: a.profundidadeMm, pontos: [{ x: s.pontos[0].x + a.dx, y: s.pontos[0].y + a.dy }] };
}

/**
 * Só o que muda no andar `levelId` em relação ao tipo: os pilares com seção própria e as vigas cuja ponta morre na face
 * deles. Vazio quando nenhum pilar do tipo tem seção declarada para esse andar.
 */
export function estruturaNoAndar(doTipo: readonly Structural[], levelId: ObjectId): Map<ObjectId, Pick<Structural, 'larguraMm' | 'profundidadeMm' | 'pontos'>> {
  const saida = new Map<ObjectId, Pick<Structural, 'larguraMm' | 'profundidadeMm' | 'pontos'>>();
  const pilares = doTipo.filter((s) => s.kind === 'PILAR');
  const proprios = new Map(pilares.filter((s) => s.porAndar?.some((a) => a.levelId === levelId)).map((s) => [s.id, pilarNoAndar(s, levelId)]));
  if (proprios.size === 0) return saida;
  for (const [id, s] of proprios) saida.set(id, { larguraMm: s.larguraMm, profundidadeMm: s.profundidadeMm, pontos: s.pontos });
  for (const viga of doTipo) {
    if (viga.kind !== 'VIGA' && viga.kind !== 'VIGA_FUNDACAO') continue;
    const pontos = viga.pontos.map((p) => ({ ...p }));
    let mudou = false;
    for (const i of [0, 1] as const) {
      let recuo: number | null = null;
      let tocaProprio = false;
      for (const pilar of pilares) {
        if (pilar.baseMm + pilar.alturaMm < viga.baseMm - 100 || pilar.baseMm > viga.baseMm + viga.alturaMm + 100) continue;
        const ponta = pontaNaFaceDoPilar(viga, i, pilar);
        if (!ponta) continue;
        tocaProprio ||= proprios.has(pilar.id);
        const t = recuoAteAFace(ponta, proprios.get(pilar.id) ?? pilar);
        if (t !== null) recuo = Math.max(recuo ?? -Infinity, t);
      }
      const ponta = { p: viga.pontos[i], q: viga.pontos[1 - i] };
      if (!tocaProprio || recuo === null) continue;
      const L = Math.hypot(ponta.q.x - ponta.p.x, ponta.q.y - ponta.p.y);
      pontos[i] = pontaRecuada({ p: ponta.p, u: { x: (ponta.q.x - ponta.p.x) / L, y: (ponta.q.y - ponta.p.y) / L }, comprimentoMm: L }, recuo);
      mudou = true;
    }
    if (mudou) saida.set(viga.id, { larguraMm: viga.larguraMm, profundidadeMm: viga.profundidadeMm, pontos });
  }
  return saida;
}

/** Tira de `porAndar` o andar que saiu ou deixou de ser cópia deste tipo. Devolve os pilares mexidos. */
export function limparAndaresDosPilares(model: BlueprintModel): ObjectId[] {
  const mexidos: ObjectId[] = [];
  let tipoDe: Map<ObjectId, ObjectId | undefined> | null = null;
  for (const s of model.structures) {
    if (!s.porAndar) continue;
    tipoDe ??= new Map(model.levels.map((l) => [l.id, l.tipoDeId]));
    const ficam = s.porAndar.filter((a) => tipoDe!.get(a.levelId) === s.levelId);
    if (ficam.length === s.porAndar.length && ficam.length > 0) continue;
    if (ficam.length) s.porAndar = ficam;
    else delete s.porAndar;
    mexidos.push(s.id);
  }
  return mexidos;
}
