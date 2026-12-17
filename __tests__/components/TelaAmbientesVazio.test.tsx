// @vitest-environment jsdom
/**
 * AMBIENTE VAZIO NA TELA AMBIENTES (17/12/2026, kernel 0.132.0). Pedido: *"o shaft é exatamente um buraco vazio …
 * porem em ambiente mesmo sendo um buraco eu preciso saber a area do buraco"*. Decisões: a área do vazio fica SEPARADA
 * da área útil; a marca é no próprio ambiente (um por um ou pelo Editar em lote). Dados sintéticos.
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

/** Sala 4×3, shaft 1×3 (já vazio quando `shaftVazio`) e um cômodo sem nome 2×3. */
function montar(over: { shaftVazio?: boolean } = {}) {
  let m: BlueprintModel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 7000, 0), w(7000, 0, 7000, 3000), w(7000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000), w(5000, 0, 5000, 3000)]).model;
  const porX = (x0: number, x1: number) => m.spaces.find((s) => s.ring.every((p) => p.x >= x0 && p.x <= x1))!.id;
  const [sala, shaft, outro] = [porX(0, 4000), porX(4000, 5000), porX(5000, 7000)];
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: sala, name: 'Sala' },
    { type: 'NameSpace', spaceId: shaft, name: 'Shaft', ...(over.shaftVazio ? { semPiso: true } : {}) },
  ]).model;
  const etq = (id: string) => m.labels.find((l) => l.uid === m.spaces.find((s) => s.id === id)!.labelUid)?.id ?? null;
  const linha = (id: string, rotulo: string, areaM2: number, semPiso = false): LinhaDoAmbiente => ({ id, nome: rotulo, rotulo, etiquetaId: etq(id), unidadeId: null, uso: null, tipoDeAmbiente: null, areaM2, perimetroM: 14, ...(semPiso ? { semPiso: true } : {}) });
  const props: PropsDaTelaAmbientes = {
    model: m,
    levelId: t,
    linhas: [linha(sala, 'Sala', 11.5), linha(shaft, 'Shaft', 2.5, !!over.shaftVazio), { ...linha(outro, 'Ambiente 3', 5.5), nome: '' }],
    unidades: [],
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
  return { props, sala, shaft, outro, etq };
}

const resumo = () => screen.getByText(/classificados/).closest('p')!;

describe('Tela Ambientes — ambiente vazio (sem piso)', () => {
  it('o resumo separa a área do vazio da útil', () => {
    montar({ shaftVazio: true });
    expect(resumo()).toHaveAttribute('title', expect.stringContaining('17,00 m² úteis'));
    expect(resumo()).toHaveAttribute('title', expect.stringContaining('2,50 m² de vazios'));
    expect(resumo()).toHaveTextContent('2,50 m²');
  });

  it('sem vazio, o resumo não fala de vazios', () => {
    montar();
    expect(resumo()).toHaveAttribute('title', expect.stringContaining('19,50 m² úteis'));
    expect(resumo().getAttribute('title')).not.toMatch(/vazios/);
  });

  it('a área do vazio vem marcada na lista', () => {
    const { shaft, sala } = montar({ shaftVazio: true });
    expect(screen.getByTestId(`vazio-${shaft}`)).toHaveTextContent('vazio');
    expect(screen.queryByTestId(`vazio-${sala}`)).not.toBeInTheDocument();
  });

  it('o botão Vazio marca os ambientes marcados — com etiqueta pela etiqueta, sem nome ganhando o nome que a tela mostra', async () => {
    const user = userEvent.setup();
    const { props, sala, outro, etq } = montar();
    const botao = screen.getByRole('button', { name: 'Marcar como vazio (sem piso)' });
    expect(botao).toBeDisabled();
    await user.click(screen.getByLabelText('Selecionar Sala'));
    await user.click(screen.getByLabelText('Selecionar Ambiente 3'));
    await user.click(screen.getByRole('button', { name: 'Marcar como vazio (sem piso)' }));
    expect(props.onRunBatch).toHaveBeenCalledWith([
      { type: 'SetSpaceLabelProps', labelId: etq(sala), semPiso: true },
      { type: 'NameSpace', spaceId: outro, name: 'Ambiente 3', semPiso: true },
    ]);
  });

  it('com todos os marcados já vazios, o mesmo botão tira a marca', async () => {
    const user = userEvent.setup();
    const { props, shaft, etq } = montar({ shaftVazio: true });
    await user.click(screen.getByLabelText('Selecionar Shaft'));
    await user.click(screen.getByRole('button', { name: 'Tirar a marca de vazio' }));
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetSpaceLabelProps', labelId: etq(shaft), semPiso: false }]);
  });

  it('Editar em lote › Piso: "Vazio (sem piso)" e "Com piso"', async () => {
    const user = userEvent.setup();
    const { props, sala, shaft, etq } = montar({ shaftVazio: true });
    await user.click(screen.getByLabelText('Selecionar Sala'));
    await user.click(screen.getByLabelText('Selecionar Shaft'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    const campo = screen.getByLabelText('Piso', { selector: 'select' }) as HTMLSelectElement;
    expect([...campo.options].map((o) => o.text)).toEqual(['Não alterar', 'Com piso', 'Vazio (sem piso)']);
    await user.selectOptions(campo, 'Com piso');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    // Só o que muda: a sala já tem piso.
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetSpaceLabelProps', labelId: etq(shaft), semPiso: false }]);
    expect(sala).toBeTruthy();
  });
});
