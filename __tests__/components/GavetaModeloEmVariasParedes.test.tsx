// @vitest-environment jsdom
/** "Aplicar a várias paredes" (18/12/2026): a gaveta escolhe o lugar e o tipo, destaca na planta e PERGUNTA antes de trocar a composição que já existe. */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import GavetaModeloEmVariasParedes from '../../components/blueprint/GavetaModeloEmVariasParedes';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { TipoDeElemento } from '../../services/blueprintElementTypeService';
import { applyCommand, emptyModel, point, type BlueprintModel, type CamadaParede, type Wall } from '../../utils/blueprintKernel';
import { comandosParaAplicarModeloDeParede } from '../../utils/blueprintModelosDeComposicao';

const EXT: CamadaParede[] = [
  { espessuraMm: 30, itemCode: '', descricao: 'Reboco externo', funcao: 'REVESTIMENTO' },
  { espessuraMm: 140, itemCode: '', descricao: 'Bloco', funcao: 'VEDACAO' },
  { espessuraMm: 20, itemCode: '', descricao: 'Reboco interno', funcao: 'REVESTIMENTO' },
];
const MODELO = { id: 't1', nome: 'Alv 14', propriedades: { familia: 'PAREDE', camadas: EXT } } as unknown as TipoDeElemento;

/** Sala 8 × 4 com uma parede no meio: 4 externas (200 mm) e 1 interna (150 mm). */
function sala(): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Pav 1', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = m.levels[0].id;
  const c = [point(0, 0), point(8000, 0), point(8000, 4000), point(0, 4000)];
  for (let i = 0; i < 4; i++) m = applyCommand(m, { type: 'AddWall', levelId, a: c[i], b: c[(i + 1) % 4], thicknessMm: 200, heightMm: 2800 }).model;
  return applyCommand(m, { type: 'AddWall', levelId, a: point(4000, 0), b: point(4000, 4000), thicknessMm: 150, heightMm: 2800 }).model;
}
const comModelo = (m: BlueprintModel, ids: string[], nome = 'Outro', camadas = EXT.slice(0, 2)) =>
  comandosParaAplicarModeloDeParede(m, ids, nome, camadas).reduce((x, c) => applyCommand(x, c).model, m);

function abrir(model: BlueprintModel, parede: Wall = model.walls[0]) {
  const onAplicar = vi.fn((_paredes: readonly Wall[], _nome: string) => true);
  const onDestacar = vi.fn();
  const onClose = vi.fn();
  const r = render(
    <ConfirmProvider>
      <GavetaModeloEmVariasParedes
        model={model}
        parede={parede}
        levelId={parede.levelId}
        modelos={[MODELO]}
        travadasNoPavimento={semTravadas}
        onDestacar={onDestacar}
        onAplicar={onAplicar}
        onClose={onClose}
      />
    </ConfirmProvider>,
  );
  return { ...r, onAplicar, onDestacar, onClose, user: userEvent.setup() };
}
const semTravadas = () => null;
const aplicar = () => screen.getByRole('button', { name: /^Aplicar/ });
const destacadas = (f: ReturnType<typeof vi.fn>) => f.mock.lastCall![0] as ReadonlySet<string> | null;

describe('GavetaModeloEmVariasParedes', () => {
  it('abre no pavimento e no tipo da parede selecionada, destaca essas paredes e só aplica com modelo escolhido', async () => {
    const m = sala();
    const { onAplicar, onDestacar, onClose, user, unmount } = abrir(m);
    expect(screen.getByLabelText('Externas (fachada) (4)')).toBeChecked();
    expect(screen.getByLabelText('Internas (1)')).not.toBeChecked();
    expect([...destacadas(onDestacar)!].sort()).toEqual(m.walls.slice(0, 4).map((w) => w.id).sort());
    expect(aplicar()).toBeDisabled();
    expect(aplicar()).toHaveAttribute('title', 'Escolha o modelo');

    await user.selectOptions(screen.getByLabelText('Modelo'), 'Alv 14');
    await user.click(screen.getByRole('button', { name: 'Aplicar a 4 paredes' }));
    // Nenhuma tem composição: aplica direto, sem perguntar.
    await waitFor(() => expect(onAplicar).toHaveBeenCalledTimes(1));
    expect(onAplicar.mock.lastCall![0]).toHaveLength(4);
    expect(onAplicar.mock.lastCall![1]).toBe('Alv 14');
    expect(onClose).toHaveBeenCalled();
    unmount();
    expect(destacadas(onDestacar)).toBeNull();
  });

  it('marcar outro tipo e filtrar pela espessura muda o alvo', async () => {
    const { user, onDestacar } = abrir(sala());
    await user.selectOptions(screen.getByLabelText('Modelo'), 'Alv 14');
    await user.click(screen.getByLabelText('Internas (1)'));
    expect(screen.getByRole('button', { name: 'Aplicar a 5 paredes' })).toBeEnabled();
    await user.selectOptions(screen.getByLabelText('Espessura atual'), '150');
    expect(screen.getByRole('button', { name: 'Aplicar a 1 parede' })).toBeEnabled();
    expect(screen.getByText('1 muda de espessura, para 190 mm.')).toBeInTheDocument();
    expect(destacadas(onDestacar)!.size).toBe(1);
  });

  it('PERGUNTA sobre as que já têm composição: "não" aplica só às outras; "sim" aplica a todas', async () => {
    const m0 = sala();
    const m = comModelo(m0, [m0.walls[1].id]);
    const { user, onAplicar } = abrir(m);
    await user.selectOptions(screen.getByLabelText('Modelo'), 'Alv 14');
    await user.click(screen.getByRole('button', { name: 'Aplicar a 4 paredes' }));
    expect(await screen.findByText('1 parede já tem composição')).toBeInTheDocument();
    expect(onAplicar).not.toHaveBeenCalled();
    await user.click(screen.getByText('Não, só às 3 paredes sem composição'));
    await waitFor(() => expect(onAplicar).toHaveBeenCalledTimes(1));
    expect(onAplicar.mock.lastCall![0].map((w) => w.id)).not.toContain(m.walls[1].id);
    expect(onAplicar.mock.lastCall![0]).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: 'Aplicar a 4 paredes' }));
    await user.click(await screen.findByText('Sim, aplicar às 4 paredes'));
    await waitFor(() => expect(onAplicar).toHaveBeenCalledTimes(2));
    expect(onAplicar.mock.lastCall![0]).toHaveLength(4);
  });

  it('desistir da pergunta não aplica nada, e a gaveta continua aberta', async () => {
    const m0 = sala();
    const { user, onAplicar, onClose } = abrir(comModelo(m0, [m0.walls[1].id]));
    await user.selectOptions(screen.getByLabelText('Modelo'), 'Alv 14');
    await user.click(screen.getByRole('button', { name: 'Aplicar a 4 paredes' }));
    await screen.findByText('1 parede já tem composição');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('1 parede já tem composição')).not.toBeInTheDocument());
    expect(onAplicar).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('todas já com o modelo: botão desligado diz por quê', () => {
    const m0 = sala();
    abrir(comModelo(m0, m0.walls.map((w) => w.id), 'Alv 14', EXT));
    expect(screen.getByLabelText('Modelo')).toHaveValue('Alv 14');
    expect(aplicar()).toBeDisabled();
    expect(aplicar()).toHaveAttribute('title', 'Todas já estão com este modelo');
  });
});
