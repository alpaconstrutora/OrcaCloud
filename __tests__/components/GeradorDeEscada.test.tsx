// @vitest-environment jsdom
/**
 * GAVETA "GERAR ESCADA" (F3 do plano `docs/planos/2026-12-16-gerador-de-escadas.md`, 16/12/2026): recebe a caixa livre,
 * mostra as escadas que cabem (prévia em planta + uma linha de medidas) e Aplicar entrega UM lote: o `AddEscada` do
 * candidato e os corrimãos dos dois lados de cada segmento do eixo (NBR 9050 6.9.2) — um Ctrl+Z desfaz tudo.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import GeradorDeEscada from '../../components/blueprint/GeradorDeEscada';
import { ConfirmProvider } from '../../components/ui/confirm';
import { applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';
import type { AreaDaEscada } from '../../utils/blueprintGeradorDeEscada';

function doisPavimentos(): { model: BlueprintModel; terreo: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2880 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 3000, defaultHeightMm: 2800 }).model;
  return { model: m, terreo: m.levels[0].id };
}
const caixa = (c: number, l: number): AreaDaEscada => ({ origem: point(0, 0), anguloGraus: 0, comprimentoMm: c, larguraMm: l });

function montar(area: AreaDaEscada, comAcesso = false) {
  const { model, terreo } = doisPavimentos();
  const onAplicar = vi.fn<(c: Command[]) => void>();
  render(
    <ConfirmProvider>
      <GeradorDeEscada model={model} levelId={terreo} area={area} comAcesso={comAcesso} titulo="Caixa 3,50 × 2,50 m" onAplicar={onAplicar} onFechar={() => {}} />
    </ConfirmProvider>,
  );
  return { onAplicar };
}

describe('GeradorDeEscada', () => {
  it('lista as escadas que cabem, cada uma com prévia em planta e a linha de medidas', async () => {
    montar(caixa(3500, 2500));
    const itens = await screen.findAllByRole('listitem');
    expect(itens.length).toBeGreaterThan(0);
    const primeiro = itens[0];
    expect(primeiro.textContent).toMatch(/U/);
    expect(primeiro.textContent).toMatch(/17 espelhos/);
    expect(primeiro.textContent).toMatch(/2 lances \(9 \+ 8\)|2 lances \(8 \+ 9\)/);
    expect(within(primeiro).getByRole('img', { name: /planta/i })).toBeTruthy();
    expect(screen.getByText(/3,00 m/)).toBeTruthy();
  });

  it('Aplicar entrega um lote: a escada, os corrimãos dos LANCES e o guarda-corpo do furo no pavimento de cima (F4a)', async () => {
    const user = userEvent.setup();
    const { onAplicar } = montar(caixa(3500, 2500));
    const [primeiro] = await screen.findAllByRole('listitem');
    await user.click(within(primeiro).getByRole('button', { name: /aplicar/i }));
    expect(onAplicar).toHaveBeenCalledTimes(1);
    const lote = onAplicar.mock.calls[0][0];
    const escada = lote[0];
    expect(escada.type).toBe('AddEscada');
    if (escada.type !== 'AddEscada') return;
    expect(escada.comPatamares).toBe(true);
    const pecas = lote.slice(1).filter((c): c is Extract<Command, { type: 'AddGuardaCorpo' }> => c.type === 'AddGuardaCorpo');
    expect(pecas).toHaveLength(lote.length - 1);
    // A U: dois lances, dois lados — o segmento da virada (só patamar) fica sem corrimão.
    expect(pecas.filter((c) => c.tipo === 'CORRIMAO')).toHaveLength(4);
    // Sem parede em volta, o furo tem lado aberto no pavimento de cima.
    const doFuro = pecas.filter((c) => c.tipo === 'GUARDA_CORPO');
    expect(doFuro.length).toBeGreaterThan(0);
    expect(doFuro.every((c) => c.levelId !== escada.levelId)).toBe(true);
  });

  it('a proteção escolhida vai no comando', async () => {
    const user = userEvent.setup();
    const { onAplicar } = montar(caixa(3500, 2500));
    await user.selectOptions(screen.getByLabelText(/proteção/i), 'NE');
    const [primeiro] = await screen.findAllByRole('listitem');
    await user.click(within(primeiro).getByRole('button', { name: /aplicar/i }));
    const escada = onAplicar.mock.calls[0][0][0];
    expect(escada.type === 'AddEscada' && escada.protecao).toBe('NE');
  });

  it('caixa que é ambiente (com acesso): a mesma 3,50 × 2,50 já não comporta escada e piso livre na partida e na chegada', async () => {
    const user = userEvent.setup();
    montar(caixa(3500, 2500), true);
    // Escada coletiva (NE): as faixas da IT 08 valem como ERRO.
    await user.selectOptions(screen.getByLabelText(/proteção/i), 'NE');
    expect(await screen.findByText(/faltam/i)).toBeTruthy();
  });

  it('nada cabe: diz quanto falta, sem botão de aplicar', async () => {
    montar(caixa(2000, 2000));
    expect(await screen.findByText(/faltam/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /aplicar/i })).toBeNull();
  });
});
