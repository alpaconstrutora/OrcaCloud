// @vitest-environment jsdom
/**
 * PISO, FORRO E PAREDES (13/12/2026, plano modelos-de-parede-e-composicoes §4) — o painel de acabamentos por ambiente
 * ganha o revestimento de parede: modelo (família REVESTIMENTO), "Gerar trechos" e aplicar aos iguais/selecionados.
 * Piso e forro aplicam MODELO (o nome vai ao ambiente), e nenhuma edição derruba o que os outros escopos tinham.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PainelAcabamentos, { type AmbienteComAcabamento } from '../../components/blueprint/PainelAcabamentos';
import type { AcabamentosDoAmbiente } from '../../utils/blueprintKernel';

vi.mock('../../hooks/useOrgContext', () => ({
  useOrgContext: () => ({ orgId: 'org_1' }),
  useOrgWriteTarget: () => ({ resolveWriteOrg: vi.fn(), orgTargetModal: null }),
  forEachTargetOrg: vi.fn(),
}));
const C = (descricao: string, espessuraMm: number) => ({ espessuraMm, itemCode: '', descricao, funcao: 'ACABAMENTO' as const });
vi.mock('../../services/blueprintElementTypeService', () => ({
  listElementTypes: vi.fn(async (_org: string | null, familia: string) => {
    const t = (id: string, nome: string, propriedades: Record<string, unknown>) => ({ id, organizationId: 'org_1', familia, nome, propriedades, active: true, createdAt: '', updatedAt: '' });
    if (familia === 'PISO') return [t('pi_1', 'Laminado', { familia: 'PISO', camadas: [C('Laminado', 8)] })];
    if (familia === 'REVESTIMENTO') return [t('rv_1', 'Cerâmica até o teto', { familia: 'REVESTIMENTO', camadas: [C('Cerâmica', 8)], alturaMm: null })];
    return [];
  }),
  saveElementType: vi.fn(),
}));

function ambiente(id: string, rotulo: string, acabamentos?: AcabamentosDoAmbiente, extra: Partial<AmbienteComAcabamento> = {}): AmbienteComAcabamento {
  return { spaceId: id, rotulo, tipoDeAmbiente: 'BANHEIRO', areaPisoM2: 6, comprimentoRodapeM: 9, peDireitoMm: 2800, acabamentos, ...extra };
}
const COMPLETO: AcabamentosDoAmbiente = {
  piso: [C('Porcelanato', 10)],
  modeloDoPiso: 'Porcelanato',
  forro: { camadas: [C('Gesso', 13)], rebaixoMm: 0 },
  parede: { camadas: [C('Pintura', 1)], baseMm: 0, topoMm: null, modelo: 'Pintura' },
};

function montar(ambientes: AmbienteComAcabamento[], extra: Partial<React.ComponentProps<typeof PainelAcabamentos>> = {}) {
  const onAplicar = vi.fn();
  const onAplicarEmVarios = vi.fn();
  const onGerarTrechos = vi.fn();
  render(<PainelAcabamentos ambientes={ambientes} nomeDoPavimento="Térreo" alturaRodapePoliticaMm={70} porAcabamento={[]} foco={ambientes[0]?.spaceId ?? null} onAplicar={onAplicar} onAplicarEmVarios={onAplicarEmVarios} onGerarTrechos={onGerarTrechos} {...extra} />);
  return { onAplicar, onAplicarEmVarios, onGerarTrechos, user: userEvent.setup() };
}

describe('PainelAcabamentos · piso, forro e paredes', () => {
  it('o título diz "Piso, forro e paredes" e a tabela tem a coluna Paredes', () => {
    montar([ambiente('s1', 'Banho', COMPLETO)]);
    expect(screen.getByText(/Piso, forro e paredes em/)).toBeInTheDocument();
    expect(within(screen.getByTestId('tabela-de-acabamentos')).getByRole('columnheader', { name: 'Paredes' })).toBeInTheDocument();
  });

  it('mudar o rodapé não derruba o revestimento de parede nem o nome do modelo do piso', async () => {
    const { onAplicar, user } = montar([ambiente('s1', 'Banho', COMPLETO)]);
    await user.selectOptions(screen.getByLabelText('Rodapé de Banho'), 'SEM');
    expect(onAplicar).toHaveBeenCalledWith('s1', expect.objectContaining({ rodape: null, parede: COMPLETO.parede, modeloDoPiso: 'Porcelanato' }));
  });

  it('ambiente vazio (sem piso, 17/12/2026): sem os campos de piso, forro e rodapé — diz por quê; as paredes seguem', () => {
    montar([ambiente('s1', 'Shaft', { parede: COMPLETO.parede, rodape: null }, { semPiso: true })]);
    expect(screen.queryByLabelText('Preset de piso para Shaft')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Preset de forro para Shaft')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Rodapé de Shaft')).not.toBeInTheDocument();
    expect(screen.getByTestId('acabamento-vazio')).toHaveTextContent('Ambiente vazio');
    expect(screen.getByTestId('acabamento-vazio')).toHaveTextContent('tela Ambientes');
    expect(screen.queryByTestId('aplicar-aos-iguais')).not.toBeInTheDocument();
  });

  it('remover o piso leva junto o nome do modelo do piso', async () => {
    const { onAplicar, user } = montar([ambiente('s1', 'Banho', COMPLETO)]);
    await user.click(screen.getByRole('button', { name: 'remover piso' }));
    const novo = onAplicar.mock.calls[0][1] as AcabamentosDoAmbiente;
    expect(novo.piso).toBeUndefined();
    expect(novo.modeloDoPiso).toBeUndefined();
    expect(novo.parede).toEqual(COMPLETO.parede);
  });

  it('modelo de piso aplica com o nome', async () => {
    const { onAplicar, user } = montar([ambiente('s1', 'Banho', COMPLETO)]);
    const sel = await screen.findByRole('combobox', { name: /aplicar um modelo de piso/i });
    await within(sel).findByRole('option', { name: /Laminado/ });
    await user.selectOptions(sel, 'pi_1');
    expect(onAplicar).toHaveBeenCalledWith('s1', expect.objectContaining({ modeloDoPiso: 'Laminado', parede: COMPLETO.parede }));
  });

  it('revestimento de parede: modelo aplica a faixa até o teto com o nome', async () => {
    const { onAplicar, user } = montar([ambiente('s1', 'Banho', { piso: [C('Porcelanato', 10)] })]);
    const sel = await screen.findByRole('combobox', { name: /aplicar um modelo de revestimento/i });
    await within(sel).findByRole('option', { name: /Cerâmica até o teto/ });
    await user.selectOptions(sel, 'rv_1');
    expect(onAplicar).toHaveBeenCalledWith('s1', expect.objectContaining({ piso: [C('Porcelanato', 10)], parede: { camadas: [C('Cerâmica', 8)], baseMm: 0, topoMm: null, modelo: 'Cerâmica até o teto' } }));
  });

  it('"Gerar trechos" pede ao editor o ambiente', async () => {
    const { onGerarTrechos, user } = montar([ambiente('s1', 'Banho', COMPLETO)]);
    await user.click(screen.getByRole('button', { name: /gerar trechos/i }));
    expect(onGerarTrechos).toHaveBeenCalledWith('s1');
  });

  it('"Gerar trechos" desligado diz o motivo', () => {
    montar([ambiente('s1', 'Banho', { piso: [C('Porcelanato', 10)] })]);
    const b = screen.getByRole('button', { name: /gerar trechos/i });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute('title', expect.stringMatching(/declare o revestimento/i));
  });

  it('"Gerar trechos" com trechos já no desenho desliga e diz quantos', () => {
    montar([ambiente('s1', 'Banho', COMPLETO, { trechosDeRevestimento: 4 })]);
    const b = screen.getByRole('button', { name: /gerar trechos/i });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute('title', expect.stringMatching(/4 trechos/));
  });

  it('aplicar nos selecionados copia tudo para os ambientes selecionados no desenho', async () => {
    const { onAplicarEmVarios, user } = montar([ambiente('s1', 'Banho', COMPLETO), ambiente('s2', 'Lavabo', undefined, { tipoDeAmbiente: 'OUTRO' })], { selecionados: ['s1', 's2'] });
    await user.click(screen.getByRole('button', { name: /aplicar aos 1 selecionados/i }));
    expect(onAplicarEmVarios).toHaveBeenCalledWith(['s2'], COMPLETO);
  });

  it('o quadro de materiais chama o revestimento de "Paredes"', () => {
    montar([ambiente('s1', 'Banho', COMPLETO)], { porAcabamento: [{ escopo: 'REVESTIMENTO', itemCode: 'CER', descricao: 'Cerâmica', funcao: 'ACABAMENTO', areaM2: 20, volumeM3: 0.16, comprimentoM: 0, ambientes: 1 }] });
    expect(within(screen.getByTestId('materiais-de-acabamento')).getByRole('cell', { name: 'Paredes' })).toBeInTheDocument();
  });
});
