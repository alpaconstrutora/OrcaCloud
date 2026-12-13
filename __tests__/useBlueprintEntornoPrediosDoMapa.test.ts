// @vitest-environment jsdom
/**
 * O hook do entorno com os prédios do mapa (fase 1 de docs/planos/2026-12-13-vizinhos-do-mapa-overture.md): carrega
 * o que está gravado, busca, grava SÓ a coluna dos prédios mantendo a altura corrigida à mão, e o estado passa a ser
 * o que o banco devolveu.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { montarPrediosDoMapa, type PredioDoMapa } from '../utils/blueprintPrediosDoMapa';

const GARDEN = { lat: -22.613432, lon: -46.058237 };
const anel = [GARDEN, { lat: GARDEN.lat, lon: GARDEN.lon + 0.0001 }, { lat: GARDEN.lat + 0.0001, lon: GARDEN.lon + 0.0001 }];
const predio = (id: string, over: Partial<PredioDoMapa> = {}): PredioDoMapa => ({ id, anel, alturaM: 6, origemDaAltura: 'ESTIMADA', nome: null, classe: null, ...over });

const get = vi.fn();
const savePrediosDoMapa = vi.fn();
const buscar = vi.fn();
vi.mock('../services/blueprintEntornoService', () => ({
  blueprintEntornoService: {
    get: (...a: unknown[]) => get(...a),
    save: vi.fn(),
    savePrediosDoMapa: (...a: unknown[]) => savePrediosDoMapa(...a),
  },
}));
vi.mock('../services/prediosDoMapaService', () => ({ buscarPrediosDoOverture: (...a: unknown[]) => buscar(...a) }));

import { useBlueprintEntorno } from '../hooks/useBlueprintEntorno';

const anterior = montarPrediosDoMapa({
  release: '2026-10-21.0',
  buscadoEm: '2026-12-01T10:00:00Z',
  centro: GARDEN,
  raioM: 250,
  predios: [predio('matriz', { alturaM: 22, origemDaAltura: 'MANUAL' })],
});

beforeEach(() => {
  get.mockReset();
  savePrediosDoMapa.mockReset();
  buscar.mockReset();
  get.mockResolvedValue({ id: 'r1', study_id: 's1', organization_id: 'o1', vizinhos: [], predios_do_mapa: anterior, created_at: '', updated_at: '' });
  savePrediosDoMapa.mockImplementation(async (_s: string, _o: string, dados: unknown) => ({ id: 'r1', vizinhos: [], predios_do_mapa: JSON.parse(JSON.stringify(dados)) }));
  buscar.mockResolvedValue({ release: '2026-11-18.0', predios: [predio('matriz'), predio('casa')] });
});

describe('useBlueprintEntorno — prédios do mapa', () => {
  it('carrega o gravado; buscar grava mantendo a altura manual e o estado vira o que o banco devolveu', async () => {
    const { result } = renderHook(() => useBlueprintEntorno('s1', 'o1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(result.current.prediosDoMapa?.release).toBe('2026-10-21.0');

    await act(async () => {
      await result.current.buscarPrediosDoMapa(GARDEN);
    });
    expect(buscar).toHaveBeenCalledWith(GARDEN, 250);
    const [studyId, orgId, dados] = savePrediosDoMapa.mock.calls[0];
    expect([studyId, orgId]).toEqual(['s1', 'o1']);
    expect(dados.release).toBe('2026-11-18.0');
    expect(dados.predios.find((p: PredioDoMapa) => p.id === 'matriz')).toMatchObject({ alturaM: 22, origemDaAltura: 'MANUAL' });
    expect(result.current.prediosDoMapa?.release).toBe('2026-11-18.0');
    expect(result.current.prediosDoMapa?.predios).toHaveLength(2);
    expect(result.current.gravadoNoEstudo).toBe(true);
  });

  it('o banco devolve fora do formato: erro, e o estado fica o de antes', async () => {
    savePrediosDoMapa.mockResolvedValue({ id: 'r1', vizinhos: [], predios_do_mapa: null });
    const { result } = renderHook(() => useBlueprintEntorno('s1', 'o1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    await act(async () => {
      await expect(result.current.buscarPrediosDoMapa(GARDEN)).rejects.toThrow('o banco não devolveu os prédios gravados');
    });
    expect(result.current.prediosDoMapa?.release).toBe('2026-10-21.0');
  });
});
