// @vitest-environment jsdom
/**
 * PAINEL DA PEÇA — "Pede água quente" (12/12/2026, `docs/planos/2026-12-12-agua-quente-e-mobiliario-tipos-novos.md`).
 * "Sim, o usuario decide": a banheira e o bidê mostram o campo (Sim/Não, o padrão é Sim); a troca vai pelo mesmo
 * `onProps` (SetComponenteProps) dos outros campos. Ligar sem o ponto mostra o "Lançar o ponto (água quente)" de sempre.
 * Dados sintéticos.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PainelComponenteSelecionado from '../../components/blueprint/PainelComponenteSelecionado';
import type { Componente } from '../../utils/blueprintKernel';

const peca = (extra: Partial<Componente> = {}): Componente => ({
  id: 'cmp-1',
  uid: 'u-1' as Componente['uid'],
  levelId: 'lvl-1',
  tipoId: 'BANHEIRA',
  familia: 'LOUCA',
  at: { x: 0, y: 0 },
  larguraMm: 1700,
  profundidadeMm: 750,
  alturaMm: 550,
  rotacaoGraus: 0,
  rotulo: null,
  ...extra,
});

function montar(c: Componente, redesSemPonto: ('AGUA_QUENTE' | 'AGUA_FRIA' | 'ESGOTO')[] = []) {
  const onProps = vi.fn();
  const onLancarPontos = vi.fn();
  render(<PainelComponenteSelecionado componente={c} pontoLigado={null} onProps={onProps} onExcluir={vi.fn()} redesSemPonto={redesSemPonto} onLancarPontos={onLancarPontos} />);
  return { onProps, onLancarPontos, user: userEvent.setup() };
}

describe('PainelComponenteSelecionado — água quente', () => {
  it('banheira sem escolha: "Sim" (o padrão); escolher Não grava aguaQuente: false', async () => {
    const { onProps, user } = montar(peca());
    const campo = screen.getByLabelText('Pede água quente') as HTMLSelectElement;
    expect(campo.value).toBe('SIM');
    expect([...campo.options].map((o) => o.text)).toEqual(['Sim', 'Não']);
    expect(campo.className).toMatch(/h-9/);
    expect(campo.className).toMatch(/bg-white/);
    expect(campo.className).toMatch(/border-gray-300/);
    await user.selectOptions(campo, 'NAO');
    expect(onProps).toHaveBeenCalledWith({ aguaQuente: false });
  });

  it('bidê desligado mostra Não; ligar grava true; com a quente faltando, o "Lançar o ponto (água quente)" aparece', async () => {
    const { onProps, onLancarPontos, user } = montar(peca({ tipoId: 'BIDE', larguraMm: 360, profundidadeMm: 560, alturaMm: 400, aguaQuente: false }), ['AGUA_QUENTE']);
    expect(screen.getByLabelText('Pede água quente')).toHaveValue('NAO');
    await user.selectOptions(screen.getByLabelText('Pede água quente'), 'SIM');
    expect(onProps).toHaveBeenCalledWith({ aguaQuente: true });
    await user.click(screen.getByRole('button', { name: 'Lançar o ponto (água quente)' }));
    expect(onLancarPontos).toHaveBeenCalled();
  });

  it('nos outros tipos o campo não aparece', () => {
    montar(peca({ tipoId: 'LAVATORIO', larguraMm: 500, profundidadeMm: 450, alturaMm: 850 }));
    expect(screen.queryByLabelText('Pede água quente')).toBeNull();
  });
});
