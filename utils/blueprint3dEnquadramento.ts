// utils/blueprint3dEnquadramento.ts
//
// Onde a câmera do 3D tem de estar para caber o que existe.
//
// ─── POR QUE ISTO SAIU DO COMPONENTE ──────────────────────────────────────────
//
// A conta morava dentro do `Blueprint3DViewer`, que está sob `@ts-nocheck` (a
// augmentation de JSX do R3F foi tirada do programa TS). E ela estava INCOMPLETA:
// olhava paredes, telhado e lote, e ignorava estrutura e escada.
//
// Ninguém notou enquanto todo estudo tinha paredes. Quando a importação de IFC
// passou a trazer 393 peças estruturais, um estudo SÓ com estrutura deixava a
// lista de pontos vazia, a câmera caía no padrão (origem, alcance 20) e o modelo
// — a vinte metros dali — não aparecia. O relato foi "o IFC não aparece na
// planta 3D", e a causa não era o IFC.
//
// Aqui a função é pura e o compilador a verifica. O teste companheiro cobre o
// caso que faltava: um modelo sem parede nenhuma.

import {
  contornoDaEscada,
  contornoEmPlanta,
  medirAgua,
  baseDaEscadaMm,
  medirEscada,
  type BlueprintModel,
} from './blueprintKernel';
import { medirTerreno } from './blueprintTerreno';
import type { MalhaDoTerreno } from './blueprintTopografia';
// A conta de CÂMERA mora em `camera3d.ts`: ela é geometria pura e serve
// qualquer cena 3D — a Planta AI usa a mesma. O que fica aqui é o que sabe do
// MODELO da Planta Inteligente: quais famílias entram na caixa.
export {
  DIRECAO_DA_CAMERA,
  distanciaParaCaber,
  gradeDaCena,
  saiuDoQuadro,
} from './camera3d';
import { saiuDoQuadro as _saiu } from './camera3d';

/** Milímetro do modelo → unidade de mundo do viewer. */
export const ESCALA_3D = 0.001;

export interface Enquadramento3d {
  /** Para onde a câmera olha, em unidade de mundo. */
  centro: [number, number, number];
  /** Meia-dimensão da caixa em cada eixo do mundo (X, Y, Z). */
  raio: [number, number, number];
  /** A maior dimensão do que existe — dita luz e grade. */
  spread: number;
  /** Cota do ponto mais alto. */
  alturaTopo: number;
  /** `false` quando não há nada desenhado: o chamador usa o padrão. */
  temConteudo: boolean;
}

/**
 * A câmera de SOMBRA da luz direcional, dimensionada pela cena.
 *
 * A câmera padrão do three cobre ±5 m: numa casa perto da origem funciona, e
 * num lote de 60 m com relevo a sombra simplesmente não existe fora daquele
 * quadrado — ou vira acne quando o mapa de 512 px é esticado. A meia-largura
 * acompanha o `spread` e o mapa cresce junto, com teto para não pesar a GPU.
 */
export function sombraDaCena(spread: number): { meia: number; far: number; mapa: number } {
  const meia = Math.max(8, spread * 0.75);
  return {
    meia,
    far: Math.max(30, spread * 4),
    mapa: spread > 40 ? 4096 : 2048,
  };
}

/** O padrão de cena vazia. Existe nomeado para o teste poder afirmá-lo. */
export const ENQUADRAMENTO_VAZIO: Enquadramento3d = {
  centro: [0, 0, 0],
  raio: [10, 3, 10],
  spread: 20,
  alturaTopo: 6,
  temConteudo: false,
};

/**
 * A caixa do que existe, em unidade de mundo.
 *
 * ⚠️ TODAS as famílias entram. Acrescentar uma família ao kernel e esquecer
 * desta função é o defeito de 05/09/2026 se repetindo: a peça aparece na cena e
 * some do enquadramento, e num desenho que só tenha ela a câmera olha para o
 * vazio.
 *
 * `fundo` é contabilizado junto do topo porque estaca desce metros abaixo do
 * zero: centrar o olhar em `topo / 2` deixava a fundação fora do quadro. Sem
 * fundação, `fundo` é 0 e a conta devolve o que devolvia antes.
 */
export function enquadramentoDoModelo(
  model: BlueprintModel,
  mostrarTerreno: boolean,
  /**
   * A malha do relevo, quando há topografia e o terreno está ligado. Ela vem de
   * FORA do modelo (a topografia não vive no payload), então a caixa só a vê se
   * receber — e precisa vê-la em Y também: o lote plano só tocava X/Z, e uma
   * colina de 8 m ficaria fora do quadro com a caixa centrada no pé-direito.
   */
  relevo?: MalhaDoTerreno | null,
  /**
   * O ENVELOPE construtivo (12/10/2026): como o relevo, vem de FORA do modelo
   * (zona × lote) e a cena o desenha — então a caixa tem de vê-lo. Num estudo
   * só com lote, o Terreno do 3D desligado (o padrão) e o envelope ligado (o
   * padrão), nada mais entrava na caixa: a câmera enquadrava a cena VAZIA de
   * 20 m na origem, ficava dentro do envelope de 346 m, e o `far` curto
   * cortava o desenho ao afastar (print do usuário).
   */
  envelope?: readonly { anel: readonly { x: number; y: number }[]; baseMm: number; topoMm: number }[] | null,
): Enquadramento3d {
  const S = ESCALA_3D;
  const xs: number[] = [];
  const zs: number[] = [];
  let topo = 3;
  let fundo = 0;

  const cotaDo = (levelId: string) =>
    model.levels.find((l) => l.id === levelId)?.elevationMm ?? 0;

  for (const w of model.walls) {
    xs.push(w.a.x * S, w.b.x * S);
    zs.push(w.a.y * S, w.b.y * S);
    topo = Math.max(topo, (cotaDo(w.levelId) + w.heightMm) * S);
  }

  // O telhado é o ponto mais alto e o beiral o mais largo.
  for (const r of model.roofs ?? []) {
    for (const p of r.pontos) {
      xs.push(p.x * S);
      zs.push(p.y * S);
    }
    topo = Math.max(topo, (cotaDo(r.levelId) + medirAgua(r).alturaMaximaMm) * S);
  }

  // ESTRUTURA: é o que a importação de IFC traz, e pode ser TUDO o que o estudo
  // tem. A pegada vem da mesma função que desenha a peça.
  for (const e of model.structures ?? []) {
    for (const q of contornoEmPlanta(e)) {
      xs.push(q.x * S);
      zs.push(q.y * S);
    }
    const base = cotaDo(e.levelId) + e.baseMm;
    topo = Math.max(topo, (base + e.alturaMm) * S);
    fundo = Math.min(fundo, base * S);
  }

  // BLOCO DE MASSA (Estudo de Massa, M1): pode ser TUDO o que o estudo tem —
  // sem isto, um estudo só de massa abria o 3D olhando para o vazio.
  for (const b of model.blocos ?? []) {
    for (const p of b.pontos) {
      xs.push(p.x * S);
      zs.push(p.y * S);
    }
    const base = cotaDo(b.levelId) + b.cotaBaseMm;
    topo = Math.max(topo, (base + b.pavimentos * b.peDireitoMm) * S);
    fundo = Math.min(fundo, base * S);
  }

  for (const e of model.stairs ?? []) {
    for (const q of contornoDaEscada(e)) {
      xs.push(q.x * S);
      zs.push(q.y * S);
    }
    topo = Math.max(topo, (cotaDo(e.levelId) + baseDaEscadaMm(model, e) + medirEscada(model, e).desnivelMm) * S);
  }

  // COMPONENTE, GUARDA-CORPO E MURO (12/12/2026): um desenho só com um deles — as prévias 3D do editor de
  // modelos — caía na cena vazia e a peça virava um risco no meio da grade. O componente entra pelo círculo
  // da pegada (cobre qualquer giro); guarda-corpo e muro pela polilinha, até o topo.
  for (const c of model.componentes ?? []) {
    const r = Math.hypot(c.larguraMm, c.profundidadeMm) / 2;
    xs.push((c.at.x - r) * S, (c.at.x + r) * S);
    zs.push((c.at.y - r) * S, (c.at.y + r) * S);
    topo = Math.max(topo, (cotaDo(c.levelId) + (c.cotaMm ?? 0) + c.alturaMm) * S);
  }

  for (const g of model.guardaCorpos ?? []) {
    for (const p of g.pontos) {
      xs.push(p.x * S);
      zs.push(p.y * S);
    }
    topo = Math.max(topo, (cotaDo(g.levelId) + g.alturaMm) * S);
  }

  for (const m of model.muros ?? []) {
    for (const p of m.pontos) {
      xs.push(p.x * S);
      zs.push(p.y * S);
    }
    const base = m.cotasDaBaseMm?.length ? Math.max(...m.cotasDaBaseMm) : cotaDo(m.levelId);
    topo = Math.max(topo, (base + m.alturaMm) * S);
    fundo = Math.min(fundo, (m.cotasDaBaseMm?.length ? Math.min(...m.cotasDaBaseMm) : 0) * S);
  }

  if (mostrarTerreno) {
    const t = medirTerreno(model.boundaries);
    for (const p of t?.anel ?? []) {
      xs.push(p.x * S);
      zs.push(p.y * S);
    }
  }

  // A malha já está em metros de mundo (X, Y, Z), no padrão de `malhaDaGrade`.
  if (mostrarTerreno && relevo && relevo.posicoes.length >= 3) {
    for (let i = 0; i < relevo.posicoes.length; i += 3) {
      xs.push(relevo.posicoes[i]);
      zs.push(relevo.posicoes[i + 2]);
    }
    topo = Math.max(topo, relevo.maxY);
    fundo = Math.min(fundo, relevo.minY);
  }

  for (const p of envelope ?? []) {
    for (const q of p.anel) {
      xs.push(q.x * S);
      zs.push(q.y * S);
    }
    topo = Math.max(topo, p.topoMm * S);
    fundo = Math.min(fundo, p.baseMm * S);
  }

  if (xs.length === 0) return ENQUADRAMENTO_VAZIO;

  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);

  return {
    centro: [(minX + maxX) / 2, (topo + fundo) / 2, (minZ + maxZ) / 2],
    raio: [(maxX - minX) / 2, (topo - fundo) / 2, (maxZ - minZ) / 2],
    spread: Math.max(maxX - minX, maxZ - minZ, topo - fundo, 6),
    alturaTopo: topo,
    temConteudo: true,
  };
}

