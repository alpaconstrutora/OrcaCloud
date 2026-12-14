// @vitest-environment jsdom
/**
 * "EDITAR MODELO" (14/12/2026, docs/planos/2026-12-14-aba-gerenciar-e-editar-modelo.md): a tela Modelos abre já na
 * família do modelo e com o editor dele aberto — o "Editar tipo" do Revit. Se o cadastro ainda está carregando, abre
 * quando o modelo chega, uma vez só.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../components/espelho3d/webglDisponivel', () => ({ webglDisponivel: () => false }));

import TelaModelosDeComponentes from '../../components/blueprint/TelaModelosDeComponentes';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';

const nada = async () => {};
const PAREDE: TipoDoCatalogo = {
  id: 'p1',
  organizationId: 'o1',
  familia: 'PAREDE',
  nome: 'Alvenaria 14 (teste)',
  propriedades: {
    familia: 'PAREDE',
    camadas: [
      { itemCode: 'INT-REBOCO', descricao: 'Reboco', espessuraMm: 25, funcao: 'REVESTIMENTO' },
      { itemCode: 'INT-BLOCO-CER-14', descricao: 'Bloco', espessuraMm: 140, funcao: 'VEDACAO' },
    ],
  },
  active: true,
};
const MURO: TipoDoCatalogo = { id: 'm1', organizationId: 'o1', familia: 'MURO', nome: 'Muro de divisa', propriedades: { familia: 'MURO', tipo: 'ALVENARIA', alturaMm: 2000, espessuraMm: 150 }, active: true };

function tela(tipos: TipoDoCatalogo[], abrirModelo: { familia: string; nome: string } | null, esquadrias: TipoDeEsquadria[] = []) {
  return (
    <ConfirmProvider>
      <TelaModelosDeComponentes
        catalogo={{
          tipos,
          carregando: false, indisponivel: null, usos: new Map(), nomeDaOrg: () => 'Org', mostrarOrg: false,
          onRenomear: nada, onAtivar: nada, onExcluir: nada, onSemear: nada, onCopiar: nada, onCriar: nada, onEditarPropriedades: nada,
        }}
        esquadrias={{ tipos: esquadrias, usos: new Map(), carregando: false, onGravar: nada, onAtivar: nada, onExcluir: nada, onSemear: nada }}
        modelosDoCatalogo={{ usos: () => 0, onGravar: nada }}
        composicoes={{ usos: () => 0, onGravar: nada }}
        abrirModelo={abrirModelo as never}
      />
    </ConfirmProvider>
  );
}

describe('Tela Modelos aberta num modelo (Editar modelo)', () => {
  it('modelo de PAREDE: Construção › Paredes com o editor de composição dele aberto', () => {
    render(tela([PAREDE, MURO], { familia: 'PAREDE', nome: 'Alvenaria 14 (teste)' }));
    expect(screen.getByRole('tab', { name: /^Paredes/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('modelo-de-parede')).toBeTruthy();
    expect(screen.getByLabelText('Nome do modelo')).toHaveValue('Alvenaria 14 (teste)');
  });

  it('modelo de MURO: Componentes › Muros e portões com o editor do muro aberto', () => {
    render(tela([PAREDE, MURO], { familia: 'MURO', nome: 'Muro de divisa' }));
    expect(screen.getByRole('tab', { name: /^Muros e portões/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('modelo-de-muro')).toBeTruthy();
    expect(screen.getByLabelText('Nome do modelo')).toHaveValue('Muro de divisa');
  });

  it('cadastro ainda carregando: abre quando o modelo chega — e não reabre depois de fechado', async () => {
    const { rerender } = render(tela([], { familia: 'PAREDE', nome: 'Alvenaria 14 (teste)' }));
    expect(screen.getByRole('tab', { name: /^Paredes/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByTestId('modelo-de-parede')).toBeNull();
    rerender(tela([PAREDE], { familia: 'PAREDE', nome: 'Alvenaria 14 (teste)' }));
    expect(screen.getByTestId('modelo-de-parede')).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('button', { name: /^(Cancelar|Fechar)$/ }));
    expect(screen.queryByTestId('modelo-de-parede')).toBeNull();
    rerender(tela([PAREDE, MURO], { familia: 'PAREDE', nome: 'Alvenaria 14 (teste)' }));
    expect(screen.queryByTestId('modelo-de-parede')).toBeNull();
  });

  it('topo em "Todas" com o MESMO nome em duas organizações: abre o da organização da planta, não o primeiro da lista', () => {
    // A parede guarda só o nome do modelo; com o topo em "Todas" o cadastro traz as duas organizações.
    const daOutra: TipoDoCatalogo = { ...PAREDE, id: 'p-o1', organizationId: 'o1', propriedades: { familia: 'PAREDE', camadas: [{ itemCode: 'INT-BLOCO-CER-14', descricao: 'Bloco da outra org', espessuraMm: 140, funcao: 'VEDACAO' }] } };
    const daPlanta: TipoDoCatalogo = { ...PAREDE, id: 'p-o2', organizationId: 'o2', propriedades: { familia: 'PAREDE', camadas: [{ itemCode: 'INT-BLOCO-CER-14', descricao: 'Bloco da org da planta', espessuraMm: 140, funcao: 'VEDACAO' }] } };
    render(tela([daOutra, daPlanta], { familia: 'PAREDE', nome: 'Alvenaria 14 (teste)', organizationId: 'o2' } as never));
    expect(screen.getByTestId('modelo-de-parede')).toBeTruthy();
    expect(screen.queryAllByDisplayValue('Bloco da org da planta').length + screen.queryAllByText('Bloco da org da planta').length).toBeGreaterThan(0);
    expect(screen.queryAllByDisplayValue('Bloco da outra org').length + screen.queryAllByText('Bloco da outra org').length).toBe(0);
  });

  it('porta ou janela (ESQUADRIA): Componentes › Janelas com o editor do modelo aberto — o da organização da planta', () => {
    const base: TipoDeEsquadria = {
      id: 'j3-o1', organizationId: 'o1', nome: 'J3', kind: 'window', widthMm: 1200, heightMm: 1200, sillMm: 900, embutida: false,
      itemCode: '', descricao: 'da outra org', vidro: null, configuracao: null, materiais: {}, grupo: null, active: true, createdAt: '', updatedAt: '',
    };
    const daPlanta: TipoDeEsquadria = { ...base, id: 'j3-o2', organizationId: 'o2', descricao: 'da org da planta' };
    render(tela([PAREDE], { familia: 'ESQUADRIA', nome: 'J3', organizationId: 'o2' } as never, [base, daPlanta]));
    expect(screen.getByRole('tab', { name: /^Janelas/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/Editar o modelo "J3"/)).toBeTruthy();
    expect(screen.getByLabelText('Descrição')).toHaveValue('da org da planta');
  });

  it('modelo que não está no cadastro: abre na família, sem editor', () => {
    render(tela([PAREDE], { familia: 'PAREDE', nome: 'Não existe' }));
    expect(screen.getByRole('tab', { name: /^Paredes/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByTestId('modelo-de-parede')).toBeNull();
  });
});
