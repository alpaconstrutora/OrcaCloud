/** O bloco e as estacas pela carga, com casos conferidos à mão. */
import { describe, expect, it } from 'vitest';
import type { Structural } from '../utils/blueprintKernel';
import { blocosSeSobrepoem, dimensionarBloco, tiposDeEstaca, type EntradaDoBloco } from '../utils/preDimensionamentoDaFundacao';

const peca = (s: Partial<Structural> & Pick<Structural, 'kind'>): Structural => ({
  id: 's', uid: 'u', levelId: 'l', pontos: [{ x: 0, y: 0 }], larguraMm: 190, profundidadeMm: 190, alturaMm: 3000, baseMm: -500, circular: false, rotacaoDeg: 0, rotulo: null, ...s,
}) as Structural;
const BLOCO = peca({ kind: 'BLOCO_COROAMENTO', larguraMm: 600, profundidadeMm: 600, alturaMm: 600, baseMm: -1100 });
const PILAR = peca({ kind: 'PILAR' });
const base: EntradaDoBloco = { bloco: BLOCO, estacas: [{ x: 0, y: 0 }], diametroMm: 300, pilares: [PILAR], cargaKn: 300, capacidadeKn: 400, concretoKnM3: 25, travado: false };

describe('bloco e estacas pela carga', () => {
  it('300 kN numa estaca de 400: fica como está, com o peso do bloco na conta', () => {
    const r = dimensionarBloco(base);
    expect(r.estacas).toEqual([{ x: 0, y: 0 }]);
    expect(r.medidas).toEqual({ larguraMm: 600, profundidadeMm: 600, alturaMm: 600, baseMm: -1100, centro: { x: 0, y: 0 } });
    expect(r.cargaKn).toBeCloseTo(305.4, 6); // 0,6 × 0,6 × 0,6 × 25
    expect([r.situacao, r.motivo]).toEqual(['PASSA', '305 kN por estaca, de 400.']);
  });

  it('o peso do bloco pode pedir mais uma: 398 kN não cabem em uma de 400', () => {
    expect(dimensionarBloco({ ...base, cargaKn: 398 }).estacas).toHaveLength(2);
  });

  it('1.500 kN: 4 estacas em quadrado a 3Ø, bloco 150 × 150, centro no pilar', () => {
    const r = dimensionarBloco({ ...base, cargaKn: 1500 });
    expect(r.estacas).toHaveLength(4);
    expect(new Set(r.estacas.map((p) => `${Math.abs(p.x)},${Math.abs(p.y)}`))).toEqual(new Set(['450,450']));
    expect(r.medidas).toMatchObject({ larguraMm: 1500, profundidadeMm: 1500, alturaMm: 600 });
    expect(r.situacao).toBe('PASSA');
  });

  it('bloco rígido: 9 estacas de Ø 40 pedem altura maior; o topo fica e a base desce', () => {
    const r = dimensionarBloco({ ...base, diametroMm: 400, capacidadeKn: 700, cargaKn: 6000 });
    expect(r.estacas).toHaveLength(9);
    expect(r.medidas.larguraMm).toBe(3100);
    expect(r.medidas.alturaMm).toBe(1000); // (3100 − 190) / 3 = 970
    expect(r.medidas.baseMm + r.medidas.alturaMm).toBe(-500);
  });

  it('duas estacas ficam ao longo do lado comprido do pilar', () => {
    const r = dimensionarBloco({ ...base, cargaKn: 600, pilares: [peca({ kind: 'PILAR', larguraMm: 190, profundidadeMm: 600 })] });
    expect(r.estacas.map((p) => p.x)).toEqual([0, 0]);
    expect(r.estacas.map((p) => p.y).sort((a, b) => a - b)).toEqual([-450, 450]);
    expect(r.medidas).toMatchObject({ larguraMm: 600, profundidadeMm: 1500 });
  });

  it('bloco girado: o arranjo gira com ele', () => {
    const r = dimensionarBloco({ ...base, cargaKn: 600, bloco: { ...BLOCO, rotacaoDeg: 90 }, pilares: [peca({ kind: 'PILAR', larguraMm: 190, profundidadeMm: 600 })] });
    expect(r.estacas.map((p) => p.y).sort((a, b) => a - b)).toEqual([-450, 450]);
    expect(r.medidas).toMatchObject({ larguraMm: 1500, profundidadeMm: 600 });
  });

  it('sem capacidade: a quantidade não muda, mas o bloco acompanha o pilar que cresceu e andou', () => {
    const r = dimensionarBloco({ ...base, capacidadeKn: null, cargaKn: 5000, pilares: [peca({ kind: 'PILAR', larguraMm: 650, pontos: [{ x: 230, y: 0 }] })] });
    expect(r.situacao).toBe('PENDENTE');
    expect(r.estacas).toEqual([{ x: 230, y: 0 }]);
    expect(r.medidas).toMatchObject({ larguraMm: 850, profundidadeMm: 600, centro: { x: 230, y: 0 } });
  });

  it('arranjo desenhado à mão se mantém; desvio de até 10 % do Ø é aceito', () => {
    const estacas = [{ x: -600, y: 0 }, { x: 640, y: 0 }];
    const r = dimensionarBloco({ ...base, bloco: { ...BLOCO, larguraMm: 1800 }, estacas, cargaKn: 700 });
    expect(r.estacas).toEqual(estacas);
    expect(r.medidas.centro).toEqual({ x: 0, y: 0 });
  });

  it('não usa 11 estacas, que ficariam em linha; acima de 12, reprova e diz quantas pede', () => {
    expect(dimensionarBloco({ ...base, cargaKn: 4100 }).estacas).toHaveLength(12);
    const r = dimensionarBloco({ ...base, cargaKn: 8000 });
    expect(r.situacao).toBe('REPROVADA');
    expect(r.motivo).toMatch(/^Pede 2\d estacas, e o bloco leva até 12/);
  });

  it('travado só é verificado; dois pilares no bloco ficam para quem projeta; carga para cima avisa; sem estaca avisa', () => {
    const t = dimensionarBloco({ ...base, cargaKn: 900, travado: true });
    expect([t.estacas.length, t.situacao, t.motivo]).toEqual([1, 'REPROVADA', 'Pede 3 estacas.']);
    const dois = dimensionarBloco({ ...base, cargaKn: 900, pilares: [PILAR, peca({ kind: 'PILAR', pontos: [{ x: 150, y: 0 }] })] });
    expect([dois.estacas.length, dois.motivo]).toEqual([1, 'Pede 3 estacas, e há 2 pilares neste bloco: refaça à mão.']);
    expect(dimensionarBloco({ ...base, cargaKn: -50 }).situacao).toBe('ATENCAO');
    expect(dimensionarBloco({ ...base, estacas: [] }).motivo).toBe('Bloco sem estaca.');
  });

  it('os tipos de estaca do desenho, e a sobreposição de blocos girados', () => {
    const e = (larguraMm: number, alturaMm: number) => peca({ kind: 'ESTACA', larguraMm, alturaMm });
    expect(tiposDeEstaca([e(400, 8000), e(300, 8000), e(300, 8000), BLOCO])).toEqual([
      { tipo: '300x8000', diametroMm: 300, comprimentoMm: 8000, quantidade: 2 }, { tipo: '400x8000', diametroMm: 400, comprimentoMm: 8000, quantidade: 1 },
    ]);
    const q = (x: number, y: number, r: number) => [{ x: x - r, y }, { x, y: y - r }, { x: x + r, y }, { x, y: y + r }];
    expect(blocosSeSobrepoem(q(0, 0, 500), q(700, 0, 500))).toBe(true);
    expect(blocosSeSobrepoem(q(0, 0, 500), q(700, 700, 500))).toBe(false);
  });
});
