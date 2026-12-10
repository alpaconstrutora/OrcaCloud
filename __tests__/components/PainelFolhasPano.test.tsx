// @vitest-environment jsdom
/**
 * PANO DA FOLHA — frente 3a "material por parte" (09/12/2026). Pergunta do usuário: "estamos criando um editor de
 * componentes … para criarmos todo tipo que o usuario quiser, então por que regra fixa?" — cada folha (e a bandeira)
 * declara o pano, cego ou vidro; o select mostra o padrão quando nada foi declarado (porta de abrir = cego; correr,
 * fixa e janela = vidro). Redividir ou acrescentar folha não pode apagar o que foi declarado.
 */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PainelFolhas from '../../components/blueprint/PainelFolhas';
import type { ConfiguracaoDaEsquadria, Opening } from '../../utils/blueprintKernel';

const montar = (kind: Opening['kind'], configuracao: ConfiguracaoDaEsquadria) => {
  const onConfiguracao = vi.fn();
  render(<PainelFolhas abertura={{ id: 'o1', kind, heightMm: 2100, configuracao }} onConfiguracao={onConfiguracao} />);
  return onConfiguracao;
};

describe('PainelFolhas · pano da folha', () => {
  it('cada folha tem o pano, Cego ou Vidro, mostrando o padrão; trocar grava o declarado', () => {
    const onConfiguracao = montar('door', { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }] });
    const pano = screen.getByRole('combobox', { name: 'Pano da folha 1' }) as HTMLSelectElement;
    expect(within(pano).getAllByRole('option').map((o) => o.textContent)).toEqual(['Cego', 'Vidro']);
    expect(pano.value).toBe('CEGO');
    fireEvent.change(pano, { target: { value: 'VIDRO' } });
    expect(onConfiguracao.mock.calls[0][0].folhas[0].pano).toBe('VIDRO');
  });

  it('janela de correr com bandeira: as folhas e a bandeira nascem vidro', () => {
    montar('window', { folhas: [{ mecanismo: 'CORRER', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }], bandeira: { alturaMm: 400, mecanismo: 'BASCULANTE' } });
    expect((screen.getByRole('combobox', { name: 'Pano da folha 2' }) as HTMLSelectElement).value).toBe('VIDRO');
    expect((screen.getByRole('combobox', { name: 'Pano da bandeira' }) as HTMLSelectElement).value).toBe('VIDRO');
  });

  it('o pano da bandeira grava o declarado', () => {
    const onConfiguracao = montar('door', { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }], bandeira: { alturaMm: 400, mecanismo: 'FIXA' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Pano da bandeira' }), { target: { value: 'CEGO' } });
    expect(onConfiguracao.mock.calls[0][0].bandeira.pano).toBe('CEGO');
  });

  it('"+ Folha" e "Dividir por igual" guardam o pano declarado', async () => {
    const user = userEvent.setup();
    const onConfiguracao = montar('door', { folhas: [{ mecanismo: 'ABRIR', larguraPct: 30, pano: 'VIDRO' }, { mecanismo: 'ABRIR', larguraPct: 70 }] });
    await user.click(screen.getByRole('button', { name: /folha$/i }));
    expect(onConfiguracao.mock.calls[0][0].folhas[0].pano).toBe('VIDRO');
    await user.click(screen.getByRole('button', { name: 'Dividir por igual' }));
    expect(onConfiguracao.mock.calls[1][0].folhas.map((f: { larguraPct: number; pano?: string }) => [f.larguraPct, f.pano])).toEqual([[50, 'VIDRO'], [50, undefined]]);
  });
});
