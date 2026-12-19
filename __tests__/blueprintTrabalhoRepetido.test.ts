// @vitest-environment jsdom
/**
 * A Planta não refaz conta do prédio inteiro quando o desenho não mudou (19/12/2026, etapa 1 de
 * docs/planos/2026-12-19-lentidao-da-planta.md). Num prédio de 12 andares, cada zoom e cada seleção travava 1,3 s: a
 * assinatura do desenho era recalculada a cada redesenho da tela, e o canvas refazia as marcas da rede.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, snapshotHash, type BlueprintModel, type Command } from '../utils/blueprintKernel';

const contagem = vi.hoisted(() => ({ hash: 0, caminhos: [] as string[] }));
vi.mock('../utils/blueprintKernel', async (original) => {
  const k = await original<typeof import('../utils/blueprintKernel')>();
  return { ...k, snapshotHash: (m: BlueprintModel) => { contagem.hash++; return k.snapshotHash(m); } };
});
vi.mock('../utils/blueprintGrafoDeRede', async (original) => {
  const g = await original<typeof import('../utils/blueprintGrafoDeRede')>();
  return { ...g, menorCaminhoEntre: (...a: Parameters<typeof g.menorCaminhoEntre>) => { contagem.caminhos.push(`${a[0]} → ${a[1]}`); return g.menorCaminhoEntre(...a); } };
});

let modelo: BlueprintModel = emptyModel();
vi.mock('../services/blueprintService', () => ({
  getBranch: vi.fn(async () => ({ id: 'r1', base_revision: 0, parent_snapshot_id: null })),
  loadBranchModel: vi.fn(async () => modelo),
  getSnapshotIdentity: vi.fn(async () => null),
  publishSnapshot: vi.fn(),
  saveDraft: vi.fn(async () => {}),
}));

import { useBlueprintEditor } from '../hooks/useBlueprintEditor';
import { hashDaBaseEletrica } from '../utils/blueprintEletricaExecutivo';
import { HIPOTESES_PADRAO } from '../utils/blueprintEletricaDimensionamento';
import { HIPOTESES_CLIMATIZACAO_PADRAO } from '../utils/blueprintClimatizacao';
import { marcasDaClimatizacao } from '../utils/blueprintMarcasClimatizacao';

const parede = (levelId: string, y: number): Command => ({ type: 'AddWall', levelId, a: point(0, y), b: point(3000, y), thicknessMm: 150 }) as Command;
const terreo = () => applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;

beforeEach(() => { contagem.hash = 0; contagem.caminhos = []; });

describe('a assinatura do desenho', () => {
  it('sai uma vez por desenho: selecionar e trocar de ferramenta não recalculam; editar recalcula', async () => {
    const m = terreo();
    modelo = applyBatch(m, [parede(m.levels[0].id, 0)]).model;
    const h = renderHook(() => useBlueprintEditor('r1'));
    await waitFor(() => expect(h.result.current.loading).toBe(false));
    const antes = contagem.hash;
    act(() => h.result.current.setSelectedIds([modelo.walls[0].id]));
    act(() => h.result.current.setTool('selecionar'));
    h.rerender();
    expect(contagem.hash).toBe(antes);

    act(() => { h.result.current.run(parede(m.levels[0].id, 2000)); });
    expect(contagem.hash).toBeGreaterThan(antes);
    expect(h.result.current.hashDoDesenho).toBe(snapshotHash(h.result.current.model));
    expect(h.result.current.dirtySincePublish).toBe(true);
  });

  it('a base da elétrica aproveita a assinatura já calculada e dá o mesmo resultado', () => {
    const m = terreo();
    const desenho = snapshotHash(m);
    const inteira = hashDaBaseEletrica(m, HIPOTESES_PADRAO);
    contagem.hash = 0;
    expect(hashDaBaseEletrica(m, HIPOTESES_PADRAO, desenho)).toEqual(inteira);
    expect(contagem.hash).toBe(0);
  });
});

describe('as marcas da climatização', () => {
  it('cada caminho de dreno é procurado uma vez, e não uma por conferência', () => {
    const m0 = terreo();
    const t = m0.levels[0].id;
    const peca = (tipoHidraulico: string, x: number, y: number, cotaMm: number): Command => ({ type: 'AddTerminal', levelId: t, disciplina: tipoHidraulico.startsWith('EVAPORADORA') ? 'FRIGORIGENA' : 'DRENO_AC', tipo: tipoHidraulico, tipoHidraulico, at: point(x, y), cotaMm }) as Command;
    const dr = (a: [number, number, number], b: [number, number, number]): Command => ({ type: 'AddTrecho', levelId: t, disciplina: 'DRENO_AC', a: point(a[0], a[1]), b: point(b[0], b[1]), cotaAMm: a[2], cotaBMm: b[2], bitolaMm: 25 }) as Command;
    const m = applyBatch(m0, [
      peca('EVAPORADORA_HI_WALL', 0, 0, 2200), peca('EVAPORADORA_HI_WALL', 2000, 0, 2200),
      peca('PONTO_DRENO', 1000, 3000, 0), peca('BOMBA_DRENO', 5000, 5000, 0),
      dr([0, 0, 2200], [1000, 0, 2180]), dr([2000, 0, 2200], [1000, 0, 2180]), dr([1000, 0, 2180], [1000, 3000, 0]),
    ]).model;
    const marcas = marcasDaClimatizacao(m, HIPOTESES_CLIMATIZACAO_PADRAO);
    expect(marcas.map((x) => x.tipo)).toEqual(['CLIMA_SEM_SIFAO', 'CLIMA_SEM_SIFAO']);
    expect(contagem.caminhos).toHaveLength(4); // 2 evaporadoras × (1 ponto + 1 bomba)
    expect(new Set(contagem.caminhos).size).toBe(4);
  });
});
