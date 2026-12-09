// @vitest-environment jsdom
/**
 * MODELOS DE COMPONENTES (09/12/2026): a tela do catálogo serve às abas da tela Modelos de componentes — filtrada por
 * família (só as vagas, só os muros…), com a semente daquela família e o "Novo modelo" num drawer: parte de um padrão
 * ou de um modelo existente, dá nome e acerta as medidas. Pedido: "Criar Modelos de componentes … termos cadastrados os
 * modelos de todos os componentes".
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import TelaCatalogoDeTipos from '../../components/blueprint/TelaCatalogoDeTipos';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';

const tipo = (id: string, nome: string, propriedades: TipoDoCatalogo['propriedades']): TipoDoCatalogo => ({ id, organizationId: 'o1', familia: propriedades.familia, nome, propriedades, active: true });
const TIPOS = [
  tipo('v1', 'Vaga da garagem', { familia: 'VAGA', tipo: 'COMUM', larguraMm: 2400, comprimentoMm: 4800 }),
  tipo('m1', 'Muro do fundo', { familia: 'MURO', tipo: 'ALVENARIA', alturaMm: 2200, espessuraMm: 150 }),
];

function montar(onCriar = vi.fn(async () => {}), onSemear = vi.fn(async () => {})) {
  render(
    <ConfirmProvider>
      <TelaCatalogoDeTipos
        tipos={TIPOS}
        familias={['VAGA']}
        nomeDoItem="modelo"
        carregando={false}
        indisponivel={null}
        usos={new Map()}
        nomeDaOrg={() => 'Org'}
        mostrarOrg={false}
        onRenomear={async () => {}}
        onAtivar={async () => {}}
        onExcluir={async () => {}}
        onSemear={onSemear}
        onCopiar={async () => {}}
        onCriar={onCriar}
      />
    </ConfirmProvider>,
  );
  return { onCriar, onSemear };
}

describe('catálogo filtrado por família (aba da tela Modelos de componentes)', () => {
  it('lista só a família da aba, e a semente é a dela', async () => {
    const { onSemear } = montar();
    expect(screen.getByText('Vaga da garagem')).toBeTruthy();
    expect(screen.queryByText('Muro do fundo')).toBeNull();
    const semear = screen.getByTestId('semear-tipos');
    expect(semear.textContent).toMatch(/\(3\)/);
    await userEvent.setup().click(semear);
    expect(onSemear.mock.calls[0][0].map((s: { nome: string }) => s.nome)).toEqual(['Vaga comum 2,50 × 5,00 m', 'Vaga PCD 3,70 × 5,00 m', 'Vaga de moto 1,00 × 2,00 m']);
  });

  it('Novo modelo: parte de um padrão, recebe nome e medidas, e grava', async () => {
    const user = userEvent.setup();
    const { onCriar } = montar();
    await user.click(screen.getByRole('button', { name: /novo modelo/i }));
    const painel = await screen.findByTestId('novo-modelo');
    expect((screen.getByTestId('gravar-novo-modelo') as HTMLButtonElement).disabled).toBe(true);
    await user.selectOptions(within(painel).getByLabelText('A partir de'), 'Vaga PCD 3,70 × 5,00 m');
    await user.type(within(painel).getByLabelText('Nome do modelo'), 'Vaga PCD coberta');
    const largura = within(painel).getByLabelText('Largura (mm)');
    expect(largura).toHaveValue('3700');
    await user.clear(largura);
    await user.type(largura, '3800');
    await user.click(screen.getByTestId('gravar-novo-modelo'));
    expect(onCriar).toHaveBeenCalledWith('Vaga PCD coberta', { familia: 'VAGA', tipo: 'PCD', larguraMm: 3800, comprimentoMm: 5000 });
  });

  it('Novo modelo com o nome de um que já existe: diz o motivo e não grava', async () => {
    const user = userEvent.setup();
    const { onCriar } = montar();
    await user.click(screen.getByRole('button', { name: /novo modelo/i }));
    const painel = await screen.findByTestId('novo-modelo');
    await user.selectOptions(within(painel).getByLabelText('A partir de'), 'Vaga comum 2,50 × 5,00 m');
    await user.type(within(painel).getByLabelText('Nome do modelo'), 'vaga da garagem');
    await user.click(screen.getByTestId('gravar-novo-modelo'));
    expect(within(painel).getByText(/Já existe/)).toBeTruthy();
    expect(onCriar).not.toHaveBeenCalled();
  });
});
