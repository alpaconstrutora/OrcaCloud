// @vitest-environment jsdom
/**
 * MÓVEL, LOUÇA E ESCADA COM MODELO NO PAINEL DA PEÇA (frente 3c, 11/12/2026). O seletor só oferece os modelos do mesmo
 * tipo da peça (`filtrar`), diz o modelo que a peça leva, e — decisão do usuário, opção B — oferece "Aplicar <modelo>
 * às N peças deste tipo sem modelo", desligado com o motivo quando não há o que aplicar.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

const vaso = (larguraMm: number) => ({ familia: 'COMPONENTE', tipoId: 'VASO', familiaDoComponente: 'LOUCA', larguraMm, profundidadeMm: 650, alturaMm: 400, grupo: 'Vaso R' }) as const;
const LAV = { familia: 'COMPONENTE', tipoId: 'LAVATORIO', familiaDoComponente: 'LOUCA', larguraMm: 500, profundidadeMm: 450, alturaMm: 850 } as const;
vi.mock('../../services/blueprintElementTypeService', () => ({
  // O cadastro chega DEPOIS do botão aparecer ("Carregando o cadastro de modelos…"), como no CI carregado (12/12/2026).
  listElementTypes: vi.fn(async () => (await new Promise((r) => setTimeout(r, 50)), [
    { id: 'v40', organizationId: 'o1', familia: 'COMPONENTE', nome: 'Vaso R · 40', propriedades: vaso(400), active: true },
    { id: 'v45', organizationId: 'o1', familia: 'COMPONENTE', nome: 'Vaso R · 45', propriedades: vaso(450), active: true },
    { id: 'l1', organizationId: 'o1', familia: 'COMPONENTE', nome: 'Lavatório 50', propriedades: LAV, active: true },
  ])),
  saveElementType: vi.fn(),
}));
vi.mock('../../hooks/useOrgContext', () => ({
  useOrgContext: () => ({ orgId: 'o1' }),
  useOrgWriteTarget: () => ({ resolveWriteOrg: vi.fn(), orgTargetModal: null }),
  forEachTargetOrg: vi.fn(),
}));

import SeletorDeTipo from '../../components/blueprint/SeletorDeTipo';

const soVaso = (t: { propriedades: { familia: string; tipoId?: string } }) => t.propriedades.tipoId === 'VASO';

function montar(modeloDaPeca: string | undefined, quantas: number) {
  const onLote = vi.fn();
  render(
    <SeletorDeTipo
      familia="COMPONENTE"
      nomeDoItem="modelo"
      atual={vaso(400)}
      onAplicar={vi.fn()}
      filtrar={soVaso}
      modeloDaPeca={modeloDaPeca}
      lote={{ quantas, onAplicar: onLote }}
    />,
  );
  return { onLote, user: userEvent.setup() };
}

describe('SeletorDeTipo com filtro e lote', () => {
  it('lista só os modelos do mesmo tipo da peça', async () => {
    montar('Vaso R · 40', 0);
    expect(await screen.findByRole('option', { name: /Vaso R · 45/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Lavatório 50/ })).toBeNull();
  });

  it('com N = 2: "Aplicar <modelo> às 2 peças deste tipo sem modelo" aplica o modelo da peça', async () => {
    const { onLote, user } = montar('Vaso R · 40', 2);
    const b = await screen.findByRole('button', { name: 'Aplicar Vaso R · 40 às 2 peças deste tipo sem modelo' });
    await waitFor(() => expect((b as HTMLButtonElement).disabled).toBe(false));
    await user.click(b);
    expect(onLote).toHaveBeenCalledWith(vaso(400), 'Vaso R · 40');
  });

  it('N = 0: desligado, dizendo que não há outra peça', async () => {
    montar('Vaso R · 40', 0);
    const b = (await screen.findByRole('button', { name: /Aplicar Vaso R · 40 às/ })) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(await screen.findByText('Nenhuma outra peça deste tipo sem modelo')).toBeTruthy();
  });

  it('Review Focus 3: o modelo da peça não está mais no cadastro → desligado com o motivo', async () => {
    montar('Vaso antigo', 3);
    expect(await screen.findByText('O modelo Vaso antigo não está mais no cadastro')).toBeTruthy();
    const b = screen.getByRole('button', { name: /Aplicar Vaso antigo às 3 peças/ }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
  });

  it('peça sem modelo: sem o botão de lote', async () => {
    montar(undefined, 3);
    await screen.findByRole('option', { name: /Vaso R · 45/ });
    expect(screen.queryByRole('button', { name: /peças deste tipo sem modelo/ })).toBeNull();
  });
});
