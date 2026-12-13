/**
 * O CONTORNO DA UNIDADE para o prédio exato no Espelho 3D (P3 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md,
 * 13/12/2026).
 *
 * Os cômodos da Planta saem do arranjo dos EIXOS das paredes (`Space`: "derivado do arranjo planar"): os de uma unidade
 * se encostam pelo eixo, sem fresta. A união deles é, então, só tirar os lados que dois cômodos têm em comum e emendar
 * o que sobra. O lado comprido de um cômodo pode encostar em dois do outro lado (o "T"): antes de tirar, cada lado é
 * partido nos vértices dos outros que caem sobre ele. Os pontos vão ao milímetro inteiro, para o arredondamento do
 * desenho não abrir fresta. Puro, sem o kernel.
 */

export interface Ponto {
  x: number;
  y: number;
}

const chave = (p: Ponto) => `${p.x},${p.y}`;

function areaAssinada(a: readonly Ponto[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    const q = a[(i + 1) % a.length];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

/** O anel ao milímetro, sem ponto repetido seguido. */
function aoMilimetro(anel: readonly Ponto[]): Ponto[] {
  const out: Ponto[] = [];
  for (const p of anel) {
    const q = { x: Math.round(p.x), y: Math.round(p.y) };
    const u = out[out.length - 1];
    if (!u || u.x !== q.x || u.y !== q.y) out.push(q);
  }
  while (out.length > 1 && out[0].x === out[out.length - 1].x && out[0].y === out[out.length - 1].y) out.pop();
  return out;
}

/** Tira os pontos no meio de um lado reto. */
function semColineares(anel: readonly Ponto[]): Ponto[] {
  let pts = [...anel];
  let mudou = true;
  while (mudou && pts.length > 3) {
    mudou = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length];
      const b = pts[i];
      const c = pts[(i + 1) % pts.length];
      if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) === 0) {
        pts.splice(i, 1);
        mudou = true;
        break;
      }
    }
  }
  return pts;
}

/**
 * Os contornos de FORA da união dos anéis, cada um no sentido anti-horário. Os furos (um pátio no meio) não voltam:
 * o prisma do Espelho é um anel só. Pedaços que não se tocam = um contorno cada.
 */
export function contornosDaUniao(aneis: readonly (readonly Ponto[])[]): Ponto[][] {
  const validos = aneis
    .map(aoMilimetro)
    .filter((a) => a.length >= 3 && areaAssinada(a) !== 0)
    .map((a) => (areaAssinada(a) > 0 ? a : [...a].reverse()));
  if (validos.length === 0) return [];

  const vertices = new Map<string, Ponto>();
  for (const a of validos) for (const p of a) vertices.set(chave(p), p);
  const todos = [...vertices.values()];

  // Cada lado partido nos vértices dos outros que caem sobre ele.
  const lados: [Ponto, Ponto][] = [];
  for (const a of validos) {
    for (let i = 0; i < a.length; i++) {
      const p = a[i];
      const q = a[(i + 1) % a.length];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const L2 = dx * dx + dy * dy;
      const meio = todos
        .map((v) => ({ v, t: ((v.x - p.x) * dx + (v.y - p.y) * dy) / L2 }))
        .filter(({ v, t }) => t > 0 && t < 1 && Math.abs((v.x - p.x) * dy - (v.y - p.y) * dx) / Math.sqrt(L2) <= 1)
        .sort((m, n) => m.t - n.t)
        .map(({ v }) => v);
      const seq = [p, ...meio, q];
      for (let k = 0; k + 1 < seq.length; k++) lados.push([seq[k], seq[k + 1]]);
    }
  }

  // O lado que dois cômodos têm em comum aparece uma vez em cada sentido: os dois saem.
  const contagem = new Map<string, number>();
  const nome = (a: Ponto, b: Ponto) => `${chave(a)}>${chave(b)}`;
  for (const [a, b] of lados) contagem.set(nome(a, b), (contagem.get(nome(a, b)) ?? 0) + 1);
  const restantes: [Ponto, Ponto][] = [];
  for (const [a, b] of lados) {
    const ida = nome(a, b);
    const volta = nome(b, a);
    if ((contagem.get(ida) ?? 0) > 0 && (contagem.get(volta) ?? 0) > 0) {
      contagem.set(ida, contagem.get(ida)! - 1);
      contagem.set(volta, contagem.get(volta)! - 1);
      continue;
    }
    if ((contagem.get(ida) ?? 0) > 0) {
      contagem.set(ida, contagem.get(ida)! - 1);
      restantes.push([a, b]);
    }
  }

  // Emendar: de cada ponta, o lado que sai dela.
  const saindo = new Map<string, [Ponto, Ponto][]>();
  for (const l of restantes) saindo.set(chave(l[0]), [...(saindo.get(chave(l[0])) ?? []), l]);
  const contornos: Ponto[][] = [];
  for (;;) {
    const inicio = [...saindo.values()].find((ls) => ls.length > 0)?.[0];
    if (!inicio) break;
    const anel: Ponto[] = [];
    let atual: [Ponto, Ponto] | undefined = inicio;
    let passos = 0;
    while (atual && passos++ <= restantes.length) {
      const lista: [Ponto, Ponto][] = saindo.get(chave(atual[0]))!;
      lista.splice(lista.indexOf(atual), 1);
      anel.push(atual[0]);
      if (chave(atual[1]) === chave(inicio[0])) break;
      atual = saindo.get(chave(atual[1]))?.[0];
    }
    const limpo = semColineares(anel);
    if (limpo.length >= 3 && areaAssinada(limpo) > 0) contornos.push(limpo);
  }
  return contornos;
}

/**
 * Pedaço da união abaixo disto (1 m²) não é parte visível da unidade no 3D do Espelho: shaft, nicho, duto. No Garden
 * (13/12/2026) eram cômodos de 0,19–0,29 m² da unidade sem lado comum com os outros — davam DOIS pedaços na união, e
 * a forma exata era descartada (o andar inteiro caía no simplificado).
 */
export const AREA_MINIMA_DO_PEDACO_MM2 = 1_000_000;

/**
 * O contorno ÚNICO da unidade para o prédio exato: a união dos cômodos, sem os pedaços soltos abaixo de
 * `AREA_MINIMA_DO_PEDACO_MM2`. `null` = não sobra pedaço, ou sobram dois ou mais de verdade (a unidade em duas partes
 * não tem um anel só — o andar cai no simplificado, com o aviso).
 */
export function contornoDaUnidade(aneis: readonly (readonly Ponto[])[]): Ponto[] | null {
  const pedacos = contornosDaUniao(aneis).filter((a) => areaAssinada(a) >= AREA_MINIMA_DO_PEDACO_MM2);
  return pedacos.length === 1 ? pedacos[0] : null;
}
