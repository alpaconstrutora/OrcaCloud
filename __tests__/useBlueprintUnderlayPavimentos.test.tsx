// @vitest-environment jsdom
/**
 * PLANTA DE FUNDO NOS PAVIMENTOS (12/12/2026) — o hook.
 *
 * O painel Pavimentos lista as pranchas de TODOS os pavimentos, então o hook
 * passa a buscar as do estudo inteiro numa consulta só (só metadados). A
 * IMAGEM continua sendo baixada só para a prancha ativa do pavimento ativo —
 * baixar a de todos os pavimentos cobraria megabytes de quem só abriu o térreo.
 *
 * Dados sintéticos.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UnderlayRow } from '../services/blueprintUnderlayService';

const svc = vi.hoisted(() => ({
  listarUnderlaysDoEstudo: vi.fn(),
  listarUnderlays: vi.fn(),
  urlAssinada: vi.fn(async (p: string) => `https://exemplo.invalid/${p}`),
  removerUnderlay: vi.fn(async () => undefined),
  moverUnderlay: vi.fn(),
}));

vi.mock('../services/blueprintUnderlayService', () => ({
  ...svc,
  achatarSegmentos: vi.fn(),
  carregarVetor: vi.fn(async () => null),
  contarPaginasPdf: vi.fn(async () => 1),
  desachatarArcos: vi.fn(() => []),
  desachatarSegmentos: vi.fn(() => []),
  extrairSegmentosPdf: vi.fn(),
  rasterizarPdf: vi.fn(),
  carregarDesenho: vi.fn(async () => null),
  salvarDesenho: vi.fn(async () => true),
  salvarUnderlay: vi.fn(),
  salvarVetor: vi.fn(async () => true),
  temArcos: vi.fn(() => false),
  uploadUnderlay: vi.fn(),
  underlayDaLinha: (r: UnderlayRow) => ({
    origemXMm: r.origem_x_mm,
    origemYMm: r.origem_y_mm,
    mmPorPixel: r.mm_por_pixel,
    rotacaoMrad: r.rotacao_mrad,
  }),
}));

import { useBlueprintUnderlay } from '../hooks/useBlueprintUnderlay';

function linha(id: string, level_id: string | null, over: Partial<UnderlayRow> = {}): UnderlayRow {
  return {
    id,
    study_id: 'std_1',
    organization_id: 'org_1',
    level_id,
    storage_path: `org_1/std_1/${id}.png`,
    nome_arquivo: `${id}.png`,
    nome: `Prancha ${id}`,
    ordem: 0,
    file_sha256: id,
    pdf_pagina: null,
    origem_x_mm: 0,
    origem_y_mm: 0,
    mm_por_pixel: 1,
    rotacao_mrad: 0,
    calib_p1_px: null,
    calib_p1_py: null,
    calib_p2_px: null,
    calib_p2_py: null,
    calib_distancia_mm: null,
    calib_alinhado: false,
    escala_desenho: null,
    opacidade: 0.55,
    created_at: '',
    updated_at: '',
    ...over,
  };
}

const TODAS = [
  linha('t1', 'TERREO'),
  linha('t2', 'TERREO', { opacidade: 0.3 }),
  linha('c1', 'COBERTURA'),
  linha('tipo1', 'TIPO'),
];

beforeEach(() => {
  vi.clearAllMocks();
  svc.listarUnderlaysDoEstudo.mockResolvedValue(TODAS);
});

type P = { levelId: string | null; tipoDeId?: string | null };

function montar(inicial: P) {
  return renderHook((p: P) => useBlueprintUnderlay('std_1', 'org_1', p.levelId, p.tipoDeId ?? null), {
    initialProps: inicial,
  });
}

describe('useBlueprintUnderlay · pranchas do estudo inteiro', () => {
  it('UMA consulta para o estudo inteiro; trocar de pavimento não consulta de novo', async () => {
    const { result, rerender } = montar({ levelId: 'TERREO' });
    await waitFor(() => expect(result.current.todas).toHaveLength(4));
    expect(svc.listarUnderlaysDoEstudo).toHaveBeenCalledTimes(1);
    expect(svc.listarUnderlaysDoEstudo).toHaveBeenCalledWith('std_1');
    expect(result.current.linhas.map((l) => l.id)).toEqual(['t1', 't2']);
    expect(result.current.ativaId).toBe('t1');

    rerender({ levelId: 'COBERTURA' });
    expect(result.current.linhas.map((l) => l.id)).toEqual(['c1']);
    expect(result.current.ativaId).toBe('c1');
    expect(svc.listarUnderlaysDoEstudo).toHaveBeenCalledTimes(1);
    expect(svc.listarUnderlays).not.toHaveBeenCalled();
  });

  it('a IMAGEM é pedida só para a prancha ativa do pavimento ativo', async () => {
    const { result } = montar({ levelId: 'TERREO' });
    await waitFor(() => expect(result.current.todas).toHaveLength(4));
    await waitFor(() => expect(svc.urlAssinada).toHaveBeenCalled());
    expect(svc.urlAssinada.mock.calls.map((c) => c[0])).toEqual(['org_1/std_1/t1.png']);
  });

  it('tornar ativa uma prancha de OUTRO pavimento não mexe na que está na tela', async () => {
    const { result, rerender } = montar({ levelId: 'TERREO' });
    await waitFor(() => expect(result.current.todas).toHaveLength(4));
    act(() => result.current.selecionar('t2'));
    expect(result.current.ativaId).toBe('t2');
    expect(result.current.ativaDoNivel('TERREO')).toBe('t2');

    rerender({ levelId: 'COBERTURA' });
    expect(result.current.ativaId).toBe('c1');
    // e o térreo lembra a escolha ao voltar
    rerender({ levelId: 'TERREO' });
    expect(result.current.ativaId).toBe('t2');
  });

  it('opacidade por prancha: começa na do banco e muda só a dela', async () => {
    const { result } = montar({ levelId: 'TERREO' });
    await waitFor(() => expect(result.current.todas).toHaveLength(4));
    expect(result.current.opacidadeDe('t2')).toBe(0.3);
    act(() => result.current.definirOpacidade('t2', 0.9));
    expect(result.current.opacidadeDe('t2')).toBe(0.9);
    expect(result.current.opacidadeDe('t1')).toBe(0.55);
    // a ativa (t1) não mudou
    expect(result.current.opacidade).toBe(0.55);
  });

  it('remover uma prancha de outro pavimento apaga ela, e só ela', async () => {
    const { result } = montar({ levelId: 'TERREO' });
    await waitFor(() => expect(result.current.todas).toHaveLength(4));
    await act(async () => {
      await result.current.remover('c1');
    });
    expect(svc.removerUnderlay).toHaveBeenCalledWith('c1');
    expect(result.current.todas.map((l) => l.id)).toEqual(['t1', 't2', 'tipo1']);
    expect(result.current.ativaId).toBe('t1');
  });

  it('remover a ativa passa a ativa para a próxima do pavimento', async () => {
    const { result } = montar({ levelId: 'TERREO' });
    await waitFor(() => expect(result.current.todas).toHaveLength(4));
    await act(async () => {
      await result.current.remover();
    });
    expect(svc.removerUnderlay).toHaveBeenCalledWith('t1');
    expect(result.current.ativaId).toBe('t2');
  });
});

describe('useBlueprintUnderlay · cópia de pavimento tipo', () => {
  it('cópia sem prancha própria mostra as do tipo', async () => {
    const { result } = montar({ levelId: 'COPIA_3', tipoDeId: 'TIPO' });
    await waitFor(() => expect(result.current.todas).toHaveLength(4));
    expect(result.current.nivelDoFundo).toBe('TIPO');
    expect(result.current.linhas.map((l) => l.id)).toEqual(['tipo1']);
    expect(result.current.ativaId).toBe('tipo1');
  });

  it('cópia com prancha própria (legado) mostra as dela', async () => {
    svc.listarUnderlaysDoEstudo.mockResolvedValue([...TODAS, linha('propria', 'COPIA_3')]);
    const { result } = montar({ levelId: 'COPIA_3', tipoDeId: 'TIPO' });
    await waitFor(() => expect(result.current.todas).toHaveLength(5));
    expect(result.current.nivelDoFundo).toBe('COPIA_3');
    expect(result.current.linhas.map((l) => l.id)).toEqual(['propria']);
  });
});

describe('useBlueprintUnderlay · mover a prancha de pavimento (13/12/2026)', () => {
  it('mover a ATIVA do Térreo para a Cobertura: serviço chamado, ela aparece lá e a ativa do Térreo cai para a próxima', async () => {
    svc.moverUnderlay.mockImplementation(async (id: string, levelId: string, ordem: number) => ({
      ...TODAS.find((l) => l.id === id)!,
      level_id: levelId,
      ordem,
    }));
    const { result } = montar({ levelId: 'TERREO' });
    await waitFor(() => expect(result.current.todas).toHaveLength(4));
    expect(result.current.ativaId).toBe('t1');
    let moveu = false;
    await act(async () => {
      moveu = await result.current.moverParaPavimento('t1', 'COBERTURA');
    });
    expect(moveu).toBe(true);
    // a Cobertura já tem c1 (ordem 0): a que chega entra depois dela
    expect(svc.moverUnderlay).toHaveBeenCalledWith('t1', 'COBERTURA', 1);
    expect(result.current.todas.find((l) => l.id === 't1')?.level_id).toBe('COBERTURA');
    expect(result.current.ativaId).toBe('t2');
    expect(result.current.linhas.map((l) => l.id)).toEqual(['t2']);
  });

  it('a escolhida como ativa que se muda deixa de valer no pavimento antigo; no novo, a que já estava continua', async () => {
    svc.moverUnderlay.mockImplementation(async (id: string, levelId: string, ordem: number) => ({
      ...TODAS.find((l) => l.id === id)!,
      level_id: levelId,
      ordem,
    }));
    const { result } = montar({ levelId: 'TERREO' });
    await waitFor(() => expect(result.current.todas).toHaveLength(4));
    act(() => result.current.selecionar('t2'));
    expect(result.current.ativaId).toBe('t2');
    await act(async () => {
      await result.current.moverParaPavimento('t2', 'COBERTURA');
    });
    expect(result.current.ativaId).toBe('t1');
    expect(result.current.ativaDoNivel('COBERTURA')).toBe('c1');
  });

  it('falha: nada muda na lista e o erro aparece', async () => {
    svc.moverUnderlay.mockRejectedValue(new Error('sem permissão'));
    const { result } = montar({ levelId: 'TERREO' });
    await waitFor(() => expect(result.current.todas).toHaveLength(4));
    let moveu = true;
    await act(async () => {
      moveu = await result.current.moverParaPavimento('t1', 'COBERTURA');
    });
    expect(moveu).toBe(false);
    expect(result.current.todas.find((l) => l.id === 't1')?.level_id).toBe('TERREO');
    expect(result.current.erro).toBe('sem permissão');
    expect(result.current.ocupado).toBe(false);
  });
});
