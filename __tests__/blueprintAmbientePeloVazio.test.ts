/**
 * AMBIENTE PELO VAZIO ENTRE OS CORPOS (kernel 0.131.0, 17/12/2026 — Tarefa F2-1 do adendo de
 * `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`).
 *
 * Decisão do usuário (opção B): o ambiente é o VAZIO entre os corpos das paredes, como o "room bounding" do Revit.
 * A ponta que para na face da vizinha — fisicamente, onde a parede termina — fecha o ambiente; pelo eixo ele sumia.
 *
 * O anel de EIXO (`Space.ring`) continua: quem já fechava pelo eixo fica com o anel de hoje, vértice a vértice
 * (hash e id não mudam); só o ambiente que apenas o vazio fecha ganha anel derivado (cada lado levado da face ao eixo
 * da parede). O vazio vai em `Space.vazio`, fora do payload canônico.
 *
 * Sala de referência: eixos 4 × 3 m, paredes de 150 → vazio 3,85 × 2,85 = 10,9725 m².
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  canonicalPayload,
  emptyModel,
  KERNEL_VERSION,
  polygonArea,
  type BlueprintModel,
  type Command,
  type Point,
  type Space,
} from '../utils/blueprintKernel';

const H = 2800;

function nivel(): { base: BlueprintModel; levelId: string } {
  const base = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: H }]).model;
  return { base, levelId: base.levels[0].id };
}
const parede = (levelId: string, ax: number, ay: number, bx: number, by: number, t = 150): Command => ({
  type: 'AddWall', levelId, a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm: t, heightMm: H,
});
const divisa = (levelId: string, ax: number, ay: number, bx: number, by: number): Command => ({
  type: 'AddBoundary', levelId, a: { x: ax, y: ay }, b: { x: bx, y: by }, kind: 'DIVISA',
});
/** Sala 4 × 3 m pelos eixos; `curtoMm` = quanto a parede da esquerda para ANTES do eixo da de baixo. */
function sala(curtoMm = 0, extra: (levelId: string) => Command[] = () => []): BlueprintModel {
  const { base, levelId } = nivel();
  return applyBatch(base, [
    parede(levelId, 0, 0, 4000, 0),
    parede(levelId, 4000, 0, 4000, 3000),
    parede(levelId, 4000, 3000, 0, 3000),
    parede(levelId, 0, 3000, 0, curtoMm),
    ...extra(levelId),
  ]).model;
}
const area = (r: Point[]) => Math.abs(polygonArea(r));
const areaDoVazio = (s: Space) => area(s.vazio!.ring) - s.vazio!.holes.reduce((t, h) => t + area(h), 0);
/** Os vértices do anel como conjunto ordenado — o anel canônico pode começar em qualquer canto. */
const cantos = (r: Point[]) => r.map((p) => `${p.x},${p.y}`).sort();

describe('ambiente pelo vazio entre os corpos (kernel 0.131.0)', () => {
  it('versão nova do kernel', () => {
    expect(KERNEL_VERSION).toBe('blueprint-kernel-ts-0.136.0');
  });

  it('sala fechada no eixo: 1 ambiente, anel de EIXO de sempre, vazio 3,85 × 2,85 = 10,9725 m²', () => {
    const m = sala();
    expect(m.spaces).toHaveLength(1);
    expect(cantos(m.spaces[0].ring)).toEqual(cantos([{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }]));
    expect(m.spaces[0].areaMm2).toBe(12_000_000);
    expect(areaDoVazio(m.spaces[0])).toBeCloseTo(3850 * 2850, 3);
  });

  it.each([25, 75])('ponta parada %i mm antes do eixo (dentro do corpo da vizinha) fecha: 1 ambiente, anel de eixo 4 × 3', (curto) => {
    const m = sala(curto);
    expect(m.spaces).toHaveLength(1);
    expect(cantos(m.spaces[0].ring)).toEqual(cantos([{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }]));
    expect(m.spaces[0].areaMm2).toBe(12_000_000);
    expect(areaDoVazio(m.spaces[0])).toBeCloseTo(3850 * 2850, 3);
  });

  it('ponta 10 mm além da face (vão de verdade, maior que a tolerância de 5 mm) não fecha', () => {
    expect(sala(85).spaces).toHaveLength(0);
  });

  it('faces alinhadas de espessuras diferentes (200/150) com a ponta na linha do eixo da grossa: fecha; anel de eixo com o degrau de 25 mm', () => {
    // O topo é 200 de 0 a 2000 (eixo y = 3000) e 150 de 2000 a 4000 alinhado pela face de dentro (eixo y = 2975).
    // A parede da direita sobe até y = 3000: 25 mm além do eixo da de 150, dentro do corpo dela — pelo eixo, solta.
    const { base, levelId } = nivel();
    const m = applyBatch(base, [
      parede(levelId, 0, 0, 4000, 0),
      parede(levelId, 4000, 0, 4000, 3000),
      parede(levelId, 4000, 2975, 2000, 2975),
      parede(levelId, 2000, 3000, 0, 3000, 200),
      parede(levelId, 0, 3000, 0, 0),
    ]).model;
    expect(m.spaces).toHaveLength(1);
    const s = m.spaces[0];
    // Vazio: x de 75 a 3925, y de 75 a 2900 (a face de dentro das duas do topo).
    expect(areaDoVazio(s)).toBeCloseTo(3850 * 2825, 3);
    expect(cantos(s.ring)).toEqual(cantos([
      { x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 2975 }, { x: 2000, y: 2975 }, { x: 2000, y: 3000 }, { x: 0, y: 3000 },
    ]));
    expect(s.areaMm2).toBe(4000 * 3000 - 2000 * 25);
  });

  it('separador desenhado 2 mm antes das faces divide a sala (a ponta vai à face, tolerância de 5 mm)', () => {
    const m = sala(0, (l) => [divisa(l, 2000, 77, 2000, 2923)]);
    expect(m.spaces).toHaveLength(2);
    const porX = [...m.spaces].sort((a, b) => Math.min(...a.ring.map((p) => p.x)) - Math.min(...b.ring.map((p) => p.x)));
    expect(cantos(porX[0].ring)).toEqual(cantos([{ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 2000, y: 3000 }, { x: 0, y: 3000 }]));
    expect(cantos(porX[1].ring)).toEqual(cantos([{ x: 2000, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 2000, y: 3000 }]));
    expect(areaDoVazio(porX[0])).toBeCloseTo(1925 * 2850, 3);
    expect(areaDoVazio(porX[1])).toBeCloseTo(1925 * 2850, 3);
  });

  it('separador 10 mm antes da face não divide (além da tolerância, como pelo eixo)', () => {
    expect(sala(0, (l) => [divisa(l, 2000, 85, 2000, 2915)]).spaces).toHaveLength(1);
  });

  it('separador de eixo a eixo (o que a ferramenta grava): 2 ambientes, nenhum dentro do corpo, anéis de eixo de sempre', () => {
    const m = sala(0, (l) => [divisa(l, 2000, 0, 2000, 3000)]);
    expect(m.spaces).toHaveLength(2);
    for (const s of m.spaces) {
      expect(s.areaMm2).toBe(6_000_000);
      expect(areaDoVazio(s)).toBeCloseTo(1925 * 2850, 3);
    }
  });

  it('pilar solto no meio da sala: sem furo, o vazio é o mesmo', () => {
    const m = sala(0, (l) => [{ type: 'AddStructural', levelId: l, kind: 'PILAR', pontos: [{ x: 2000, y: 1500 }], larguraMm: 300, profundidadeMm: 300, alturaMm: H } as Command]);
    expect(m.spaces).toHaveLength(1);
    expect(m.spaces[0].vazio!.holes).toHaveLength(0);
    expect(areaDoVazio(m.spaces[0])).toBeCloseTo(3850 * 2850, 3);
  });

  it('parede solta no meio da sala vira furo do vazio (o corpo dela), não do anel de eixo', () => {
    const m = sala(0, (l) => [parede(l, 1000, 1500, 3000, 1500, 100)]);
    expect(m.spaces).toHaveLength(1);
    expect(m.spaces[0].holes).toHaveLength(0);
    expect(m.spaces[0].areaMm2).toBe(12_000_000);
    expect(areaDoVazio(m.spaces[0])).toBeCloseTo(3850 * 2850 - 2000 * 100, 3);
  });

  it('sala com parede diagonal que já fechava pelo eixo: anel de eixo idêntico ao do arranjo de eixo', () => {
    const { base, levelId } = nivel();
    const m = applyBatch(base, [
      parede(levelId, 0, 0, 4000, 0),
      parede(levelId, 4000, 0, 5000, 3000),
      parede(levelId, 5000, 3000, 0, 3000),
      parede(levelId, 0, 3000, 0, 0),
    ]).model;
    expect(m.spaces).toHaveLength(1);
    expect(cantos(m.spaces[0].ring)).toEqual(cantos([{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }]));
    expect(m.spaces[0].vazio).toBeDefined();
  });

  it('o vazio não entra no payload canônico', () => {
    const json = JSON.stringify(canonicalPayload(sala()));
    expect(json).not.toContain('vazio');
  });
});

describe('FRESTA não é ambiente (18/12/2026)', () => {
  // Pedido: "incluir a fresta também" — afinar uma parede colada numa paralela abria um vão de 25 mm entre as duas, e
  // ele virava ambiente de 0,025 m². Decidido: vazio onde não cabe um círculo de 50 mm (mais estreito que 50 mm em
  // todo o comprimento) não vira ambiente — sem área, piso, rodapé nem etiqueta. As paredes não mudam.
  /** Sala 4 × 3 m e uma parede de `t` paralela à de baixo, com `frestaMm` entre as faces, de eixo a eixo. */
  function comParalela(frestaMm: number, t = 100): BlueprintModel {
    const y = 75 + frestaMm + t / 2;
    return sala(0, (l) => [parede(l, 0, y, 4000, y, t)]);
  }
  const vaziosEstreitos = (m: BlueprintModel) => m.spaces.filter((s) => !s.vazio || areaDoVazio(s) < 1_000_000);

  it('fresta de 25 mm entre duas paredes paralelas: só a sala, nenhum ambiente de 25 mm', () => {
    const m = comParalela(25);
    expect(vaziosEstreitos(m)).toEqual([]);
    expect(m.spaces).toHaveLength(1);
    expect(areaDoVazio(m.spaces[0])).toBeCloseTo(3850 * (2925 - (75 + 25 + 100)), 3);
  });

  it('o caso do pedido: afinar a parede colada (150 → 100) não cria ambiente na fresta', () => {
    const { base, levelId } = nivel();
    let m = applyBatch(base, [
      parede(levelId, 0, 0, 4000, 0),
      parede(levelId, 4000, 0, 4000, 3000),
      parede(levelId, 4000, 3000, 0, 3000),
      parede(levelId, 0, 3000, 0, 0),
      parede(levelId, 0, 150, 4000, 150),
    ]).model;
    const colada = m.walls[4].id;
    m = applyBatch(m, [{ type: 'SetThickness', wallId: colada, thicknessMm: 100 }]).model;
    expect(vaziosEstreitos(m)).toEqual([]);
    // Só a sala. (Coladas, o anel de eixo de 150 entre as duas era "ambiente de eixo sem vazio"; com a fresta dentro,
    // ele sai.)
    expect(m.spaces).toHaveLength(1);
    expect(areaDoVazio(m.spaces[0])).toBeCloseTo(3850 * (2925 - (75 + 25 + 100)), 3);
  });

  it('49 mm ainda é fresta; 50 mm já é ambiente (o limite é "menos de 50")', () => {
    expect(vaziosEstreitos(comParalela(49))).toEqual([]);
    const com50 = vaziosEstreitos(comParalela(50));
    expect(com50).toHaveLength(1);
    expect(areaDoVazio(com50[0])).toBeCloseTo(3850 * 50, 3);
  });
});
