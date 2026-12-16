// @vitest-environment jsdom
/**
 * Painel da escada (F0 do gerador de escadas, 16/12/2026): os avisos fixos do kernel saíram; o painel mostra as regras
 * do escopo ESCADA que a escada viola — a semente (IT 08 do CBMMG, NBR 9050) e as da organização/município.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PainelEscadaSelecionada from '../../components/blueprint/PainelEscadaSelecionada';
import { applyCommand, emptyModel, point, type BlueprintModel } from '../../utils/blueprintKernel';
import { REGRAS_SEMENTE, type Regra } from '../../utils/blueprintRegras';

/** Térreo 0 e Pavimento 1 em 2920; escada coletiva (proteção NE) com o comprimento dado. */
function modelo(comprimentoMm: number): BlueprintModel {
  const a = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const b = applyCommand(a.model, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 2920, defaultHeightMm: 2800 });
  return applyCommand(b.model, { type: 'AddEscada', levelId: b.model.levels[0].id, pontos: [point(0, 0), point(comprimentoMm, 0)], larguraMm: 1200, protecao: 'NE' }).model;
}

function montar(m: BlueprintModel, regras?: readonly Regra[]) {
  render(<PainelEscadaSelecionada model={m} escada={m.stairs[0]} regras={regras} onProps={vi.fn()} onExcluir={vi.fn()} />);
}

describe('PainelEscadaSelecionada · regras da escada', () => {
  it('dentro das faixas: nenhuma regra violada aparece', () => {
    montar(modelo(4600), REGRAS_SEMENTE);
    expect(screen.queryAllByRole('status')).toHaveLength(0);
  });

  it('percurso curto: cada regra violada numa linha, com a fonte e o artigo', () => {
    // 17 espelhos em 1600 mm: piso 100 mm, Blondel 443,5 mm.
    montar(modelo(1600), REGRAS_SEMENTE);
    const linhas = screen.getAllByRole('status').map((l) => l.textContent ?? '');
    expect(linhas.some((t) => /Blondel 63 a 64 cm \(IT 08 CBMMG, 5\.7\.3\.1 b\)/.test(t))).toBe(true);
    expect(linhas.some((t) => /NBR 9050:2020/.test(t))).toBe(true);
  });

  it('regra da organização (município) entra junto com a semente', () => {
    const doMunicipio: Regra = { id: 'mun-largura', nome: 'Escada: largura mínima de 1,50 m', escopo: 'ESCADA', expressao: 'largura >= 1.5', severidade: 'ERRO', fonte: 'Código de Obras (teste)', artigo: 'art. 1' };
    montar(modelo(4600), [...REGRAS_SEMENTE, doMunicipio]);
    expect(screen.getByRole('status')).toHaveTextContent('Escada: largura mínima de 1,50 m (Código de Obras (teste), art. 1)');
  });

  it('sem a lista de regras, usa a semente', () => {
    montar(modelo(1600));
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
  });
});
