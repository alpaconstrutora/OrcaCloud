// @vitest-environment jsdom
/**
 * PAREDES INTEIRAS NA TELA AMBIENTES (18/12/2026, kernel 0.134.0). Decisão do usuário: *"o usuário pudesse escolher se
 * o ambiente que está dividido pelo eixo deve ser pela face ou não"* — só entre áreas comuns; nome "Paredes inteiras".
 * A marca vai só na área comum (com nome e sem unidade). Dados sintéticos.
 */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmProvider } from '../../components/ui/confirm';
import TelaAmbientes, { type PropsDaTelaAmbientes } from '../../components/blueprint/TelaAmbientes';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';
import type { LinhaDoAmbiente } from '../../utils/blueprintAmbientesEmLote';
import { catalogoDeUsos } from '../../utils/blueprintUsosDaOrganizacao';

vi.mock('../../components/blueprint/BlueprintCanvas', () => ({ default: () => null }));
afterEach(cleanup);

/** Elevador e Corredor (áreas comuns), Sala (na unidade 101) e um cômodo sem nome. */
function montar(over: { elevadorMarcado?: boolean } = {}) {
  let m: BlueprintModel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 9000, 0), w(9000, 0, 9000, 3000), w(9000, 3000, 0, 3000), w(0, 3000, 0, 0), w(2000, 0, 2000, 3000), w(5000, 0, 5000, 3000), w(7000, 0, 7000, 3000)]).model;
  const porX = (x0: number, x1: number) => m.spaces.find((s) => s.ring.every((p) => p.x >= x0 && p.x <= x1))!.id;
  const [elevador, corredor, sala, outro] = [porX(0, 2000), porX(2000, 5000), porX(5000, 7000), porX(7000, 9000)];
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: elevador, name: 'Elevador', ...(over.elevadorMarcado ? { paredesInteiras: true } : {}) },
    { type: 'NameSpace', spaceId: corredor, name: 'Corredor' },
    { type: 'NameSpace', spaceId: sala, name: 'Sala' },
  ]).model;
  const etq = (id: string) => m.labels.find((l) => l.uid === m.spaces.find((s) => s.id === id)!.labelUid)?.id ?? null;
  const linha = (id: string, rotulo: string, extra: Partial<LinhaDoAmbiente> = {}): LinhaDoAmbiente => ({ id, nome: rotulo, rotulo, etiquetaId: etq(id), unidadeId: null, uso: null, tipoDeAmbiente: null, areaM2: 5, perimetroM: 10, ...extra });
  const props: PropsDaTelaAmbientes = {
    model: m,
    levelId: t,
    linhas: [linha(elevador, 'Elevador', over.elevadorMarcado ? { paredesInteiras: true } : {}), linha(corredor, 'Corredor'), linha(sala, 'Sala', { unidadeId: 'u101' }), { ...linha(outro, 'Ambiente 4'), nome: '' }],
    unidades: [{ id: 'u101', rotulo: '101' }],
    pavimentos: [{ id: t, nome: 'Térreo' }],
    onTrocarPavimento: vi.fn(),
    onRun: vi.fn(),
    onRunBatch: vi.fn(() => []),
    foco: null,
    detalhes: () => null,
    erro: null,
    usos: { catalogo: catalogoDeUsos([]), carregando: false, erro: null, aviso: null, dispensarAviso: vi.fn(), salvar: vi.fn(), excluir: vi.fn() },
  };
  render(
    <ConfirmProvider>
      <TelaAmbientes {...props} />
    </ConfirmProvider>,
  );
  return { props, elevador, corredor, sala, outro, etq };
}

const LIGAR = 'Marcar paredes inteiras';
const DESLIGAR = 'Tirar a marca de paredes inteiras';

describe('Tela Ambientes — paredes inteiras', () => {
  it('a área comum marcada vem com o selo na lista', () => {
    const { elevador, corredor } = montar({ elevadorMarcado: true });
    expect(screen.getByTestId(`paredes-inteiras-${elevador}`)).toHaveTextContent('paredes inteiras');
    expect(screen.queryByTestId(`paredes-inteiras-${corredor}`)).not.toBeInTheDocument();
  });

  it('sem nada marcado o botão fica desligado e diz por quê', () => {
    montar();
    const botao = screen.getByRole('button', { name: LIGAR });
    expect(botao).toBeDisabled();
  });

  it('só ambiente de unidade ou sem nome marcado: desligado, dizendo que é só para área comum', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByLabelText('Selecionar Sala'));
    await user.click(screen.getByLabelText('Selecionar Ambiente 4'));
    const botao = screen.getByRole('button', { name: LIGAR });
    expect(botao).toBeDisabled();
    expect(botao.closest('[title]') ?? botao).toHaveAttribute('title', expect.stringMatching(/área comum/i));
  });

  it('marca só as áreas comuns entre os marcados', async () => {
    const user = userEvent.setup();
    const { props, elevador, etq } = montar();
    await user.click(screen.getByLabelText('Selecionar Elevador'));
    await user.click(screen.getByLabelText('Selecionar Sala'));
    await user.click(screen.getByRole('button', { name: LIGAR }));
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetSpaceLabelProps', labelId: etq(elevador), paredesInteiras: true }]);
  });

  it('com todas as áreas comuns marcadas já com a marca, o mesmo botão tira', async () => {
    const user = userEvent.setup();
    const { props, elevador, etq } = montar({ elevadorMarcado: true });
    await user.click(screen.getByLabelText('Selecionar Elevador'));
    await user.click(screen.getByRole('button', { name: DESLIGAR }));
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetSpaceLabelProps', labelId: etq(elevador), paredesInteiras: false }]);
  });
});
