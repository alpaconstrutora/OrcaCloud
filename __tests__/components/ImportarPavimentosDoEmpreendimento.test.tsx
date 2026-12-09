// @vitest-environment jsdom
/**
 * "IMPORTAR DO EMPREENDIMENTO" na seção Pavimentos (09/12/2026). O drawer lista os pavimentos do Empreendimento com
 * cota e pé-direito e PERGUNTA o que fazer com os da planta (decisão do usuário: oferecer as três opções, nada marcado).
 * Dados sintéticos.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ImportarPavimentosDoEmpreendimento from '../../components/blueprint/ImportarPavimentosDoEmpreendimento';
import { ConfirmProvider } from '../../components/ui/confirm';
import { applyCommand, emptyModel, point, type BlueprintModel } from '../../utils/blueprintKernel';
import { estruturasDoEmpreendimento } from '../../utils/blueprintEstruturaDaTorre';
import type { EmpreendimentoFloor } from '../../types/empreendimento';

const piso = (name: string, tipo: EmpreendimentoFloor['tipo'], floor_number: number, extra: Partial<EmpreendimentoFloor> = {}): EmpreendimentoFloor =>
  ({ id: `f${floor_number}`, tower_id: 'T', name, tipo, floor_number, repeat_count: 1, sort_order: floor_number, created_at: '', updated_at: '', ...extra }) as EmpreendimentoFloor;
const ESTRUTURAS = estruturasDoEmpreendimento(
  [{ id: 'T', name: 'Torre única' }],
  new Map([['T', [piso('Garagem', 'GARAGEM', -1, { elevacao_m: -3.3 }), piso('Pavimento Térreo', 'TERREO', 0, { elevacao_m: -0.3 }), piso('Pavimento 1', 'TIPO', 1, { elevacao_m: 2.7 })]]]),
);

function planta(): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Rascunho', elevationMm: 9000, defaultHeightMm: 2800 }).model;
  const r = m.levels.find((l) => l.name === 'Rascunho')!.id;
  return applyCommand(m, { type: 'AddWall', levelId: r, a: point(0, 0), b: point(3000, 0), thicknessMm: 150, heightMm: 2800 }).model;
}

function abrir() {
  const onAplicar = vi.fn();
  const onFechar = vi.fn();
  render(
    <ConfirmProvider>
      <ImportarPavimentosDoEmpreendimento aberto onFechar={onFechar} model={planta()} nomeDoEmpreendimento="Residencial Teste" estruturas={ESTRUTURAS} onAplicar={onAplicar} />
    </ConfirmProvider>,
  );
  return { onAplicar, onFechar };
}
const aplicar = () => screen.getByRole('button', { name: /^Aplicar/ }) as HTMLButtonElement;

describe('Importar pavimentos do Empreendimento', () => {
  it('lista os pavimentos do Empreendimento com cota e pé-direito; nada marcado e o Aplicar diz o que falta', () => {
    abrir();
    expect(screen.getByText('Garagem')).toBeTruthy();
    expect(screen.getAllByText('−3,30 m').length).toBeGreaterThan(0);
    for (const nome of ['Acertar e completar', 'Só criar os que faltam', 'Substituir tudo']) {
      expect(screen.getByRole('radio', { name: nome }).getAttribute('aria-checked')).toBe('false');
    }
    expect(aplicar().disabled).toBe(true);
    expect(aplicar().parentElement!.getAttribute('title')).toBe('Escolha o que fazer com os pavimentos que a planta já tem');
  });

  it('Acertar e completar: mostra o que muda e aplica num passo só', () => {
    const { onAplicar, onFechar } = abrir();
    fireEvent.click(screen.getByRole('radio', { name: 'Acertar e completar' }));
    const linha = screen.getByTestId('pavimento-importado-Térreo');
    expect(within(linha).getByText(/Acertar/)).toBeTruthy();
    expect(linha.textContent).toMatch(/0,00 m → −0,30 m/);
    expect(screen.getByTestId('pavimento-importado-Rascunho').textContent).toMatch(/Fica como está/);
    fireEvent.click(aplicar());
    expect(onAplicar).toHaveBeenCalledTimes(1);
    expect(onAplicar.mock.calls[0][0].map((c: { type: string }) => c.type)).toEqual(['AddLevel', 'AddLevel', 'SetLevelProps']);
    expect(onFechar).toHaveBeenCalled();
  });

  it('Substituir tudo: confirma antes, dizendo qual pavimento some e que ele tem desenho', async () => {
    const { onAplicar } = abrir();
    fireEvent.click(screen.getByRole('radio', { name: 'Substituir tudo' }));
    expect(screen.getByTestId('pavimento-importado-Rascunho').textContent).toMatch(/Remover/);
    fireEvent.click(aplicar());
    const dialogo = (await screen.findByText(/Remover 1 pavimento/)).closest('[role="dialog"]') as HTMLElement;
    expect(dialogo.textContent).toMatch(/Rascunho \(tem desenho\)/);
    expect(onAplicar).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Substituir' }));
    await waitFor(() => expect(onAplicar).toHaveBeenCalledTimes(1));
    expect(onAplicar.mock.calls[0][0].at(-1)).toMatchObject({ type: 'RemoveLevel' });
  });

  it('a leitura do Empreendimento falhou: diz o erro e o Aplicar diz por que está desligado', () => {
    render(
      <ConfirmProvider>
        <ImportarPavimentosDoEmpreendimento aberto onFechar={() => {}} model={planta()} nomeDoEmpreendimento="X" estruturas={null} erro="sem rede" onAplicar={() => {}} />
      </ConfirmProvider>,
    );
    expect(screen.getByRole('alert').textContent).toMatch(/sem rede/);
    expect(aplicar().disabled).toBe(true);
    expect(aplicar().parentElement!.getAttribute('title')).toMatch(/Não deu para ler o Empreendimento: sem rede/);
  });

  it('sem pavimentos no Empreendimento: diz isso e não oferece aplicar', () => {
    render(
      <ConfirmProvider>
        <ImportarPavimentosDoEmpreendimento aberto onFechar={() => {}} model={planta()} nomeDoEmpreendimento="Vazio" estruturas={[]} onAplicar={() => {}} />
      </ConfirmProvider>,
    );
    expect(screen.getByText(/não tem pavimentos cadastrados/)).toBeTruthy();
    expect(aplicar().disabled).toBe(true);
  });
});
