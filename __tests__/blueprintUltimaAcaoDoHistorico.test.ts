// @vitest-environment jsdom
/**
 * A última ação que mudou o desenho (07/12/2026) — é por ela que os usos da organização acompanham o Ctrl+Z/Ctrl+Y.
 * Revisão: o "Recarregar do servidor" troca o desenho e não marcava nada; os usos liam o REFAZER antigo e apagavam
 * um uso recriado sem ninguém ter dado Ctrl+Y.
 */
import { renderHook, act, waitFor } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';
import { emptyModel } from '../utils/blueprintKernel';

vi.mock('../services/blueprintService', () => ({
  getBranch: vi.fn(async () => ({ id: 'r1', base_revision: 1, parent_snapshot_id: null })),
  loadBranchModel: vi.fn(async () => emptyModel()),
  getSnapshotIdentity: vi.fn(async () => null),
  publishSnapshot: vi.fn(),
  saveDraft: vi.fn(async () => {}),
}));

import { useBlueprintEditor } from '../hooks/useBlueprintEditor';

describe('ultimaAcaoDoHistorico', () => {
  it('edição, Ctrl+Z e Ctrl+Y marcam o tipo; recarregar do servidor conta como edição', async () => {
    const h = renderHook(() => useBlueprintEditor('r1'));
    await waitFor(() => expect(h.result.current.loading).toBe(false));
    const levelId = h.result.current.model.levels[0].id;
    act(() => {
      h.result.current.run({ type: 'AddWall', levelId, a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thicknessMm: 150, heightMm: 2800 });
    });
    expect(h.result.current.ultimaAcaoDoHistorico).toMatchObject({ tipo: 'EDITAR', passo: 1 });
    const geracao = h.result.current.ultimaAcaoDoHistorico!.geracao;
    act(() => h.result.current.undo());
    expect(h.result.current.ultimaAcaoDoHistorico).toMatchObject({ tipo: 'DESFAZER', passo: 0, geracao });
    act(() => h.result.current.redo());
    expect(h.result.current.ultimaAcaoDoHistorico).toMatchObject({ tipo: 'REFAZER', passo: 1, geracao });
    const seq = h.result.current.ultimaAcaoDoHistorico!.seq;
    act(() => h.result.current.reload());
    await waitFor(() => expect(h.result.current.ultimaAcaoDoHistorico?.tipo).toBe('EDITAR'));
    expect(h.result.current.ultimaAcaoDoHistorico!.seq).toBeGreaterThan(seq);
    // Histórico novo: passo 0 de outra geração (os passos da antiga não se comparam).
    expect(h.result.current.ultimaAcaoDoHistorico).toMatchObject({ passo: 0 });
    expect(h.result.current.ultimaAcaoDoHistorico!.geracao).not.toBe(geracao);
  });
});
