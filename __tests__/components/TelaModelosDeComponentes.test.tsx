// @vitest-environment jsdom
/**
 * MODELOS DE COMPONENTES (09/12/2026). Pedido: "Criar Modelos de componentes … termos cadastrados os modelos de todos
 * os componentes". A tela é o lugar único de criar, editar e excluir modelo: uma aba por categoria — Portas, Janelas,
 * Guarda-corpos, Muros e portões, Vagas, Móveis e louças, Escadas.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import TelaModelosDeComponentes from '../../components/blueprint/TelaModelosDeComponentes';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';

const nada = async () => {};
const tipo = (id: string, nome: string, propriedades: TipoDoCatalogo['propriedades']): TipoDoCatalogo => ({ id, organizationId: 'o1', familia: propriedades.familia, nome, propriedades, active: true });
const esq = (id: string, nome: string, kind: TipoDeEsquadria['kind']): TipoDeEsquadria => ({
  id, organizationId: 'o1', nome, kind, widthMm: 800, heightMm: 2100, sillMm: 0, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null, grupo: null, active: true, createdAt: '', updatedAt: '',
});

function montar() {
  render(
    <ConfirmProvider>
      <TelaModelosDeComponentes
        catalogo={{
          tipos: [tipo('g1', 'GC da varanda', { familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 50, itemCode: '', descricao: '' }), tipo('e1', 'Pilar P1', { familia: 'ESTRUTURA', kind: 'PILAR', larguraMm: 190, profundidadeMm: 400, alturaMm: 2800, baseMm: 0, circular: false })],
          carregando: false, indisponivel: null, usos: new Map(), nomeDaOrg: () => 'Org', mostrarOrg: false,
          onRenomear: nada, onAtivar: nada, onExcluir: nada, onSemear: nada, onCopiar: nada, onCriar: nada,
        }}
        esquadrias={{ tipos: [esq('p1', 'P1', 'door'), esq('j1', 'J1', 'window')], usos: new Map(), carregando: false, onGravar: nada, onAtivar: nada, onExcluir: nada, onSemear: nada }}
      />
    </ConfirmProvider>,
  );
}

describe('tela Modelos de componentes', () => {
  it('tem uma aba por categoria e abre em Portas', () => {
    montar();
    for (const aba of ['Portas', 'Janelas', 'Guarda-corpos', 'Muros e portões', 'Vagas', 'Móveis e louças', 'Escadas']) {
      expect(screen.getByRole('tab', { name: new RegExp(`^${aba}`) })).toBeTruthy();
    }
    // O nome aparece na linha, na coluna Modelo e no cabeçalho do grupo (3b: a tabela abre agrupada por modelo).
    expect(screen.getAllByText('P1').length).toBeGreaterThan(0);
    expect(screen.queryByText('J1')).toBeNull();
  });

  it('a aba Guarda-corpos mostra os modelos dela, e nunca um tipo que não é modelo (estrutura)', async () => {
    montar();
    await userEvent.setup().click(screen.getByRole('tab', { name: /^Guarda-corpos/ }));
    expect(screen.getByText('GC da varanda')).toBeTruthy();
    expect(screen.queryByText('Pilar P1')).toBeNull();
    expect(screen.getByRole('button', { name: /novo modelo/i })).toBeTruthy();
  });
});

// Guarda-corpo por peças (10/12/2026): o drawer de propriedades do modelo de guarda-corpo tem a seção Peças.
import { fireEvent } from '@testing-library/react';
import { vi } from 'vitest';
import { pecasPadrao } from '../../utils/blueprintGuardaCorpoPecas';

describe('modelo de guarda-corpo: peças no drawer', () => {
  it('"Detalhar peças" e Gravar: as propriedades gravadas levam a lista padrão', async () => {
    const onEditarPropriedades = vi.fn(async () => {});
    render(
      <ConfirmProvider>
        <TelaModelosDeComponentes
          catalogo={{
            tipos: [tipo('g1', 'GC da varanda', { familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 50, itemCode: '', descricao: '' })],
            carregando: false, indisponivel: null, usos: new Map(), nomeDaOrg: () => 'Org', mostrarOrg: false,
            onRenomear: nada, onAtivar: nada, onExcluir: nada, onSemear: nada, onCopiar: nada, onCriar: nada, onEditarPropriedades,
          }}
          esquadrias={{ tipos: [], usos: new Map(), carregando: false, onGravar: nada, onAtivar: nada, onExcluir: nada, onSemear: nada }}
        />
      </ConfirmProvider>,
    );
    await userEvent.setup().click(screen.getByRole('tab', { name: /^Guarda-corpos/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Editar propriedades de GC da varanda' }));
    fireEvent.click(screen.getByRole('button', { name: 'Detalhar peças' }));
    fireEvent.click(screen.getByTestId('salvar-propriedades-do-tipo'));
    await vi.waitFor(() => expect(onEditarPropriedades).toHaveBeenCalled());
    expect(onEditarPropriedades.mock.calls[0][1]).toMatchObject({ familia: 'GUARDA_CORPO', pecas: pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100, 50) });
  });
});
