// @vitest-environment jsdom
/**
 * TRECHO DE REVESTIMENTO selecionado (13/12/2026, plano modelos-de-parede-e-composicoes §1): editável e excluível trecho
 * a trecho ("azulejo só na parede da pia") — faixa base–topo (ou até o forro), camadas, modelo, aceitar, excluir.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PainelRevestimentoSelecionado from '../../components/blueprint/PainelRevestimentoSelecionado';
import { point, type TrechoDeRevestimento } from '../../utils/blueprintKernel';
import type { QuantidadeRevestimento } from '../../utils/blueprintKernel/quantities';

vi.mock('../../hooks/useOrgContext', () => ({
  useOrgContext: () => ({ orgId: 'org_1' }),
  useOrgWriteTarget: () => ({ resolveWriteOrg: vi.fn(), orgTargetModal: null }),
  forEachTargetOrg: vi.fn(),
}));
const C = (descricao: string, espessuraMm: number) => ({ espessuraMm, itemCode: '', descricao, funcao: 'ACABAMENTO' as const });
vi.mock('../../services/blueprintElementTypeService', () => ({
  listElementTypes: vi.fn(async () => [
    { id: 'rv_2', organizationId: 'org_1', familia: 'REVESTIMENTO', nome: 'Barrado 1,50', active: true, createdAt: '', updatedAt: '',
      propriedades: { familia: 'REVESTIMENTO', camadas: [C('Cerâmica 20x20', 6)], alturaMm: 1500 } },
  ]),
  saveElementType: vi.fn(),
}));

const TRECHO: TrechoDeRevestimento = {
  id: 'rev_1',
  uid: '0c1d2e3f-0000-4000-8000-000000000001',
  levelId: 'lvl_1',
  pontos: [point(0, 0), point(2000, 0)],
  baseMm: 0,
  topoMm: null,
  camadas: [C('Cerâmica', 8)],
  modelo: 'Cerâmica até o teto',
  sugerido: true,
};
const MEDIDA: QuantidadeRevestimento = { revestimentoId: 'rev_1', uid: TRECHO.uid, comprimentoM: 2, baseMm: 0, topoMm: 2800, areaM2: 5.6, modelo: 'Cerâmica até o teto', sugerido: true, camadas: [] };

function montar(t: TrechoDeRevestimento | null = TRECHO) {
  const onProps = vi.fn();
  const onExcluir = vi.fn();
  render(<PainelRevestimentoSelecionado revestimento={t} medida={t ? MEDIDA : null} onProps={onProps} onExcluir={onExcluir} />);
  return { onProps, onExcluir, user: userEvent.setup() };
}

describe('PainelRevestimentoSelecionado', () => {
  it('sem trecho não renderiza', () => {
    const { container } = render(<PainelRevestimentoSelecionado revestimento={null} medida={null} onProps={vi.fn()} onExcluir={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('mostra a medida (comprimento, faixa resolvida, área) e o modelo', () => {
    montar();
    const p = screen.getByTestId('painel-revestimento');
    expect(p).toHaveTextContent('2,00 m');
    expect(p).toHaveTextContent('0–280 cm');
    expect(p).toHaveTextContent('5,60 m²');
    expect(within(p).getByText('Cerâmica até o teto', { selector: 'strong' })).toBeInTheDocument();
  });

  it('desmarcar "até o forro" dá um topo; o topo digitado vai em mm', async () => {
    const { onProps, user } = montar();
    await user.click(screen.getByLabelText('Revestimento até o forro'));
    expect(onProps).toHaveBeenCalledWith({ topoMm: 1500 });
  });

  it('a base vai em mm e não passa do topo', async () => {
    const { onProps, user } = montar({ ...TRECHO, topoMm: 1500 });
    const base = screen.getByLabelText('Base do trecho (cm)');
    await user.clear(base);
    await user.type(base, '20{enter}');
    expect(onProps).toHaveBeenCalledWith({ baseMm: 200 });
    onProps.mockClear();
    await user.clear(base);
    await user.type(base, '200{enter}');
    expect(onProps).not.toHaveBeenCalled();
  });

  it('aplicar outro modelo copia camadas, faixa e nome', async () => {
    const { onProps, user } = montar();
    const sel = await screen.findByRole('combobox', { name: /aplicar um modelo de revestimento/i });
    await within(sel).findByRole('option', { name: /Barrado 1,50/ });
    await user.selectOptions(sel, 'rv_2');
    expect(onProps).toHaveBeenCalledWith({ camadas: [C('Cerâmica 20x20', 6)], baseMm: 0, topoMm: 1500, modelo: 'Barrado 1,50' });
  });

  it('Aceitar confirma o sugerido; Excluir tira', async () => {
    const { onProps, onExcluir, user } = montar();
    await user.click(screen.getByRole('button', { name: 'Aceitar' }));
    expect(onProps).toHaveBeenCalledWith({ sugerido: false });
    await user.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(onExcluir).toHaveBeenCalled();
  });
});
