// @vitest-environment jsdom
/**
 * "EDITAR MODELO" (14/12/2026, docs/planos/2026-12-14-aba-gerenciar-e-editar-modelo.md): o seletor de modelo dos painéis
 * (piso, forro, revestimento, estrutura, cobertura, escada, guarda-corpo, muro, vaga, móvel) leva à tela Modelos com o
 * modelo da peça aberto — pelo abridor único que o editor fornece. Sem abridor, ou sem modelo do cadastro, nada aparece.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

const MURO = { familia: 'MURO', tipo: 'ALVENARIA', alturaMm: 2000, espessuraMm: 150 } as const;
vi.mock('../../services/blueprintElementTypeService', () => ({
  listElementTypes: vi.fn(async () => [{ id: 'm1', organizationId: 'o1', familia: 'MURO', nome: 'Muro de divisa', propriedades: MURO, active: true }]),
  saveElementType: vi.fn(),
}));
vi.mock('../../hooks/useOrgContext', () => ({
  useOrgContext: () => ({ orgId: 'o1' }),
  useOrgWriteTarget: () => ({ resolveWriteOrg: vi.fn(), orgTargetModal: null }),
  forEachTargetOrg: vi.fn(),
}));

import SeletorDeTipo from '../../components/blueprint/SeletorDeTipo';
import { AbrirModeloContexto } from '../../components/blueprint/abrirModeloContexto';

describe('SeletorDeTipo › Editar modelo', () => {
  it('peça com modelo do cadastro: "Editar modelo" abre a família e o nome dele', async () => {
    const abrir = vi.fn();
    render(
      <AbrirModeloContexto.Provider value={abrir}>
        <SeletorDeTipo familia="MURO" nomeDoItem="modelo" atual={{ ...MURO, alturaMm: 1800 }} modeloDaPeca="Muro de divisa" onAplicar={vi.fn()} />
      </AbrirModeloContexto.Provider>,
    );
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Editar modelo' }));
    expect(abrir).toHaveBeenCalledWith('MURO', 'Muro de divisa');
  });

  it('peça sem nome de modelo mas com a assinatura de um: edita esse', async () => {
    const abrir = vi.fn();
    render(
      <AbrirModeloContexto.Provider value={abrir}>
        <SeletorDeTipo familia="MURO" nomeDoItem="modelo" atual={MURO} onAplicar={vi.fn()} />
      </AbrirModeloContexto.Provider>,
    );
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Editar modelo' }));
    expect(abrir).toHaveBeenCalledWith('MURO', 'Muro de divisa');
  });

  it('modelo fora do cadastro, peça sem modelo, ou sem abridor: sem o botão', async () => {
    const { unmount } = render(
      <AbrirModeloContexto.Provider value={vi.fn()}>
        <SeletorDeTipo familia="MURO" nomeDoItem="modelo" atual={{ ...MURO, alturaMm: 900 }} modeloDaPeca="Apagado" onAplicar={vi.fn()} />
      </AbrirModeloContexto.Provider>,
    );
    expect(await screen.findByRole('option', { name: /Muro de divisa/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Editar modelo' })).toBeNull();
    unmount();
    render(<SeletorDeTipo familia="MURO" nomeDoItem="modelo" atual={MURO} modeloDaPeca="Muro de divisa" onAplicar={vi.fn()} />);
    expect(await screen.findByRole('option', { name: /Muro de divisa/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Editar modelo' })).toBeNull();
  });

  it('seletor de TIPO (pontos de instalação) não ganha o botão — tipo de ponto não mora em Modelos', async () => {
    render(
      <AbrirModeloContexto.Provider value={vi.fn()}>
        <SeletorDeTipo familia="MURO" atual={MURO} onAplicar={vi.fn()} />
      </AbrirModeloContexto.Provider>,
    );
    expect(await screen.findByRole('option', { name: /Muro de divisa/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Editar modelo' })).toBeNull();
  });
});
