/**
 * GUARDA-CORPO NA LINHA DA PAREDE DA FACHADA (07/12/2026) — pedido: *"As varandas estão sendo geradas desalinhadas com a
 * face externa do prédio. Ela deve ter a mesma largura da parede que está inserida."*
 *
 * Medido no rascunho real: a fachada corre no eixo x = 25 com 200 mm; o guarda-corpo da varanda veio da camada
 * GUARDA_CORPO do DXF em x = 0 (o meio do desenho do gradil), e parou 75 mm antes da parede seguinte. Desenhado com os
 * 50 mm nominais, ficava fora das faces da fachada, e o ambiente da varanda fechava torto.
 *
 * A regra: um guarda-corpo reto que corre PARALELO a uma parede, perto da linha dela (até meia espessura + 15 cm) e com
 * uma ponta junto de uma ponta dela (até 20 cm, ao longo da linha), é a continuação dessa parede. Vai para o EIXO dela,
 * cada ponta presa na ponta de parede mais próxima dessa mesma linha (até 20 cm) e com a ESPESSURA dela — assim as
 * faces dele são as faces da fachada. Corrimão (escada) fica de fora. Usado na importação do DXF e no botão "Alinhar às
 * paredes". Puro: sem React.
 */
import type { BlueprintModel, Command, ObjectId, Point } from './blueprintKernel';

export type ParedeDaLinha = { a: Point; b: Point; thicknessMm: number };

/** Folga além da meia espessura para o guarda-corpo ainda ser "da linha" da parede. */
const FOLGA_LATERAL_MM = 150;
/** Até onde, ao longo da linha, uma ponta é presa na ponta da parede. */
const MAX_PONTA_MM = 200;
/** Paralelo: menos de 1° entre as direções. */
const SENO_PARALELO = Math.sin(Math.PI / 180);

const direcao = (a: Point, b: Point) => {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  return L === 0 ? null : { ux: (b.x - a.x) / L, uy: (b.y - a.y) / L };
};
/** Distância de `p` à RETA da parede. */
const lateral = (p: Point, w: ParedeDaLinha, u: { ux: number; uy: number }) => Math.abs((p.x - w.a.x) * u.uy - (p.y - w.a.y) * u.ux);
/** Posição de `p` ao longo da reta da parede, em mm a partir de `w.a`. */
const aoLongo = (p: Point, w: ParedeDaLinha, u: { ux: number; uy: number }) => (p.x - w.a.x) * u.ux + (p.y - w.a.y) * u.uy;

/**
 * Para onde vai o guarda-corpo de 2 pontos, ou `null` se não há parede da linha dele ou se já está no lugar (pontos e
 * espessura iguais). `espessuraAtual` é a do guarda-corpo (ausente = a nominal).
 */
export function alinharGuardaCorpoAParedes(
  pontos: readonly Point[],
  paredes: readonly ParedeDaLinha[],
  espessuraAtual?: number,
): { pontos: [Point, Point]; espessuraMm: number } | null {
  if (pontos.length !== 2) return null;
  const [p0, p1] = pontos;
  const ug = direcao(p0, p1);
  if (!ug) return null;

  let alvo: { w: ParedeDaLinha; u: { ux: number; uy: number }; dist: number } | null = null;
  for (const w of paredes) {
    const u = direcao(w.a, w.b);
    if (!u || Math.abs(ug.ux * u.uy - ug.uy * u.ux) > SENO_PARALELO) continue;
    const dist = Math.max(lateral(p0, w, u), lateral(p1, w, u));
    if (dist > w.thicknessMm / 2 + FOLGA_LATERAL_MM) continue;
    const encosta = [p0, p1].some((p) => [w.a, w.b].some((q) => Math.abs(aoLongo(p, w, u) - aoLongo(q, w, u)) <= MAX_PONTA_MM));
    if (!encosta) continue;
    if (!alvo || dist < alvo.dist || (dist === alvo.dist && w.thicknessMm > alvo.w.thicknessMm)) alvo = { w, u, dist };
  }
  if (!alvo) return null;
  const { w, u } = alvo;

  // As pontas de parede NESSA linha (o mesmo eixo), para prender cada ponta do guarda-corpo.
  const pontasDaLinha = paredes.flatMap((x) => {
    const ux = direcao(x.a, x.b);
    if (!ux || Math.abs(u.ux * ux.uy - u.uy * ux.ux) > SENO_PARALELO) return [];
    return lateral(x.a, w, u) < 1 && lateral(x.b, w, u) < 1 ? [aoLongo(x.a, w, u), aoLongo(x.b, w, u)] : [];
  });
  const naLinha = (t: number): Point => ({ x: Math.round(w.a.x + u.ux * t), y: Math.round(w.a.y + u.uy * t) });
  const prender = (p: Point): Point => {
    const t = aoLongo(p, w, u);
    const perto = pontasDaLinha.reduce<number | null>((melhor, s) => (Math.abs(s - t) <= MAX_PONTA_MM && (melhor === null || Math.abs(s - t) < Math.abs(melhor - t)) ? s : melhor), null);
    return naLinha(perto ?? t);
  };
  const novos: [Point, Point] = [prender(p0), prender(p1)];
  const espessuraMm = w.thicknessMm;
  const igual = novos.every((p, i) => p.x === pontos[i].x && p.y === pontos[i].y);
  if (igual && espessuraAtual === espessuraMm) return null;
  return { pontos: novos, espessuraMm };
}

/** O lote do botão "Alinhar às paredes": um `SetGuardaCorpoProps` por guarda-corpo do pavimento que muda. */
export function comandosDeAlinharGuardaCorpos(model: BlueprintModel, levelId: ObjectId): Command[] {
  const paredes = model.walls.filter((w) => w.levelId === levelId && !w.arco);
  return (model.guardaCorpos ?? []).flatMap((g): Command[] => {
    if (g.levelId !== levelId || g.tipo !== 'GUARDA_CORPO') return [];
    const r = alinharGuardaCorpoAParedes(g.pontos, paredes, g.espessuraMm);
    return r ? [{ type: 'SetGuardaCorpoProps', guardaCorpoId: g.id, pontos: r.pontos, espessuraMm: r.espessuraMm }] : [];
  });
}

/** O `AddGuardaCorpo` de um traço da camada GUARDA_CORPO do DXF: já na linha da parede do lote, se houver uma. */
export function comandoDoGuardaCorpoImportado(levelId: ObjectId, pontos: [Point, Point], paredes: readonly ParedeDaLinha[]): Command {
  const r = alinharGuardaCorpoAParedes(pontos, paredes);
  return {
    type: 'AddGuardaCorpo',
    levelId,
    tipo: 'GUARDA_CORPO',
    pontos: r ? r.pontos : pontos,
    ...(r ? { espessuraMm: r.espessuraMm } : {}),
  };
}

/**
 * O que o canvas DESENHA do guarda-corpo (print de 08/12/2026, depois de "Alinhar às paredes"). A ponta presa no T da
 * fachada fica no EIXO da parede que sai para dentro — é ali que o ambiente da varanda fecha —, e as faces do
 * guarda-corpo entravam meia espessura dela na alvenaria. Cada ponta onde chega uma parede ATRAVESSADA (não da mesma
 * linha) recua até a face dela; a parede que só continua a linha não recua. O modelo não muda.
 */
export function pontosDesenhadosDoGuardaCorpo(pontos: readonly Point[], paredes: readonly ParedeDaLinha[]): Point[] {
  const saida = pontos.map((p) => ({ x: p.x, y: p.y }));
  if (saida.length < 2) return saida;
  const recuar = (i: number, vizinho: number) => {
    const p = saida[i];
    const u = direcao(p, saida[vizinho]);
    if (!u) return;
    let recuo = 0;
    for (const w of paredes) {
      const naPonta = Math.hypot(w.a.x - p.x, w.a.y - p.y) < 1 || Math.hypot(w.b.x - p.x, w.b.y - p.y) < 1;
      const dw = direcao(w.a, w.b);
      if (!naPonta || !dw) continue;
      if (Math.abs(u.ux * dw.uy - u.uy * dw.ux) < SENO_PARALELO) continue; // mesma linha: continua, não atravessa
      recuo = Math.max(recuo, w.thicknessMm / 2);
    }
    if (recuo === 0) return;
    const L = Math.hypot(saida[vizinho].x - p.x, saida[vizinho].y - p.y);
    const r = Math.min(recuo, L / 2);
    saida[i] = { x: p.x + u.ux * r, y: p.y + u.uy * r };
  };
  recuar(0, 1);
  recuar(saida.length - 1, saida.length - 2);
  return saida;
}
