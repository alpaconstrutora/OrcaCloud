// @vitest-environment jsdom
/**
 * "Cortar paredes na divisa" na tela Ambientes (17/12/2026). Pedido: *"botão, aviso e visualmente na parede"* — o botão
 * fica no grupo Unidades, mostra quantas paredes atravessam a divisa (em destaque quando há), diz antes o que vai cortar
 * e corta tudo num lote só (um Ctrl+Z). Dados sintéticos.
 */
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmProvider } from '../../components/ui/confirm';
import TelaAmbientes, { type PropsDaTelaAmbientes } from '../../components/blueprint/TelaAmbientes';
import { applyBatch, applyCommand, emptyModel, point, type Command } from '../../utils/blueprintKernel';
import { catalogoDeUsos } from '../../utils/blueprintUsosDaOrganizacao';
import type { CorteNaDivisa } from '../../utils/blueprintCorteNaDivisa';

const canvas = vi.hoisted(() => ({ props: null as null | { cortesNaDivisa?: readonly CorteNaDivisa[] } }));
vi.mock('../../components/blueprint/BlueprintCanvas', () => ({
  default: (p: { cortesNaDivisa?: readonly CorteNaDivisa[] }) => {
    canvas.props = p;
    return null;
  },
}));

afterEach(cleanup);

function montar(cortes: (baixo: string) => readonly CorteNaDivisa[] | undefined) {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
  const baixo = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!.id;
  const onRunBatch = vi.fn((_: Command[]) => [] as string[]);
  const lista = cortes(baixo);
  const props: PropsDaTelaAmbientes = {
    model: m,
    levelId: t,
    linhas: [],
    unidades: [],
    pavimentos: [{ id: t, nome: 'Térreo' }],
    onTrocarPavimento: vi.fn(),
    onRun: vi.fn(),
    onRunBatch,
    foco: null,
    detalhes: () => null,
    erro: null,
    usos: { catalogo: catalogoDeUsos([]), carregando: false, erro: null, aviso: null, dispensarAviso: vi.fn(), salvar: vi.fn(), excluir: vi.fn() },
    camadas: lista ? { cortesNaDivisa: lista } : undefined,
  };
  render(
    <ConfirmProvider>
      <TelaAmbientes {...props} />
    </ConfirmProvider>,
  );
  return { baixo, onRunBatch, lista };
}

const botao = () => within(screen.getByRole('toolbar', { name: 'Ferramentas dos ambientes' })).getByRole('button', { name: /Cortar paredes na divisa/ });

describe('Cortar paredes na divisa', () => {
  it('nada atravessa a divisa: o botão fica desligado e diz por quê', () => {
    montar(() => []);
    expect(botao()).toBeDisabled();
    expect(botao().getAttribute('title')).toBe('Nenhuma parede atravessa a divisa entre torres neste pavimento (só conta no pavimento ligado a uma torre)');
  });

  it('há o que cortar: em destaque com quantas paredes, a planta recebe a marca, e o corte pede confirmação e vai num lote só', async () => {
    const user = userEvent.setup();
    const { baixo, onRunBatch, lista } = montar((b) => [{ wallId: b, pontos: [{ x: 4000, y: 0 }], recusados: [] }]);
    expect(botao()).toBeEnabled();
    expect(botao().textContent).toContain('1');
    expect(botao().className).toContain('bg-blue-50');
    expect(canvas.props?.cortesNaDivisa).toBe(lista);
    await user.click(botao());
    expect(screen.getByText(/Vai cortar 1 parede em 1 ponto/)).toBeTruthy();
    expect(onRunBatch).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Cortar' }));
    expect(onRunBatch).toHaveBeenCalledTimes(1);
    expect(onRunBatch.mock.calls[0][0]).toEqual([{ type: 'SplitWall', wallId: baixo, at: { x: 4000, y: 0 } }]);
  });

  it('só pontos com porta ou janela no caminho: desligado, dizendo quantos e o que fazer', () => {
    montar(() => [{ wallId: 'w', pontos: [], recusados: [{ ponto: { x: 1, y: 0 }, motivo: 'uma porta passa pelo ponto da divisa' }] }]);
    expect(botao()).toBeDisabled();
    expect(botao().getAttribute('title')).toBe('1 ponto da divisa tem porta ou janela no caminho (marcado em vermelho na planta): mova a abertura ou corte à mão');
  });

  it('sem Empreendimento com torres (a tela não recebe cortes): desligado, dizendo por quê', () => {
    montar(() => undefined);
    expect(botao()).toBeDisabled();
    expect(botao().getAttribute('title')).toBe('Só com o Empreendimento vinculado e o pavimento ligado a uma torre');
  });
});
