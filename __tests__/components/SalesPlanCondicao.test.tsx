// @vitest-environment jsdom
/**
 * Condição de tabela no Plano de vendas (E1 de docs/planos/2026-12-02-espelho-publico-do-comprador.md):
 * publicar, conferir contra os limites do próprio plano (no mesmo formulário), salvar só quando cabe, resumo na lista.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../services/salesPlanService', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../services/salesPlanService')>();
  return { ...real, salesPlanService: { list: vi.fn(), save: vi.fn(), setStatus: vi.fn(), remove: vi.fn(), getUnitCostBasis: vi.fn() } };
});
vi.mock('../../services/commercialPriceTableService', () => ({ commercialPriceTableService: { listTables: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../services/commercialService', () => ({ commercialService: { listProperties: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../services/financialApprovalService', () => ({ financialApprovalService: { resolveRequiredLevels: vi.fn() } }));

import SalesPlanManager from '../../components/SalesPlanManager';
import { salesPlanService, type SalesPlan } from '../../services/salesPlanService';

const servico = salesPlanService as unknown as { list: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };

const PLANO: SalesPlan = {
  id: 'p1', organization_id: 'o1', building_id: 'b1', name: 'Lançamento', effective_start: '2026-12-01',
  min_down_payment_pct: 10, max_installments: 60, max_discount_pct: 5, max_intermediary_count: 4, keys_pct: 0,
  interest_rate_monthly: 0, commission_pct: 5, status: 'active', condicao_tabela: null,
};

function montar(plano: SalesPlan = PLANO) {
  servico.list.mockResolvedValue([plano]);
  render(<SalesPlanManager organizationId="o1" buildingId="b1" buildingName="Garden" />);
}

beforeEach(() => {
  vi.clearAllMocks();
  servico.save.mockImplementation(async (p: SalesPlan) => p);
});

describe('Plano de vendas — condição de tabela', () => {
  it('lista mostra quando o plano não publica condição e o resumo quando publica', async () => {
    montar({ ...PLANO, condicao_tabela: { etapas: [
      { rotulo: 'Sinal', percentual: 13, parcelas: 1, periodicidade: 'ATO' },
      { rotulo: 'Mensais', percentual: 12, parcelas: 7, periodicidade: 'MENSAL' },
      { rotulo: 'Chaves', percentual: 75, parcelas: 1, periodicidade: 'CHAVES' },
    ] } });
    expect((await screen.findByTestId('plano-condicao-resumo')).textContent).toBe('Condição: 13% no ato · 7 mensais · 75% nas chaves');
  });

  it('publicar começa com a entrada mínima no ato e o resto nas chaves; soma 100 e salva', async () => {
    montar();
    expect((await screen.findByTestId('plano-condicao-resumo')).textContent).toBe('Sem condição de tabela');
    fireEvent.click(screen.getByTitle('Editar'));
    fireEvent.click(screen.getByRole('button', { name: 'Publicar uma condição' }));
    expect(screen.getAllByTestId('condicao-etapa')).toHaveLength(2);
    expect(screen.getByTestId('condicao-soma').textContent).toBe('Soma: 100% de 100%');
    expect(screen.queryByTestId('condicao-problemas')).toBeNull();

    fireEvent.change(screen.getByLabelText('Observação na ficha (opcional)'), { target: { value: '  INCC até as chaves  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar/ }));
    await waitFor(() => expect(servico.save).toHaveBeenCalled());
    expect(servico.save.mock.calls[0][0].condicao_tabela).toEqual({
      etapas: [
        { rotulo: 'Sinal', percentual: 10, parcelas: 1, periodicidade: 'ATO' },
        { rotulo: 'Chaves / financiamento', percentual: 90, parcelas: 1, periodicidade: 'CHAVES' },
      ],
      observacao: 'INCC até as chaves',
    });
  });

  it('fora dos limites do plano: diz o que falta e o Salvar fica desligado com o motivo', async () => {
    montar();
    fireEvent.click(await screen.findByTitle('Editar'));
    fireEvent.click(screen.getByRole('button', { name: 'Publicar uma condição' }));
    fireEvent.change(screen.getByLabelText('Percentual da Sinal'), { target: { value: '5' } });

    const problemas = within(screen.getByTestId('condicao-problemas')).getAllByRole('listitem').map((li) => li.textContent);
    expect(problemas).toEqual([
      'As etapas somam 95%; têm de somar 100%.',
      'Entrada no ato de 5%, abaixo da mínima do plano (10%).',
    ]);
    const salvar = screen.getByRole('button', { name: /Salvar/ });
    expect(salvar).toBeDisabled();
    expect(screen.getByTestId('salvar-motivo').textContent).toBe('Corrija a condição de tabela para salvar.');

    // Mexer no LIMITE no mesmo formulário também conta.
    fireEvent.change(screen.getByLabelText('Percentual da Sinal'), { target: { value: '10' } });
    expect(salvar).toBeEnabled();
  });

  it('no ato e nas chaves a parcela é única (campo desligado com o motivo); incluir e excluir etapa', async () => {
    montar();
    fireEvent.click(await screen.findByTitle('Editar'));
    fireEvent.click(screen.getByRole('button', { name: 'Publicar uma condição' }));
    const parcelasDoSinal = screen.getByLabelText('Parcelas da Sinal');
    expect(parcelasDoSinal).toBeDisabled();
    expect(parcelasDoSinal.getAttribute('title')).toBe('No ato e nas chaves é uma parcela só.');

    fireEvent.click(screen.getByRole('button', { name: /Incluir etapa/ }));
    expect(screen.getAllByTestId('condicao-etapa')).toHaveLength(3);
    expect(screen.getByLabelText('Parcelas da Mensal')).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Excluir a Mensal' }));
    expect(screen.getAllByTestId('condicao-etapa')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Não publicar condição' }));
    expect(screen.queryAllByTestId('condicao-etapa')).toHaveLength(0);
  });
});
