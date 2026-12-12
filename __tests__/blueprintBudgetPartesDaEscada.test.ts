/**
 * ORÇAMENTO DA ESCADA POR PARTE — frente 3c, entrega 2 (11/12/2026). O material do degrau e do espelho, medido pela
 * escada do desenho publicado: degrau em un (degraus), m² (área em planta, com o patamar; rampa: inclinada × largura)
 * ou m (degraus × largura); espelho em m² (degraus × largura × espelho), m (degraus × largura) ou un. Rampa não tem
 * espelho. As linhas SOMAM com as medidas genéricas (DEGRAUS, AREA_ESCADA). Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, computeQuantities, emptyModel, point, type BlueprintModel } from '../utils/blueprintKernel';
import { codigosDasPartesDaEscada, gerarLancamentosDasPartesDaEscada, GRUPO_DAS_PARTES_DA_ESCADA, type ContextoGeracao } from '../utils/blueprintBudget';
import type { SinapiItem } from '../types/budget';
import { SinapiType } from '../types/budget';

const CTX: ContextoGeracao = { studyId: 'st1', studyName: 'Casa teste', snapshotId: 'sn1', snapshotHash: 'abcdef0123456789', revision: 3 };
const item = (code: string, unit: string): SinapiItem => ({ code, description: `Item ${code}`, unit, price: 10, type: SinapiType.COMPOSITION, category: 'Material' });
const itens = (...xs: SinapiItem[]) => new Map(xs.map((x) => [x.code, x]));

/** Escada reta, 2,80 m de desnível, espelho alvo 17,5 cm → 16 degraus; largura 1,20 m. */
function desenho(...escadas: { tipo?: 'ESCADA' | 'RAMPA'; y?: number; materiais: Record<string, string> }[]): BlueprintModel {
  const m0 = applyBatch(emptyModel(), [
    { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 },
    { type: 'AddLevel', name: 'S', elevationMm: 2800, defaultHeightMm: 2800 },
  ]).model;
  return applyBatch(
    m0,
    escadas.map((e, i) => ({
      type: 'AddEscada' as const,
      levelId: m0.levels[0].id,
      tipo: e.tipo ?? 'ESCADA',
      pontos: [point(0, (e.y ?? i * 3000)), point(e.tipo === 'RAMPA' ? 33600 : 4200, (e.y ?? i * 3000))],
      larguraMm: 1200,
      alvoEspelhoMm: 175,
      materiais: e.materiais,
    })),
  ).model;
}
const gerar = (m: BlueprintModel, ...xs: SinapiItem[]) => gerarLancamentosDasPartesDaEscada(m, computeQuantities(m), itens(...xs), CTX);

describe('orçamento da escada por parte', () => {
  it('degrau em m²: uma linha com a área em planta, id estável e o bloco próprio', () => {
    const m = desenho({ materiais: { DEGRAU: 'GR' } });
    const q = computeQuantities(m).escadas[0];
    const r = gerar(m, item('GR', 'm²'));
    expect(r.divergencias).toEqual([]);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ id: 'bp:st1:escada-parte:DEGRAU:GR', group: GRUPO_DAS_PARTES_DA_ESCADA, quantity: q.areaPlantaM2 });
    expect(GRUPO_DAS_PARTES_DA_ESCADA).toBe('Escadas — partes');
  });

  it('degrau em un = nº de PISOS (espelhos − 1: o topo do último espelho é o piso de cima); em m = pisos × largura', () => {
    const m = desenho({ materiais: { DEGRAU: 'GR' } });
    const q = computeQuantities(m).escadas[0];
    expect(q.degraus).toBe(16);
    const un = gerar(m, item('GR', 'un')).entries[0];
    expect(un.quantity).toBe(15);
    expect(un.calculationMemory?.formula).toMatch(/pisos/);
    expect(gerar(m, item('GR', 'm')).entries[0].quantity).toBeCloseTo(15 * 1.2, 6);
  });

  it('espelho em m² = espelhos × largura × espelho; em m = espelhos × largura; em un = espelhos', () => {
    const m = desenho({ materiais: { ESPELHO: 'GR2' } });
    const q = computeQuantities(m).escadas[0];
    expect(gerar(m, item('GR2', 'm²')).entries[0].quantity).toBeCloseTo(16 * 1.2 * q.espelhoM, 6);
    expect(gerar(m, item('GR2', 'm')).entries[0].quantity).toBeCloseTo(16 * 1.2, 6);
    expect(gerar(m, item('GR2', 'un')).entries[0].quantity).toBe(16);
  });

  it('rampa: o espelho guardado não orça; o piso em m² = inclinada × largura (Review Focus 3)', () => {
    const m = desenho({ tipo: 'RAMPA', materiais: { DEGRAU: 'GR', ESPELHO: 'GR2' } });
    const q = computeQuantities(m).escadas[0];
    const r = gerar(m, item('GR', 'm²'), item('GR2', 'm²'));
    expect(r.entries.map((e) => e.sinapiItem.code)).toEqual(['GR']);
    expect(r.entries[0].quantity).toBeCloseTo(q.comprimentoInclinadoM * 1.2, 6);
    expect(r.divergencias).toEqual([]);
  });

  it('item em kg vira divergência com a parte e o código; código fora do catálogo, "não encontrado"', () => {
    const m = desenho({ materiais: { DEGRAU: 'GR', ESPELHO: 'NAO-HA' } });
    const r = gerar(m, item('GR', 'kg'));
    expect(r.entries).toEqual([]);
    expect(r.divergencias.map((d) => d.motivo).join(' | ')).toMatch(/degrau.*GR.*kg/i);
    expect(r.divergencias.map((d) => d.motivo).join(' | ')).toMatch(/NAO-HA.*não encontrado/);
  });

  it('duas escadas com o mesmo código somam numa linha', () => {
    const m = desenho({ materiais: { DEGRAU: 'GR' } }, { materiais: { DEGRAU: 'GR' } });
    const r = gerar(m, item('GR', 'un'));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].quantity).toBe(30);
  });

  it('escada e rampa com o mesmo código de degrau, item em un: a escada orça; só a rampa vira divergência', () => {
    const m = desenho({ materiais: { DEGRAU: 'GR' } }, { tipo: 'RAMPA', y: 6000, materiais: { DEGRAU: 'GR' } });
    const r = gerar(m, item('GR', 'un'));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].quantity).toBe(15);
    expect(r.divergencias).toHaveLength(1);
    expect(r.divergencias[0].motivo).toMatch(/rampa.*m²/i);
    // A linha saiu: a divergência é PARCIAL (o painel não a conta como recusa).
    expect(r.divergencias[0].parcial).toBe(true);
  });

  it('escada e rampa no mesmo código, item em un COM equivalência para m²: a grandeza que mede as duas vence — uma linha, sem divergência', () => {
    const m = desenho({ materiais: { DEGRAU: 'GR' } }, { tipo: 'RAMPA', y: 6000, materiais: { DEGRAU: 'GR' } });
    const [qe, qr] = computeQuantities(m).escadas;
    const eqs = new Map([['GR', [{ itemCode: 'GR', unidadeBase: 'UN', unidade: 'M2', fator: 0.5 }]]]);
    const r = gerarLancamentosDasPartesDaEscada(m, computeQuantities(m), itens(item('GR', 'UN')), CTX, eqs);
    expect(r.divergencias).toEqual([]);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].quantity).toBeCloseTo((qe.areaPlantaM2 + qr.comprimentoInclinadoM * 1.2) * 0.5, 6);
    expect(r.entries[0].calculationMemory?.formula).toMatch(/área em planta.*escadas.*inclinado.*rampas/);
  });

  it('escada e rampa com o mesmo código de degrau, item em m²: uma linha somando as duas', () => {
    const m = desenho({ materiais: { DEGRAU: 'GR' } }, { tipo: 'RAMPA', y: 6000, materiais: { DEGRAU: 'GR' } });
    const [qe, qr] = computeQuantities(m).escadas;
    const r = gerar(m, item('GR', 'm²'));
    expect(r.divergencias).toEqual([]);
    expect(r.entries[0].quantity).toBeCloseTo(qe.areaPlantaM2 + qr.comprimentoInclinadoM * 1.2, 6);
  });

  it('os códigos das partes entram na resolução de itens', () => {
    const m = desenho({ materiais: { DEGRAU: 'GR' } }, { materiais: { DEGRAU: 'GR', ESPELHO: 'GR2' } });
    expect(codigosDasPartesDaEscada(m).sort()).toEqual(['GR', 'GR2']);
  });
});
