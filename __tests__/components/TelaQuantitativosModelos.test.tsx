// @vitest-environment jsdom
/**
 * MODELOS DE PAREDE (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`), Quantitativos › Resumo:
 * o total por MODELO de parede (m² de uma face) e o revestimento de parede no bloco de acabamentos com o nome certo
 * (antes saía rotulado "Rodapé"). Dados sintéticos.
 */
import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import TelaQuantitativos from '../../components/blueprint/TelaQuantitativos';
import { POLITICA_PADRAO, applyBatch, applyCommand, computeQuantities, emptyModel, point, type BlueprintModel, type CamadaParede, type Command } from '../../utils/blueprintKernel';

const camada = (itemCode: string, espessuraMm: number): CamadaParede => ({ itemCode, espessuraMm, descricao: `Desc ${itemCode}`, funcao: 'VEDACAO' });

function sala(comModelo: boolean): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number, modelo?: string): Command => ({
    type: 'AddWall',
    levelId: t,
    a: point(ax, ay),
    b: point(bx, by),
    thicknessMm: 150,
    heightMm: 2800,
    ...(modelo && comModelo ? { camadas: [camada('TST-BLOCO', 150)], modelo } : {}),
  });
  m = applyBatch(m, [w(0, 0, 4000, 0, 'Alvenaria 15'), w(4000, 0, 4000, 3000, 'Alvenaria 15'), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
  m = applyCommand(m, { type: 'AddRevestimento', levelId: t, pontos: [point(75, 75), point(3925, 75)], baseMm: 0, topoMm: 1500, camadas: [{ ...camada('TST-AZUL', 8), funcao: 'ACABAMENTO' }] }).model;
  return m;
}

const tela = (m: BlueprintModel) =>
  render(<TelaQuantitativos model={m} quant={computeQuantities(m, POLITICA_PADRAO)} revisao={0} oficial={null} gerando={false} onGerar={() => {}} dirty={false} />);
const linha = (texto: RegExp) => screen.getAllByRole('row').find((r) => texto.test(r.textContent ?? ''));

describe('TelaQuantitativos › Resumo · modelos de parede', () => {
  it('uma linha por modelo (m² de uma face) e "Sem modelo" para as outras', () => {
    localStorage.clear();
    tela(sala(true));
    const alv = linha(/Alvenaria 15/)!;
    expect(alv).toHaveTextContent('Modelo de parede');
    expect(alv).toHaveTextContent('2 parede(s)');
    expect(linha(/Sem modelo/)).toHaveTextContent('2 parede(s)');
  });

  it('sem modelo nenhum no desenho: nenhuma linha de modelo', () => {
    localStorage.clear();
    tela(sala(false));
    expect(linha(/Modelo de parede/)).toBeUndefined();
  });

  it('o revestimento de parede aparece como revestimento, não como rodapé', () => {
    localStorage.clear();
    tela(sala(false));
    expect(linha(/Revestimento de parede · Desc TST-AZUL/)).toBeDefined();
    expect(linha(/Rodapé · Desc TST-AZUL/)).toBeUndefined();
  });
});
