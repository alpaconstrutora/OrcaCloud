// @vitest-environment jsdom
/**
 * Painel da escada (F0 do gerador de escadas, 16/12/2026): os avisos fixos do kernel saíram; o painel mostra as regras
 * do escopo ESCADA que a escada viola — a semente (IT 08 do CBMMG, NBR 9050) e as da organização/município.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PainelEscadaSelecionada from '../../components/blueprint/PainelEscadaSelecionada';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';
import { regrasDoLugar, type Regra } from '../../utils/blueprintRegras';

/** F5 (16/12/2026): planta de Minas — IT 08 + NBR 9050. */
const REGRAS_MG = regrasDoLugar({ cidade: null, uf: 'MG' });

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
    montar(modelo(4600), REGRAS_MG);
    expect(screen.queryAllByRole('status')).toHaveLength(0);
  });

  it('percurso curto: cada regra violada numa linha, com a fonte e o artigo', () => {
    // 17 espelhos em 1600 mm: piso 100 mm, Blondel 443,5 mm.
    montar(modelo(1600), REGRAS_MG);
    const linhas = screen.getAllByRole('status').map((l) => l.textContent ?? '');
    expect(linhas.some((t) => /Blondel 63 a 64 cm \(IT 08 CBMMG, 5\.7\.3\.1 b\)/.test(t))).toBe(true);
    expect(linhas.some((t) => /NBR 9050:2020/.test(t))).toBe(true);
  });

  it('regra da organização (município) entra junto com a semente', () => {
    const doMunicipio: Regra = { id: 'mun-largura', nome: 'Escada: largura mínima de 1,50 m', escopo: 'ESCADA', expressao: 'largura >= 1.5', severidade: 'ERRO', fonte: 'Código de Obras (teste)', artigo: 'art. 1' };
    montar(modelo(4600), [...REGRAS_MG, doMunicipio]);
    expect(screen.getByRole('status')).toHaveTextContent('Escada: largura mínima de 1,50 m (Código de Obras (teste), art. 1)');
  });

  it('sem a lista de regras, usa a semente', () => {
    montar(modelo(1600));
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
  });
});

/** L (2840 + 2560) num hall de cada pavimento; `pisos` = espessura das camadas do piso (null = sem camadas). */
function emL(pisos: [number | null, number | null], comPatamares = false): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 2920, defaultHeightMm: 2800 }).model;
  for (const [i, nivel] of m.levels.entries()) {
    const c = [point(-1000, -1000), point(7000, -1000), point(7000, 3000), point(-1000, 3000)];
    m = applyBatch(m, c.map((a, k): Command => ({ type: 'AddWall', levelId: nivel.id, a, b: c[(k + 1) % 4], thicknessMm: 150, heightMm: 2800 }))).model;
    const e = pisos[i];
    const space = m.spaces.find((s) => s.levelId === nivel.id)!;
    m = applyCommand(m, { type: 'NameSpace', spaceId: space.id, name: `Hall ${i}`, ...(e ? { acabamentos: { piso: [{ espessuraMm: e, itemCode: '', descricao: '', funcao: 'ACABAMENTO' as const }] } } : {}) }).model;
  }
  return applyCommand(m, { type: 'AddEscada', levelId: m.levels[0].id, pontos: [point(0, 0), point(2840, 0), point(2840, 2560)], larguraMm: 1200, protecao: 'NE', comPatamares: comPatamares || undefined }).model;
}

describe('PainelEscadaSelecionada · piso acabado e patamares (F1, 0.128.0)', () => {
  it('diz a espessura do piso acabado nas duas pontas, e "sem camadas" quando falta', () => {
    montar(emL([50, null]));
    expect(screen.getByText(/Piso acabado/)).toHaveTextContent('Piso acabado — partida 50 mm · chegada sem camadas (altura em osso)');
  });

  it('escada de ACESSO: diz o piso acabado no prédio — a calçada não tem camada (16/12/2026)', () => {
    // Térreo a 1300; casa com fachada em y = 2315 e 50 mm de piso; a escada sobe da calçada (0) até a face da fachada.
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 1300, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const c = [point(-3000, 2315), point(3000, 2315), point(3000, 6315), point(-3000, 6315)];
    m = applyBatch(m, c.map((a, k): Command => ({ type: 'AddWall', levelId: t, a, b: c[(k + 1) % 4], thicknessMm: 150, heightMm: 2800 }))).model;
    m = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala', acabamentos: { piso: [{ espessuraMm: 50, itemCode: '', descricao: '', funcao: 'ACABAMENTO' }] } }).model;
    m = applyCommand(m, { type: 'AddEscada', levelId: t, pontos: [point(0, 0), point(0, 2240)], larguraMm: 1200, desdeCotaMm: 0 }).model;
    montar(m);
    expect(screen.getByText(/Piso acabado/)).toHaveTextContent('Piso acabado no prédio 50 mm · calçada sem camada');
  });

  it('com patamares, a frase conta os lances', () => {
    // 17 espelhos: 9 + 8, pisada 280 nos dois.
    montar(emL([null, null], true));
    expect(screen.getByText(/degraus de/)).toHaveTextContent('17 degraus de 172 mm em 2 lances (9 + 8) · piso de 280 mm');
  });

  it('a caixa "Patamares nos vértices" liga e desliga pelo SetEscadaProps', () => {
    const onProps = vi.fn();
    const m = emL([null, null]);
    render(<PainelEscadaSelecionada model={m} escada={m.stairs[0]} onProps={onProps} onExcluir={vi.fn()} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Patamares nos vértices/ }));
    expect(onProps).toHaveBeenCalledWith({ comPatamares: true });
  });

  it('RAMPA com vértice no meio: a caixa aparece, e com patamar a frase conta os lances (16/12/2026)', () => {
    // Rampa reta de 41,2 m com vértice alinhado em 20 m, patamar de 1200: lances de 19,4 e 20,6 m, 7,3 % nos dois.
    const a = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const b = applyCommand(a.model, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 2920, defaultHeightMm: 2800 });
    const m = applyCommand(b.model, { type: 'AddEscada', levelId: b.model.levels[0].id, tipo: 'RAMPA', pontos: [point(0, 0), point(20000, 0), point(41200, 0)], larguraMm: 1200, patamarMm: 1200, comPatamares: true }).model;
    montar(m);
    expect(screen.getByRole('checkbox', { name: /Patamares nos vértices/ })).toBeChecked();
    expect(screen.getByText(/de inclinação/)).toHaveTextContent('7,3% de inclinação em 2 lances (1,42 m + 1,50 m de desnível)');
  });

  it('lance reto sem vértice no meio: não há onde pôr patamar, a caixa não aparece', () => {
    montar(modelo(4600));
    expect(screen.queryByRole('checkbox', { name: /Patamares nos vértices/ })).toBeNull();
  });
});
