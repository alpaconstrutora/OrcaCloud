// @vitest-environment jsdom
/** A Armadura com o aço do pré-dimensionamento: de onde cada peça vem e a caixa que liga e desliga. */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import TelaArmadura from '../../components/blueprint/TelaArmadura';
import { HIPOTESES_ARMADURA_PADRAO, armaduraDoModelo, type HipotesesDeArmadura } from '../../utils/blueprintArmadura';
import { POLITICA_PADRAO, applyBatch, computeQuantities, emptyModel, type Command } from '../../utils/blueprintKernel';
import { PRE_DIMENSIONAMENTO_PADRAO, preDimensionar } from '../../utils/preDimensionamento';

const H = 3000;
const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: H }]).model;
const levelId = m0.levels[0].id;
const desenho = applyBatch(m0, [
  ...[0, 4000].map((x, i): Command => ({ type: 'AddStructural', levelId, kind: 'PILAR', pontos: [{ x, y: 0 }], larguraMm: 190, profundidadeMm: 190, alturaMm: H, baseMm: 0, rotulo: `P${i + 1}` })),
  { type: 'AddStructural', levelId, kind: 'VIGA', pontos: [{ x: 95, y: 0 }, { x: 3905, y: 0 }], larguraMm: 150, alturaMm: 400, baseMm: H - 400, rotulo: 'V1' },
]).model;
const r = preDimensionar(desenho, { fckMpa: 25, caa: 'II', guardado: PRE_DIMENSIONAMENTO_PADRAO });
const model = applyBatch(desenho, r.comandos).model;
const aplicado: HipotesesDeArmadura = { ...HIPOTESES_ARMADURA_PADRAO, preDimensionamento: { ...PRE_DIMENSIONAMENTO_PADRAO, aplicadas: r.aplicadas, usarAco: true } };

function abrir(hipoteses: HipotesesDeArmadura, extra: Partial<React.ComponentProps<typeof TelaArmadura>> = {}) {
  const onHipoteses = vi.fn();
  const armadura = armaduraDoModelo(model, computeQuantities(model, POLITICA_PADRAO), hipoteses);
  render(<TelaArmadura hipoteses={hipoteses} onHipoteses={onHipoteses} armadura={armadura} {...extra} />);
  return onHipoteses;
}
const caixa = () => screen.queryByRole('checkbox', { name: /Usar o aço do cálculo/ }) as HTMLInputElement | null;
const abrirHipoteses = () => fireEvent.click(screen.getByText('Hipóteses'));

describe('TelaArmadura', () => {
  it('peça pré-dimensionada aparece como cálculo; desligar a caixa guarda a escolha sem perder as seções aplicadas', () => {
    const onHipoteses = abrir(aplicado);
    expect(screen.getAllByText('cálculo')).toHaveLength(3);
    abrirHipoteses();
    expect(caixa()!.checked).toBe(true);
    fireEvent.click(caixa()!);
    const h = onHipoteses.mock.calls[0][0] as HipotesesDeArmadura;
    expect(h.preDimensionamento).toEqual({ ...aplicado.preDimensionamento, usarAco: false });
  });

  it('sem pré-dimensionamento aplicado a caixa não aparece e nada vem do cálculo', () => {
    abrir(HIPOTESES_ARMADURA_PADRAO);
    expect(screen.queryByText('cálculo')).toBeNull();
    abrirHipoteses();
    expect(screen.getByText('Hipóteses da armadura')).toBeTruthy();
    expect(caixa()).toBeNull();
  });

  it('avisa enquanto calcula e quando a conta falha', () => {
    abrir(aplicado, { calculando: true, erroDoCalculo: 'sem memória' });
    expect(screen.getByText(/calculando o aço/)).toBeTruthy();
    expect(screen.getByText(/sem memória/)).toBeTruthy();
  });
});
