/**
 * QUANTITATIVO PELO CORPO DA PAREDE (quant-1.32.0, 17/12/2026 — Tarefa 2 do
 * plano `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`).
 *
 * *"Fisicamente uma parede termina na face externa na parede que se liga. Da
 * forma que está hoje todas as medidas das paredes ficam erradas."* Até a
 * 1.31.0 a parede era medida pelo EIXO, de ponta a ponta; o ramo de um T
 * contava meia espessura da hospedeira. Agora comprimento, faces, volume e
 * camadas saem de `corpoDaParede` — e o rodapé e o revestimento derivados do
 * ambiente andam pela FACE INTERNA, não pelo perímetro de eixo.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  computeQuantities,
  emptyModel,
  KERNEL_VERSION,
  POLITICA_PADRAO,
  type BlueprintModel,
  type CamadaParede,
  type Command,
} from '../utils/blueprintKernel';
import { sugerirRodapes } from '../utils/blueprintRodape';

const H = 2800;

function planta(paredes: [number, number, number, number, number][]): BlueprintModel {
  const base = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: H }]).model;
  const levelId = base.levels[0].id;
  const cmds: Command[] = paredes.map(([ax, ay, bx, by, t]) => ({ type: 'AddWall', levelId, a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm: t, heightMm: H }));
  return applyBatch(base, cmds).model;
}
const q = (m: BlueprintModel) => computeQuantities(m, POLITICA_PADRAO, KERNEL_VERSION);

describe('quantitativo pelo corpo da parede (quant-1.32.0)', () => {
  it('versão nova', () => {
    expect(POLITICA_PADRAO.version).toBe('quant-1.35.0');
  });

  it('canto em L de 150: comprimento = eixo; faces 3,925 (dentro) e 4,075 (fora) medidas separadas', () => {
    const p = q(planta([[0, 0, 4000, 0, 150], [0, 0, 0, 3000, 150]])).paredes[0];
    expect(p.comprimentoM).toBeCloseTo(4, 6);
    expect(p.comprimentoEixoM).toBeCloseTo(4, 6);
    expect(p.faceEsquerdaM).toBeCloseTo(3.925, 6);
    expect(p.faceDireitaM).toBeCloseTo(4.075, 6);
    expect(p.areaFaceEsquerdaLiquidaM2).toBeCloseTo(3.925 * 2.8, 6);
    expect(p.areaFaceDireitaLiquidaM2).toBeCloseTo(4.075 * 2.8, 6);
  });

  it('T: o ramo mede 1,90 (era 2,00 pelo eixo) e o volume total cai exatamente 0,10 × 0,15 × 2,80', () => {
    const r = q(planta([[0, 0, 6000, 0, 200], [3000, 0, 3000, 2000, 150]]));
    const ramo = r.paredes[1];
    expect(ramo.comprimentoM).toBeCloseTo(1.9, 6);
    expect(ramo.comprimentoEixoM).toBeCloseTo(2, 6);
    const volume = r.paredes.reduce((s, p) => s + p.volumeM3, 0);
    expect(volume).toBeCloseTo((6 * 0.2 + 2 * 0.15) * 2.8 - 0.1 * 0.15 * 2.8, 9);
  });

  it('T de eixo partilhado: o miolo entra no volume (os dois trechos da hospedeira somam 6,00 m)', () => {
    const r = q(planta([[0, 0, 3000, 0, 200], [3000, 0, 6000, 0, 200], [3000, 0, 3000, 2000, 150]]));
    expect(r.paredes[0].comprimentoM + r.paredes[1].comprimentoM).toBeCloseTo(6, 6);
    const volume = r.paredes.reduce((s, p) => s + p.volumeM3, 0);
    expect(volume).toBeCloseTo((6 * 0.2 + 1.9 * 0.15) * 2.8, 9);
  });

  it('camadas: a soma dos volumes das camadas é o volume da parede (com miolo e tudo)', () => {
    const base = planta([[0, 0, 3000, 0, 200], [3000, 0, 6000, 0, 200], [3000, 0, 3000, 2000, 150]]);
    const camadas: CamadaParede[] = [
      { espessuraMm: 25, itemCode: '', descricao: 'reboco', funcao: 'REVESTIMENTO' },
      { espessuraMm: 150, itemCode: '', descricao: 'bloco', funcao: 'VEDACAO' },
      { espessuraMm: 25, itemCode: '', descricao: 'reboco', funcao: 'REVESTIMENTO' },
    ];
    const m = applyBatch(base, [{ type: 'SetWallLayers', wallId: base.walls[0].id, camadas }]).model;
    const p = q(m).paredes[0];
    const soma = p.camadas.reduce((s, c) => s + c.volumeM3, 0);
    expect(soma).toBeCloseTo(p.volumeM3, 9);
    // A camada do lado do ramo (esquerda, +y) é mais curta que a do outro lado.
    expect(p.camadas[0].areaFaceM2).toBeLessThan(p.camadas[2].areaFaceM2);
  });

  it('porta maior que a face que sobra (parede curta presa entre duas de 200): área líquida nunca negativa', () => {
    const base = planta([[0, 0, 0, 3000, 200], [700, 0, 700, 3000, 200], [0, 1500, 700, 1500, 150]]);
    const m = applyCommand(base, { type: 'AddOpening', wallId: base.walls[2].id, kind: 'door', offsetMm: 50, widthMm: 600, heightMm: 2800, sillMm: 0 }).model;
    const p = q(m).paredes[2];
    expect(p.faceEsquerdaM).toBeCloseTo(0.5, 6);
    expect(p.areaFaceEsquerdaLiquidaM2).toBeGreaterThanOrEqual(0);
    expect(p.areaFaceDireitaLiquidaM2).toBeGreaterThanOrEqual(0);
    expect(p.volumeM3).toBeGreaterThanOrEqual(0);
  });

  it('o uid da parede é o mesmo do modelo — a linha de orçamento continua da mesma parede, só o número muda', () => {
    const m = planta([[0, 0, 6000, 0, 200], [3000, 0, 3000, 2000, 150]]);
    expect(q(m).paredes.map((p) => p.uid)).toEqual(m.walls.map((w) => w.uid));
  });

  it('rodapé e revestimento derivados andam pela FACE INTERNA: sala 4 × 4 de eixo, parede 150 → 4 × 3,85 = 15,40 m', () => {
    let m = planta([[0, 0, 4000, 0, 150], [4000, 0, 4000, 4000, 150], [4000, 4000, 0, 4000, 150], [0, 4000, 0, 0, 150]]);
    const PINTURA: CamadaParede[] = [{ espessuraMm: 1, itemCode: '', descricao: 'pintura', funcao: 'ACABAMENTO' }];
    m = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala', acabamentos: { parede: { camadas: PINTURA, baseMm: 0, topoMm: 1000 } } }).model;
    const a = q(m).ambientes[0];
    expect(a.comprimentoRodapeM).toBeCloseTo(15.4, 6);
    expect(a.revestimento!.areaM2).toBeCloseTo(15.4 * 1, 6);
  });

  it('andares iguais (paredes nos mesmos eixos): a porta de um andar não sai do rodapé do outro', () => {
    let m = applyBatch(emptyModel(), [
      { type: 'AddLevel', name: 'Pav 1', elevationMm: 0, defaultHeightMm: H },
      { type: 'AddLevel', name: 'Pav 2', elevationMm: 3000, defaultHeightMm: H },
    ]).model;
    const [l1, l2] = m.levels.map((l) => l.id);
    const sala = (levelId: string): Command[] =>
      ([[0, 0, 4000, 0], [4000, 0, 4000, 4000], [4000, 4000, 0, 4000], [0, 4000, 0, 0]] as const).map(([ax, ay, bx, by]) => ({
        type: 'AddWall', levelId, a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm: 150, heightMm: H,
      }));
    m = applyBatch(m, [...sala(l1), ...sala(l2)]).model;
    const doPav2 = m.walls.find((w) => w.levelId === l2)!;
    m = applyCommand(m, { type: 'AddOpening', wallId: doPav2.id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 }).model;
    const amb = q(m).ambientes;
    const de = (levelId: string) => amb.find((a) => m.spaces.find((s) => s.id === a.spaceId)?.levelId === levelId)!;
    expect(de(l1).comprimentoRodapeM).toBeCloseTo(15.4, 6); // 4 × 3,85, sem porta
    expect(de(l2).comprimentoRodapeM).toBeCloseTo(15.4 - 0.9, 6);
  });

  it('o gerador de trechos de rodapé corre na FACE INTERNA e soma o mesmo que o derivado', () => {
    let m = planta([[0, 0, 4000, 0, 150], [4000, 0, 4000, 4000, 150], [4000, 4000, 0, 4000, 150], [0, 4000, 0, 0, 200]]);
    m = applyCommand(m, { type: 'AddOpening', wallId: m.walls[0].id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 }).model;
    const { sugestoes } = sugerirRodapes(m, m.levels[0].id);
    const somaMm = sugestoes.reduce((s, x) => s + x.comprimentoMm, 0);
    // Faces: 4000 − 100 − 75 (base, esquerda de 200) − 0,9 de porta; 4000 − 150 (direita); 4000 − 75 − 100 (topo);
    // 4000 − 150 (esquerda) → 3,825 + 3,85 + 3,825 + 3,85 − 0,9 = 14,45 m.
    expect(somaMm / 1000).toBeCloseTo(14.45, 6);
    expect(q(m).ambientes[0].comprimentoRodapeM).toBeCloseTo(somaMm / 1000, 6);
    // O trecho da parede de baixo fica a meia espessura do eixo (y = 75), e começa na face da parede de 200 (x = 100).
    const deBaixo = sugestoes.map((x) => (x.comando as Extract<Command, { type: 'AddRodape' }>).pontos).filter((p) => p.every((pt) => pt.y === 75));
    expect(deBaixo.length).toBe(2);
    expect(Math.min(...deBaixo.flat().map((p) => p.x))).toBe(100);
  });
});
