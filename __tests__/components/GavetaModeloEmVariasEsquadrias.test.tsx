// @vitest-environment jsdom
/** "Aplicar a várias janelas" (18/12/2026): abre na medida da peça, avisa quem muda de medida e quem não comporta, e pergunta antes de trocar o modelo que já existe. */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import GavetaModeloEmVariasEsquadrias from '../../components/blueprint/GavetaModeloEmVariasEsquadrias';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';
import { applyCommand, emptyModel, point, type BlueprintModel, type Command, type Opening } from '../../utils/blueprintKernel';

const J2 = { id: 't2', nome: 'J2', kind: 'window', widthMm: 1500, heightMm: 1200, sillMm: 900, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null, active: true } as unknown as TipoDeEsquadria;
const P1 = { ...J2, id: 't1', nome: 'P1', kind: 'door' } as TipoDeEsquadria;

/** Três paredes soltas: janela de 120 na de 4 m, outra de 120 na de 1,8 m (o modelo de 150 não cabe), e uma de 60. */
function tres(): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Pav 1', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = m.levels[0].id;
  for (const [y, L, w] of [[0, 4000, 1200], [3000, 1800, 1200], [6000, 4000, 600]]) {
    const r = applyCommand(m, { type: 'AddWall', levelId, a: point(0, y), b: point(L, y), thicknessMm: 150, heightMm: 2800 });
    m = applyCommand(r.model, { type: 'AddOpening', wallId: r.diff.created[0], kind: 'window', offsetMm: 500, widthMm: w, heightMm: 1200, sillMm: 900 } as Command).model;
  }
  return m;
}
const semTravadas = () => null;

function abrir(model: BlueprintModel) {
  const onAplicar = vi.fn((_a: readonly Opening[], _m: TipoDeEsquadria) => true);
  const onDestacar = vi.fn();
  const onClose = vi.fn();
  render(
    <ConfirmProvider>
      <GavetaModeloEmVariasEsquadrias model={model} abertura={model.openings[0]} levelId={model.levels[0].id} modelos={[P1, J2]} travadasNoPavimento={semTravadas} onDestacar={onDestacar} onAplicar={onAplicar} onClose={onClose} />
    </ConfirmProvider>,
  );
  return { onAplicar, onDestacar, onClose, user: userEvent.setup() };
}

describe('GavetaModeloEmVariasEsquadrias', () => {
  it('só modelos de janela; a que não comporta a medida fica de fora do destaque e da aplicação', async () => {
    const m = tres();
    const { onAplicar, onDestacar, onClose, user } = abrir(m);
    expect(screen.getByLabelText('Janela · 120 × 120 cm (2)')).toBeChecked();
    expect(screen.getByLabelText('Janela · 60 × 120 cm (1)')).not.toBeChecked();
    expect(screen.queryByRole('option', { name: /P1/ })).toBeNull();

    await user.selectOptions(screen.getByLabelText('Modelo'), 'J2 (150 × 120 cm)');
    expect(screen.getByTestId('resumo-em-varias')).toHaveTextContent('1 muda de medida, para 150 × 120 cm com peitoril de 90 cm.');
    expect(screen.getByTestId('resumo-em-varias')).toHaveTextContent('1 não comporta a medida do modelo: fica como está');
    expect([...(onDestacar.mock.lastCall![0] as ReadonlySet<string>)]).toEqual([m.openings[0].id]);

    await user.click(screen.getByRole('button', { name: 'Aplicar a 1 janela' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onAplicar.mock.lastCall![0].map((o) => o.id)).toEqual([m.openings[0].id]);
    expect(onAplicar.mock.lastCall![1].id).toBe('t2');
  });

  it('com outro modelo em alguma, pergunta; "só às sem modelo" deixa a outra como está', async () => {
    let m = tres();
    m = applyCommand(m, { type: 'SetOpeningEsquadria', openingId: m.openings[2].id, esquadria: { nome: 'J9', itemCode: '', descricao: '' } }).model;
    const { onAplicar, user } = abrir(m);
    await user.selectOptions(screen.getByLabelText('Modelo'), 't2');
    await user.click(screen.getByLabelText('Janela · 60 × 120 cm (1)'));
    await user.click(screen.getByRole('button', { name: 'Aplicar a 2 janelas' }));
    expect(await screen.findByText('1 janela já tem modelo')).toBeInTheDocument();
    expect(onAplicar).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Não, só à 1 janela sem modelo/ }));
    await waitFor(() => expect(onAplicar).toHaveBeenCalledTimes(1));
    expect(onAplicar.mock.lastCall![0].map((o) => o.id)).toEqual([m.openings[0].id]);
  });
});
