// utils/dxfParaKernel.ts
//
// Do DXF para paredes do kernel — a escala e o pareamento.
//
// ─── NADA AQUI É NOVO, E ISSO É DE PROPÓSITO ─────────────────────────────────
//
// O pareamento de faces, a junção de colineares e a mitragem de cantos já
// existem em `blueprintVetor.ts`, escritos para o Digitalizador (PDF vetorial) e
// afinados contra prancha real. Um DXF é a mesma pergunta com outra entrada:
// "estes traços descrevem que paredes?". Escrever um segundo pareador daria
// dois comportamentos para o mesmo conceito, e o segundo seria o pior.
//
// O que este módulo acrescenta é o que o DXF tem de diferente: a ESCALA.

import { lerDxf, type ArcoDxf, type SegmentoDxf } from './dxfLeitor';
import {
  juntarColineares,
  mitrarCantos,
  parearFaces,
  type ParedeGerada,
} from './blueprintVetor';
import { emendarColineares, type AberturaLida } from './emendaDeParedes';
import { encostarNasFaces } from './ifcEncostarParedes';
import { esquadrejarParedes } from './blueprintEsquadrejar';
import { DEFAULT_TOLERANCE_MM, type ModeloDeCorrer } from './blueprintKernel';
import { camposDoModeloDeCorrer, ladoQueCabeDaFolha } from './blueprintFolhas';

/** Espessura plausível de parede, em milímetros. Fora disto não é parede. */
export const ESPESSURA_MIN_MM = 50;
export const ESPESSURA_MAX_MM = 500;

/** As unidades que aparecem em projeto, em milímetros por unidade do arquivo. */
export const UNIDADES: { rotulo: string; mmPorUnidade: number }[] = [
  { rotulo: 'milímetro', mmPorUnidade: 1 },
  { rotulo: 'centímetro', mmPorUnidade: 10 },
  { rotulo: 'metro', mmPorUnidade: 1000 },
  { rotulo: 'polegada', mmPorUnidade: 25.4 },
];

export interface EscalaSugerida {
  mmPorUnidade: number;
  rotulo: string;
  /** Quantos pares de face caíram na faixa de espessura de parede. */
  paredesPlausiveis: number;
  /** A espessura mediana que essa escala produz, em mm. */
  espessuraMedianaMm: number | null;
}

/**
 * Faces a partir dos segmentos de uma camada. Retas paralelas a menos de 1 mm
 * REAL contam como a mesma — a faixa depende da unidade do arquivo (ver
 * `juntarColineares`).
 */
function facesDe(segmentos: readonly SegmentoDxf[], mmPorUnidade: number) {
  return juntarColineares(
    segmentos.map((s) => ({ a: s.a, b: s.b, larguraPt: 0 })),
    0.5,
    1 / mmPorUnidade,
  );
}

/**
 * Qual unidade o arquivo usa, MEDIDA em vez de acreditada.
 *
 * ─── POR QUE NÃO SE LÊ O `$INSUNITS` ────────────────────────────────────────
 *
 * ⚠️ Ele MENTE. Medido em 07/09/2026 no projeto arquitetônico real da empresa
 * (8,3 MB, aprovado na prefeitura): o arquivo declara `$INSUNITS = 4`, que é
 * MILÍMETRO, e está em METRO — a extensão do desenho é 134 × 78 unidades, e as
 * espessuras pareadas caem em 0,1 · 0,2 · 0,3 · 0,4. Acreditar no campo daria
 * uma casa de 13 centímetros, com a forma perfeita.
 *
 * ─── O QUE SE MEDE NO LUGAR ─────────────────────────────────────────────────
 *
 * A ESPESSURA DAS PAREDES. Ela é a única medida de um projeto de arquitetura
 * que se conhece de antemão: fica entre 5 e 50 cm, sempre, em qualquer projeto
 * de qualquer época. Então testa-se cada unidade candidata e vence a que põe
 * mais pares dentro dessa faixa.
 *
 * No arquivo real isso dá metro (183 + 135 + 74 pares em 10, 20 e 30 cm); no
 * nosso próprio export, milímetro. Sem heurística sobre nome de camada, sem
 * confiar em campo de cabeçalho — e a tela ainda mostra o resultado para quem
 * sabe confirmar.
 */
export function sugerirEscala(segmentos: SegmentoDxf[]): EscalaSugerida[] {
  return UNIDADES.map(({ rotulo, mmPorUnidade }) => {
    const eixos = parearFaces(facesDe(segmentos, mmPorUnidade), {
      mmPorPt: mmPorUnidade,
      espessuraMinMm: ESPESSURA_MIN_MM,
      espessuraMaxMm: ESPESSURA_MAX_MM,
    });
    const espessuras = eixos.map((e) => e.espessuraPt * mmPorUnidade).sort((a, b) => a - b);
    return {
      mmPorUnidade,
      rotulo,
      paredesPlausiveis: eixos.length,
      espessuraMedianaMm: espessuras.length
        ? Math.round(espessuras[espessuras.length >> 1])
        : null,
    };
  }).sort((a, b) => b.paredesPlausiveis - a.paredesPlausiveis);
}

export interface ParedeDoDxf extends ParedeGerada {
  camada: string;
}

/**
 * As paredes de uma camada, já em milímetro do kernel e com os cantos mitrados.
 *
 * ⚠️ A MITRAGEM NÃO É COSMÉTICA. O eixo derivado abrange só a sobreposição do
 * par de faces, e num canto as faces de uma parede são interrompidas pela
 * outra — então o eixo para antes do encontro e NENHUM ambiente fecha. É o
 * mesmo problema que a importação de IFC teve por outro motivo, e a mesma
 * solução já medida contra prancha real (`mitrarCantos`, teto de 300 mm: pega o
 * canto e não alcança vão de porta).
 */
export function paredesDoDxf(
  segmentos: SegmentoDxf[],
  mmPorUnidade: number,
): ParedeDoDxf[] {
  return mitrarMantendoACamada(eixosPareados(segmentos, mmPorUnidade));
}

/**
 * As paredes de VÁRIAS camadas, numa importação só.
 *
 * ─── POR QUE ISTO EXISTE ────────────────────────────────────────────────────
 *
 * Projeto real separa a parede por espessura em camadas (`Parede 15cm`,
 * `Parede 20cm`). Com uma camada por importação, a pessoa importava uma, achava
 * que tinha acabado, e as outras ficavam de fora sem aviso — medido em
 * 30/11/2026: 412 m de parede de 15 cm faltando numa prancha. Ninguém tem como
 * saber quantas camadas o arquivo tem nem quantas vezes repetir.
 *
 * ⚠️ PRIMEIRO O PAR NA MESMA CAMADA; DEPOIS, ENTRE CAMADAS, SÓ O QUE SOBROU.
 * Parear tudo em pé de igualdade inventaria uma "parede" entre a de 15 cm e a
 * de 20 cm encostadas. Mas o desenhista também põe as duas faces da mesma
 * parede em camadas diferentes (medido: ≈16 m entre `Parede 15cm` e
 * `Parede 20cm` numa prancha) — e a face que ficou sem par na própria camada
 * acha o dela na outra. Só entre as camadas MARCADAS: a camada `0` tem de tudo
 * (mobília, cota), e parear com ela inventaria parede. A mitragem é no
 * conjunto, para o canto entre camadas fechar.
 */
export function paredesDasCamadas(
  segmentos: readonly SegmentoDxf[],
  camadas: readonly string[],
  mmPorUnidade: number,
): ParedeDoDxf[] {
  const marcadas = new Set(camadas);
  return mitrarMantendoACamada(eixosPareados(segmentos.filter((s) => marcadas.has(s.camada)), mmPorUnidade));
}

/**
 * O par de faces vira eixo, em milímetro do kernel — sem mitrar. As faces levam
 * a camada como grupo: `parearFaces` esgota os pares dentro de cada camada antes
 * de tentar entre camadas.
 */
function eixosPareados(segmentos: readonly SegmentoDxf[], mmPorUnidade: number, espessuraMinMm = ESPESSURA_MIN_MM, espessuraMaxMm = ESPESSURA_MAX_MM): ParedeDoDxf[] {
  if (segmentos.length === 0) return [];
  const camadas = [...new Set(segmentos.map((s) => s.camada))];
  const faces = camadas.flatMap((camada) =>
    facesDe(segmentos.filter((s) => s.camada === camada), mmPorUnidade).map((f) => ({ ...f, grupo: camada })),
  );
  const eixos = parearFaces(faces, {
    mmPorPt: mmPorUnidade,
    espessuraMinMm,
    espessuraMaxMm,
  });
  return eixos.map((e) => ({
    a: { x: Math.round(e.a.x * mmPorUnidade), y: Math.round(e.a.y * mmPorUnidade) },
    b: { x: Math.round(e.b.x * mmPorUnidade), y: Math.round(e.b.y * mmPorUnidade) },
    espessuraMm: Math.round(e.espessuraPt * mmPorUnidade),
    comprimentoMm: Math.round(e.comprimentoPt * mmPorUnidade),
    camada: e.grupo ?? camadas[0],
  }));
}

/** Um trecho reto lido de uma camada que não é de parede: eixo em mm do kernel; espessura só quando veio de um par de faces. */
export interface TrechoDaCamada {
  a: Ponto;
  b: Ponto;
  espessuraMm: number | null;
  camada: string;
}

/** Abaixo disto, traço solto não é guarda-corpo nem muro: é tampa, batente, risco. */
const TRECHO_MIN_MM = 300;

/**
 * GUARDA-CORPO E MURO PELA CAMADA (02/12/2026).
 *
 * Mesma leitura das paredes, com a faixa de espessura do elemento: o par de faces vira o EIXO, com a
 * espessura medida; o traço que ficou sem par vira o eixo pela PRÓPRIA linha (o muro do contorno do
 * lote é desenhado assim — 72 de 79 traços de `TOP - MURO` na prancha da prefeitura). Medido lá: o
 * guarda-corpo vem todo em par, de 30 a 90 mm entre as linhas.
 */
export function trechosDasCamadas(
  segmentos: readonly SegmentoDxf[],
  camadas: readonly string[],
  mmPorUnidade: number,
  faixa: { espessuraMinMm: number; espessuraMaxMm: number },
): TrechoDaCamada[] {
  const saida: TrechoDaCamada[] = [];
  for (const camada of camadas) {
    const daCamada = segmentos.filter((s) => s.camada === camada);
    if (daCamada.length === 0) continue;
    const pares = eixosPareados(daCamada, mmPorUnidade, faixa.espessuraMinMm, faixa.espessuraMaxMm);
    for (const e of pares) saida.push({ a: e.a, b: e.b, espessuraMm: e.espessuraMm, camada });
    // A face que nenhum par cobre (na maior parte do comprimento) vira trecho pela própria linha.
    for (const f of facesDe(daCamada, mmPorUnidade)) {
      const a = { x: Math.round((f.u0 * f.ux - f.off * f.uy) * mmPorUnidade), y: Math.round((f.u0 * f.uy + f.off * f.ux) * mmPorUnidade) };
      const b = { x: Math.round((f.u1 * f.ux - f.off * f.uy) * mmPorUnidade), y: Math.round((f.u1 * f.uy + f.off * f.ux) * mmPorUnidade) };
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < TRECHO_MIN_MM) continue;
      const coberta = pares.some((e) => {
        const Le = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) || 1;
        const ux = (e.b.x - e.a.x) / Le;
        const uy = (e.b.y - e.a.y) / Le;
        if (Math.abs(ux * f.ux + uy * f.uy) < 0.999) return false;
        const n = (q: Ponto) => Math.abs((q.x - e.a.x) * -uy + (q.y - e.a.y) * ux);
        if (Math.max(n(a), n(b)) > e.espessuraMm / 2 + 5) return false;
        const t = (q: Ponto) => (q.x - e.a.x) * ux + (q.y - e.a.y) * uy;
        const t0 = Math.min(t(a), t(b));
        const t1 = Math.max(t(a), t(b));
        return Math.min(t1, Le) - Math.max(t0, 0) > 0.5 * L;
      });
      if (!coberta) saida.push({ a, b, espessuraMm: null, camada });
    }
  }
  return saida;
}

/**
 * MURO ENCOSTADO NA DIVISA (14/12/2026, print do usuário: vão entre a divisa do lote e a face do muro). Na planta da
 * prefeitura o muro do lote é UMA linha a 150 mm da linha da divisa (48 de 48 traços de `TOP - MURO` que acompanham
 * `TOP - DIVISA`): a divisa é a face de fora e a linha, a de dentro. Tomada como EIXO (`trechosDasCamadas`), a linha
 * fazia o muro escorregar meia espessura — 75 mm de vão até a divisa.
 *
 * A linha SEM PAR (`espessuraMm` nula) paralela a uma divisa, sobreposta a ela em ao menos metade do comprimento e a
 * uma distância dentro da faixa de espessura do muro, vira a FAIXA entre as duas: eixo no meio, a distância como
 * espessura. Com mais de uma, a mais próxima. Linha em cima da divisa (abaixo da espessura mínima) fica como está.
 * `divisas` no mesmo quadro e unidade dos trechos (mm do arquivo, antes do deslocamento).
 *
 * CANTO: o muro é desenhado como faixa de ponta reta, sem emenda. Duas linhas que se encontravam numa ponta, deslocadas
 * cada uma para a sua divisa, se separariam; a ponta deslocada vai então ao CRUZAMENTO dos novos eixos e avança
 * `meia espessura × tan(giro/2)` (a meia-esquadria): no canto reto, meia espessura, e a quina de fora fecha; na emenda
 * quase reta, nada.
 */
export function encostarMuroNaDivisa(
  trechos: readonly TrechoDaCamada[],
  divisas: readonly { a: Ponto; b: Ponto }[],
  faixa: { espessuraMinMm: number; espessuraMaxMm: number },
): TrechoDaCamada[] {
  const deslocados = trechos.map((t) => {
    if (t.espessuraMm !== null) return t;
    const L = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y);
    if (L <= 0) return t;
    let melhor: { distancia: number; nx: number; ny: number } | null = null;
    for (const v of divisas) {
      const Lv = Math.hypot(v.b.x - v.a.x, v.b.y - v.a.y);
      if (Lv <= 0) continue;
      const ux = (v.b.x - v.a.x) / Lv;
      const uy = (v.b.y - v.a.y) / Lv;
      if (Math.abs((ux * (t.b.x - t.a.x) + uy * (t.b.y - t.a.y)) / L) < 0.999) continue;
      // Distância com sinal à linha da divisa (normal à esquerda dela), nas duas pontas do traço.
      const lado = (q: Ponto) => (q.x - v.a.x) * -uy + (q.y - v.a.y) * ux;
      const da = lado(t.a);
      const db = lado(t.b);
      if (Math.sign(da) !== Math.sign(db)) continue;
      const distancia = (Math.abs(da) + Math.abs(db)) / 2;
      if (distancia < faixa.espessuraMinMm || distancia > faixa.espessuraMaxMm) continue;
      const ao = (q: Ponto) => (q.x - v.a.x) * ux + (q.y - v.a.y) * uy;
      const sobreposicao = Math.min(Math.max(ao(t.a), ao(t.b)), Lv) - Math.max(Math.min(ao(t.a), ao(t.b)), 0);
      if (sobreposicao < 0.5 * L) continue;
      if (melhor && melhor.distancia <= distancia) continue;
      // Rumo à divisa: contra o lado em que o traço está.
      const s = da > 0 ? -1 : 1;
      melhor = { distancia, nx: -uy * s, ny: ux * s };
    }
    if (!melhor) return t;
    const meio = melhor.distancia / 2;
    const mover = (q: Ponto): Ponto => ({ x: q.x + melhor!.nx * meio, y: q.y + melhor!.ny * meio });
    return { ...t, a: mover(t.a), b: mover(t.b), espessuraMm: Math.round(melhor.distancia) };
  });
  const inteiro = (q: Ponto): Ponto => ({ x: Math.round(q.x) + 0, y: Math.round(q.y) + 0 });
  return deslocados.map((n, i) => {
    if (n === trechos[i]) return n;
    const pontas = { a: n.a, b: n.b };
    for (const ponta of ['a', 'b'] as const) {
      const outra = ponta === 'a' ? 'b' : 'a';
      const original = trechos[i][ponta];
      // O vizinho: outro traço com uma ponta ORIGINAL no mesmo lugar (até 1 mm).
      const j = trechos.findIndex((o, k) => k !== i && (Math.hypot(o.a.x - original.x, o.a.y - original.y) <= 1 || Math.hypot(o.b.x - original.x, o.b.y - original.y) <= 1));
      if (j < 0) continue;
      const v = deslocados[j];
      const vizinhoNaPontaA = Math.hypot(trechos[j].a.x - original.x, trechos[j].a.y - original.y) <= 1;
      // `di`: o rumo deste traço CHEGANDO à ponta; `ej`: o do vizinho SAINDO dela.
      const Li = Math.hypot(n[ponta].x - n[outra].x, n[ponta].y - n[outra].y) || 1;
      const di = { x: (n[ponta].x - n[outra].x) / Li, y: (n[ponta].y - n[outra].y) / Li };
      const [p0, p1] = vizinhoNaPontaA ? [v.a, v.b] : [v.b, v.a];
      const Lj = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
      const ej = { x: (p1.x - p0.x) / Lj, y: (p1.y - p0.y) / Lj };
      const cruz = di.x * ej.y - di.y * ej.x;
      if (Math.abs(cruz) < 1e-9) continue; // em linha: as duas pontas já andaram juntas
      // Cruzamento dos eixos novos: n[ponta] + s·di = p0 + r·ej.
      const s = ((p0.x - n[ponta].x) * ej.y - (p0.y - n[ponta].y) * ej.x) / cruz;
      const X = { x: n[ponta].x + di.x * s, y: n[ponta].y + di.y * s };
      const giro = Math.acos(Math.max(-1, Math.min(1, di.x * ej.x + di.y * ej.y)));
      const e = Math.max(n.espessuraMm ?? 0, v.espessuraMm ?? 0);
      const avanco = Math.min(2 * e, (e / 2) * Math.tan(giro / 2));
      pontas[ponta] = { x: X.x + di.x * avanco, y: X.y + di.y * avanco };
    }
    return { ...n, a: inteiro(pontas.a), b: inteiro(pontas.b) };
  });
}

/**
 * O MESMO GUARDA-CORPO EM VÁRIAS LINHAS (05/12/2026). Nas plantas reais o guarda-corpo vem com 3–4 linhas: o
 * corrimão de 30 mm dentro de uma faixa de 150–200 mm, ou dois perfis de 50 mm a 100 mm um do outro. A leitura
 * por par (`trechosDasCamadas`) faz um trecho de cada par e de cada linha solta — o tipo-limpa v3 dava 27
 * trechos para 12 guarda-corpos, o quantitativo comprava os metros 2–3 vezes e, fechando ambiente (kernel
 * 0.111.0), cada par de linhas viraria uma faixa de "ambiente" de 10 cm.
 *
 * Junta os trechos PARALELOS cujos eixos distam até `larguraMaxMm` e que se sobrepõem em ao menos metade do
 * menor: sai um trecho no MEIO da faixa ocupada (as linhas e as espessuras dos pares), com a largura dela, do
 * início ao fim do grupo. Paralelos em sequência, que só se tocam no canto, não juntam.
 */
export function juntarTrechosParalelos(trechos: readonly TrechoDaCamada[], larguraMaxMm: number): TrechoDaCamada[] {
  const n = trechos.length;
  const pai = trechos.map((_, i) => i);
  const raiz = (i: number): number => (pai[i] === i ? i : (pai[i] = raiz(pai[i])));
  const geo = trechos.map((t) => {
    const L = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) || 1;
    return { L, ux: (t.b.x - t.a.x) / L, uy: (t.b.y - t.a.y) / L };
  });
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const gi = geo[i];
      const tj = trechos[j];
      if (Math.abs(gi.ux * geo[j].ux + gi.uy * geo[j].uy) < 0.999) continue;
      const ti = trechos[i];
      const lado = (q: Ponto) => (q.x - ti.a.x) * -gi.uy + (q.y - ti.a.y) * gi.ux;
      if (Math.abs((lado(tj.a) + lado(tj.b)) / 2) > larguraMaxMm) continue;
      const ao = (q: Ponto) => (q.x - ti.a.x) * gi.ux + (q.y - ti.a.y) * gi.uy;
      const sobrepoe = Math.min(Math.max(ao(tj.a), ao(tj.b)), gi.L) - Math.max(Math.min(ao(tj.a), ao(tj.b)), 0);
      if (sobrepoe < 0.5 * Math.min(gi.L, geo[j].L)) continue;
      pai[raiz(j)] = raiz(i);
    }
  }
  const grupos = new Map<number, number[]>();
  for (let i = 0; i < n; i++) grupos.set(raiz(i), [...(grupos.get(raiz(i)) ?? []), i]);
  const saida: TrechoDaCamada[] = [];
  for (const membros of grupos.values()) {
    if (membros.length === 1) {
      saida.push(trechos[membros[0]]);
      continue;
    }
    // Referência: o mais longo (o primeiro, no empate).
    const r = membros.reduce((m, i) => (geo[i].L > geo[m].L ? i : m), membros[0]);
    const { ux, uy } = geo[r];
    const o = trechos[r].a;
    let lado0 = Infinity, lado1 = -Infinity, ao0 = Infinity, ao1 = -Infinity;
    for (const i of membros) {
      const t = trechos[i];
      const meia = (t.espessuraMm ?? 0) / 2;
      for (const q of [t.a, t.b]) {
        const lado = (q.x - o.x) * -uy + (q.y - o.y) * ux;
        const ao = (q.x - o.x) * ux + (q.y - o.y) * uy;
        lado0 = Math.min(lado0, lado - meia);
        lado1 = Math.max(lado1, lado + meia);
        ao0 = Math.min(ao0, ao);
        ao1 = Math.max(ao1, ao);
      }
    }
    const c = (lado0 + lado1) / 2;
    // `+ 0` tira o -0 do arredondamento.
    const P = (ao: number) => ({ x: Math.round(o.x + ux * ao - uy * c) + 0, y: Math.round(o.y + uy * ao + ux * c) + 0 });
    const largura = Math.round(lado1 - lado0);
    saida.push({ a: P(ao0), b: P(ao1), espessuraMm: largura > 0 ? largura : null, camada: trechos[r].camada });
  }
  return saida;
}

/** `mitrarCantos` devolve na mesma ordem: a camada volta pelo índice. */
function mitrarMantendoACamada(paredes: ParedeDoDxf[]): ParedeDoDxf[] {
  return mitrarCantos(paredes)
    .map((p, i) => ({ ...p, camada: paredes[i].camada }))
    // Depois de mitrar, um eixo pode ter virado degenerado. O kernel recusaria
    // com `DEGENERATE_WALL` e derrubaria a importação inteira — "ou tudo, ou
    // nada" viraria "nada" por causa de um traço.
    .filter((p) => p.a.x !== p.b.x || p.a.y !== p.b.y);
}

/**
 * As camadas que o NOME diz serem de parede — o palpite inicial da tela.
 *
 * Só palpite: o projeto real também tem parede em `ARQ-LAYOUT`, e quem confirma
 * é a pessoa, na lista de marcar. Mas sem ele o palpite era "a camada mais
 * longa", e a segunda camada de parede ficava desmarcada e esquecida.
 */
export const NOME_DE_CAMADA_DE_PAREDE = /parede|alvenaria|wall/i;

export function camadasDeParedePeloNome(porCamada: readonly { camada: string }[]): string[] {
  return porCamada.map((c) => c.camada).filter((c) => NOME_DE_CAMADA_DE_PAREDE.test(c));
}

/** A leitura inteira de um arquivo, pronta para a tela. */
export function prepararDxf(texto: string) {
  const leitura = lerDxf(texto);
  return {
    ...leitura,
    /** A escala medida por camada é ruidosa; mede-se no desenho inteiro. */
    escalas: sugerirEscala(leitura.segmentos),
  };
}

/**
 * As paredes de uma camada de EIXO — um segmento, uma parede.
 *
 * ─── QUANDO ESTE CAMINHO EXISTE ─────────────────────────────────────────────
 *
 * Um DXF de terceiro desenha parede como duas faces paralelas, e daí vem o
 * pareamento. Mas o NOSSO próprio export escreve uma camada `PLANTA-EIXOS` com
 * o eixo de cada parede — e quem desenha em CAD com disciplina costuma ter uma
 * equivalente. Onde ela existe não há o que derivar: o traço JÁ é o eixo, e
 * pareá-lo seria trocar um dado exato por uma estimativa.
 *
 * A espessura, essa não está no traço: quem escolhe a camada informa. É a mesma
 * disciplina do casamento de pavimentos do IFC — perguntar o que não dá para
 * medir, em vez de arbitrar.
 */
export function paredesDeEixos(
  segmentos: SegmentoDxf[],
  mmPorUnidade: number,
  espessuraMm: number,
): ParedeDoDxf[] {
  return segmentos
    .map((s) => {
      const a = { x: Math.round(s.a.x * mmPorUnidade), y: Math.round(s.a.y * mmPorUnidade) };
      const b = { x: Math.round(s.b.x * mmPorUnidade), y: Math.round(s.b.y * mmPorUnidade) };
      return {
        a,
        b,
        espessuraMm,
        comprimentoMm: Math.round(Math.hypot(b.x - a.x, b.y - a.y)),
        camada: s.camada,
      };
    })
    .filter((p) => p.comprimentoMm > 0);
}

/**
 * Tira o eixo que descreve a MESMA parede que outro.
 *
 * ─── POR QUE ISTO EXISTE ────────────────────────────────────────────────────
 *
 * O pareamento consome face por TRECHO, e uma mesma face pode encontrar mais de
 * uma contraparte — a face externa de uma parede rebocada encontra a interna e
 * também a linha do reboco. O resultado é o mesmo pedaço de parede saindo duas
 * vezes, sobreposto. Medido no projeto real da empresa: **108 das 572** paredes
 * (19%) tinham uma quase-cópia.
 *
 * ─── O CRITÉRIO É ESTREITO DE PROPÓSITO ─────────────────────────────────────
 *
 * ⚠️ Duas paredes paralelas e próximas EXISTEM de verdade: um duto de shaft tem
 * duas, a 20 cm uma da outra. Fundir por proximidade apagaria o shaft e o
 * ambiente entre elas — um cômodo a menos, sem aviso.
 *
 * Por isso a condição não é "estão perto": é **os corpos se sobrepõem** — a
 * distância entre os eixos é menor que metade da espessura menor. Duas paredes
 * de 15 cm a 20 cm de distância não se tocam e sobrevivem às duas; o mesmo
 * trecho pareado duas vezes, com 3 cm entre os eixos, não.
 *
 * Fica a MAIS LONGA, porque o par que cobre mais face é o que descreve mais
 * parede real.
 */
export function tirarDuplicadas<T extends ParedeDoDxf>(paredes: T[]): {
  paredes: T[];
  removidas: number;
} {
  const dir = (p: T) => {
    const dx = p.b.x - p.a.x;
    const dy = p.b.y - p.a.y;
    const L = Math.hypot(dx, dy);
    return { ux: dx / L, uy: dy / L, L };
  };
  // Da mais longa para a mais curta: a que fica é sempre a que descreve mais.
  const ordenadas = [...paredes].sort((a, b) => b.comprimentoMm - a.comprimentoMm);
  const fora = new Set<number>();

  for (let i = 0; i < ordenadas.length; i++) {
    if (fora.has(i)) continue;
    const a = ordenadas[i];
    const da = dir(a);
    if (!(da.L > 0)) continue;
    for (let j = i + 1; j < ordenadas.length; j++) {
      if (fora.has(j)) continue;
      const b = ordenadas[j];
      const db = dir(b);
      if (!(db.L > 0)) continue;

      // Paralelas, sem se importar com o sentido do traço.
      if (Math.abs(da.ux * db.ux + da.uy * db.uy) < 0.999) continue;

      // Os CORPOS se sobrepõem — e não só "estão perto".
      const perp = Math.abs((b.a.x - a.a.x) * -da.uy + (b.a.y - a.a.y) * da.ux);
      if (perp >= Math.min(a.espessuraMm, b.espessuraMm) / 2) continue;

      // E cobrem o mesmo trecho: um encosto de topo não é duplicata.
      const s0 = (b.a.x - a.a.x) * da.ux + (b.a.y - a.a.y) * da.uy;
      const s1 = (b.b.x - a.a.x) * da.ux + (b.b.y - a.a.y) * da.uy;
      const sobreposto =
        Math.min(Math.max(s0, s1), da.L) - Math.max(Math.min(s0, s1), 0);
      if (sobreposto > 0.6 * Math.min(da.L, db.L)) fora.add(j);
    }
  }

  return {
    paredes: ordenadas.filter((_, i) => !fora.has(i)),
    removidas: fora.size,
  };
}

// ─── ESQUADRIAS (P2.33): porta pelo arco, janela pelo símbolo, vão pelo buraco ──
//
// Uma parede com porta volta do pareamento como DOIS trechos colineares com um
// buraco: as faces param no batente, e `juntarColineares` não cruza o vão de
// propósito. O buraco é a abertura; o que está desenhado EM CIMA dele diz qual:
//
//  - **Porta**: o arco do giro da folha. Centro na dobradiça (numa ponta do
//    buraco), raio = largura da folha = largura do buraco, varredura de ~90°.
//    O lado em que o arco está diz para onde a porta abre; a ponta em que o
//    centro está diz de onde sai a dobradiça. Medido no projeto real da
//    empresa: 38 arcos na camada PORTAS, um por porta.
//  - **Janela**: traços PARALELOS à parede dentro do buraco (o símbolo de
//    vidro/peitoril: 2 a 4 linhas). No projeto real: 402 LINE na camada JANELAS.
//  - **Vão livre**: buraco sem símbolo nenhum, até `vaoLivreMaxMm` (padrão 3 m —
//    decisão de 21/09/2026). Acima disso ficam duas paredes: é recuo, não vão.
//
// O símbolo mora em OUTRA camada que a da parede (PORTAS, JANELAS), então a
// busca é em todas as camadas — menos a de parede, cujos traços são face e não
// vidro. Nome de bloco ("PORTA-80", "JAN-120") vale como pista quando o
// desenho veio em bloco.
//
// As ALTURAS não estão no DXF (é planta): vêm das hipóteses editáveis do painel.

export interface HipotesesDeEsquadrias {
  /** Reconhecer porta (arco) e janela (símbolo) em todas as camadas. Desligado: só o vão livre pelo buraco. */
  reconhecerSimbolos: boolean;
  portaAlturaMm: number;
  janelaPeitorilMm: number;
  janelaAlturaMm: number;
  /** Buraco sem símbolo até isto vira vão livre; `0` = não emendar. */
  vaoLivreMaxMm: number;
  /** Buraco menor que isto é fresta de desenho, não vão. */
  vaoMinMm: number;
  /** FRESTA (P2.34): buraco menor que o vão mínimo e até isto emenda sem abertura (o cruzamento em T). */
  frestaMaxMm: number;
}

export const HIPOTESES_ESQUADRIAS_PADRAO: HipotesesDeEsquadrias = {
  reconhecerSimbolos: true,
  portaAlturaMm: 2100,
  janelaPeitorilMm: 1000,
  janelaAlturaMm: 1200,
  vaoLivreMaxMm: 3000,
  vaoMinMm: 300,
  frestaMaxMm: 299,
};

/** Porta e janela cabem num buraco até isto, mesmo com o vão livre desligado. */
const BURACO_MAX_MM = 6000;
/** Raio plausível do arco de uma folha de porta (mm). */
const RAIO_PORTA_MIN_MM = 500;
const RAIO_PORTA_MAX_MM = 1600;
/**
 * Folga entre o centro do arco e a ponta do buraco, além de meia espessura: o
 * CAD põe a dobradiça na face, no eixo ou no batente — medido no projeto real,
 * 175 mm do eixo numa parede de 150 (100 mm além da face) é comum.
 */
const FOLGA_DOBRADICA_MM = 150;
const BLOCO_DE_PORTA = /porta|door/i;
const BLOCO_DE_JANELA = /janela|window|\bjan\b/i;
/** Camada (ou bloco) cujo nome declara esquadria: a evidência que permite abrir janela em parede contínua (P2.41). */
const NOME_DE_JANELA = /janela|window|esquadr|\bjan\b/i;
/** Camada (ou bloco) que declara porta: a evidência para ler a folha rente à parede como de CORRER (P2.42). */
const NOME_DE_PORTA = /porta|door|correr|sliding/i;
/** O nome (bloco ou camada) que declara porta DE CORRER — o desenhista escreve e o motor obedece (02/12/2026). */
const NOME_DE_CORRER = /correr|sliding|desliz/i;

/**
 * O MODELO DA PORTA DE CORRER pelo nome (03/12/2026, kernel 0.110.0). Em cada nome: bolso → embutida;
 * deslizar/aparente/celeiro → deslizar; duas folhas → de correr. ⚠️ "interna" sozinho NÃO é bolso: em
 * CAD, "portas internas" é só porta de dentro de casa — vale "correr interna".
 */
const NOME_DE_EMBUTIDA = /embut|bolso|pocket|correr interna/i;
const NOME_DE_DESLIZAR = /desliz|aparente|celeiro|barn/i;
/** "2 folhas", "três folhas", "PC-4FOLHAS" (3 e 4 desde 05/12/2026): o número não pode vir colado a outro dígito ("14 folhas"). */
const NOME_DE_FOLHAS = /(?:^|\D)([234])\s*folhas|\b(duas|tr[eê]s|quatro)\s*folhas/i;
const NOME_DE_DUAS_FOLHAS = new RegExp(`${NOME_DE_FOLHAS.source}|dupla`, 'i');
const FOLHAS_POR_EXTENSO: Record<string, number> = { duas: 2, tres: 3, três: 3, quatro: 4 };
/**
 * O nome declara porta DE CORRER: "correr/deslizar" escrito, ou o nome de bolso (embutida/pocket) JUNTO com
 * porta — o bloco "PORTA EMBUTIDA" na camada PORTAS virava porta de abrir (03/12/2026). ⚠️ Bolso sozinho não
 * basta: "LUMINÁRIA EMBUTIDA", "ARMÁRIO EMBUTIDO" não são porta.
 */
const nomeDeCorrer = (nome: string) => NOME_DE_CORRER.test(nome) || (BLOCO_DE_PORTA.test(nome) && NOME_DE_EMBUTIDA.test(nome));

// ── LARGURA PELO NOME (04/12/2026) ──────────────────────────────────────────
//
// Pedido do usuário: "Primeiro o app verifica a dimensão da aberta e confere com a camada. Vou nomear as
// camadas da seguinte forma. Porta de abrir 90 cm, Porta de abrir 80cm. Ao importar fazer o pareamento. Se
// não houver camada nomeada. Seguir a dimensão do vão." Decisão: até `LARGURA_DO_NOME_FOLGA_MM` de diferença
// vale o NOME (a medida exata do tipo); acima vale o VÃO — uma porta de 70 posta na camada de 90 abriria um
// buraco de 90 onde cabem 70 — e a porta vai para o resumo (`larguraDivergente`).
export const LARGURA_DO_NOME_FOLGA_MM = 50;
const LARGURA_ESCRITA_MIN_MM = 300;
const LARGURA_ESCRITA_MAX_MM = 6000;

/**
 * A largura escrita num nome, em mm: número COM unidade ("90 cm", "90cm", "900 mm", "0,90 m") ou a forma
 * largura × altura ("90x210" em cm, "900x2100" em mm). ⚠️ Número solto é CÓDIGO, não medida: "PORTA - P1",
 * "P90", "P12 - Porta" não têm largura.
 */
export function larguraDoNome(nome: string): number | null {
  const num = (t: string) => Number(t.replace(',', '.'));
  const plausivel = (mm: number) => (mm >= LARGURA_ESCRITA_MIN_MM && mm <= LARGURA_ESCRITA_MAX_MM ? Math.round(mm) : null);
  const lxa = /(\d+(?:[.,]\d+)?)\s*[xX×]\s*\d+(?:[.,]\d+)?/.exec(nome);
  if (lxa) {
    const l = num(lxa[1]);
    return plausivel(l < 400 ? l * 10 : l);
  }
  const comUnidade = /(\d+(?:[.,]\d+)?)\s*(mm|cm|m)(?![a-zà-ú])/i.exec(nome);
  if (!comUnidade) return null;
  const fator = { mm: 1, cm: 10, m: 1000 }[comUnidade[2].toLowerCase() as 'mm' | 'cm' | 'm'];
  return plausivel(num(comUnidade[1]) * fator);
}

/** Os nomes que declararam a porta (bloco e camada do arco ou dos traços do símbolo). Interno: sai no fim. */
type NomeDaPorta = { camada: string; bloco?: string };
// `camadasDaFolha` (pareador, 15/12/2026): as camadas da folha de correr lida por `deCorrer` — só dão o MODELO pareado,
// não entram na largura pelo nome (por isso fora de `nomesDaLargura`).
type ComNomes = AberturaLida & { nomesDaLargura?: NomeDaPorta[]; camadasDaJanela?: string[]; camadasDaFolha?: string[] };

const nomeDoArco = (a: { camada: string; bloco?: string }): NomeDaPorta => ({ camada: a.camada, ...(a.bloco ? { bloco: a.bloco } : {}) });

/** A primeira largura escrita: os BLOCOS antes das CAMADAS, a mesma hierarquia do tipo. */
function larguraEscrita(nomes: readonly NomeDaPorta[]): { nome: string; mm: number } | null {
  for (const nome of [...nomes.flatMap((n) => (n.bloco ? [n.bloco] : [])), ...nomes.map((n) => n.camada)]) {
    const mm = larguraDoNome(nome);
    if (mm !== null) return { nome, mm };
  }
  return null;
}

/**
 * O PAREAMENTO: cada porta com nome que traz largura. Dentro da folga, a porta toma a largura do nome — a de
 * abrir mantém a DOBRADIÇA no batente (cresce/encolhe pelo lado da fechadura), a de correr fica centrada — desde
 * que caiba na parede sem invadir a abertura vizinha. Fora da folga fica o vão e o resumo aponta.
 */
function aplicarLarguraDoNome(paredes: ParedeComAberturas[], resumo: Pick<ResumoDeEsquadrias, 'larguraDivergente'>): ParedeComAberturas[] {
  /** O ponto cai no CORPO de uma parede que não é paralela a `p` (a perpendicular do canto, por exemplo)? */
  const noCorpoDeOutra = (p: ParedeComAberturas, q: Ponto) => {
    const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) || 1;
    return paredes.some((o) => {
      if (o === p) return false;
      const Lo = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y) || 1;
      if (Math.abs(((p.b.x - p.a.x) * (o.b.x - o.a.x) + (p.b.y - p.a.y) * (o.b.y - o.a.y)) / (L * Lo)) > 0.99) return false;
      const t = Math.max(0, Math.min(1, ((q.x - o.a.x) * (o.b.x - o.a.x) + (q.y - o.a.y) * (o.b.y - o.a.y)) / (Lo * Lo)));
      return Math.hypot(q.x - o.a.x - t * (o.b.x - o.a.x), q.y - o.a.y - t * (o.b.y - o.a.y)) < o.espessuraMm / 2 - 2;
    });
  };
  return paredes.map((p) => {
    const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) || 1;
    const noEixo = (t: number): Ponto => ({ x: p.a.x + ((p.b.x - p.a.x) * t) / L, y: p.a.y + ((p.b.y - p.a.y) * t) / L });
    // Em sequência: a porta já ajustada é o obstáculo da seguinte (duas não crescem para o mesmo pilarete).
    // A CAMADA (Modelos de componentes, 09/12/2026): o que sai é a lista de camadas do símbolo — a tela pareia com o modelo.
    const aberturas: AberturaLida[] = p.aberturas.map((ab) => {
      const { nomesDaLargura, camadasDaJanela, camadasDaFolha, ...limpa } = ab as ComNomes;
      const camadas = [...new Set([...(nomesDaLargura ?? []).map((n) => n.camada), ...(camadasDaJanela ?? []), ...(camadasDaFolha ?? [])])];
      return camadas.length > 0 ? { ...limpa, camadas } : limpa;
    });
    p.aberturas.forEach((ab, i) => {
      const nomes = (ab as ComNomes).nomesDaLargura;
      const limpa = aberturas[i];
      const escrita = nomes ? larguraEscrita(nomes) : null;
      if (!escrita || escrita.mm === limpa.widthMm) return;
      const divergiu = () => resumo.larguraDivergente.push({ nome: escrita.nome, declaradaMm: escrita.mm, medidaMm: limpa.widthMm });
      if (Math.abs(escrita.mm - limpa.widthMm) > LARGURA_DO_NOME_FOLGA_MM) return divergiu();
      const correr = !!(limpa as { correr?: boolean }).correr;
      const ini = correr
        ? limpa.offsetMm + (limpa.widthMm - escrita.mm) / 2
        : limpa.hingeAtStart === false
          ? limpa.offsetMm + limpa.widthMm - escrita.mm
          : limpa.offsetMm;
      const fim = ini + escrita.mm;
      const invade = aberturas.some((o, j) => j !== i && o.offsetMm < fim && ini < o.offsetMm + o.widthMm);
      // Não cabe (passa da parede, entra noutra porta ou no corpo da parede do canto): fica o vão, com aviso.
      if (ini < 0 || fim > p.comprimentoMm || invade || noCorpoDeOutra(p, noEixo(ini)) || noCorpoDeOutra(p, noEixo(fim))) return divergiu();
      aberturas[i] = { ...limpa, offsetMm: Math.round(ini), widthMm: escrita.mm };
    });
    return { ...p, aberturas };
  });
}
/** O vão acima disto, sem nome que diga o modelo, é de duas folhas; até ele, de deslizar (decisão do usuário). */
export const CORRER_DUAS_FOLHAS_ACIMA_DE_MM = 1200;

/**
 * A HIERARQUIA do modelo: os nomes de BLOCO decidem antes dos de CAMADA (a mesma ordem de
 * `esquadriaDoTraco`). `null` = nenhum nome diz o modelo — decide a largura (`modeloDaCorrerImportada`).
 */
export function modeloDeCorrerPeloNome(nomes: readonly { camada: string; bloco?: string }[]): ModeloDeCorrer | null {
  const doNome = (n: string): ModeloDeCorrer | null =>
    NOME_DE_EMBUTIDA.test(n) ? 'embutida' : NOME_DE_DESLIZAR.test(n) ? 'deslizar' : NOME_DE_DUAS_FOLHAS.test(n) ? 'correr' : null;
  for (const s of nomes) {
    const m = s.bloco ? doNome(s.bloco) : null;
    if (m) return m;
  }
  for (const s of nomes) {
    const m = doNome(s.camada);
    if (m) return m;
  }
  return null;
}

/**
 * QUANTAS FOLHAS o nome diz (05/12/2026: "3 folhas" e "4 folhas" — antes só "2/duas folhas", e o número se
 * perdia). A mesma hierarquia do modelo: bloco antes de camada. `null` = nenhum nome diz — 2, como sempre.
 */
export function folhasDeCorrerPeloNome(nomes: readonly { camada: string; bloco?: string }[]): number | null {
  const doNome = (n: string): number | null => {
    const m = NOME_DE_FOLHAS.exec(n);
    return m ? (m[1] ? Number(m[1]) : FOLHAS_POR_EXTENSO[m[2].toLowerCase()] ?? null) : null;
  };
  for (const s of nomes) {
    const f = s.bloco ? doNome(s.bloco) : null;
    if (f) return f;
  }
  for (const s of nomes) {
    const f = doNome(s.camada);
    if (f) return f;
  }
  return null;
}

/** O modelo de uma porta de correr lida: o nome escrito; sem ele, a largura. */
export function modeloDaCorrerImportada(ab: { widthMm: number; modeloEscrito?: ModeloDeCorrer }): ModeloDeCorrer {
  return ab.modeloEscrito ?? (ab.widthMm > CORRER_DUAS_FOLHAS_ACIMA_DE_MM ? 'correr' : 'deslizar');
}
/** Com que campos a porta de correr lida nasce: o modelo (nome › largura) e, na de folhas, quantas o nome diz. */
export function camposDaCorrerImportada(ab: { widthMm: number; modeloEscrito?: ModeloDeCorrer; folhasEscritas?: number }) {
  return camposDoModeloDeCorrer(modeloDaCorrerImportada(ab), ab.folhasEscritas);
}
/** O modelo e as folhas escritos, como campos da abertura lida (omitidos quando nenhum nome os diz). */
const comModeloEscrito = (nomes: readonly { camada: string; bloco?: string }[]) => {
  const m = modeloDeCorrerPeloNome(nomes);
  const f = m === 'correr' ? folhasDeCorrerPeloNome(nomes) : null;
  return { ...(m ? { modeloEscrito: m } : {}), ...(f ? { folhasEscritas: f } : {}) };
};
/** Bloco cujo nome diz outra coisa — escada, mobília, louça, guarda-corpo, pilar: nunca é esquadria. */
const NOME_QUE_NAO_E_ESQUADRIA = /escada|degrau|mobil|guarda|corrim|sanit|lou[cç]a|bancada|pilar|cama|mesa|sof[aá]/i;
/** Largura plausível de uma janela em planta, em mm. */
const JANELA_MIN_MM = 400;
const JANELA_MAX_MM = 4000;
/**
 * Largura máxima de uma porta de ABRIR de uma folha, em mm (P2.42).
 *
 * ⚠️ Folha de 1,6 m não existe: ninguém aguenta o peso nem o espaço de giro. Vão maior que isso é
 * porta de duas folhas (dois arcos, cada um com metade), porta de CORRER (folha que desliza, sem
 * arco) ou vão livre. Sem este teto, um vão de 3 m com um símbolo qualquer perto virava uma porta de
 * abrir de 3 m — e o app desenhava um arco gigante, que foi o que o usuário viu em 23/09/2026.
 */
const PORTA_ABRIR_MAX_MM = 1600;
/** A folha de correr é desenhada FORA do corpo da parede, paralela a ela: a que distância procurar. */
const CORRER_FORA_MAX_MM = 500;
/**
 * PORTA DE CORRER COM A FOLHA ESTACIONADA (15/12/2026, caso real Garden — camadas "Porta de Deslizar" e "PORTA DE
 * CORRER"): a porta desenhada ABERTA, a folha (retângulo de 5 cm) parada rente à parede, sobre ela, ao lado do vão —
 * cobre pouco ou nada do buraco, e a regra dos ≥ 60% não a via. `t0..t1` é o traço medido ao longo do eixo, com o vão
 * em `0..largura`: a folha começa sobre a parede (atrás de uma ponta), chega até essa ponta e entra no máximo metade
 * do vão, com o comprimento de uma folha para ESTE vão (80% a 150% da largura). `nasDuasPontas`: o buraco entre dois
 * trechos alinhados tem parede dos dois lados, e a folha pode estar parada em qualquer um.
 */
function folhaEstacionadaNoVao(t0: number, t1: number, largura: number, nasDuasPontas: boolean): boolean {
  const L = t1 - t0;
  if (L < 0.8 * largura || L > 1.5 * largura) return false;
  if (t0 < 0 && t1 >= -NA_FACE_MM && t1 <= largura / 2) return true;
  return nasDuasPontas && t1 > largura && t0 <= largura + NA_FACE_MM && t0 >= largura / 2;
}

export interface ParedeComAberturas extends ParedeDoDxf {
  aberturas: AberturaLida[];
}

export interface ResumoDeEsquadrias {
  portas: number;
  janelas: number;
  vaos: number;
  /** LARGURA PELO NOME (04/12/2026): portas cujo nome diz uma largura a mais de 5 cm do vão — ficou o vão. */
  larguraDivergente: { nome: string; declaradaMm: number; medidaMm: number }[];
  /** Arcos com cara de porta (varredura e raio) que não encontraram parede nem buraco. */
  arcosSemParede: number;
  /** Tocos de batente (mais largos que compridos) descartados de dentro dos vãos. */
  tocosDeBatente: number;
  /** P2.34: pontas levadas da face ao eixo da parede que cruzam (`encostarNasFaces`). */
  encostadas: number;
  /** P2.34: pontas que continuam sem tocar parede nenhuma — o que vai aparecer como ponta solta. */
  pontasSoltas: number;
  /** P2.34: cantos em L fechados levando as duas pontas soltas ao cruzamento dos eixos. */
  cantosFechados: number;
  /** P2.40: arcos de porta que não têm vão na parede — nenhuma porta é criada para eles. */
  arcosSemVao: number;
  /** P2.40: portas abertas no vão entre a ponta da parede e o batente do canto. */
  portasNoCanto: number;
  /** P2.41: janelas abertas pelo SÍMBOLO dentro de parede contínua (o desenho não interrompeu as faces). */
  janelasPeloSimbolo: number;
  /** P2.41: grupos de símbolo de janela sobre parede que não viraram janela (largura fora da faixa, traços de menos). */
  simbolosDeJanelaIgnorados: number;
  /** P2.42: portas de CORRER reconhecidas pela folha desenhada rente à parede. */
  correr: number;
  /** P2.42: vãos largos demais para uma porta de abrir — viraram vão livre em vez de porta gigante. */
  vaosLargosDemais: number;
}

interface Ponto {
  x: number;
  y: number;
}

/** Um arco já em mm com o que a porta precisa dele. */
interface ArcoDePorta {
  c: Ponto;
  raio: number;
  varredura: number;
  /** Ponto médio do arco: o lado para onde a folha abre. */
  meio: Ponto;
  /** As duas pontas: uma delas é a folha fechada, encostada na parede. */
  pontas: [Ponto, Ponto];
  /** A camada do arco: o nome pode trazer a largura ("Porta de abrir 90 cm", 04/12/2026). */
  camada: string;
  bloco?: string;
  usado: boolean;
}

/** Um segmento em mm, com o que a janela precisa dele. */
interface TracoMm {
  a: Ponto;
  b: Ponto;
  ux: number;
  uy: number;
  L: number;
  camada: string;
  bloco?: string;
}

const graus = (g: number) => (g * Math.PI) / 180;

function arcosDePorta(arcos: readonly ArcoDxf[], mm: number): ArcoDePorta[] {
  const saida: ArcoDePorta[] = [];
  for (const a of arcos) {
    const raio = a.raio * mm;
    if (raio < RAIO_PORTA_MIN_MM || raio > RAIO_PORTA_MAX_MM) continue;
    let varredura = (a.anguloFinal - a.anguloInicial) % 360;
    if (varredura < 0) varredura += 360;
    if (varredura === 0) varredura = 360;
    // Um quarto de volta é a folha; meia volta é a porta dupla/vaivém. Círculo inteiro não é porta.
    const quarto = varredura >= 60 && varredura <= 120;
    const meia = varredura >= 170 && varredura <= 190;
    if (!quarto && !meia) continue;
    const c = { x: a.centro.x * mm, y: a.centro.y * mm };
    const ponto = (g: number) => ({ x: c.x + raio * Math.cos(graus(g)), y: c.y + raio * Math.sin(graus(g)) });
    saida.push({ c, raio, varredura, meio: ponto(a.anguloInicial + varredura / 2), pontas: [ponto(a.anguloInicial), ponto(a.anguloFinal)], camada: a.camada, ...(a.bloco ? { bloco: a.bloco } : {}), usado: false });
  }
  return saida;
}

function tracosMm(segmentos: readonly SegmentoDxf[], mm: number, camadasDeParede: ReadonlySet<string>): TracoMm[] {
  const saida: TracoMm[] = [];
  for (const s of segmentos) {
    if (camadasDeParede.has(s.camada) && !s.bloco) continue;
    const a = { x: s.a.x * mm, y: s.a.y * mm };
    const b = { x: s.b.x * mm, y: s.b.y * mm };
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    // Símbolo de janela tem entre uns centímetros e alguns metros; fora disso é cota, hachura ou paisagismo.
    if (L < 100 || L > BURACO_MAX_MM) continue;
    saida.push({ a, b, ux: (b.x - a.x) / L, uy: (b.y - a.y) / L, L, camada: s.camada, ...(s.bloco ? { bloco: s.bloco } : {}) });
  }
  return saida;
}

const dist = (p: Ponto, q: Ponto) => Math.hypot(p.x - q.x, p.y - q.y);

/**
 * Reconhece portas, janelas e vãos livres nas paredes de um DXF e as devolve
 * emendadas (dois trechos com buraco → uma parede com abertura). Ver o
 * cabeçalho da seção. `alturaDaParedeMm` é o pé-direito: vão livre vai de piso
 * a teto, e porta/janela não passam dele.
 */
/** Camadas marcadas como janela e como porta no painel; cada lista omitida = decide o nome. */
export interface PapeisDeEsquadria {
  janela?: readonly string[];
  porta?: readonly string[];
  /**
   * PAREADOR (15/12/2026): camadas que a pessoa pareou a PORTA DE ABRIR — a porta sai só pelo arco; os traços sem
   * bloco de porta/janela não são esquadria, nem com nome de correr ("o pareado vence o nome também para desligar").
   */
  abrir?: readonly string[];
  /**
   * PAREADOR (15/12/2026): camadas pareadas a PORTA DE CORRER — os traços valem como se o nome dissesse correr, e os
   * arcos delas não viram porta de abrir. Contam como camada de porta, como as de `porta`.
   */
  correr?: readonly string[];
}

/** O nome da camada declara janela / porta — o palpite do papel no painel. */
export const camadaTemNomeDeJanela = (camada: string) => NOME_DE_JANELA.test(camada);
export const camadaTemNomeDePorta = (camada: string) => NOME_DE_PORTA.test(camada);

/**
 * TOCO GIRADO (02/12/2026). O pedaço de parede entre a porta e o batente do canto (250 mm de uma
 * parede de 200, por exemplo) é mais CURTO do que a parede é grossa: o pareamento acha as duas tampas
 * da ponta mais perto uma da outra do que as faces, e lê o pedaço atravessado — "parede" de 250 de
 * espessura por 200 de comprimento, perpendicular à parede de verdade. Assim ele não é colinear com
 * nada, a emenda não atravessa a porta e o arco fica "sem vão" (17 arcos na prancha do tipo).
 *
 * Desvira quando a leitura girada encaixa: mesmo centro, comprimento = a espessura lida, espessura = o
 * comprimento lido — e existe outra parede da MESMA espessura (±5 mm) na mesma reta (±5 mm), a até
 * uma PORTA da ponta dele (`TOCO_GIRADO_ATE_MM`). Sem essa parede não há evidência de qual leitura
 * é a certa. ⚠️ Com o teto de um buraco qualquer (6 m), o quadrado do canto de uma caixa de escada
 * desvirava e emendava com a fachada do outro lado de um poço: "janela" de 4,3 m no vazio (medido).
 */
const TOCO_GIRADO_ATE_MM = 1500;

/** Peça curta nas duas medidas: aí as duas leituras (de pé e deitada) são plausíveis e quem decide é o vizinho. */
const TOCO_CURTO_MM = 400;

/**
 * BLOCO DE CANTO (04/12/2026): o quadrado da quina pareia com a linha do peitoril de uma janela e vira uma
 * "parede" curta de espessura estranha (200 × 246, 200 × 295 no tipo v3) — mais grossa que a parede comprida
 * que ela continua, com uma face em comum, encostada ou por cima dela, e numa espessura que nenhuma parede de
 * mais de 1 m tem — e com o símbolo de uma esquadria perpendicular chegando nele. Não é parede: o canto é das reais. (Sem as duas travas, batentes e trechos de 14 cm saíam
 * junto e as janelas vizinhas esticavam — medido nas plantas tipo.)
 */
function semBlocosDeCanto<T extends ParedeDoDxf>(paredes: readonly T[], esquadrias: readonly { a: Ponto; b: Ponto }[]): T[] {
  // As espessuras de verdade da planta: as das paredes de mais de 1 m. O bloco tem uma que não existe nelas.
  const reais = paredes.filter((p) => Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) > 1000).map((p) => p.espessuraMm);
  const bloco = (p: T) => {
    const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
    if (L > BLOCO_DE_CANTO_MAX_MM || L < 1) return false;
    // O quadrado da quina mede, ao longo da parede, a espessura da perpendicular que chega — menos que a
    // própria "espessura" (que soma a parede e o peitoril/ressalto). Mais comprido que grosso é PILAR na ponta
    // da parede (250 × 300 na prefeitura): tirá-lo deixava o vão engolir o pilar.
    if (L > p.espessuraMm) return false;
    if (reais.some((e) => Math.abs(e - p.espessuraMm) <= 10)) return false;
    const ux = (p.b.x - p.a.x) / L;
    const uy = (p.b.y - p.a.y) / L;
    // A EVIDÊNCIA da quina (revisão de 04/12): o símbolo de uma esquadria PERPENDICULAR chega nela — a janela da
    // parede que desce ou sobe termina dentro do quadrado. Sem isso a peça rente à face é pilar e fica (250 × 250
    // na ponta de uma parede de 15 cm). O pilar no batente de uma janela na mesma reta tem traço PARALELO.
    const dentro = (x: Ponto) => {
      const t = (x.x - p.a.x) * ux + (x.y - p.a.y) * uy;
      return t >= -5 && t <= L + 5 && Math.abs((x.x - p.a.x) * -uy + (x.y - p.a.y) * ux) <= p.espessuraMm / 2 + 5;
    };
    const temQuina = esquadrias.some((s) => {
      const Ls = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
      return Ls >= 1 && Math.abs(((s.b.x - s.a.x) * ux + (s.b.y - s.a.y) * uy) / Ls) <= 0.1 && (dentro(s.a) || dentro(s.b));
    });
    // Ou a peça lida também DEITADA: uma perpendicular inteira dentro dela (os montantes 75 × 275 da empresa,
    // emendados numa "parede de 275" com vão de 2,4 m por cima da de 5 cm).
    const lidaDosDoisJeitos = () =>
      paredes.some((w) => {
        const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
        return w !== p && Lw >= 1 && Math.abs(((w.b.x - w.a.x) * ux + (w.b.y - w.a.y) * uy) / Lw) <= 0.1 && dentro(w.a) && dentro(w.b);
      });
    if (!temQuina && !lidaDosDoisJeitos()) return false;
    return paredes.some((q) => {
      // O quadrado da quina é MAIS GROSSO que a parede que ele continua (cobre as duas).
      if (q === p || p.espessuraMm - q.espessuraMm < 20) return false;
      const Lq = Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y);
      if (Lq < 2 * L || Math.abs(((q.b.x - q.a.x) * ux + (q.b.y - q.a.y) * uy) / Lq) < 0.999) return false;
      // Uma face em comum: o eixo de q, afastado da meia espessura dele, cai numa face de p.
      const n = (q.a.x - p.a.x) * -uy + (q.a.y - p.a.y) * ux;
      const faceComum = [-1, 1].some((sq) => [-1, 1].some((sp) => Math.abs(n + (sq * q.espessuraMm) / 2 - (sp * p.espessuraMm) / 2) <= 5));
      if (!faceComum) return false;
      // E a faixa de q DENTRO da de p: o quadrado cobre a parede que continua. O toco ao LADO dela, que só
      // encosta na face, é outra coisa (a peça entre a porta e a vertical de 15 cm do tipo, porta de 700).
      if (Math.abs(n) + q.espessuraMm / 2 > p.espessuraMm / 2 + 5) return false;
      // Ao longo do eixo: encostada (até 5 mm) ou por cima.
      const t = (x: Ponto) => (x.x - p.a.x) * ux + (x.y - p.a.y) * uy;
      const t0 = Math.min(t(q.a), t(q.b));
      const t1 = Math.max(t(q.a), t(q.b));
      return t0 <= L + 5 && t1 >= -5;
    });
  };
  return paredes.filter((p) => !bloco(p));
}
const BLOCO_DE_CANTO_MAX_MM = 300;

function desvirarTocos<T extends ParedeDoDxf>(paredes: readonly T[]): T[] {
  /** A peça pode estar girada? (mais larga que comprida, ou curta nas duas medidas) — e como fica desvirada. */
  const girada = (p: T): { p: T; maisLargoQueComprido: boolean } | null => {
    const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
    if (!(L > 0)) return null;
    const maisLargoQueComprido = L < p.espessuraMm - 20;
    // BATENTE CURTO (02/12/2026): 50 mm de uma parede de 150 é lido deitado (150 × 50) — mais
    // comprido que largo, então só "mais largo que comprido" não o via.
    if (!maisLargoQueComprido && Math.max(L, p.espessuraMm) > TOCO_CURTO_MM) return null;
    const c = { x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 };
    const nx = -(p.b.y - p.a.y) / L;
    const ny = (p.b.x - p.a.x) / L;
    const meio = p.espessuraMm / 2;
    return {
      maisLargoQueComprido,
      p: {
        ...p,
        a: { x: Math.round(c.x - nx * meio), y: Math.round(c.y - ny * meio) },
        b: { x: Math.round(c.x + nx * meio), y: Math.round(c.y + ny * meio) },
        espessuraMm: Math.round(L),
        comprimentoMm: Math.round(p.espessuraMm),
      },
    };
  };
  // A espessura desvirada tem de ser de PAREDE deste desenho: a de alguma peça comprida (≥ 1 m). Sem
  // isso, dois traços de 400 × 100 a uma porta um do outro (shaft, pilar) viravam "paredes" de 400
  // de espessura, um apoiando o outro (medido no tipo e na prefeitura, 02/12/2026).
  const espessurasDeParede = paredes.filter((p) => Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) >= 1000).map((p) => p.espessuraMm);
  const giradas = paredes.map((p) => {
    const g = girada(p);
    return g && espessurasDeParede.some((e) => Math.abs(e - g.p.espessuraMm) <= 5) ? g : null;
  });
  /**
   * Há parede de espessura `esp` na reta da peça `q` (centro, direção, meio comprimento)? 'em_cima' =
   * já existe peça cobrindo o centro; 'perto' = começa a até uma porta da ponta. Vale como vizinha a
   * peça LIDA e também a DESVIRADA de outro toco: os dois batentes de uma porta num trecho curto de
   * parede (banheiro entre duas paredes, prancha do tipo) saem os dois girados, e cada um só tem o
   * outro como evidência (02/12/2026).
   */
  const apoio = (i: number, q: T): 'em_cima' | 'perto' | null => {
    const Lq = Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y);
    const dx = (q.b.x - q.a.x) / Lq;
    const dy = (q.b.y - q.a.y) / Lq;
    const c = { x: (q.a.x + q.b.x) / 2, y: (q.a.y + q.b.y) / 2 };
    const meio = Lq / 2;
    let perto = false;
    const vizinhas: T[] = [];
    paredes.forEach((o, j) => {
      if (j === i) return;
      vizinhas.push(o);
      const g = giradas[j];
      if (g) vizinhas.push(g.p);
    });
    for (const o of vizinhas) {
      if (Math.abs(o.espessuraMm - q.espessuraMm) > 5) continue;
      const Lo = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y);
      if (!(Lo > 0)) continue;
      const ox = (o.b.x - o.a.x) / Lo;
      const oy = (o.b.y - o.a.y) / Lo;
      if (Math.abs(ox * dx + oy * dy) < 0.999) continue;
      if (Math.abs((c.x - o.a.x) * -oy + (c.y - o.a.y) * ox) > 5) continue;
      const tc = (c.x - o.a.x) * ox + (c.y - o.a.y) * oy;
      // ⚠️ Em cima de uma peça que já existe: é o par das TAMPAS dela (o toco de batente do pilarete
      // entre duas portas), não uma peça faltando — desvirar duplicava o pilarete.
      if (tc > -meio + 1 && tc < Lo + meio - 1) return 'em_cima';
      const folga = tc < 0 ? -tc - meio : tc - Lo - meio;
      if (folga >= 0 && folga <= TOCO_GIRADO_ATE_MM) perto = true;
    }
    return perto ? 'perto' : null;
  };
  return paredes.map((p, i) => {
    const g = giradas[i];
    if (!g) return p;
    if (apoio(i, g.p) !== 'perto') return p;
    // Curto nas duas medidas: desvira só se a leitura girada tem vizinho e a lida NÃO tem.
    if (!g.maisLargoQueComprido && apoio(i, p) !== null) return p;
    return g.p;
  });
}

/**
 * FAIXA COLADA (02/12/2026). Um par de linhas a 5 cm, na camada de parede, encostado na FACE de uma
 * parede mais grossa — revestimento, soleira, o detalhe da face — pareia como "parede" de 50 mm ao longo
 * dela. Na prancha do tipo, uma dessas (6,2 m no corredor) recebeu as duas portas de corredor, deitadas,
 * e uma "janela" de 3,85 m entre elas. Sai a peça fina (< 100 mm) cuja face coincide (±5 mm) com a face
 * de uma parede paralela mais grossa ao longo de pelo menos metade do comprimento.
 */
function descartarFaixasColadas<T extends ParedeDoDxf>(paredes: readonly T[]): T[] {
  return paredes.filter((p) => {
    if (p.espessuraMm >= 100) return true;
    const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
    if (!(L > 0)) return true;
    const ux = (p.b.x - p.a.x) / L;
    const uy = (p.b.y - p.a.y) / L;
    return !paredes.some((o) => {
      if (o === p || o.espessuraMm < p.espessuraMm + 20) return false;
      const Lo = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y);
      if (!(Lo > 0)) return false;
      const ox = (o.b.x - o.a.x) / Lo;
      const oy = (o.b.y - o.a.y) / Lo;
      if (Math.abs(ux * ox + uy * oy) < 0.999) return false;
      const dist = Math.abs((p.a.x - o.a.x) * -oy + (p.a.y - o.a.y) * ox);
      // Colada na face (revestimento) OU inteira DENTRO do corpo dela: os dois traços do caixilho de
      // uma janela viravam duas "paredes" de 60 mm por cima da parede de 150, com janela própria e
      // as pontas soltas (as "colunetes" do print, 02/12/2026).
      const colada = Math.abs(dist - (o.espessuraMm + p.espessuraMm) / 2) <= 5;
      const dentro = dist + p.espessuraMm / 2 <= o.espessuraMm / 2 + 5;
      if (!colada && !dentro) return false;
      const t = (q: Ponto) => (q.x - o.a.x) * ox + (q.y - o.a.y) * oy;
      const t0 = Math.min(t(p.a), t(p.b));
      const t1 = Math.max(t(p.a), t(p.b));
      return Math.min(t1, Lo) - Math.max(t0, 0) >= 0.5 * L;
    });
  });
}

/**
 * PORTA DE CORREDOR (02/12/2026). A folha FECHADA atravessa o corredor de uma parede à outra, e não há
 * parede nenhuma no plano dela — o desenho só tem o arco (e a folha aberta, deitada ao longo do
 * corredor). Sem hospedeira, o arco sobrava; pior, na prancha do tipo ele caía numa faixa de 50 mm ao
 * longo do corredor e a porta saía deitada.
 *
 * Para cada arco de um quarto de volta que não virou porta: uma das pontas é a folha fechada. Na reta
 * dobradiça → ponta, atrás da dobradiça e além da ponta, a até `FOLGA_DOBRADICA_MM` da face, há duas
 * paredes paralelas entre si e perpendiculares à folha. Nasce a parede de eixo a eixo entre elas,
 * com a espessura da mais fina, e a porta no lugar da folha.
 */
function portasEntreParedes(
  paredes: ParedeComAberturas[],
  arcos: ArcoDePorta[],
  alturaPorta: number,
  resumo: Pick<ResumoDeEsquadrias, 'portas'>,
): ParedeComAberturas[] {
  const saida = [...paredes];
  for (const arco of arcos) {
    if (arco.usado || arco.varredura > 120) continue;
    type Achado = { A: ParedeComAberturas; B: ParedeComAberturas; pA: Ponto; pB: Ponto; d: Ponto; folga: number };
    let melhor: Achado | null = null;
    /** A parede perpendicular que a reta (c, d) cruza mais perto, para trás (sinal −1) ou para frente (+1). */
    const cruza = (d: Ponto, sinal: 1 | -1): { w: ParedeComAberturas; p: Ponto; folga: number } | null => {
        let achado: { w: ParedeComAberturas; p: Ponto; folga: number } | null = null;
        for (const w of saida) {
          const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
          if (!(Lw > 0)) continue;
          const wx = (w.b.x - w.a.x) / Lw;
          const wy = (w.b.y - w.a.y) / Lw;
          if (Math.abs(wx * d.x + wy * d.y) > 0.1) continue;
          const seno = d.x * wy - d.y * wx;
          // Onde a reta da folha corta o eixo de `w`, medido da dobradiça ao longo de d.
          const s = ((w.a.x - arco.c.x) * wy - (w.a.y - arco.c.y) * wx) / seno;
          const p = { x: arco.c.x + d.x * s, y: arco.c.y + d.y * s };
          const tw = (p.x - w.a.x) * wx + (p.y - w.a.y) * wy;
          if (tw < -w.espessuraMm / 2 || tw > Lw + w.espessuraMm / 2) continue;
          // Distância da dobradiça (para trás) ou da ponta (para frente) até a FACE de `w`.
          const folga = sinal < 0 ? -s - w.espessuraMm / 2 : s - arco.raio - w.espessuraMm / 2;
          if (folga < -5 || folga > FOLGA_DOBRADICA_MM) continue;
          if (!achado || folga < achado.folga) achado = { w, p, folga };
        }
        return achado;
    };
    for (const E of arco.pontas) {
      const d0 = { x: (E.x - arco.c.x) / arco.raio, y: (E.y - arco.c.y) / arco.raio };
      const tras0 = cruza(d0, -1);
      if (!tras0) continue;
      // A folha desenhada sai com o ângulo do arco (88°, 92°…): a parede da porta segue a PERPENDICULAR
      // exata da parede de trás, senão nasce torta (33 mm em 1,3 m, medido).
      const LA = Math.hypot(tras0.w.b.x - tras0.w.a.x, tras0.w.b.y - tras0.w.a.y);
      const perp = { x: -(tras0.w.b.y - tras0.w.a.y) / LA, y: (tras0.w.b.x - tras0.w.a.x) / LA };
      const d = perp.x * d0.x + perp.y * d0.y >= 0 ? perp : { x: -perp.x, y: -perp.y };
      const tras = cruza(d, -1);
      const frente = cruza(d, 1);
      if (!tras || !frente || tras.w === frente.w) continue;
      const folga = tras.folga + frente.folga;
      if (!melhor || folga < melhor.folga) melhor = { A: tras.w, B: frente.w, pA: tras.p, pB: frente.p, d, folga };
    }
    if (!melhor) continue;
    const L = Math.hypot(melhor.pB.x - melhor.pA.x, melhor.pB.y - melhor.pA.y);
    // ⚠️ Já existe parede nesse plano (contínua, sem vão desenhado): é o "arco sem vão" da P2.40 — o arco
    // não cria o vão. Criar outra aqui duplicava a parede (medido na prancha do tipo).
    const espessura = Math.min(melhor.A.espessuraMm, melhor.B.espessuraMm);
    const jaTemParede = saida.some((w) => {
      const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      if (!(Lw > 0)) return false;
      const wx = (w.b.x - w.a.x) / Lw;
      const wy = (w.b.y - w.a.y) / Lw;
      if (Math.abs(wx * melhor!.d.x + wy * melhor!.d.y) < 0.99) return false;
      if (Math.abs((melhor!.pA.x - w.a.x) * -wy + (melhor!.pA.y - w.a.y) * wx) > (w.espessuraMm + espessura) / 2) return false;
      const t = (q: Ponto) => (q.x - w.a.x) * wx + (q.y - w.a.y) * wy;
      const t0 = Math.min(t(melhor!.pA), t(melhor!.pB));
      const t1 = Math.max(t(melhor!.pA), t(melhor!.pB));
      return Math.min(t1, Lw) - Math.max(t0, 0) > 0.3 * L;
    });
    if (jaTemParede) continue;
    const offsetMm = Math.round(Math.hypot(arco.c.x - melhor.pA.x, arco.c.y - melhor.pA.y));
    const widthMm = Math.min(Math.round(arco.raio), Math.round(L) - offsetMm);
    if (widthMm < 400) continue;
    const n = { x: -melhor.d.y, y: melhor.d.x };
    const abreParaONegativo = (arco.meio.x - arco.c.x) * n.x + (arco.meio.y - arco.c.y) * n.y < 0;
    arco.usado = true;
    resumo.portas++;
    saida.push({
      ...melhor.A,
      a: { x: Math.round(melhor.pA.x), y: Math.round(melhor.pA.y) },
      b: { x: Math.round(melhor.pB.x), y: Math.round(melhor.pB.y) },
      espessuraMm: espessura,
      comprimentoMm: Math.round(L),
      aberturas: [{ kind: 'door', offsetMm, widthMm, heightMm: alturaPorta, sillMm: 0, hingeAtStart: true, swingReversed: abreParaONegativo, nomesDaLargura: [nomeDoArco(arco)] } as ComNomes],
    });
  }
  return saida;
}

export function aberturasDoDxf(
  paredes: readonly ParedeDoDxf[],
  leitura: { segmentos: readonly SegmentoDxf[]; arcos: readonly ArcoDxf[] },
  mmPorUnidade: number,
  /** Uma camada ou várias: os traços delas são face de parede, não símbolo. */
  camadaDeParede: string | readonly string[],
  alturaDaParedeMm: number,
  hip: HipotesesDeEsquadrias = HIPOTESES_ESQUADRIAS_PADRAO,
  /**
   * As camadas que a PESSOA marcou como janela e como porta (02/12/2026). Omitido = o nome da camada
   * decide (`NOME_DE_JANELA`/`NOME_DE_PORTA`), como sempre foi. O nome do BLOCO vale nos dois casos.
   */
  papeis?: PapeisDeEsquadria,
  /**
   * ESQUADREJAR (09/12/2026): a pessoa escolheu, na tela de importação, pôr no esquadro as paredes até este ângulo
   * (graus). Ausente = como no arquivo, o de sempre. Ver `esquadrejarParedes`.
   */
  opcoes?: { esquadrejarGraus?: number | null },
): { paredes: ParedeComAberturas[]; resumo: ResumoDeEsquadrias; esquadro?: { esquadrejadas: number; foraDoLimite: number } } {
  const camadaDeJanela = papeis?.janela ? ((c: string) => papeis.janela!.includes(c)) : (c: string) => NOME_DE_JANELA.test(c);
  const pareadaAbrir = new Set(papeis?.abrir ?? []);
  const pareadaCorrer = new Set(papeis?.correr ?? []);
  const portaPeloPapel = papeis?.porta ? ((c: string) => papeis.porta!.includes(c)) : (c: string) => NOME_DE_PORTA.test(c);
  const camadaDePorta = (c: string) => pareadaCorrer.has(c) || pareadaAbrir.has(c) || portaPeloPapel(c);
  /** A CAMADA diz correr: pareada a correr, ou com nome de correr e não pareada a abrir (pareador, 15/12/2026). */
  const camadaDeCorrer = (c: string) => pareadaCorrer.has(c) || (!pareadaAbrir.has(c) && nomeDeCorrer(c));
  /**
   * A HIERARQUIA DA ESQUADRIA (02/12/2026, decisão do usuário: "considerar o nome que vem da importação.
   * Se vier escrito o motor fará uma porta. Caso não veja nada, então o motor criará").
   *
   *   1. NOME DO BLOCO — "correr" → porta de correr; "porta" → porta; "janela" → janela. Bloco com outro
   *      nome (escada, mobília) não decide nada e cai para a camada.
   *   2. PAPEL DA CAMADA (o seletor "vira" do painel) — Janela → janela; Porta → porta de correr (linha
   *      dupla na camada de porta, sem bloco: decisão do usuário). Camada sem papel de esquadria
   *      (mobiliário, escada, guarda-corpo) não é símbolo — viravam 9 "janelas" na prancha do tipo.
   *   3. GEOMETRIA — sem papéis (outro chamador), todo traço conta como vidro, o de sempre.
   *
   * O arco de porta continua sendo lido antes (ele diz a porta E o lado de abrir).
   */
  const esquadriaDoTraco = (s: { camada: string; bloco?: string }): 'correr' | 'porta' | 'janela' | null => {
    if (s.bloco) {
      // Janela escrita é janela, mesmo "de correr" ou numa camada de correr.
      if (BLOCO_DE_JANELA.test(s.bloco)) return 'janela';
      // O nome diz o que a peça NÃO é ("escada2" na camada PORTAS virava porta de correr): não é esquadria.
      if (NOME_QUE_NAO_E_ESQUADRIA.test(s.bloco)) return null;
      // "Correr" é o nome mais ESPECÍFICO, no bloco ou na camada: o usuário moveu os blocos "PORTA - P1"
      // para a camada "PORTA DE CORRER" justamente para dizer que são de correr (02/12/2026).
      if (nomeDeCorrer(s.bloco) || camadaDeCorrer(s.camada)) return 'correr';
      if (BLOCO_DE_PORTA.test(s.bloco)) return 'porta';
    }
    if (camadaDeCorrer(s.camada)) return 'correr';
    // Pareada a porta de ABRIR: a porta sai do arco; traço solto nela não é símbolo.
    if (pareadaAbrir.has(s.camada)) return null;
    if (!papeis) return 'janela';
    if (camadaDeJanela(s.camada)) return camadaDeCorrer(s.camada) ? 'correr' : 'janela';
    if (camadaDePorta(s.camada)) return 'correr';
    return null;
  };
  const papelDoTraco = (s: { camada: string; bloco?: string }) => esquadriaDoTraco(s) !== null;
  // Os arcos de uma camada pareada a CORRER não são porta de abrir (pareador, 15/12/2026).
  const arcosLidos = pareadaCorrer.size ? leitura.arcos.filter((a) => !pareadaCorrer.has(a.camada)) : leitura.arcos;
  const arcos = hip.reconhecerSimbolos ? arcosDePorta(arcosLidos, mmPorUnidade) : [];
  const deParede = new Set(typeof camadaDeParede === 'string' ? [camadaDeParede] : camadaDeParede);
  const tracos = hip.reconhecerSimbolos ? tracosMm(leitura.segmentos, mmPorUnidade, deParede) : [];
  /** Traços CURTOS das camadas de parede: as tampas de um colunete desenhado dentro do buraco da porta. */
  const tampas = hip.reconhecerSimbolos
    ? leitura.segmentos.flatMap((s) => {
        if (!deParede.has(s.camada)) return [];
        const a = { x: s.a.x * mmPorUnidade, y: s.a.y * mmPorUnidade };
        const b = { x: s.b.x * mmPorUnidade, y: s.b.y * mmPorUnidade };
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        return L >= 30 && L <= ESPESSURA_MAX_MM + 50 ? [{ a, b, ux: (b.x - a.x) / L, uy: (b.y - a.y) / L, L }] : [];
      })
    : [];
  const resumo: ResumoDeEsquadrias = { portas: 0, janelas: 0, vaos: 0, arcosSemParede: 0, tocosDeBatente: 0, encostadas: 0, pontasSoltas: 0, cantosFechados: 0, arcosSemVao: 0, portasNoCanto: 0, janelasPeloSimbolo: 0, simbolosDeJanelaIgnorados: 0, correr: 0, vaosLargosDemais: 0, larguraDivergente: [] };
  const alturaPorta = Math.min(hip.portaAlturaMm, alturaDaParedeMm);
  const janela = (): AberturaLida => {
    const sill = Math.min(hip.janelaPeitorilMm, Math.max(0, alturaDaParedeMm - 1));
    return { kind: 'window', offsetMm: 0, widthMm: 0, heightMm: Math.max(1, Math.min(hip.janelaAlturaMm, alturaDaParedeMm - sill)), sillMm: sill };
  };

  const comAberturas: ParedeComAberturas[] = descartarFaixasColadas(semBlocosDeCanto(desvirarTocos(paredes), tracos.filter(papelDoTraco))).map((p) => ({ ...p, aberturas: [] }));

  const emendadas = emendarColineares(comAberturas, {
    vaoMinMm: hip.vaoMinMm,
    frestaMaxMm: hip.frestaMaxMm ?? 0,
    vaoMaxMm: Math.max(hip.vaoLivreMaxMm, hip.reconhecerSimbolos ? BURACO_MAX_MM : 0),
    classificar: (v) => {
      const nx = -v.uy;
      const ny = v.ux;
      const meia = v.espessuraMm / 2 + FOLGA_DOBRADICA_MM;
      /** Posição ao longo do eixo e afastamento perpendicular de um ponto, medidos do começo do buraco. */
      const local = (p: Ponto) => ({ t: (p.x - v.inicio.x) * v.ux + (p.y - v.inicio.y) * v.uy, n: (p.x - v.inicio.x) * nx + (p.y - v.inicio.y) * ny });

      // ── Porta de CORRER: a folha desenhada FORA do corpo, paralela à parede ──
      //
      // O símbolo de correr não tem arco: é a folha (uma ou duas) deslizando rente à parede, por
      // fora dela. Procura-se traço paralelo ao eixo, afastado entre meia espessura e meia espessura
      // + 50 cm, cobrindo boa parte do vão. Só vale quando NENHUM arco casou: com arco, é de abrir.
      const camadasDaFolha = new Set<string>();
      const deCorrer = (): boolean => {
        const meiaEsp = v.espessuraMm / 2;
        // ⚠️ SÓ COM O NOME DECLARANDO, e só sem arco por perto. Numa planta real há dezenas de traços
        // rentes à parede — soleira, piso, projeção, bancada, mobiliário — e a primeira versão deste
        // critério (qualquer traço paralelo, 40% do vão) transformou 23 janelas e 28 vãos do projeto
        // real em portas de correr. A folha de correr é desenhada na camada da esquadria; é isso que a
        // separa de uma linha de piso que passa ali por acaso.
        let cobertura = 0;
        let estacionada = false;
        camadasDaFolha.clear();
        for (const s of tracos) {
          if (!camadaDePorta(s.camada) && !(s.bloco && NOME_DE_PORTA.test(s.bloco))) continue;
          // Pareada a porta de ABRIR: a folha solta dela não é de correr.
          if (pareadaAbrir.has(s.camada) && !s.bloco) continue;
          if (Math.abs(s.ux * v.ux + s.uy * v.uy) < 0.99985) continue;
          const la = local(s.a);
          const lb = local(s.b);
          const nMed = (la.n + lb.n) / 2;
          if (Math.abs(nMed) < meiaEsp - 20 || Math.abs(nMed) > meiaEsp + CORRER_FORA_MAX_MM) continue;
          const naVaga = folhaEstacionadaNoVao(Math.min(la.t, lb.t), Math.max(la.t, lb.t), v.larguraMm, true);
          if (naVaga) estacionada = true;
          const t0 = Math.max(0, Math.min(la.t, lb.t));
          const t1 = Math.min(v.larguraMm, Math.max(la.t, lb.t));
          if (t1 - t0 > cobertura) cobertura = t1 - t0;
          if (naVaga || t1 - t0 > 0) camadasDaFolha.add(s.camada);
        }
        if (cobertura < 0.6 * v.larguraMm && !estacionada) return false;
        // Arco de folha por perto (mesmo sem casar com este vão) = porta de abrir mal lida, não correr.
        const meioDoVao = { x: (v.inicio.x + v.fim.x) / 2, y: (v.inicio.y + v.fim.y) / 2 };
        return !arcos.some((a) => dist(a.c, meioDoVao) < v.larguraMm);
      };

      // ── Porta pelo arco: centro numa ponta do buraco, raio ≈ largura ─────
      let melhor: { arco: ArcoDePorta; hingeAtStart: boolean; erro: number } | null = null;
      for (const arco of arcos) {
        if (arco.usado) continue;
        const dIni = dist(arco.c, v.inicio);
        const dFim = dist(arco.c, v.fim);
        if (arco.varredura <= 120) {
          if (Math.abs(arco.raio - v.larguraMm) > Math.max(150, 0.15 * v.larguraMm)) continue;
          const d = Math.min(dIni, dFim);
          if (d > meia) continue;
          // A folha FECHADA atravessa o buraco: uma ponta do arco está na outra ponta do vão.
          const outra = dIni <= dFim ? v.fim : v.inicio;
          const fechada = Math.min(...arco.pontas.map((q) => dist(q, outra)));
          if (fechada > meia + 50) continue;
          const erro = d + fechada;
          if (!melhor || erro < melhor.erro) melhor = { arco, hingeAtStart: dIni <= dFim, erro };
        } else {
          // Meia volta: centro no meio do buraco, diâmetro ≈ largura.
          const { t, n } = local(arco.c);
          if (Math.abs(2 * arco.raio - v.larguraMm) > 150 || Math.abs(t - v.larguraMm / 2) > 150 || Math.abs(n) > meia) continue;
          const erro = Math.abs(2 * arco.raio - v.larguraMm);
          if (!melhor || erro < melhor.erro) melhor = { arco, hingeAtStart: true, erro };
        }
      }
      if (melhor && v.larguraMm > PORTA_ABRIR_MAX_MM * 1.2) {
        // Arco casado, mas vão largo demais para UMA folha: não se inventa a porta gigante.
        melhor = null;
        resumo.vaosLargosDemais++;
      }
      if (melhor) {
        melhor.arco.usado = true;
        const abreParaOLadoNegativo = local(melhor.arco.meio).n < 0;
        resumo.portas++;
        const porta: ComNomes = { kind: 'door', offsetMm: 0, widthMm: 0, heightMm: alturaPorta, sillMm: 0, hingeAtStart: melhor.hingeAtStart, swingReversed: abreParaOLadoNegativo, nomesDaLargura: [nomeDoArco(melhor.arco)] };
        const [ini, fim] = aparadaNosColunetes(tampas, v.inicio, v.ux, v.uy, v.espessuraMm, 0, v.larguraMm);
        return ini > 0 || fim < v.larguraMm ? [{ ...porta, offsetMm: Math.round(ini), widthMm: Math.round(fim - ini) }] : porta;
      }
      // Porta de DUAS FOLHAS: um arco em cada ponta do buraco, cada raio ≈ metade da largura.
      const meiaFolha = (ponta: Ponto) => arcos.find((a) => !a.usado && a.varredura <= 120 && dist(a.c, ponta) <= meia && Math.abs(2 * a.raio - v.larguraMm) <= Math.max(150, 0.15 * v.larguraMm));
      const folhaIni = meiaFolha(v.inicio);
      const folhaFim = meiaFolha(v.fim);
      if (folhaIni && folhaFim && folhaIni !== folhaFim) {
        folhaIni.usado = true;
        folhaFim.usado = true;
        resumo.portas++;
        // Duas folhas de meia largura, dobradiças nas pontas, mesmo lado de abrir — é o que o CAD desenhou.
        const meiaLargura = Math.round(v.larguraMm / 2);
        const lado = local(folhaIni.meio).n < 0;
        return [
          { kind: 'door', offsetMm: 0, widthMm: meiaLargura, heightMm: alturaPorta, sillMm: 0, hingeAtStart: true, swingReversed: lado },
          { kind: 'door', offsetMm: meiaLargura, widthMm: Math.round(v.larguraMm) - meiaLargura, heightMm: alturaPorta, sillMm: 0, hingeAtStart: false, swingReversed: lado },
        ];
      }

      // VÁRIAS PORTAS NO MESMO BURACO (02/12/2026): duas portas de larguras diferentes lado a lado, com
      // um pilarete entre elas que não virou peça — 800 + 700 num buraco de 1,85 m na prancha do tipo.
      // Nenhum arco tem a largura do buraco nem a metade dela; sem isto o buraco caía nos traços das
      // folhas e virava "janela". Cada arco com a dobradiça e a folha fechada na reta do buraco vira a
      // sua porta, no lugar da folha; vale quando as folhas cobrem a maior parte do buraco.
      {
        const folhas = arcos
          .filter((a) => !a.usado && a.varredura <= 120 && a.raio < v.larguraMm)
          .map((a) => {
            const c = local(a.c);
            if (Math.abs(c.n) > meia || c.t < -meia || c.t > v.larguraMm + meia) return null;
            const fechada = a.pontas.map(local).find((q) => Math.abs(q.n) <= meia + 50 && q.t >= -meia && q.t <= v.larguraMm + meia);
            if (!fechada) return null;
            // A folha mede o RAIO a partir da dobradiça; a ponta do arco só diz para que lado ela fecha.
            const paraFrente = c.t <= fechada.t;
            const ini = paraFrente ? c.t : c.t - a.raio;
            return { a, t0: Math.max(0, ini), t1: Math.min(v.larguraMm, ini + a.raio), hingeAtStart: paraFrente };
          })
          .filter((f): f is NonNullable<typeof f> => !!f)
          .sort((x, y) => x.t0 - y.t0);
        const separadas = folhas.every((f, i) => i === 0 || f.t0 >= folhas[i - 1].t1 - 50);
        const cobertura = folhas.reduce((s, f) => s + (f.t1 - f.t0), 0);
        if (folhas.length >= 2 && separadas && cobertura >= 0.7 * v.larguraMm) {
          for (const f of folhas) f.a.usado = true;
          resumo.portas += folhas.length;
          return folhas.map((f) => ({
            kind: 'door' as const,
            offsetMm: Math.round(f.t0),
            widthMm: Math.round(f.t1 - f.t0),
            heightMm: alturaPorta,
            sillMm: 0,
            hingeAtStart: f.hingeAtStart,
            swingReversed: local(f.a.meio).n < 0,
          }));
        }
      }

      // ── Símbolo dentro do buraco, pela HIERARQUIA (ver `esquadriaDoTraco`) ──────
      // 1º o NOME de um bloco dentro da faixa da parede; 2º a camada dos traços paralelos que cobrem o
      // buraco. ⚠️ Só vale o que está DENTRO da faixa: a caixa larga de antes pegava o bloco de janela de
      // uma parede a 0,7 m dali e fazia "janela" de 4,3 m em cima de uma bancada (prancha do tipo).
      const faixa = v.espessuraMm / 2 + 50;
      const nomes = new Set<'correr' | 'porta' | 'janela'>();
      const janelaPeloNome: [number, number][] = [];
      let correrEscrito = false;
      const cobre: Record<'correr' | 'porta' | 'janela', [number, number][]> = { correr: [], porta: [], janela: [] };
      // Os nomes dos traços de CORRER do vão — de onde sai o modelo (embutida, deslizar, duas folhas).
      const nomesDeCorrer: { camada: string; bloco?: string }[] = [];
      // Os nomes dos traços de PORTA (de abrir ou de correr) do vão — de onde sai a largura escrita (04/12/2026).
      const nomesDaPorta: NomeDaPorta[] = [];
      // As camadas dos traços de JANELA do vão — só para dizer de onde veio (não mexe na largura, que é a do vão).
      const camadasDaJanela = new Set<string>();
      for (const s of tracos) {
        const la = local(s.a);
        const lb = local(s.b);
        if (Math.max(la.t, lb.t) < -50 || Math.min(la.t, lb.t) > v.larguraMm + 50) continue;
        const umaNaFaixa = Math.abs(la.n) <= faixa || Math.abs(lb.n) <= faixa;
        const asDuasNaFaixa = Math.abs(la.n) <= faixa && Math.abs(lb.n) <= faixa;
        if (!umaNaFaixa) continue;
        const tipo = esquadriaDoTraco(s);
        if (!tipo) continue;
        // O nome do bloco: a PORTA basta uma ponta dentro da parede (a folha desenhada aberta sai dela, a
        // partir do batente); a JANELA, o traço inteiro dentro (o bloco de janela de uma parede vizinha a
        // 0,7 m fazia "janela" de 4,3 m em cima de uma bancada).
        // A folha aberta sai do BATENTE: a ponta dentro da parede tem de estar numa ponta do vão (o bloco da
        // "PORTA - P4" vizinha encostava no MEIO de um vão de 4,3 m e o fazia porta de correr).
        // ...e a folha aberta tem o tamanho do vão (o traço do bloco de uma porta VIZINHA que encosta na
        // ponta deste vão não tem: "PORTA - P7 (2)" fazia porta onde é vão, 02/12/2026).
        const comprimento = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
        const folhaDoTamanho = comprimento >= 0.8 * v.larguraMm && comprimento <= 1.25 * v.larguraMm;
        const naPontaDoVao = (l: { t: number; n: number }) => folhaDoTamanho && Math.abs(l.n) <= faixa && (Math.abs(l.t) <= meia + 50 || Math.abs(l.t - v.larguraMm) <= meia + 50);
        // Ou a folha corre AO LONGO do vão, cobrindo parte dele — não um tracinho de tampa de 10 cm.
        const aoLongo = asDuasNaFaixa && Math.abs(s.ux * v.ux + s.uy * v.uy) >= 0.99985 && Math.abs(lb.t - la.t) >= 0.3 * v.larguraMm;
        const daPorta = aoLongo || naPontaDoVao(la) || naPontaDoVao(lb);
        if (s.bloco && (BLOCO_DE_PORTA.test(s.bloco) || nomeDeCorrer(s.bloco)) && tipo !== 'janela' && daPorta) {
          nomes.add(tipo);
          // O MODELO (0.110.0) sai só de traço DESTE vão: o bloco da porta ao lado que encosta na ponta não conta.
          if (tipo === 'correr') nomesDeCorrer.push({ camada: s.camada, bloco: s.bloco });
          nomesDaPorta.push({ camada: s.camada, bloco: s.bloco });
        }
        // Janela pelo nome: os traços do bloco, paralelos e dentro da parede, têm de COBRIR o vão (≥ 50%) —
        // um traço solto do bloco de uma janela vizinha fazia "janela" de 2,1 m onde é vão (J75, 02/12/2026).
        if (s.bloco && BLOCO_DE_JANELA.test(s.bloco) && tipo === 'janela' && asDuasNaFaixa && Math.abs(s.ux * v.ux + s.uy * v.uy) >= 0.99985) {
          janelaPeloNome.push([Math.max(0, Math.min(la.t, lb.t)), Math.min(v.larguraMm, Math.max(la.t, lb.t))]);
          camadasDaJanela.add(s.camada);
        }
        if (camadaDeCorrer(s.camada) || (s.bloco && nomeDeCorrer(s.bloco))) correrEscrito = true;
        if (!asDuasNaFaixa) continue;
        if (Math.abs(s.ux * v.ux + s.uy * v.uy) < 0.99985) continue; // ±1°
        const t0 = Math.max(0, Math.min(la.t, lb.t));
        const t1 = Math.min(v.larguraMm, Math.max(la.t, lb.t));
        if (t1 - t0 >= 50) {
          cobre[tipo].push([t0, t1]);
          if (tipo === 'correr') nomesDeCorrer.push({ camada: s.camada, ...(s.bloco ? { bloco: s.bloco } : {}) });
          if (tipo !== 'janela') nomesDaPorta.push({ camada: s.camada, ...(s.bloco ? { bloco: s.bloco } : {}) });
          else camadasDaJanela.add(s.camada);
        }
      }
      const janelaDoVao = (): AberturaLida => ({ ...janela(), ...(camadasDaJanela.size > 0 ? { camadasDaJanela: [...camadasDaJanela] } : {}) }) as ComNomes;
      const correr = (): AberturaLida => {
        resumo.correr++;
        return { kind: 'door', offsetMm: 0, widthMm: 0, heightMm: alturaPorta, sillMm: 0, correr: true, ...comModeloEscrito(nomesDeCorrer), nomesDaLargura: nomesDaPorta, ...(camadasDaFolha.size > 0 ? { camadasDaFolha: [...camadasDaFolha] } : {}) } as ComNomes & { correr: true };
      };
      const porta = (): AberturaLida => {
        // Porta escrita, mas larga demais para uma folha de abrir: é de correr (a "P12 - Porta" de 4 m).
        if (v.larguraMm > PORTA_ABRIR_MAX_MM * 1.2) {
          resumo.vaosLargosDemais++;
          return correr();
        }
        resumo.portas++;
        // O bloco de porta quase sempre traz o arco do giro dentro dele: dobradiça e lado.
        const doBloco = arcos.find((a) => !a.usado && (dist(a.c, v.inicio) <= meia || dist(a.c, v.fim) <= meia));
        if (doBloco) {
          doBloco.usado = true;
          return { kind: 'door', offsetMm: 0, widthMm: 0, heightMm: alturaPorta, sillMm: 0, hingeAtStart: dist(doBloco.c, v.inicio) <= dist(doBloco.c, v.fim), swingReversed: local(doBloco.meio).n < 0, nomesDaLargura: [...nomesDaPorta, nomeDoArco(doBloco)] } as ComNomes;
        }
        return { kind: 'door', offsetMm: 0, widthMm: 0, heightMm: alturaPorta, sillMm: 0, nomesDaLargura: nomesDaPorta } as ComNomes;
      };
      if (cobertura(janelaPeloNome) >= 0.5 * v.larguraMm) nomes.add('janela');
      // 1. O nome escrito.
      if (nomes.has('correr')) return correr();
      if (nomes.has('porta') && !nomes.has('janela')) return porta();
      if (nomes.has('janela')) {
        resumo.janelas++;
        return janelaDoVao();
      }
      // 2. A camada (ou, sem papéis, a geometria): traços paralelos cobrindo o buraco.
      const cobreBem = (lista: [number, number][]) => lista.length >= 2 && cobertura(lista) >= 0.6 * v.larguraMm;
      if (cobreBem(cobre.janela)) {
        resumo.janelas++;
        return janelaDoVao();
      }
      if (cobreBem([...cobre.correr, ...cobre.porta])) return correr();
      // "Correr" escrito (na camada ou no bloco): uma linha só cobrindo o vão basta — a porta de correr ao
      // lado da PT2, na prancha do tipo, é desenhada com uma linha na camada "PORTA DE CORRER".
      if (correrEscrito && cobre.correr.length >= 1 && cobertura(cobre.correr) >= 0.6 * v.larguraMm) return correr();

      // Porta de CORRER (P2.42): sem arco e sem vidro, mas com a folha desenhada rente à parede.
      // Vem DEPOIS da janela de propósito: um vão com vidro dentro é janela, mesmo que passe por ali
      // alguma linha da camada de portas — foi o que tirou 4 janelas do projeto real na primeira versão.
      if (deCorrer()) return correr();

      // ── Nada em cima: vão livre até o teto de hipótese ────────────────────
      // Parede atravessada no buraco (o outro lado do corredor): não há vão nenhum, são duas paredes.
      if (v.atravessada) return null;
      if (hip.vaoLivreMaxMm > 0 && v.larguraMm <= hip.vaoLivreMaxMm) {
        resumo.vaos++;
        return { kind: 'passage', offsetMm: 0, widthMm: 0, heightMm: alturaDaParedeMm, sillMm: 0 };
      }
      return null;
    },
  });

  // ── Arco NA PONTA da parede, contra o batente do canto (P2.40) ───────────
  //
  // ⚠️ A REGRA É: PRIMEIRO O VÃO, DEPOIS O ARCO. O arco diz que um vão é porta,
  // e para que lado ela abre — ele NÃO cria o vão. Até a P2.39 um arco em cima
  // de parede contínua abria uma porta com a largura do raio: nascia abertura
  // onde o desenho não tinha nenhuma, e na posição que o arco sugeria, não na
  // do vão (que não existia) — o defeito que o usuário viu em 23/09/2026.
  //
  // Sobra UM caso legítimo sem buraco entre trechos: a porta encostada num
  // CANTO. Ali o batente da dobradiça é a parede perpendicular, então só há
  // trecho colinear de um lado e não existe o que emendar — mas o vão existe no
  // desenho, entre a ponta da parede e a perpendicular. É esse vão que se abre,
  // e só quando a perpendicular está lá: sem ela, não há batente, e sem batente
  // não há vão.
  // ⚠️ EM PASSADAS (02/12/2026): o batente de uma porta no canto pode ser a parede que OUTRA porta no canto
  // ainda vai esticar — a porta ao lado da PT30 (prancha do tipo) tinha como batente a parede da própria
  // PT30, que só chegava ao canto depois. Repete enquanto alguma porta nova nascer; os contadores de
  // "arco sem vão/sem parede" valem só os da última passada.
  /**
   * A folha da porta desenhada a partir da dobradiça (um traço da camada/bloco de porta com uma ponta a até 10 cm
   * do centro do arco e o comprimento de uma folha desse raio): o comprimento dela, ou `null`.
   */
  const folhaDesenhada = (arco: ArcoDePorta): number | null => {
    let maior: number | null = null;
    for (const s of tracos) {
      if (!camadaDePorta(s.camada) && !(s.bloco && BLOCO_DE_PORTA.test(s.bloco))) continue;
      if (Math.min(dist(s.a, arco.c), dist(s.b, arco.c)) > 100) continue;
      const comp = dist(s.a, s.b);
      if (comp < arco.raio - 20 || comp - arco.raio > FOLHA_ALEM_DO_RAIO_MAX_MM) continue;
      // A folha sai da dobradiça na direção de uma PONTA do arco (a folha aberta ou a fechada): a de uma porta
      // vizinha, com a dobradiça perto mas aberta para outro lado, não conta.
      const [perto, longe] = dist(s.a, arco.c) <= dist(s.b, arco.c) ? [s.a, s.b] : [s.b, s.a];
      const alinhada = arco.pontas.some((q) => ((longe.x - perto.x) * (q.x - arco.c.x) + (longe.y - perto.y) * (q.y - arco.c.y)) / (comp * arco.raio || 1) >= 0.995);
      if (!alinhada) continue;
      if (maior === null || comp > maior) maior = comp;
    }
    return maior === null ? null : Math.round(maior);
  };

  // ── PORTA ENTRE DOIS COLUNETES (04/12/2026) ────────────────────────────────
  //
  // A porta desenhada numa linha SÓ DE COLUNETES: dois retângulos de uns centímetros, um encostado em cada parede
  // perpendicular, e a folha entre eles — sem parede própria naquela linha (curtos demais para parear). Na prancha
  // do tipo v2 a parede de 20 cm de cima terminava a 5 cm de onde a folha fecha (um lado do colunete estava na
  // camada dela): a porta no canto a tomava como a parede da porta, esticava-a até a de baixo — 17,5 cm fora da
  // linha, com 20 cm de espessura — e a largura saía do raio do arco (85,8 cm) em vez do vão (90).
  //
  // Evidência estreita: as duas TAMPAS (o lado do colunete virado para a porta) paralelas, do mesmo tamanho e
  // alinhadas; cada uma com uma parede logo atrás (até `COLUNETE_MAX_MM` + meia espessura); a distância entre
  // elas ≈ o raio do arco; a dobradiça numa e a folha fechada na outra; nenhuma parede já naquela linha. Nasce a
  // parede na linha dos colunetes, de eixo a eixo das paredes de trás, com a espessura deles e a porta de tampa
  // a tampa — o vão, como o usuário pediu: "Se não houver camada nomeada. Seguir a dimensão do vão."
  for (const arco of arcos) {
    if (arco.usado || arco.varredura > 120) continue;
    const distSegP = (q: Ponto, t: { a: Ponto; b: Ponto }) => {
      const dx = t.b.x - t.a.x;
      const dy = t.b.y - t.a.y;
      const l2 = dx * dx + dy * dy || 1;
      const k = Math.max(0, Math.min(1, ((q.x - t.a.x) * dx + (q.y - t.a.y) * dy) / l2));
      return Math.hypot(q.x - (t.a.x + k * dx), q.y - (t.a.y + k * dy));
    };
    const perto = tampas.filter((t) => t.L >= ESPESSURA_MIN_MM && t.L <= 300 && distSegP(arco.c, t) <= arco.raio * 1.3);
    type Achado = { A: (typeof tampas)[number]; d: Ponto; s: number; eA: Ponto; eB: Ponto; qA: ParedeComAberturas; erro: number };
    let melhor: Achado | null = null;
    /**
     * A parede atrás da tampa: paralela a ela, cruzando a reta `m + d·t` a até COLUNETE_MAX_MM + meia espessura — ou
     * a que está EM LINHA com a porta e termina na tampa (a tampa é a ponta dela: o toco do `tipo-limpa`, 14/12/2026).
     */
    const atras = (m: Ponto, d: Ponto): { q: ParedeComAberturas; e: Ponto } | null => {
      let achado: { q: ParedeComAberturas; e: Ponto; t: number } | null = null;
      for (const q of emendadas) {
        const Lq = Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y) || 1;
        const qx = (q.b.x - q.a.x) / Lq;
        const qy = (q.b.y - q.a.y) / Lq;
        if (Math.abs(qx * d.x + qy * d.y) >= 0.999) {
          // Em linha: o eixo passa pela tampa (dentro da meia espessura) e a ponta mais perto fica logo atrás dela.
          if (Math.abs((m.x - q.a.x) * -qy + (m.y - q.a.y) * qx) > q.espessuraMm / 2) continue;
          const ao = (p: Ponto) => (p.x - m.x) * d.x + (p.y - m.y) * d.y;
          const [perto, longe] = ao(q.a) <= ao(q.b) ? [q.a, q.b] : [q.b, q.a];
          const t = ao(perto);
          if (t < -5 || t > COLUNETE_MAX_MM || ao(longe) <= t) continue;
          const tt = Math.max(0, t);
          if (!achado || tt < achado.t) achado = { q, e: { x: m.x + d.x * tt, y: m.y + d.y * tt }, t: tt };
          continue;
        }
        if (Math.abs(qx * d.x + qy * d.y) > 0.1) continue;
        const seno = d.x * qy - d.y * qx;
        const t = ((q.a.x - m.x) * qy - (q.a.y - m.y) * qx) / seno;
        if (t <= 0 || t > COLUNETE_MAX_MM + q.espessuraMm / 2 + 5) continue;
        const e = { x: m.x + d.x * t, y: m.y + d.y * t };
        const tq = (e.x - q.a.x) * qx + (e.y - q.a.y) * qy;
        if (tq < -q.espessuraMm / 2 || tq > Lq + q.espessuraMm / 2) continue;
        if (!achado || t < achado.t) achado = { q, e, t };
      }
      return achado;
    };
    for (const A of perto) {
      for (const B of perto) {
        if (A === B || Math.abs(A.ux * B.ux + A.uy * B.uy) < 0.999 || Math.abs(A.L - B.L) > 10) continue;
        // B alinhada com A (as pontas dela caem sobre a extensão de A) e do lado de lá, a `s`.
        const tB = [B.a, B.b].map((q) => (q.x - A.a.x) * A.ux + (q.y - A.a.y) * A.uy);
        if (Math.min(...tB) < -10 || Math.max(...tB) > A.L + 10) continue;
        const sAssinado = (B.a.x - A.a.x) * -A.uy + (B.a.y - A.a.y) * A.ux;
        const s = Math.abs(sAssinado);
        if (Math.abs(s - arco.raio) > Math.max(150, 0.15 * arco.raio)) continue;
        const d = sAssinado > 0 ? { x: -A.uy, y: A.ux } : { x: A.uy, y: -A.ux };
        // A dobradiça numa tampa, a folha fechada na outra.
        const dobA = distSegP(arco.c, A);
        if (dobA > FOLGA_DOBRADICA_MM) continue;
        if (!arco.pontas.some((q) => distSegP(q, B) <= FOLGA_DOBRADICA_MM)) continue;
        const mA = { x: (A.a.x + A.b.x) / 2, y: (A.a.y + A.b.y) / 2 };
        const mB = { x: mA.x + d.x * s, y: mA.y + d.y * s };
        const trasA = atras(mA, { x: -d.x, y: -d.y });
        const trasB = atras(mB, d);
        if (!trasA || !trasB || trasA.q === trasB.q) continue;
        const erro = Math.abs(s - arco.raio) + dobA;
        if (!melhor || erro < melhor.erro) melhor = { A, d, s, eA: trasA.e, eB: trasB.e, qA: trasA.q, erro };
      }
    }
    if (!melhor) continue;
    const { A, d, s, eA, eB, qA } = melhor;
    const espessura = Math.round(A.L);
    const L = Math.hypot(eB.x - eA.x, eB.y - eA.y);
    // Já existe parede nessa linha: o vão é de outro caminho (buraco entre trechos), não daqui.
    const jaTem = emendadas.some((w) => {
      const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
      const wx = (w.b.x - w.a.x) / Lw;
      const wy = (w.b.y - w.a.y) / Lw;
      if (Math.abs(wx * d.x + wy * d.y) < 0.99) return false;
      if (Math.abs((eA.x - w.a.x) * -wy + (eA.y - w.a.y) * wx) >= (w.espessuraMm + espessura) / 2 - 10) return false;
      const t = (q: Ponto) => (q.x - w.a.x) * wx + (q.y - w.a.y) * wy;
      return Math.min(Math.max(t(eA), t(eB)), Lw) - Math.max(Math.min(t(eA), t(eB)), 0) > 0.3 * L;
    });
    if (jaTem) continue;
    const offsetMm = Math.round((A.a.x + A.b.x) / 2 * d.x + (A.a.y + A.b.y) / 2 * d.y - (eA.x * d.x + eA.y * d.y));
    arco.usado = true;
    resumo.portas++;
    // A porta, em coordenadas do plano: começa na tampa A e vai `s` no sentido d.
    const ini = { x: eA.x + d.x * offsetMm, y: eA.y + d.y * offsetMm };
    const fim = { x: ini.x + d.x * s, y: ini.y + d.y * s };
    /** A porta numa parede `w`: offset/dobradiça/lado medidos no sentido de `w` (a dobradiça está na tampa A = `ini`). */
    const portaEm = (w: { a: Ponto; b: Ponto }): ComNomes => {
      const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
      const wx = (w.b.x - w.a.x) / Lw;
      const wy = (w.b.y - w.a.y) / Lw;
      const t = (q: Ponto) => (q.x - w.a.x) * wx + (q.y - w.a.y) * wy;
      const lado = (arco.meio.x - arco.c.x) * -wy + (arco.meio.y - arco.c.y) * wx < 0;
      return { kind: 'door', offsetMm: Math.round(Math.min(t(ini), t(fim))), widthMm: Math.round(s), heightMm: alturaPorta, sillMm: 0, hingeAtStart: t(ini) <= t(fim), swingReversed: lado, nomesDaLargura: [nomeDoArco(arco)] };
    };
    // Já há parede da MESMA espessura nessa linha encostando no trecho (a porta do outro lado de um pilarete ou de
    // uma parede que cruza — o print dos itens 11–12 do tipo): é uma parede só, com as duas portas. Estica a que
    // existe em vez de nascer outra por cima.
    const irma = emendadas.find((w) => {
      const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
      const wx = (w.b.x - w.a.x) / Lw;
      const wy = (w.b.y - w.a.y) / Lw;
      if (Math.abs(w.espessuraMm - espessura) > 10) return false;
      if (Math.abs(wx * d.x + wy * d.y) < 0.999 || Math.abs((eA.x - w.a.x) * -wy + (eA.y - w.a.y) * wx) > 5) return false;
      const t = (q: Ponto) => (q.x - w.a.x) * wx + (q.y - w.a.y) * wy;
      return Math.max(t(eA), t(eB)) >= -5 && Math.min(t(eA), t(eB)) <= Lw + 5;
    });
    if (irma) {
      const Lw = Math.hypot(irma.b.x - irma.a.x, irma.b.y - irma.a.y) || 1;
      const wx = (irma.b.x - irma.a.x) / Lw;
      const wy = (irma.b.y - irma.a.y) / Lw;
      const t = (q: Ponto) => (q.x - irma.a.x) * wx + (q.y - irma.a.y) * wy;
      const t0 = Math.min(0, t(eA), t(eB));
      const t1 = Math.max(Lw, t(eA), t(eB));
      const a0 = { ...irma.a };
      irma.a = { x: Math.round(a0.x + wx * t0), y: Math.round(a0.y + wy * t0) };
      irma.b = { x: Math.round(a0.x + wx * t1), y: Math.round(a0.y + wy * t1) };
      irma.comprimentoMm = Math.round(t1 - t0);
      irma.aberturas = [...irma.aberturas.map((ab) => ({ ...ab, offsetMm: Math.round(ab.offsetMm - t0) })), portaEm(irma)].sort((x, y) => x.offsetMm - y.offsetMm);
      continue;
    }
    const nova: ParedeComAberturas = {
      ...qA,
      a: { x: Math.round(eA.x), y: Math.round(eA.y) },
      b: { x: Math.round(eB.x), y: Math.round(eB.y) },
      espessuraMm: espessura,
      comprimentoMm: Math.round(L),
      aberturas: [],
    };
    nova.aberturas = [portaEm(nova)];
    emendadas.push(nova);
  }

  const semVaoAntes = resumo.arcosSemVao;
  const semParedeAntes = resumo.arcosSemParede;
  for (let passada = 0, nasceu = true; nasceu && passada < 4; passada++) {
  nasceu = false;
  resumo.arcosSemVao = semVaoAntes;
  resumo.arcosSemParede = semParedeAntes;
  for (const arco of arcos) {
    if (arco.usado || arco.varredura > 120) continue;
    // ⚠️ TODAS as candidatas, em ordem de custo: a melhor pode não ter batente e a segunda ter — duas
    // paredes alinhadas de espessuras diferentes (200 em cima, 150 embaixo), com a porta entre elas:
    // escolhia a de 200, sem batente, e desistia (02/12/2026, a porta ao lado da PT30).
    type Candidata = { p: ParedeComAberturas; tC: number; tE: number; n: number; L: number; custo: number };
    const candidatas: Candidata[] = [];
    /** Alguma parede passa pelo centro do arco? Distingue "longe de tudo" de "em parede sem vão". */
    let emAlgumaParede = false;
    for (const p of emendadas) {
      const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) || 1;
      const ux = (p.b.x - p.a.x) / L;
      const uy = (p.b.y - p.a.y) / L;
      const nx = -uy;
      const ny = ux;
      const meia = p.espessuraMm / 2 + FOLGA_DOBRADICA_MM;
      const nC = (arco.c.x - p.a.x) * nx + (arco.c.y - p.a.y) * ny;
      if (Math.abs(nC) > meia) continue;
      {
        const t = (arco.c.x - p.a.x) * ux + (arco.c.y - p.a.y) * uy;
        if (t >= -FOLGA_DOBRADICA_MM && t <= L + FOLGA_DOBRADICA_MM) emAlgumaParede = true;
      }
      const tC = (arco.c.x - p.a.x) * ux + (arco.c.y - p.a.y) * uy;
      // A ponta da folha fechada está encostada na mesma reta, a um raio do centro.
      const fechada = arco.pontas.find((q) => Math.abs((q.x - p.a.x) * nx + (q.y - p.a.y) * ny) <= meia + 50);
      if (!fechada) continue;
      const tE = (fechada.x - p.a.x) * ux + (fechada.y - p.a.y) * uy;
      const t0 = Math.min(tC, tE);
      const t1 = Math.max(tC, tE);
      // SÓ o vão que sai por uma ponta da parede: dentro dela não há vão nenhum (a parede é contínua ali).
      const folga = arco.raio + FOLGA_DOBRADICA_MM;
      const saiPorA = t0 < -50 && t1 <= L + 50 && t0 >= -folga;
      const saiPorB = t1 > L + 50 && t0 >= -50 && t1 <= L + folga;
      if (!saiPorA && !saiPorB) continue;
      // E uma ponta do arco (a folha fechada OU a dobradiça) tem de estar na ponta da parede — é o outro
      // batente do vão. A dobradiça do lado da parede, com a folha fechando contra a perpendicular,
      // ficava de fora (02/12/2026, prancha do tipo: as portas dos dois lados de um pilarete).
      const folhaNaPonta = saiPorA ? Math.abs(tE) <= 50 : Math.abs(tE - L) <= 50;
      const dobradicaNaPonta = saiPorA ? Math.abs(tC) <= 50 : Math.abs(tC - L) <= 50;
      if (!folhaNaPonta && !dobradicaNaPonta) continue;
      const nMeio = (arco.meio.x - p.a.x) * nx + (arco.meio.y - p.a.y) * ny;
      // A leitura clássica (folha fechando na ponta) vence sempre; a da dobradiça na ponta só sem ela.
      const custo = (saiPorA ? -t0 : t1 - L) + Math.abs(nC) + (folhaNaPonta ? 0 : 1e6);
      candidatas.push({ p, tC, tE, n: nMeio, L, custo });
    }
    if (!candidatas.length) {
      // Em cima de uma parede, mas sem vão ali; ou longe de qualquer parede (paisagismo, carimbo).
      if (emAlgumaParede) resumo.arcosSemVao++;
      else resumo.arcosSemParede++;
      continue;
    }
    /** O BATENTE: uma parede que cruza a reta no fim do vão. Sem ela, o vão não existe — e a porta não nasce. */
    const temBatente = (h: Candidata) => {
      const t0 = Math.min(h.tC, h.tE);
      const t1 = Math.max(h.tC, h.tE);
      const ext0 = t0 < 0 ? Math.round(-t0) : 0;
      const ext1 = t1 > h.L ? Math.round(t1 - h.L) : 0;
      const ux = (h.p.b.x - h.p.a.x) / h.L;
      const uy = (h.p.b.y - h.p.a.y) / h.L;
      const pontaDoVao = ext0
        ? { x: h.p.a.x - ux * ext0, y: h.p.a.y - uy * ext0 }
        : { x: h.p.b.x + ux * ext1, y: h.p.b.y + uy * ext1 };
      return emendadas.some((o) => {
        if (o === h.p) return false;
        const Lo = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y) || 1;
        const ox = (o.b.x - o.a.x) / Lo;
        const oy = (o.b.y - o.a.y) / Lo;
        // Perpendicular (ou pelo menos não paralela) e passando pela ponta do vão.
        if (Math.abs(ox * ux + oy * uy) > 0.5) return false;
        const t = (pontaDoVao.x - o.a.x) * ox + (pontaDoVao.y - o.a.y) * oy;
        const n = Math.abs((pontaDoVao.x - o.a.x) * -oy + (pontaDoVao.y - o.a.y) * ox);
        // A perpendicular pode ainda terminar um pouco antes da reta desta parede: o canto entre elas só
        // fecha depois (`acabarJuncoes`). Meia espessura desta parede além da folga (a parede da PT30 parava
        // 16,8 cm antes, na prancha do tipo).
        const alcance = FOLGA_DOBRADICA_MM + h.p.espessuraMm / 2;
        return t >= -alcance && t <= Lo + alcance && n <= o.espessuraMm / 2 + FOLGA_DOBRADICA_MM;
      });
    };
    const hospedeira = candidatas.sort((x, y) => x.custo - y.custo).find(temBatente);
    if (!hospedeira) {
      resumo.arcosSemVao++;
      continue;
    }
    const { p, L, tC, tE } = hospedeira;
    // A FOLHA DESENHADA (04/12/2026): a família de bloco do tipo v2 desenha a folha de 90 e o arco de 85,8 com o
    // centro 4 cm fora da quina — a folha (e o vão) é a medida, o arco não. Vale a folha que sai da dobradiça,
    // até `FOLHA_ALEM_DO_RAIO_MAX_MM` além do raio; sem folha desenhada, o raio, como sempre.
    const folha = folhaDesenhada(arco);
    let t0 = Math.min(tC, tE);
    let t1 = Math.max(tC, tE);
    if (folha !== null && folha > t1 - t0) {
      if (t1 > L) t1 = t0 + folha;
      else if (t0 < 0) t0 = t1 - folha;
    }
    const ext0 = t0 < 0 ? Math.round(-t0) : 0;
    const ext1 = t1 > L ? Math.round(t1 - L) : 0;
    const ux = (p.b.x - p.a.x) / L;
    const uy = (p.b.y - p.a.y) / L;
    const novoL = Math.round(L) + ext0 + ext1;
    const offsetBruto = Math.max(0, Math.round(t0) + ext0);
    // O colunete entre a folha e a perpendicular (PT51 do tipo: a dobradiça desenhada na face da
    // parede, por cima do colunete de 5 cm) — a porta para na tampa dele.
    const [iniP, fimP] = aparadaNosColunetes(tampas, p.a, ux, uy, p.espessuraMm, offsetBruto - ext0, offsetBruto - ext0 + Math.min(Math.round(folha ?? arco.raio), novoL - offsetBruto));
    const offsetMm = Math.round(iniP) + ext0;
    const widthMm = Math.round(fimP - iniP);
    if (widthMm < hip.vaoMinMm) continue;
    if (p.aberturas.some((ab) => ab.offsetMm + ext0 < offsetMm + widthMm && offsetMm < ab.offsetMm + ext0 + ab.widthMm)) continue;
    if (ext0) {
      p.a = { x: Math.round(p.a.x - ux * ext0), y: Math.round(p.a.y - uy * ext0) };
      for (const ab of p.aberturas) ab.offsetMm += ext0;
    }
    if (ext1) p.b = { x: Math.round(p.b.x + ux * ext1), y: Math.round(p.b.y + uy * ext1) };
    p.comprimentoMm = novoL;
    arco.usado = true;
    resumo.portas++;
    resumo.portasNoCanto++;
    nasceu = true;
    p.aberturas.push({ kind: 'door', offsetMm, widthMm, heightMm: alturaPorta, sillMm: 0, hingeAtStart: tC <= tE, swingReversed: hospedeira.n < 0, nomesDaLargura: [nomeDoArco(arco)] } as ComNomes);
    p.aberturas.sort((x, y) => x.offsetMm - y.offsetMm);
  }
  }

  // ── Tocos de batente atravessados na parede ──────────────────────────────
  //
  // As duas linhas de batente de um pilarete entre duas portas (350 mm uma da
  // outra, 150 mm de comprimento) PAREIAM como se fossem parede: um toco mais
  // largo que comprido, atravessado dentro do corpo da parede emendada (ou do
  // vão). Existia antes desta fase, solto; agora que o pilarete e as portas
  // viraram uma parede só, o toco é um traço cruzado dentro dela. Sai o que é
  // mais largo que comprido e tem o centro dentro do corpo de outra parede.
  const tocos = new Set<ParedeComAberturas>();
  for (const t of emendadas) {
    if (t.comprimentoMm > t.espessuraMm) continue;
    const cx = (t.a.x + t.b.x) / 2;
    const cy = (t.a.y + t.b.y) / 2;
    for (const p of emendadas) {
      if (p === t || p.comprimentoMm <= p.espessuraMm) continue;
      const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) || 1;
      const ux = (p.b.x - p.a.x) / L;
      const uy = (p.b.y - p.a.y) / L;
      const n = Math.abs((cx - p.a.x) * -uy + (cy - p.a.y) * ux);
      if (n > p.espessuraMm / 2) continue;
      const tt = (cx - p.a.x) * ux + (cy - p.a.y) * uy;
      if (tt >= -50 && tt <= L + 50) {
        tocos.add(t);
        break;
      }
    }
  }
  resumo.tocosDeBatente = tocos.size;

  // ── Janela pelo SÍMBOLO, em parede contínua (P2.41) ──────────────────────
  //
  // A porta precisa do vão desenhado (P2.40) porque o arco não diz onde ele
  // começa nem termina. A JANELA é outra coisa: o símbolo — as duas ou mais
  // linhas de vidro — atravessa o vão de ponta a ponta, e a extensão delas É a
  // largura da abertura, medida, não suposta. Por isso aqui a janela pode
  // nascer sem buraco entre trechos: quando o desenhista não interrompeu as
  // faces da parede e desenhou a esquadria por cima.
  //
  // ⚠️ SÓ COM O NOME DECLARANDO. Bancada, armário e degrau também são traços
  // paralelos dentro da parede; o que separa a janela deles é a camada (ou o
  // bloco) se chamar janela/window/esquadria. Sem esse nome, não se abre nada —
  // o preço de errar aqui é um buraco na parede de quem confiou no importador.
  if (hip.reconhecerSimbolos) {
    for (const p of emendadas) {
      const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) || 1;
      const ux = (p.b.x - p.a.x) / L;
      const uy = (p.b.y - p.a.y) / L;
      const nx = -uy;
      const ny = ux;
      const faixa = p.espessuraMm / 2 + 50;
      const intervalos: [number, number][] = [];
      for (const t of tracos) {
        if (!camadaDeJanela(t.camada) && !(t.bloco && NOME_DE_JANELA.test(t.bloco))) continue;
        if (Math.abs(t.ux * ux + t.uy * uy) < 0.99985) continue;
        const na = (t.a.x - p.a.x) * nx + (t.a.y - p.a.y) * ny;
        const nb = (t.b.x - p.a.x) * nx + (t.b.y - p.a.y) * ny;
        if (Math.abs(na) > faixa || Math.abs(nb) > faixa) continue;
        const ta = (t.a.x - p.a.x) * ux + (t.a.y - p.a.y) * uy;
        const tb = (t.b.x - p.a.x) * ux + (t.b.y - p.a.y) * uy;
        const t0 = Math.max(0, Math.min(ta, tb));
        const t1 = Math.min(L, Math.max(ta, tb));
        if (t1 - t0 < hip.vaoMinMm) continue;
        intervalos.push([t0, t1]);
      }
      if (intervalos.length < 2) continue;
      // Traços que se tocam são a MESMA esquadria; um espaço entre eles separa duas janelas.
      intervalos.sort((a, b) => a[0] - b[0]);
      const grupos: { ini: number; fim: number; quantos: number }[] = [];
      let atual = { ini: intervalos[0][0], fim: intervalos[0][1], quantos: 1 };
      for (const [a, b] of intervalos.slice(1)) {
        if (a > atual.fim + 100) {
          grupos.push(atual);
          atual = { ini: a, fim: b, quantos: 1 };
        } else {
          atual.fim = Math.max(atual.fim, b);
          atual.quantos++;
        }
      }
      grupos.push(atual);
      for (const g of grupos) {
        if (g.quantos < 2) continue;
        const largura = Math.round(g.fim - g.ini);
        const offsetMm = Math.round(g.ini);
        if (largura < JANELA_MIN_MM || largura > JANELA_MAX_MM) {
          resumo.simbolosDeJanelaIgnorados++;
          continue;
        }
        // Onde já há abertura (o caminho do vão, que é o preferido), não se mexe.
        if (p.aberturas.some((ab) => ab.offsetMm < offsetMm + largura && offsetMm < ab.offsetMm + ab.widthMm)) continue;
        const sill = Math.min(hip.janelaPeitorilMm, Math.max(0, alturaDaParedeMm - 1));
        p.aberturas.push({ kind: 'window', offsetMm, widthMm: largura, heightMm: Math.max(1, Math.min(hip.janelaAlturaMm, alturaDaParedeMm - sill)), sillMm: sill });
        p.aberturas.sort((x, y) => x.offsetMm - y.offsetMm);
        resumo.janelas++;
        resumo.janelasPeloSimbolo++;
      }
    }
  }

  // ⚠️ PEÇA FINA DENTRO DO CORPO de outra, já emendada (02/12/2026): os dois traços do caixilho de uma
  // janela desenhada como bloco NA camada de parede pareiam em duas "paredes" de 60 mm por cima da
  // parede da janela — com janela própria e as pontas soltas, as "colunetes" do print. Antes da emenda
  // a parede da janela ainda está em dois pedaços (um de cada lado do vão) e não cobre a peça; agora cobre.
  // (Tirar os traços do bloco do pareamento não serve: na prefeitura o mesmo bloco desenha as faces
  // de verdade dos trechos ao lado da janela, e a parede sumia junto.)
  const descartadas = descartarFaixasColadas(emendadas.filter((p) => !tocos.has(p)));
  // ESQUADREJAR (09/12/2026) — aqui, e não antes: as aberturas já estão presas às paredes (o giro mantém o lugar
  // delas ao longo do eixo) e os pedaços de cada lado do vão já foram emendados. Logo depois, o fechamento das
  // junções religa o que o giro tiver afastado.
  const esquadro = opcoes?.esquadrejarGraus ? esquadrejarParedes(descartadas, opcoes.esquadrejarGraus) : null;
  const limpas = esquadro
    ? esquadro.paredes.map((p, i) => {
        const d = esquadro.deslocamentoDeA[i];
        if (!d) return p;
        const L = Math.round(Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y));
        return { ...p, aberturas: p.aberturas.map((ab) => ({ ...ab, offsetMm: Math.round(ab.offsetMm - d) })).filter((ab) => ab.offsetMm >= 0 && ab.offsetMm + ab.widthMm <= L) };
      })
    : descartadas;
  const nosCantos = vaosNoCanto(acabarJuncoes(limpas, resumo), alturaDaParedeMm, resumo, {
    tracos: tracos.flatMap((s) => {
      const esq = esquadriaDoTraco(s);
      if (!esq) return [];
      const peloNome = !!s.bloco && (BLOCO_DE_PORTA.test(s.bloco) || BLOCO_DE_JANELA.test(s.bloco) || nomeDeCorrer(s.bloco));
      return [{ ...s, esq, peloNome }];
    }),
    janela,
    alturaPorta,
    tampas,
    vaoLivreMaxMm: hip.vaoLivreMaxMm,
    linhas: hip.reconhecerSimbolos ? leitura.segmentos.map((q) => ({ a: { x: q.a.x * mmPorUnidade, y: q.a.y * mmPorUnidade }, b: { x: q.b.x * mmPorUnidade, y: q.b.y * mmPorUnidade } })) : [],
  });
  // As paredes que `vaosNoCanto` cria (a da janela até a parede, 04/12/2026: J67 do tipo v3) chegam DEPOIS do
  // fechamento de cantos: as pontas que param na face delas ficavam soltas. Segunda passada, depois de cortar
  // o lado aberto dos recuos (que só se reconhece com as paredes das janelas já de pé).
  // Duas vezes: fechar um canto pode transformar a ponta vizinha num T na face (a horizontal da J67, esticada
  // até a vertical de 14 cm, passa a ter a de 20 cm encostada na face) — e o encosto roda antes do canto.
  let acabadas = cortarLadosAbertos(nosCantos, resumo);
  for (let passada = 0; passada < 2; passada++) {
    const r = { encostadas: 0, pontasSoltas: 0, cantosFechados: 0 };
    acabadas = acabarJuncoes(acabadas, r);
    resumo.encostadas += r.encostadas;
    resumo.cantosFechados += r.cantosFechados;
  }
  const finais = ladoDasFolhasDeCorrer(aplicarLarguraDoNome(colunetesNasPontas(portasEntreParedes(acabadas, arcos, alturaPorta, resumo), resumo), resumo));
  // As PONTAS SOLTAS que o painel anuncia são contadas no resultado final (revisão de 04/12/2026): cortar o lado
  // aberto cria pontas e as passadas seguintes fecham cantos, e o acumulado das etapas descontava o que nunca
  // tinha somado ("todas encostam" no tipo v3, com 19 soltas). Mesma regra da bolinha do editor: ponta que não
  // toca o eixo de outra parede.
  resumo.pontasSoltas = contarPontasSoltas(finais);
  return esquadro ? { paredes: finais, resumo, esquadro: { esquadrejadas: esquadro.esquadrejadas, foraDoLimite: esquadro.foraDoLimite } } : { paredes: finais, resumo };
}

/** Pontas que não tocam (a `DEFAULT_TOLERANCE_MM`) o eixo de nenhuma outra parede — a bolinha âmbar do editor. */
function contarPontasSoltas(paredes: readonly { a: Ponto; b: Ponto }[]): number {
  const toca = (q: Ponto, i: number) =>
    paredes.some((o, j) => {
      if (j === i) return false;
      const dx = o.b.x - o.a.x;
      const dy = o.b.y - o.a.y;
      const t = Math.max(0, Math.min(1, ((q.x - o.a.x) * dx + (q.y - o.a.y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(q.x - o.a.x - t * dx, q.y - o.a.y - t * dy) <= DEFAULT_TOLERANCE_MM;
    });
  return paredes.reduce((n, p, i) => n + (toca(p.a, i) ? 0 : 1) + (toca(p.b, i) ? 0 : 1), 0);
}

// ── COLUNETE NA PONTA DA PORTA (02/12/2026) ──────────────────────────────────
//
// Porta encostada numa parede que passa, com um colunete de 2 a 10 cm entre o batente e a face dela.
// O colunete é curto demais para parear: a parede da porta terminava no batente — com a porta
// encostada na ponta, a 5 a 18 cm da perpendicular — e o canto ficava aberto (PT54, PT53, PT15, PT59
// e PT41 do tipo: "colunete não conectado" / "não gerado"). Quando o colunete chega a parear, vira um
// toco solto de 10 × 10 cm fora do lugar (PT9: "colunete com dimensões erradas").
//
// Evidência estreita: a ponta está SOLTA, uma abertura ENCOSTA nela (abertura terminando na ponta de
// uma parede não existe — há sempre um batente), e há uma perpendicular passando logo à frente (até a
// meia espessura dela + `COLUNETE_MAX_MM`). A ponta vai ao eixo da perpendicular — o trecho a mais é
// o colunete. E o toco miúdo inteiro dentro do corpo de outra parede (o colunete pareado de través) sai.
const COLUNETE_MAX_MM = 200;
/** A folha desenhada vale até isto além do raio do arco (o bloco do tipo v2: 4,2 cm). Mais que isso não é a folha. */
const FOLHA_ALEM_DO_RAIO_MAX_MM = 100;
/** O colunete mais largo que se apara de dentro de uma porta. */
const COLUNETE_LARGURA_MAX_MM = 150;

/**
 * COLUNETE DENTRO DA PORTA (02/12/2026). O colunete do lado da fechadura ou da dobradiça é um retângulo
 * de uns centímetros na camada de parede, fino demais para parear: a porta ia da face de uma parede à
 * outra e comia o colunete (PT51 do tipo: porta de 74,6 cm, a dobradiça desenhada por cima do colunete
 * de 5 cm — o vão é de 70). A TAMPA do colunete é um traço da camada de parede atravessando a espessura
 * dentro do vão, a até `COLUNETE_LARGURA_MAX_MM` de uma ponta dele: a porta para ali, o resto é parede.
 * `t0`/`t1` e o resultado são medidos de `origem` ao longo de (`ux`, `uy`).
 */
function aparadaNosColunetes(
  tampas: readonly { a: Ponto; b: Ponto; ux: number; uy: number }[],
  origem: Ponto,
  ux: number,
  uy: number,
  espessuraMm: number,
  t0: number,
  t1: number,
): [number, number] {
  let ini = t0;
  let fim = t1;
  for (const s of tampas) {
    if (Math.abs(s.ux * ux + s.uy * uy) > 0.02) continue;
    const na = -(s.a.x - origem.x) * uy + (s.a.y - origem.y) * ux;
    const nb = -(s.b.x - origem.x) * uy + (s.b.y - origem.y) * ux;
    if (Math.max(Math.abs(na), Math.abs(nb)) > espessuraMm / 2 + 5 || Math.abs(na - nb) < 0.8 * espessuraMm) continue;
    const t = ((s.a.x + s.b.x) / 2 - origem.x) * ux + ((s.a.y + s.b.y) / 2 - origem.y) * uy;
    if (t <= t0 + 15 || t >= t1 - 15) continue;
    if (t - t0 <= COLUNETE_LARGURA_MAX_MM) ini = Math.max(ini, t);
    else if (t1 - t <= COLUNETE_LARGURA_MAX_MM) fim = Math.min(fim, t);
  }
  return [ini, fim];
}
/**
 * LADO DA FOLHA RECOLHIDA (04/12/2026, PC17 do tipo v3): a porta de deslizar e a embutida recolhem a folha ao
 * longo da parede; quando o lado que nasceu (a ponta `a`, por padrão) não cabe — sai da parede, cobre outra
 * abertura, passa por outra parede — e o outro cabe, a folha vai para o outro (`ladoQueCabeDaFolha`, a mesma
 * regra do editor). Roda no fim, com as larguras e as paredes finais. A de duas folhas corre no próprio vão.
 */
function ladoDasFolhasDeCorrer(paredes: ParedeComAberturas[]): ParedeComAberturas[] {
  const todas = paredes.map((p) => ({ a: p.a, b: p.b, thicknessMm: p.espessuraMm }));
  return paredes.map((p, i) => ({
    ...p,
    aberturas: p.aberturas.map((ab) => {
      const lida = ab as AberturaLida & { correr?: boolean; modeloEscrito?: ModeloDeCorrer };
      if (!lida.correr) return ab;
      const modelo = modeloDaCorrerImportada(lida);
      if (modelo === 'correr') return ab;
      const atual = { hingeAtStart: ab.hingeAtStart ?? true, swingReversed: ab.swingReversed ?? false };
      const lado = ladoQueCabeDaFolha(todas[i], { offsetMm: ab.offsetMm, widthMm: ab.widthMm, ...atual, embutida: modelo === 'embutida' }, p.aberturas.filter((o) => o !== ab), todas.filter((_, j) => j !== i));
      return lado.hingeAtStart === atual.hingeAtStart && lado.swingReversed === atual.swingReversed ? ab : { ...ab, ...lado };
    }),
  }));
}
/** Toco que é só um colunete pareado: as duas medidas de colunete. */
const TOCO_DE_COLUNETE_MAX_MM = 250;

function colunetesNasPontas(paredes: ParedeComAberturas[], resumo: Pick<ResumoDeEsquadrias, 'pontasSoltas'>): ParedeComAberturas[] {
  const saida = paredes.map((p) => ({ ...p, a: { ...p.a }, b: { ...p.b }, aberturas: p.aberturas.map((ab) => ({ ...ab })) }));
  const eixo = (p: ParedeComAberturas) => {
    const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) || 1;
    return { ux: (p.b.x - p.a.x) / L, uy: (p.b.y - p.a.y) / L, L };
  };
  const distSeg = (q: Ponto, a: Ponto, b: Ponto) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0;
    return Math.hypot(q.x - (a.x + t * dx), q.y - (a.y + t * dy));
  };
  const miuda = (p: ParedeComAberturas) => eixo(p).L <= TOCO_DE_COLUNETE_MAX_MM && p.espessuraMm <= TOCO_DE_COLUNETE_MAX_MM;
  // O toco miúdo não conta: é justamente o colunete que ficou de fora.
  const solta = (i: number, q: Ponto) => saida.every((o, j) => j === i || miuda(o) || distSeg(q, o.a, o.b) > o.espessuraMm / 2 + 5);
  saida.forEach((p, i) => {
    if (miuda(p) || !p.aberturas.length) return;
    for (const lado of ['a', 'b'] as const) {
      const { ux, uy, L } = eixo(p);
      const encosta = lado === 'a' ? p.aberturas.some((ab) => ab.offsetMm <= 15) : p.aberturas.some((ab) => ab.offsetMm + ab.widthMm >= L - 15);
      const E = p[lado];
      if (!encosta || !solta(i, E)) continue;
      const dx = lado === 'b' ? ux : -ux;
      const dy = lado === 'b' ? uy : -uy;
      let tc = Infinity;
      saida.forEach((q, j) => {
        if (j === i || miuda(q)) return;
        const eq = eixo(q);
        const seno = dx * eq.uy - dy * eq.ux;
        if (Math.abs(seno) < 0.9) return;
        const t = ((q.a.x - E.x) * eq.uy - (q.a.y - E.y) * eq.ux) / seno;
        if (t <= 0 || t > q.espessuraMm / 2 / Math.abs(seno) + COLUNETE_MAX_MM) return;
        const tq = (E.x + dx * t - q.a.x) * eq.ux + (E.y + dy * t - q.a.y) * eq.uy;
        if (tq < -q.espessuraMm / 2 || tq > eq.L + q.espessuraMm / 2) return;
        tc = Math.min(tc, t);
      });
      if (!Number.isFinite(tc)) continue;
      const antes = { ...p.a };
      p[lado] = { x: Math.round(E.x + dx * tc), y: Math.round(E.y + dy * tc) };
      const novo = eixo(p);
      if (lado === 'a') {
        const desloc = (p.a.x - antes.x) * novo.ux + (p.a.y - antes.y) * novo.uy;
        p.aberturas = p.aberturas.map((ab) => ({ ...ab, offsetMm: Math.round(ab.offsetMm - desloc) }));
      }
      p.comprimentoMm = Math.round(novo.L);
      resumo.pontasSoltas = Math.max(0, resumo.pontasSoltas - 1);
    }
  });
  // O toco miúdo, sem abertura, INTEIRO dentro do corpo de outra parede (até 3 cm além da face) é o
  // próprio colunete pareado de través (PT9 do tipo: 10 × 10 cm saindo 2,5 cm da face da parede
  // contínua). Toco que passa da ponta da outra é batente de verdade, e fica.
  const dentro = (t: ParedeComAberturas, o: ParedeComAberturas) => {
    const et = eixo(t);
    const eo = eixo(o);
    const m = t.espessuraMm / 2;
    return [t.a, t.b].every((q) =>
      [-1, 1].every((s) => {
        const c = { x: q.x - et.uy * m * s, y: q.y + et.ux * m * s };
        const tt = (c.x - o.a.x) * eo.ux + (c.y - o.a.y) * eo.uy;
        const n = Math.abs(-(c.x - o.a.x) * eo.uy + (c.y - o.a.y) * eo.ux);
        return tt >= -5 && tt <= eo.L + 5 && n <= o.espessuraMm / 2 + 30;
      }),
    );
  };
  return saida.filter((t) => !miuda(t) || t.aberturas.length > 0 || !saida.some((o) => o !== t && !miuda(o) && dentro(t, o)));
}
// ── VÃO NO CANTO SEM ARCO (02/12/2026) ───────────────────────────────────────
//
// Porta encostada num canto, numa prancha que não desenha a folha (a da prefeitura não tem camada
// de porta nem arco nenhum): a parede para no batente, e do outro lado do vão sobra só o "quadrado"
// do batente do canto — curto demais para parear. Fica a ponta da parede solta, e a parede
// perpendicular parada exatamente na FACE dela, a uma porta de distância. Sem arco, a P2.40
// (`portasNoCanto`) não age, e o canto ficava aberto — três vezes, uma por pavimento.
//
// A evidência é geométrica e estreita: as DUAS pontas soltas; a perpendicular parada na face (±25 mm)
// da reta da parede; o buraco até a face dela do tamanho de uma porta; nada atravessando o caminho.
// Fecha o canto no cruzamento dos eixos e deixa vão livre no buraco.
const VAO_NO_CANTO_MIN_MM = 400;
const VAO_NO_CANTO_MAX_MM = 1500;
/** Vão livre entre a ponta e a face da que passa: abaixo disso ninguém passa (47 cm entre peças, na empresa). */
const VAO_LIVRE_NA_FACE_MIN_MM = 600;

/** Quanto de um trecho os intervalos cobrem, sem contar duas vezes onde se sobrepõem. */
function cobertura(intervalos: readonly [number, number][]): number {
  if (!intervalos.length) return 0;
  const ord = [...intervalos].sort((x, y) => x[0] - y[0]);
  let total = 0;
  let [ini, fim] = ord[0];
  for (const [a, b] of ord.slice(1)) {
    if (a > fim) {
      total += fim - ini;
      [ini, fim] = [a, b];
    } else fim = Math.max(fim, b);
  }
  return total + (fim - ini);
}
/** Janela até a parede que passa: até a largura de uma esquadria de varanda (2,98 m na prancha do tipo). */
const JANELA_ATE_A_PAREDE_MAX_MM = 3000;
const NA_FACE_MM = 25;
/** A frente de bancada que fecha entre duas paredes (ver `frenteDeBancada` em `vaosNoCanto`). */
const FRENTE_DE_BANCADA_MAX_MM = 1500;

export function vaosNoCanto(
  paredes: ParedeComAberturas[],
  alturaMm: number,
  resumo: Pick<ResumoDeEsquadrias, 'vaos' | 'pontasSoltas' | 'janelas' | 'correr'>,
  /**
   * JANELA ATÉ A PAREDE QUE PASSA (02/12/2026): os traços de símbolo (camadas que não são de parede) e
   * a janela de hipótese. Com eles, a ponta solta que aponta para o CORPO de uma perpendicular (um T, a
   * outra parede não termina ali) fecha com janela quando o buraco está coberto por símbolo — a
   * esquadria de correr desenhada em linha dupla dentro da parede, na prancha do tipo.
   */
  simbolo?: {
    /** Os traços de esquadria, cada um com o que declara (`esq`) e se foi pelo NOME de um bloco. */
    tracos: readonly (TracoMm & { esq: 'correr' | 'porta' | 'janela'; peloNome: boolean })[];
    janela: () => AberturaLida;
    alturaPorta?: number;
    /** As tampas da camada de parede (ver `aparadaNosColunetes`): a esquadria para nelas. */
    tampas?: readonly { a: Ponto; b: Ponto; ux: number; uy: number }[];
    /** O teto de vão livre das hipóteses (0 = não cria vão livre nenhum). */
    vaoLivreMaxMm?: number;
    /** Todos os traços do desenho, de qualquer camada, em mm (ver `frenteDeBancada`). */
    linhas?: readonly { a: Ponto; b: Ponto }[];
  },
): ParedeComAberturas[] {
  const saida = paredes.map((p) => ({ ...p, a: { ...p.a }, b: { ...p.b }, aberturas: p.aberturas.map((ab) => ({ ...ab })) }));
  const eixo = (p: ParedeComAberturas) => {
    const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) || 1;
    return { ux: (p.b.x - p.a.x) / L, uy: (p.b.y - p.a.y) / L, L };
  };
  const distSeg = (q: Ponto, a: Ponto, b: Ponto) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0;
    return Math.hypot(q.x - (a.x + t * dx), q.y - (a.y + t * dy));
  };
  const solta = (i: number, q: Ponto) => saida.every((o, j) => j === i || distSeg(q, o.a, o.b) > o.espessuraMm / 2 + 5);
  /** A ponta `E` tem TAMPA: um traço da camada de parede atravessando a espessura ali (a parede termina no desenho). */
  const tampada = (E: Ponto, ux: number, uy: number, espessura: number) =>
    (simbolo?.tampas ?? []).some((s) => {
      if (Math.abs(s.ux * ux + s.uy * uy) > 0.02) return false;
      const t = ((s.a.x + s.b.x) / 2 - E.x) * ux + ((s.a.y + s.b.y) / 2 - E.y) * uy;
      const na = -(s.a.x - E.x) * uy + (s.a.y - E.y) * ux;
      const nb = -(s.b.x - E.x) * uy + (s.b.y - E.y) * ux;
      return Math.abs(t) <= 10 && Math.max(Math.abs(na), Math.abs(nb)) <= espessura / 2 + 5 && Math.abs(na - nb) >= 0.8 * espessura;
    });
  /**
   * A ponta `E` de `p` é o canto da FRENTE DE UMA BANCADA (15/12/2026, caso real Garden): da tampa sai, na mesma reta,
   * um traço para fora da parede que FECHA noutra parede em até 1,5 m — a bancada entre duas laterais. A lateral não é
   * batente de vão nenhum. A frente de um balcão comprido que só passa pela ponta (a lavanderia do tipo, 3,7 m) não conta.
   */
  const frenteDeBancada = (i: number, E: Ponto, ux: number, uy: number, espessura: number) =>
    (simbolo?.linhas ?? []).some((s) => {
      const t = (q: Ponto) => (q.x - E.x) * ux + (q.y - E.y) * uy;
      if (Math.max(Math.abs(t(s.a)), Math.abs(t(s.b))) > 10) return false;
      const n = (q: Ponto) => -(q.x - E.x) * uy + (q.y - E.y) * ux;
      const [perto, longe] = Math.abs(n(s.a)) <= Math.abs(n(s.b)) ? [s.a, s.b] : [s.b, s.a];
      if (Math.abs(n(perto)) > espessura / 2 + 10 || Math.abs(n(longe)) <= espessura / 2 + 50) return false;
      if (dist(perto, longe) > FRENTE_DE_BANCADA_MAX_MM) return false;
      // Medido até o CORPO da outra parede (o eixo estendido de meia espessura nas pontas): a frente costuma fechar
      // no canto de fora de um L — a caixa ao lado da bancada da varanda do Garden.
      return saida.some((o, k) => {
        if (k === i) return false;
        const eo = eixo(o);
        const m = o.espessuraMm / 2;
        return distSeg(longe, { x: o.a.x - eo.ux * m, y: o.a.y - eo.uy * m }, { x: o.b.x + eo.ux * m, y: o.b.y + eo.uy * m }) <= m + 10;
      });
    });
  /**
   * A folha de correr ESTACIONADA atrás da ponta `E` (ver `folhaEstacionadaNoVao`): traço de CORRER paralelo, dentro
   * da faixa da parede. Devolve os nomes (camada/bloco) ou null.
   */
  const folhaEstacionada = (E: Ponto, ux: number, uy: number, espessura: number, largura: number): { camada: string; bloco?: string }[] | null => {
    const faixa = espessura / 2 + 50 + NA_FACE_MM;
    const nomes: { camada: string; bloco?: string }[] = [];
    for (const s of simbolo?.tracos ?? []) {
      if (s.esq !== 'correr' || Math.abs(s.ux * ux + s.uy * uy) < 0.99985) continue;
      const n = (q: Ponto) => -(q.x - E.x) * uy + (q.y - E.y) * ux;
      if (Math.abs(n(s.a)) > faixa || Math.abs(n(s.b)) > faixa) continue;
      const ta = (s.a.x - E.x) * ux + (s.a.y - E.y) * uy;
      const tb = (s.b.x - E.x) * ux + (s.b.y - E.y) * uy;
      if (!folhaEstacionadaNoVao(Math.min(ta, tb), Math.max(ta, tb), largura, false)) continue;
      nomes.push({ camada: s.camada, ...(s.bloco ? { bloco: s.bloco } : {}) });
    }
    return nomes.length > 0 ? nomes : null;
  };
  const usadas = new Set<string>();
  /** A ponta `lado` de `p` vai para `alvo`, ao longo do próprio eixo; aberturas acompanham a ponta `a`. */
  const moverPonta = (p: ParedeComAberturas, lado: 'a' | 'b', alvo: Ponto) => {
    const antes = { ...p.a };
    p[lado] = { x: Math.round(alvo.x), y: Math.round(alvo.y) };
    const { ux, uy, L } = eixo(p);
    if (lado === 'a') {
      const desloc = (p.a.x - antes.x) * ux + (p.a.y - antes.y) * uy;
      p.aberturas = p.aberturas.map((ab) => ({ ...ab, offsetMm: Math.round(ab.offsetMm - desloc) }));
    }
    p.comprimentoMm = Math.round(L);
    p.aberturas = p.aberturas.filter((ab) => ab.offsetMm >= 0 && ab.offsetMm + ab.widthMm <= p.comprimentoMm);
  };

  saida.forEach((p, i) => {
    for (const lado of ['a', 'b'] as const) {
      if (usadas.has(`${i}${lado}`)) continue;
      const E = p[lado];
      const ep = eixo(p);
      // Para FORA da parede, a partir da ponta.
      const ux = lado === 'b' ? ep.ux : -ep.ux;
      const uy = lado === 'b' ? ep.uy : -ep.uy;
      const pontaSolta = solta(i, E);
      // Com SÍMBOLO no buraco (o modo de baixo) a ponta pode estar num canto em L — a janela J61 da
      // prancha do tipo sai do canto onde uma parede vertical desce — desde que a parede não CONTINUE
      // na mesma reta além da ponta (aí não há buraco nenhum).
      const continuaNaReta = saida.some((o, k) => {
        if (k === i) return false;
        const eo = eixo(o);
        if (Math.abs(eo.ux * ux + eo.uy * uy) < 0.999) return false;
        const pt = { x: E.x + ux * 60, y: E.y + uy * 60 };
        return distSeg(pt, o.a, o.b) < o.espessuraMm / 2;
      });
      if (!pontaSolta && (!simbolo || continuaNaReta)) continue;
      // Parede de verdade antes do vão: um toco de canto esticado viraria "parede" que é só vão,
      // ligando duas paredes paralelas num dente de fachada (medido: 4 casos assim na prefeitura).
      // Com símbolo cobrindo o buraco a evidência é outra, e o toco curto vale (J26 e J41 do tipo: tocos
      // de 32 e 20 cm na ponta da janela).
      const paredeDeVerdade = ep.L >= Math.max(VAO_NO_CANTO_MIN_MM, 3 * p.espessuraMm);
      if (!paredeDeVerdade && !simbolo) continue;
      let melhor: { j: number; ladoQ: 'a' | 'b' | null; C: Ponto; tc: number; largura: number; tipo?: 'janela' | 'correr'; nomesDeCorrer?: { camada: string; bloco?: string }[] } | null = null;
      for (let j = 0; j < saida.length; j++) {
        const q = saida[j];
        if (j === i) continue;
        const eq = eixo(q);
        const seno = ux * eq.uy - uy * eq.ux;
        if (Math.abs(seno) < 0.9) continue; // só canto (quase) reto
        if (!pontaSolta || !paredeDeVerdade) continue;
        for (const ladoQ of ['a', 'b'] as const) {
          if (usadas.has(`${j}${ladoQ}`)) continue;
          const F = q[ladoQ];
          const s = -(F.x - E.x) * uy + (F.y - E.y) * ux; // afastamento de F da reta da parede
          if (Math.abs(Math.abs(s) - p.espessuraMm / 2) > NA_FACE_MM) continue;
          if (!solta(j, F)) continue;
          // Cruzamento do eixo de `q` com a reta de `p`, medido da ponta E.
          const tc = ((q.a.x - E.x) * eq.uy - (q.a.y - E.y) * eq.ux) / seno;
          const largura = tc - q.espessuraMm / 2 / Math.abs(seno);
          if (largura < VAO_NO_CANTO_MIN_MM || largura > VAO_NO_CANTO_MAX_MM) continue;
          // `q` não pode morar dentro da faixa de `p` (é ela que vai até o eixo, não o contrário).
          const G = q[ladoQ === 'a' ? 'b' : 'a'];
          const sG = -(G.x - E.x) * uy + (G.y - E.y) * ux;
          if (Math.abs(sG) <= p.espessuraMm / 2 + 5 && Math.sign(sG) === Math.sign(s)) continue;
          if (!melhor || largura < melhor.largura) melhor = { j, ladoQ, C: { x: E.x + ux * tc, y: E.y + uy * tc }, tc, largura };
        }
      }
      // Sem a outra ponta na face: a perpendicular que PASSA à frente (o corpo dela), com o buraco coberto
      // de símbolo — dois ou mais traços paralelos dentro da faixa da parede, em ≥ 60% do buraco.
      if (!melhor && simbolo && ep.L >= 100) {
        for (let j = 0; j < saida.length; j++) {
          const q = saida[j];
          if (j === i) continue;
          const eq = eixo(q);
          const seno = ux * eq.uy - uy * eq.ux;
          let tc: number;
          let largura: number;
          let pontaDeQ: 'a' | 'b' | null = null;
          if (Math.abs(seno) >= 0.9) {
            // A perpendicular que passa à frente: até o eixo dela.
            tc = ((q.a.x - E.x) * eq.uy - (q.a.y - E.y) * eq.ux) / seno;
            largura = tc - q.espessuraMm / 2 / Math.abs(seno);
            const Cq = { x: E.x + ux * tc, y: E.y + uy * tc };
            const tq = (Cq.x - q.a.x) * eq.ux + (Cq.y - q.a.y) * eq.uy;
            if (tq < -q.espessuraMm / 2 || tq > eq.L + q.espessuraMm / 2) {
              // Não passa ali — mas uma ponta SOLTA dela pode estar parada na face desta parede (a J61 do
              // tipo chega numa parede vertical interrompida bem na linha da janela): fecha o canto nela.
              const naFace = (['a', 'b'] as const).find((lq) => {
                if (usadas.has(`${j}${lq}`) || !solta(j, q[lq])) return false;
                const s = -(q[lq].x - E.x) * uy + (q[lq].y - E.y) * ux;
                return Math.abs(Math.abs(s) - p.espessuraMm / 2) <= NA_FACE_MM;
              });
              if (!naFace) continue;
              pontaDeQ = naFace;
            }
          } else if (Math.abs(eq.ux * ux + eq.uy * uy) >= 0.999) {
            // ALINHADA à frente, de outra espessura (a emenda comum exige a mesma): até a ponta dela. A J41
            // do tipo fica entre um toco de 24,6 cm e o trecho de cima, na mesma reta.
            const off = Math.abs(-(q.a.x - E.x) * uy + (q.a.y - E.y) * ux);
            if (off > (p.espessuraMm + q.espessuraMm) / 4 + 5) continue;
            const ta = (q.a.x - E.x) * ux + (q.a.y - E.y) * uy;
            const tb = (q.b.x - E.x) * ux + (q.b.y - E.y) * uy;
            if (Math.min(ta, tb) <= 0) continue;
            tc = Math.min(ta, tb);
            largura = tc;
          } else continue;
          if (largura < VAO_NO_CANTO_MIN_MM || largura > JANELA_ATE_A_PAREDE_MAX_MM) continue;
          const C = { x: E.x + ux * tc, y: E.y + uy * tc };
          if (melhor && largura >= melhor.largura) continue;
          // A folha de correr pode estar desenhada FORA da parede, encostada na face (5 cm de folha): a linha de
          // fora fica a meia espessura + 50 — exatamente o limite, e a imprecisão do CAD a tirava (a porta ao
          // lado da PT1 do tipo v2, 04/12/2026). A folga de "na face" cobre isso.
          const faixa = p.espessuraMm / 2 + 50 + NA_FACE_MM;
          // Os traços de esquadria paralelos, dentro da faixa da parede, cobrindo o buraco.
          const intervalos: [number, number][] = [];
          const declarados = new Set<string>();
          const nomesDeCorrer: { camada: string; bloco?: string }[] = [];
          for (const s of simbolo.tracos) {
            if (Math.abs(s.ux * ux + s.uy * uy) < 0.99985) continue;
            const n = (q2: Ponto) => -(q2.x - E.x) * uy + (q2.y - E.y) * ux;
            if (Math.abs(n(s.a)) > faixa || Math.abs(n(s.b)) > faixa) continue;
            const tt = (q2: Ponto) => (q2.x - E.x) * ux + (q2.y - E.y) * uy;
            const t0 = Math.max(0, Math.min(tt(s.a), tt(s.b)));
            const t1 = Math.min(largura, Math.max(tt(s.a), tt(s.b)));
            if (t1 - t0 < 50) continue;
            intervalos.push([t0, t1]);
            declarados.add(`${s.peloNome ? 'nome' : 'camada'}:${s.esq}`);
            if (s.esq === 'correr') nomesDeCorrer.push({ camada: s.camada, ...(s.bloco ? { bloco: s.bloco } : {}) });
          }
          if (intervalos.length === 0) {
            // VÃO LIVRE NA FACE (04/12/2026, decisão do usuário — as duas de 95 cm do tipo v3): sem símbolo nenhum,
            // a parede que TERMINA (ponta tampada no desenho) de frente para o corpo de uma perpendicular que passa
            // deixa um vão livre. Sem a tampa a ponta não é fim de parede desenhado, e nada se inventa.
            // Vale também com a ALINHADA de outra espessura à frente (05/12, conferido na prefeitura: a linha de parede
            // que muda de 20 para 15 cm com o buraco da porta no meio — 3 vãos de 900 e 2 de 1260, planta sem porta).
            // 15/12/2026 (Garden): e nunca da lateral de uma bancada (`frenteDeBancada`) — a de 60 cm da varanda virava
            // parede esticada até a fachada com um vão livre de 1 m.
            if (pontaDeQ === null && pontaSolta && paredeDeVerdade && largura >= VAO_LIVRE_NA_FACE_MIN_MM && largura <= Math.min(VAO_NO_CANTO_MAX_MM, simbolo.vaoLivreMaxMm ?? Infinity) && tampada(E, ux, uy, p.espessuraMm) && !frenteDeBancada(i, E, ux, uy, p.espessuraMm)) melhor = { j, ladoQ: null, C, tc, largura };
            continue;
          }
          if (intervalos.length < 2 || cobertura(intervalos) < 0.6 * largura) {
            // A folha de correr estacionada ao lado do vão cobre pouco dele (15/12/2026): é porta de correr mesmo assim.
            const folha = pontaDeQ === null && pontaSolta ? folhaEstacionada(E, ux, uy, p.espessuraMm, largura) : null;
            if (folha) melhor = { j, ladoQ: null, C, tc, largura, tipo: 'correr', nomesDeCorrer: folha };
            continue;
          }
          // A HIERARQUIA (ver `esquadriaDoTraco` em `aberturasDoDxf`): o nome escrito vence a camada.
          // "PORTA - P4" (2 m, camada PORTAS) virava janela neste caso, na prancha do tipo.
          const pelo = (k: string) => declarados.has(`nome:${k}`) || (!['nome:correr', 'nome:porta', 'nome:janela'].some((x) => declarados.has(x)) && declarados.has(`camada:${k}`));
          const tipo: 'janela' | 'correr' = pelo('correr') || pelo('porta') ? 'correr' : 'janela';
          melhor = { j, ladoQ: pontaDeQ, C, tc, largura, tipo, nomesDeCorrer };
        }
      }
      if (!melhor) continue;
      // Vão livre (no canto ou na face) com a folha de correr estacionada ao lado: é a porta de correr dele.
      if (!melhor.tipo && simbolo) {
        const folha = folhaEstacionada(E, ux, uy, p.espessuraMm, melhor.largura);
        if (folha) melhor = { ...melhor, tipo: 'correr', nomesDeCorrer: folha };
      }
      const achado = melhor;
      // Nada atravessando o caminho da ponta até a face de `q` (o próprio vão).
      const fimLivre = { x: E.x + ux * (melhor.largura - 1), y: E.y + uy * (melhor.largura - 1) };
      const passos = Math.ceil(melhor.largura / 50);
      const bloqueado = saida.some((o, k) => {
        if (k === i || k === achado.j) return false;
        // A parede que encosta na própria ponta é a parceira do CANTO de onde a janela sai, não obstáculo.
        if (distSeg(E, o.a, o.b) <= o.espessuraMm / 2 + 5) return false;
        for (let n = 1; n < passos; n++) {
          const f = n / passos;
          const pt = { x: E.x + (fimLivre.x - E.x) * f, y: E.y + (fimLivre.y - E.y) * f };
          if (distSeg(pt, o.a, o.b) < o.espessuraMm / 2) return true;
        }
        return false;
      });
      if (bloqueado) continue;
      const q = saida[melhor.j];
      const Lantes = eixo(p).L;
      // A esquadria para na TAMPA de um colunete ou do peitoril desenhada na camada de parede (04/12/2026,
      // tipo v3): a correr PC17 comia o colunete de 5 cm (750 em vez de 700) e a J15 ia até a face da
      // horizontal (1547) em vez do peitoril (1500). O que sobra entre a tampa e a face é parede.
      const [ini, fim] = melhor.tipo && simbolo?.tampas ? aparadaNosColunetes(simbolo.tampas, E, ux, uy, p.espessuraMm, 0, melhor.largura) : [0, melhor.largura];
      moverPonta(p, lado, melhor.C);
      const vao: AberturaLida = melhor.tipo && simbolo
        ? melhor.tipo === 'correr'
          ? ({ kind: 'door', offsetMm: 0, widthMm: Math.round(fim - ini), heightMm: simbolo.alturaPorta ?? alturaMm, sillMm: 0, correr: true, ...comModeloEscrito(melhor.nomesDeCorrer ?? []), nomesDaLargura: melhor.nomesDeCorrer ?? [] } as ComNomes & { correr: true })
          : { ...simbolo.janela(), widthMm: Math.round(fim - ini) }
        : { kind: 'passage', offsetMm: 0, widthMm: Math.round(melhor.largura), heightMm: alturaMm, sillMm: 0 };
      // Em `b`, o vão começa onde a parede acabava; em `a`, termina lá (a ponta andou `tc` para trás).
      vao.offsetMm = lado === 'b' ? Math.round(Lantes + ini) : Math.round(melhor.tc - fim);
      p.aberturas = [...p.aberturas, vao].sort((x, y) => x.offsetMm - y.offsetMm);
      usadas.add(`${i}${lado}`);
      if (melhor.ladoQ === null) {
        // A perpendicular passa: ela não se move; só esta ponta deixa de estar solta.
        if (melhor.tipo === 'correr') resumo.correr++;
        else if (melhor.tipo === 'janela') resumo.janelas++;
        else resumo.vaos++;
        if (pontaSolta) resumo.pontasSoltas = Math.max(0, resumo.pontasSoltas - 1);
        continue;
      }
      moverPonta(q, melhor.ladoQ, melhor.C);
      usadas.add(`${melhor.j}${melhor.ladoQ}`);
      if (melhor.tipo === 'correr') resumo.correr++;
      else if (melhor.tipo === 'janela') resumo.janelas++;
      else resumo.vaos++;
      resumo.pontasSoltas = Math.max(0, resumo.pontasSoltas - (pontaSolta ? 2 : 1));
    }
  });
  return saida.filter((p) => p.comprimentoMm > 0);
}

/**
 * LADO ABERTO DE UM RECUO (04/12/2026, decisão do usuário: "fica sem nada"). Um vão livre que ocupa a parede
 * de quina a quina — nas duas bordas uma parede perpendicular COM JANELA termina nesta, as duas indo para o
 * mesmo lado — não é passagem: é o lado aberto do recuo de fachada (no tipo v3, entre a J12 e a J10). A parede é cortada
 * ali; as pontas que sobram fecham em L na passada de junções seguinte.
 */
function cortarLadosAbertos(paredes: ParedeComAberturas[], resumo: Pick<ResumoDeEsquadrias, 'vaos'>): ParedeComAberturas[] {
  const saida: ParedeComAberturas[] = [];
  for (const w of paredes) {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const ux = (w.b.x - w.a.x) / (L || 1);
    const uy = (w.b.y - w.a.y) / (L || 1);
    /** Lado (±1) para onde vai a perpendicular que termina nesta parede com a face na borda `t`; 0 = nenhuma. */
    const quina = (t: number): number => {
      for (const p of paredes) {
        if (p === w) continue;
        const Lp = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
        if (Lp < 1 || Math.abs(((p.b.x - p.a.x) * ux + (p.b.y - p.a.y) * uy) / Lp) > 0.05) continue;
        for (const [ponta, outra] of [[p.a, p.b], [p.b, p.a]] as const) {
          const n = (ponta.x - w.a.x) * -uy + (ponta.y - w.a.y) * ux;
          if (Math.abs(n) > w.espessuraMm / 2 + 15) continue; // a perpendicular termina NESTA parede
          const tp = (ponta.x - w.a.x) * ux + (ponta.y - w.a.y) * uy;
          if (Math.abs(Math.abs(tp - t) - p.espessuraMm / 2) > 15) continue; // a face dela na borda do vão
          // Recuo de FACHADA: a lateral tem janela. Sem isso é a entrada de um corredor (mesma geometria,
          // laterais com portas — 8 vãos legítimos das plantas tipo saíam na primeira versão).
          if (!p.aberturas.some((ab) => ab.kind === 'window')) continue;
          const lado = Math.sign((outra.x - w.a.x) * -uy + (outra.y - w.a.y) * ux);
          if (lado !== 0) return lado;
        }
      }
      return 0;
    };
    const abertos = w.aberturas.filter((ab) => {
      if (ab.kind !== 'passage') return false;
      const l0 = quina(ab.offsetMm);
      return l0 !== 0 && l0 === quina(ab.offsetMm + ab.widthMm);
    });
    if (abertos.length === 0) {
      saida.push(w);
      continue;
    }
    resumo.vaos -= abertos.length;
    // Os pedaços entre os lados abertos, cada um com as suas aberturas (offsets medidos do novo começo).
    const cortes = [...abertos].sort((m, n) => m.offsetMm - n.offsetMm);
    let ini = 0;
    for (const fim of [...cortes.map((c) => c.offsetMm), L]) {
      if (fim - ini >= 1) {
        const ponto = (t: number) => ({ x: Math.round(w.a.x + ux * t), y: Math.round(w.a.y + uy * t) });
        saida.push({
          ...w,
          a: ponto(ini),
          b: ponto(fim),
          comprimentoMm: Math.round(fim - ini),
          aberturas: w.aberturas.filter((ab) => !abertos.includes(ab) && ab.offsetMm >= ini && ab.offsetMm + ab.widthMm <= fim).map((ab) => ({ ...ab, offsetMm: ab.offsetMm - Math.round(ini) })),
        });
      }
      const corte = cortes.find((c) => c.offsetMm === fim);
      if (corte) ini = corte.offsetMm + corte.widthMm;
    }
  }
  return saida;
}

/**
 * JUNÇÕES (P2.34): encostar a ponta que parou na FACE da parede que cruza e
 * fechar o canto em L — o que faz o anel fechar. Compartilhado entre o caminho
 * das faces (`aberturasDoDxf`) e o do Padrão ÒPURA (P2.35). Preenche
 * `encostadas`, `pontasSoltas` e `cantosFechados` no resumo.
 */
export function acabarJuncoes(limpas: ParedeComAberturas[], resumo: Pick<ResumoDeEsquadrias, 'encostadas' | 'pontasSoltas' | 'cantosFechados'>): ParedeComAberturas[] {
  // ── Encostar a ponta que parou na FACE da parede que cruza (P2.34) ───────
  //
  // Num desenho de faces a parede que chega para na face da que passa: a ponta
  // fica a meia espessura do eixo, dentro do corpo da outra — e o anel não
  // fecha. `encostarNasFaces` (do IFC) leva a ponta ao eixo só nessa condição.
  // Como a ponta `a` pode andar, os offsets das aberturas (medidos de `a`)
  // deslocam junto; abertura que sair da parede é descartada.
  const encosto = encostarNasFaces(limpas, 5);
  resumo.encostadas = encosto.encostadas;
  resumo.pontasSoltas = encosto.soltas;
  const encostadas: ParedeComAberturas[] = [];
  encosto.paredes.forEach((q, i) => {
    const p = limpas[i];
    const L = Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y);
    if (L < 1) return;
    const ux = (p.b.x - p.a.x) / (Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) || 1);
    const uy = (p.b.y - p.a.y) / (Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) || 1);
    const desloc = (q.a.x - p.a.x) * ux + (q.a.y - p.a.y) * uy;
    const aberturas = p.aberturas
      .map((ab) => ({ ...ab, offsetMm: Math.round(ab.offsetMm - desloc) }))
      .filter((ab) => ab.offsetMm >= 0 && ab.offsetMm + ab.widthMm <= Math.round(L));
    encostadas.push({ ...q, comprimentoMm: Math.round(L), aberturas });
  });

  // ── Fechar o CANTO onde as duas pontas ficaram soltas (P2.34) ────────────
  //
  // A mitragem (`mitrarCantos`) só ESTICA, e o encosto só leva a ponta ao eixo
  // de quem cruza pelo MEIO. Sobra o canto em L onde uma peça avançou e a
  // outra parou curta — duas pontas soltas a poucos centímetros, uma dentro do
  // corpo da outra, sem que nenhuma regra as una. Aqui, duas pontas SOLTAS,
  // não paralelas, a até `MAX_CANTO_MM`, vão as duas para o cruzamento dos
  // eixos, desde que nenhuma ande mais que isso. Pontas soltas juntas e não
  // paralelas são um canto; a trava de distância impede unir paredes distantes.
  const cantos = fecharCantos(encostadas);
  resumo.cantosFechados = cantos.fechados;
  resumo.pontasSoltas = Math.max(0, resumo.pontasSoltas - 2 * cantos.fechados);
  return cantos.paredes;
}

const MAX_CANTO_MM = 300;
/** Pedaço além da face de fora da parede que encosta, a partir do qual é parede de verdade (ver `fecharCantos`). */
const RABICHO_MIN_MM = 80;

function fecharCantos(paredes: ParedeComAberturas[]): { paredes: ParedeComAberturas[]; fechados: number } {
  const saida = paredes.map((p) => ({ ...p, a: { ...p.a }, b: { ...p.b }, aberturas: p.aberturas.map((ab) => ({ ...ab })) }));
  const distSeg = (q: Ponto, a: Ponto, b: Ponto) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    if (!l2) return Math.hypot(q.x - a.x, q.y - a.y);
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
    return Math.hypot(q.x - (a.x + t * dx), q.y - (a.y + t * dy));
  };
  const solta = (i: number, q: Ponto) => saida.every((o, j) => j === i || distSeg(q, o.a, o.b) > 5);
  type Ponta = { i: number; lado: 'a' | 'b' };
  const soltas: Ponta[] = [];
  const pontas: Ponta[] = [];
  saida.forEach((p, i) => {
    pontas.push({ i, lado: 'a' }, { i, lado: 'b' });
    if (solta(i, p.a)) soltas.push({ i, lado: 'a' });
    if (solta(i, p.b)) soltas.push({ i, lado: 'b' });
  });
  const usadas = new Set<string>();
  let fechados = 0;
  for (let x = 0; x < soltas.length; x++) {
    const A = soltas[x];
    if (usadas.has(`${A.i}${A.lado}`)) continue;
    const pa = saida[A.i];
    const qa = pa[A.lado];
    let melhor: { B: Ponta; ponto: Ponto; custo: number } | null = null;
    // A outra ponta do canto pode já estar encostada (a peça que avançou 75 mm além do eixo da
    // outra deixa a própria ponta solta e a da outra no cruzamento): vale qualquer PONTA de parede perto.
    for (const B of pontas) {
      if (B.i === A.i || usadas.has(`${B.i}${B.lado}`)) continue;
      const pb = saida[B.i];
      const qb = pb[B.lado];
      if (Math.hypot(qa.x - qb.x, qa.y - qb.y) > MAX_CANTO_MM) continue;
      // Cruzamento das duas retas (eixos).
      const ax = pa.b.x - pa.a.x;
      const ay = pa.b.y - pa.a.y;
      const bx = pb.b.x - pb.a.x;
      const by = pb.b.y - pb.a.y;
      const den = ax * by - ay * bx;
      const La = Math.hypot(ax, ay) || 1;
      const Lb = Math.hypot(bx, by) || 1;
      if (Math.abs(den) < 0.05 * La * Lb) continue; // quase paralelas: não é canto
      const t = ((pb.a.x - pa.a.x) * by - (pb.a.y - pa.a.y) * bx) / den;
      const ponto = { x: Math.round(pa.a.x + ax * t), y: Math.round(pa.a.y + ay * t) };
      const da = Math.hypot(ponto.x - qa.x, ponto.y - qa.y);
      const db = Math.hypot(ponto.x - qb.x, ponto.y - qb.y);
      if (da > MAX_CANTO_MM || db > MAX_CANTO_MM) continue;
      // T com rabicho (tipo v2, 04/12/2026): a ponta B já encostou no MEIO desta peça (não está solta) e
      // a ponta A segue além da face de fora de B por um pedaço real — a horizontal que passa 10 cm da
      // vertical. Recuar A até o eixo apagaria parede que existe. Folga menor que isso é traço do desenho
      // (o canto em L que avançou até a face de fora, com sobra de 5 cm) e continua fechando no eixo.
      if (!solta(B.i, qb)) {
        const outra = A.lado === 'a' ? pa.b : pa.a;
        const recuo = ((ponto.x - qa.x) * (outra.x - qa.x) + (ponto.y - qa.y) * (outra.y - qa.y)) / (Math.hypot(outra.x - qa.x, outra.y - qa.y) || 1);
        if (recuo - pb.espessuraMm / 2 >= RABICHO_MIN_MM) continue;
      }
      // O cruzamento tem de ficar do lado da ponta (não no meio da peça): a ponta anda para fora ou recua pouco.
      const custo = da + db;
      if (!melhor || custo < melhor.custo) melhor = { B, ponto, custo };
    }
    if (!melhor) continue;
    for (const P of [A, melhor.B]) {
      const p = saida[P.i];
      const antigoA = { ...p.a };
      p[P.lado] = { ...melhor.ponto };
      const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
      if (P.lado === 'a') {
        // A ponta `a` andou: os offsets (medidos de `a`) deslocam pelo que ela andou ao longo do eixo.
        const ux = (p.b.x - p.a.x) / (L || 1);
        const uy = (p.b.y - p.a.y) / (L || 1);
        const desloc = (p.a.x - antigoA.x) * ux + (p.a.y - antigoA.y) * uy;
        p.aberturas = p.aberturas.map((ab) => ({ ...ab, offsetMm: Math.round(ab.offsetMm - desloc) }));
      }
      p.aberturas = p.aberturas.filter((ab) => ab.offsetMm >= 0 && ab.offsetMm + ab.widthMm <= Math.round(L));
      p.comprimentoMm = Math.round(L);
      usadas.add(`${P.i}${P.lado}`);
    }
    fechados++;
  }
  return { paredes: saida.filter((p) => p.comprimentoMm > 0), fechados };
}
