// @vitest-environment jsdom
/**
 * MODELOS DE COMPONENTES (09/12/2026): no painel do guarda-corpo, do muro e da vaga, o seletor fala "modelo" e, ao
 * aplicar, entrega também o NOME do modelo — é ele que vai para a peça (`modelo`, kernel 0.117.0).
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

const GC = { familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 50, itemCode: '', descricao: '' } as const;
vi.mock('../../services/blueprintElementTypeService', () => ({
  listElementTypes: vi.fn(async () => [{ id: 'g1', organizationId: 'o1', familia: 'GUARDA_CORPO', nome: 'GC vidro 1,10', propriedades: GC, active: true }]),
  saveElementType: vi.fn(),
}));
vi.mock('../../hooks/useOrgContext', () => ({
  useOrgContext: () => ({ orgId: 'o1' }),
  useOrgWriteTarget: () => ({ resolveWriteOrg: vi.fn(), orgTargetModal: null }),
  forEachTargetOrg: vi.fn(),
}));

import SeletorDeTipo from '../../components/blueprint/SeletorDeTipo';

describe('SeletorDeTipo como seletor de modelo', () => {
  it('fala "modelo" e aplica com o nome', async () => {
    const onAplicar = vi.fn();
    render(<SeletorDeTipo familia="GUARDA_CORPO" nomeDoItem="modelo" atual={{ ...GC, material: 'METALICO' }} onAplicar={onAplicar} />);
    const select = await screen.findByRole('combobox', { name: /Aplicar um modelo de guarda-corpo/ });
    expect(await screen.findByRole('option', { name: /GC vidro 1,10/ })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Aplicar modelo…' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Salvar modelo/ })).toBeTruthy();
    await userEvent.setup().selectOptions(select, 'g1');
    expect(onAplicar).toHaveBeenCalledWith(GC, 'GC vidro 1,10');
  });

  it('a peça já com a assinatura do modelo: escolher o modelo REAPLICA (traz as peças dele) — revisão final, I-1', async () => {
    const onAplicar = vi.fn();
    render(<SeletorDeTipo familia="GUARDA_CORPO" nomeDoItem="modelo" atual={GC} onAplicar={onAplicar} />);
    const select = await screen.findByRole('combobox', { name: /Aplicar um modelo de guarda-corpo/ });
    expect(await screen.findByText('GC vidro 1,10')).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Trocar de modelo…' })).toBeTruthy();
    // O navegador NÃO dispara change ao escolher a opção que já está escolhida (o jsdom e o React dispararam, por isso
    // o teste afirma o estado): o select fica em "Trocar de modelo…", e o modelo atual aparece só no texto abaixo.
    expect(select).toHaveValue('');
    fireEvent.change(select, { target: { value: 'g1' } });
    expect(onAplicar).toHaveBeenCalledWith(GC, 'GC vidro 1,10');
  });
});
