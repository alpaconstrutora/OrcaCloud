/**
 * CORPO DA PAREDE — a base das medidas (17/12/2026, plano
 * `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`, Tarefa 1).
 *
 * *"Fisicamente uma parede termina na face externa na parede que se liga. Da
 * forma que está hoje todas as medidas das paredes ficam erradas."* O
 * quantitativo media pelo EIXO; aqui nasce o corpo recortado face a face (a
 * mesma mitra do 3D, `mitraDaPonta`), de onde comprimento, faces e volume vão
 * sair. O invariante que segura tudo: a soma dos corpos (com os miolos) é a
 * área da UNIÃO — nada contado duas vezes, nada faltando.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  corpoDaParede,
  corposDoNivel,
  emptyModel,
  faceDaCamadaMm,
  type BlueprintModel,
  type CamadaParede,
  type Command,
  type Wall,
} from '../utils/blueprintKernel';

const H = 2800;

function planta(paredes: [number, number, number, number, number][]): BlueprintModel {
  const base = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: H }]).model;
  const levelId = base.levels[0].id;
  const cmds: Command[] = paredes.map(([ax, ay, bx, by, t]) => ({
    type: 'AddWall',
    levelId,
    a: { x: ax, y: ay },
    b: { x: bx, y: by },
    thicknessMm: t,
    heightMm: H,
  }));
  return applyBatch(base, cmds).model;
}

const corpos = (m: BlueprintModel) => corposDoNivel(m, m.levels[0].id);
const somaComMiolo = (m: BlueprintModel) => [...corpos(m).values()].reduce((s, c) => s + c.areaPlantaMm2 + c.mioloMm2, 0);
const parede = (m: BlueprintModel, i: number): Wall => m.walls[i];

describe('corpo da parede — recortado nas junções', () => {
  it('ponta livre: o corpo é o retângulo do eixo', () => {
    const m = planta([[0, 0, 4000, 0, 150]]);
    const c = corpoDaParede(m.walls, parede(m, 0));
    expect(c.comprimentoMm).toBeCloseTo(4000, 6);
    expect(c.faceEsquerdaMm).toBeCloseTo(4000, 6);
    expect(c.faceDireitaMm).toBeCloseTo(4000, 6);
    expect(c.areaPlantaMm2).toBeCloseTo(4000 * 150, 3);
    expect(c.mioloMm2).toBe(0);
  });

  it('canto em L de 150: comprimento = eixo (a mitra divide o canto), faces 3925/4075 e 3075/2925, soma = união', () => {
    const m = planta([
      [0, 0, 4000, 0, 150],
      [0, 0, 0, 3000, 150],
    ]);
    const [c1, c2] = [corpoDaParede(m.walls, parede(m, 0)), corpoDaParede(m.walls, parede(m, 1))];
    expect(c1.comprimentoMm).toBeCloseTo(4000, 6);
    expect(c2.comprimentoMm).toBeCloseTo(3000, 6);
    // Parede 1 (a→b = +x): esquerda = +y, o lado de dentro do L.
    expect(c1.faceEsquerdaMm).toBeCloseTo(3925, 6);
    expect(c1.faceDireitaMm).toBeCloseTo(4075, 6);
    // Parede 2 (a→b = +y): esquerda = −x, o lado de fora.
    expect(c2.faceEsquerdaMm).toBeCloseTo(3075, 6);
    expect(c2.faceDireitaMm).toBeCloseTo(2925, 6);
    expect(somaComMiolo(m)).toBeCloseTo(4075 * 150 + 2925 * 150, 3);
  });

  it('T: o ramo de 150 para na face da hospedeira de 200 — 2000 − 100 = 1900; a hospedeira segue inteira', () => {
    const m = planta([
      [0, 0, 6000, 0, 200],
      [3000, 0, 3000, 2000, 150],
    ]);
    const host = corpoDaParede(m.walls, parede(m, 0));
    const ramo = corpoDaParede(m.walls, parede(m, 1));
    expect(ramo.comprimentoMm).toBeCloseTo(1900, 6);
    expect(ramo.faceEsquerdaMm).toBeCloseTo(1900, 6);
    expect(ramo.faceDireitaMm).toBeCloseTo(1900, 6);
    expect(host.comprimentoMm).toBeCloseTo(6000, 6);
    expect(somaComMiolo(m)).toBeCloseTo(6000 * 200 + 1900 * 150, 3);
  });

  it('T com ramo MAIS GROSSO que a hospedeira: 200 numa de 150 — 2000 − 75 = 1925 (não atravessa)', () => {
    const m = planta([
      [0, 0, 6000, 0, 150],
      [3000, 0, 3000, 2000, 200],
    ]);
    expect(corpoDaParede(m.walls, parede(m, 1)).comprimentoMm).toBeCloseTo(1925, 6);
    expect(somaComMiolo(m)).toBeCloseTo(6000 * 150 + 1925 * 200, 3);
  });

  it('T de eixo partilhado (hospedeira em dois trechos + ramo): o miolo vai, em partes iguais, aos dois trechos mais grossos; soma = união', () => {
    const m = planta([
      [0, 0, 3000, 0, 200],
      [3000, 0, 6000, 0, 200],
      [3000, 0, 3000, 2000, 150],
    ]);
    const c = corpos(m);
    const [h1, h2, ramo] = m.walls.map((w) => c.get(w.id)!);
    expect(ramo.mioloMm2).toBe(0);
    expect(h1.mioloMm2).toBeGreaterThan(0);
    expect(h1.mioloMm2).toBeCloseTo(h2.mioloMm2, 6);
    expect(ramo.comprimentoMm).toBeCloseTo(1900, 6);
    expect(somaComMiolo(m)).toBeCloseTo(6000 * 200 + 1900 * 150, 3);
  });

  // Achado na planta real de 06/12: paredes que se CRUZAM no meio do vão, sem nenhuma cortada no cruzamento,
  // contavam o quadrado do cruzamento nas duas (0,04 m² por cruzamento de 200 × 200). A mitra só trata pontas.
  it('cruzamento em X de espessuras iguais (200 × 200): cada uma cede metade do quadrado — 6000 − 100 = 5900; soma = união', () => {
    const m = planta([
      [0, 3000, 6000, 3000, 200],
      [3000, 0, 3000, 6000, 200],
    ]);
    for (const w of m.walls) expect(corpoDaParede(m.walls, w).comprimentoMm).toBeCloseTo(5900, 6);
    expect(somaComMiolo(m)).toBeCloseTo(2 * 6000 * 200 - 200 * 200, 3);
  });

  it('cruzamento em X de espessuras diferentes (200 × 150): a mais fina é a interrompida — cede o pedaço inteiro', () => {
    const m = planta([
      [0, 3000, 6000, 3000, 200],
      [3000, 0, 3000, 6000, 150],
    ]);
    expect(corpoDaParede(m.walls, parede(m, 0)).comprimentoMm).toBeCloseTo(6000, 6);
    expect(corpoDaParede(m.walls, parede(m, 1)).comprimentoMm).toBeCloseTo(6000 - 200, 6);
    expect(somaComMiolo(m)).toBeCloseTo(6000 * 200 + 6000 * 150 - 200 * 150, 3);
  });

  it('cruzamento oblíquo (45°): o pedaço é o losango t1·t2/sen θ', () => {
    const m = planta([
      [0, 0, 6000, 0, 200],
      [1000, -2000, 5000, 2000, 200],
    ]);
    const losango = (200 * 200) / Math.sin(Math.PI / 4);
    const L2 = Math.hypot(4000, 4000);
    expect(corpoDaParede(m.walls, parede(m, 0)).areaPlantaMm2).toBeCloseTo(6000 * 200 - losango / 2, 0);
    expect(corpoDaParede(m.walls, parede(m, 1)).areaPlantaMm2).toBeCloseTo(L2 * 200 - losango / 2, 0);
  });

  it('canto agudo de 20°: comprimento finito, não negativo e no máximo eixo + 4 meias espessuras', () => {
    const ang = (20 * Math.PI) / 180;
    const m = planta([
      [0, 0, 5000, 0, 150],
      [0, 0, Math.round(5000 * Math.cos(ang)), Math.round(5000 * Math.sin(ang)), 150],
    ]);
    for (const w of m.walls) {
      const c = corpoDaParede(m.walls, w);
      expect(Number.isFinite(c.comprimentoMm)).toBe(true);
      expect(c.comprimentoMm).toBeGreaterThanOrEqual(0);
      expect(c.comprimentoMm).toBeLessThanOrEqual(5000 + 4 * 75 + 1);
    }
  });

  it('parede presa entre duas mais grossas (eixo 120, recuo 100 + 100): corpo degenerado sem NaN e com área ≥ 0', () => {
    const m = planta([
      [0, 0, 0, 3000, 200],
      [120, 0, 120, 3000, 200],
      [0, 1500, 120, 1500, 120],
    ]);
    const c = corpoDaParede(m.walls, parede(m, 2));
    expect(Number.isNaN(c.areaPlantaMm2)).toBe(false);
    expect(c.areaPlantaMm2).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(c.comprimentoMm)).toBe(false);
  });

  it('camada: a reta no meio de cada camada, recortada pela mitra — num L de 200, a camada de 140 (centro a 95 mm da face esquerda) mede 3995', () => {
    const base = planta([
      [0, 0, 4000, 0, 200],
      [0, 0, 0, 3000, 200],
    ]);
    const camadas: CamadaParede[] = [
      { espessuraMm: 25, itemCode: '', descricao: 'reboco', funcao: 'REVESTIMENTO' },
      { espessuraMm: 140, itemCode: '', descricao: 'bloco', funcao: 'VEDACAO' },
      { espessuraMm: 10, itemCode: '', descricao: 'chapisco', funcao: 'REVESTIMENTO' },
      { espessuraMm: 25, itemCode: '', descricao: 'reboco', funcao: 'REVESTIMENTO' },
    ];
    const m = applyBatch(base, [{ type: 'SetWallLayers', wallId: base.walls[0].id, camadas }]).model;
    const w = m.walls[0];
    const c = corpoDaParede(m.walls, w);
    // Face esquerda (+y, dentro do L) 3900; direita 4100. A reta y = 100 − 95 = 5 corta a mitra x = y em x = 5.
    expect(faceDaCamadaMm(c, w, 1)).toBeCloseTo(3995, 6);
    // A primeira camada encosta na face esquerda: centro a 12,5 mm → 3900 + 12,5.
    expect(faceDaCamadaMm(c, w, 0)).toBeCloseTo(3912.5, 6);
    // A última encosta na direita: 4100 − 12,5.
    expect(faceDaCamadaMm(c, w, 3)).toBeCloseTo(4087.5, 6);
  });
});
