/**
 * PAREDES EM LINHA, ESPESSURAS DIFERENTES, ENCOSTADAS PONTA COM PONTA (08/12/2026, print do Banheiro Un. 103 depois
 * do #999). Alinhadas pela FACE, os eixos ficam deslocados de meia diferença de espessura (20 e 15 cm → 25 mm): as
 * pontas se encostam mas nunca coincidem. O arranjo só unia pontas a até 5 mm — as duas seguiam "soltas" (bolinhas
 * laranja), o Juntar recusava ("paralelos sem estar na mesma linha") e o ambiente VAZAVA pela fresta de 25 mm: no
 * rascunho real, o "Banheiro" de 14,72 m² era o mesmo dos dois lados da parede.
 *
 * Regra: a ponta da parede FINA que encosta (no próprio eixo, até a tolerância) na ponta de uma parede paralela mais
 * GROSSA, sem sair da largura dela, está unida a ela — o arranjo ganha uma ponte entre as duas pontas, dentro do
 * corpo da grossa. Nenhuma parede anda nem gira.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, paredeQueContinuaNaPonta, emptyModel, pontasSoltasDoNivel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';

type Parede = [number, number, number, number, number?];
function cena(paredes: Parede[]): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = m.levels[0].id;
  m = applyBatch(
    m,
    paredes.map(([ax, ay, bx, by, esp]): Command => ({ type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: esp ?? 150, heightMm: 2800 })),
  ).model;
  return m;
}
const areasM2 = (m: BlueprintModel) => m.spaces.map((s) => Math.round(s.areaMm2 / 1e4) / 100).sort((a, b) => a - b);
const soltas = (m: BlueprintModel) => pontasSoltasDoNivel(m, m.levels[0]).map((s) => `${s.p.x},${s.p.y}`).sort();

/** Sala 4000 × 3000 (eixos), dividida ao meio por uma parede em x≈2000 feita de DOIS trechos que se encontram em y=1500. */
const SALA: Parede[] = [[0, 0, 4000, 0], [4000, 0, 4000, 3000], [4000, 3000, 0, 3000], [0, 3000, 0, 0]];
const divisoria = (baixo: Parede, cima: Parede) => cena([...SALA, baixo, cima]);

describe('parede em linha de espessura diferente, encostada ponta com ponta', () => {
  it('20 cm + 15 cm alinhadas pela face (eixos a 25 mm): unidas — sem pontas soltas, e a divisória separa dois ambientes', () => {
    // 20 cm em x=2000 (faces 1900–2100); 15 cm em x=2025 (faces 1950–2100): face direita alinhada.
    const m = divisoria([2000, 0, 2000, 1500, 200], [2025, 1500, 2025, 3000, 150]);
    expect(soltas(m)).toEqual([]);
    expect(m.spaces).toHaveLength(2);
    expect(areasM2(m).reduce((a, b) => a + b, 0)).toBeCloseTo(12, 1);
  });

  it('a ordem dos trechos não importa (15 cm embaixo, 20 cm em cima)', () => {
    const m = divisoria([2025, 0, 2025, 1500, 150], [2000, 1500, 2000, 3000, 200]);
    expect(soltas(m)).toEqual([]);
    expect(m.spaces).toHaveLength(2);
  });

  it('desalinho menor que meia diferença (a fina cabe na largura da grossa): unidas também', () => {
    const m = divisoria([2000, 0, 2000, 1500, 200], [2010, 1500, 2010, 3000, 150]);
    expect(soltas(m)).toEqual([]);
    expect(m.spaces).toHaveLength(2);
  });

  it('a fina ENTRANDO no corpo da grossa (18 mm, como ficou no rascunho real ao encostar arrastando): unidas', () => {
    const m = divisoria([2000, 0, 2000, 1500, 200], [2025, 1482, 2025, 3000, 150]);
    expect(soltas(m)).toEqual([]);
    expect(m.spaces).toHaveLength(2);
  });

  it('entrando mais que a espessura da grossa já é correr lado a lado — não une', () => {
    const m = divisoria([2000, 0, 2000, 1500, 200], [2025, 1250, 2025, 3000, 150]);
    expect(soltas(m)).toEqual(['2000,1500', '2025,1250']);
  });

  it('com folga AO LONGO do eixo (10 cm entre as pontas) não une: é fresta, e o Juntar é que fecha', () => {
    const m = divisoria([2000, 0, 2000, 1500, 200], [2025, 1600, 2025, 3000, 150]);
    expect(soltas(m)).toEqual(['2000,1500', '2025,1600']);
    expect(m.spaces).toHaveLength(1);
  });

  it('mesma espessura deslocada de lado (DXF desencontrado) não une: a fina não cabe na grossa — é a junta paralela', () => {
    const m = divisoria([2000, 0, 2000, 1500, 150], [2025, 1500, 2025, 3000, 150]);
    expect(soltas(m)).toEqual(['2000,1500', '2025,1500']);
    // As pontas seguem soltas pelo eixo, mas os CORPOS se sobrepõem 125 mm: o vazio entre eles já divide (kernel
    // 0.131.0). Era 1 ambiente pelo eixo.
    expect(m.spaces).toHaveLength(2);
  });

  it('a fina saindo da largura da grossa (desalinho de 6 cm, mais que meia diferença) não une', () => {
    const m = divisoria([2000, 0, 2000, 1500, 200], [2060, 1500, 2060, 3000, 150]);
    expect(soltas(m)).toEqual(['2000,1500', '2060,1500']);
  });

  it('lado a lado (as duas voltam para o mesmo lado a partir do encontro) não une', () => {
    const m = cena([...SALA, [2000, 0, 2000, 1500, 200], [2025, 1500, 2025, 800, 150]]);
    expect(soltas(m)).toEqual(['2000,1500', '2025,1500', '2025,800']);
  });
});

/** A parede de um cenário pela ponta (a, b) — os ids são do kernel. */
const pela = (m: BlueprintModel, ax: number, ay: number) => m.walls.find((w) => w.a.x === ax && w.a.y === ay)!;

describe('paredeQueContinuaNaPonta — a mesma regra, por ponta, para o DESENHO (14/12/2026, varanda do Garden)', () => {
  // A planta baixa pinta cada parede com a ponta fechada por uma linha; na continuação alinhada pela face a linha
  // atravessava o encontro (a de 15 em cima da de 20 com um risco no meio). O desenho pergunta, por ponta, se ela
  // segue numa paralela — e qual.
  it('20 embaixo e 15 em cima (eixos a 25 mm): cada ponta do encontro devolve a outra parede', () => {
    const m = divisoria([2000, 0, 2000, 1500, 200], [2025, 1500, 2025, 3000, 150]);
    const grossa = pela(m, 2000, 0);
    const fina = pela(m, 2025, 1500);
    const ws = m.walls;
    expect(paredeQueContinuaNaPonta(ws, fina, 'a')?.id).toBe(grossa.id);
    expect(paredeQueContinuaNaPonta(ws, grossa, 'b')?.id).toBe(fina.id);
    // As pontas de fora, presas na sala, não continuam em paralela nenhuma.
    expect(paredeQueContinuaNaPonta(ws, fina, 'b')).toBeNull();
    expect(paredeQueContinuaNaPonta(ws, grossa, 'a')).toBeNull();
  });

  it('lado a lado, folga ao longo do eixo e mesma espessura deslocada: nenhuma', () => {
    const lado = cena([...SALA, [2000, 0, 2000, 1500, 200], [2025, 1500, 2025, 800, 150]]);
    expect(paredeQueContinuaNaPonta(lado.walls, pela(lado, 2025, 1500), 'a')).toBeNull();
    const folga = divisoria([2000, 0, 2000, 1500, 200], [2025, 1600, 2025, 3000, 150]);
    expect(paredeQueContinuaNaPonta(folga.walls, pela(folga, 2025, 1600), 'a')).toBeNull();
    const mesma = divisoria([2000, 0, 2000, 1500, 150], [2025, 1500, 2025, 3000, 150]);
    expect(paredeQueContinuaNaPonta(mesma.walls, pela(mesma, 2025, 1500), 'a')).toBeNull();
  });
});
