// @vitest-environment jsdom
/**
 * O catálogo de usos da organização DO ESTUDO na tela (06/12/2026): carrega, resolve, grava e apaga — e sem a
 * tabela (ou com erro de leitura) cai nos 13 usos do app, com o erro à vista.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const servico = vi.hoisted(() => ({
  listar: vi.fn(),
  salvar: vi.fn(),
  excluir: vi.fn(),
}));
vi.mock('../services/blueprintUsoDoAmbienteService', () => ({ blueprintUsoDoAmbienteService: servico }));

import { useUsosDoAmbiente } from '../hooks/useUsosDoAmbiente';

const HOME = { id: 'u1', base: 'ESCRITORIO', rotulo: 'Home office', cor: '#fde68a', padrao: false, oculto: false, ordem: 0 };

beforeEach(() => {
  servico.listar.mockReset();
  servico.salvar.mockReset();
  servico.excluir.mockReset();
});

describe('useUsosDoAmbiente', () => {
  it('carrega os usos da organização do estudo e resolve os criados', async () => {
    servico.listar.mockResolvedValue([HOME]);
    const { result } = renderHook(() => useUsosDoAmbiente('org_1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(servico.listar).toHaveBeenCalledWith('org_1');
    expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').opcao?.rotulo).toBe('Home office');
  });

  it('leitura com erro: os 13 usos do app valem e o erro fica à vista', async () => {
    servico.listar.mockRejectedValue(new Error('relation does not exist'));
    const { result } = renderHook(() => useUsosDoAmbiente('org_1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    expect(result.current.catalogo.opcoes).toHaveLength(13);
    expect(result.current.erro).toMatch(/relation does not exist/);
    // Sem o catálogo lido, o ambiente com uso criado segue a base — não vira "uso excluído" (revisão de 06/12/2026).
    expect(result.current.catalogo.resolver('ESCRITORIO', 'u1')).toMatchObject({ excluido: false, opcao: { chave: 'ESCRITORIO' } });
  });

  it('enquanto carrega, também não acusa "uso excluído"', () => {
    servico.listar.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useUsosDoAmbiente('org_1'));
    expect(result.current.carregando).toBe(true);
    expect(result.current.catalogo.resolver('ESCRITORIO', 'u1').excluido).toBe(false);
  });

  it('salvar põe a linha no catálogo; excluir tira', async () => {
    servico.listar.mockResolvedValue([]);
    servico.salvar.mockResolvedValue(HOME);
    servico.excluir.mockResolvedValue(undefined);
    const { result } = renderHook(() => useUsosDoAmbiente('org_1'));
    await waitFor(() => expect(result.current.carregando).toBe(false));
    await act(async () => {
      await result.current.salvar({ base: 'ESCRITORIO', rotulo: 'Home office', cor: '#fde68a', padrao: false, oculto: false });
    });
    expect(servico.salvar).toHaveBeenCalledWith('org_1', expect.objectContaining({ rotulo: 'Home office' }));
    expect(result.current.catalogo.opcoes.map((o) => o.rotulo)).toContain('Home office');
    await act(async () => {
      await result.current.excluir('u1');
    });
    expect(result.current.catalogo.opcoes.map((o) => o.rotulo)).not.toContain('Home office');
  });
});
