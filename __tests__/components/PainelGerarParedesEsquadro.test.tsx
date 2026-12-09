// @vitest-environment jsdom
/**
 * A PERGUNTA DO ESQUADRO no painel do PDF (09/12/2026). O Gerar espera a escolha; "Esquadrejar" põe no esquadro a
 * parede 2° torta. Vetor sintético (o repositório é público).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PainelGerarParedes from '../../components/blueprint/PainelGerarParedes';
import type { Underlay } from '../../utils/blueprintUnderlay';

// mmPorPixel 1 → 1 pt = 1 mm aqui (a espessura de 72 mm é arredondada para a de construção).
const UNDERLAY: Underlay = { origemXMm: 0, origemYMm: 0, mmPorPixel: 1, rotacaoMrad: 0 };
const t = 1440 * Math.tan((2 * Math.PI) / 180);
const seg = (ax: number, ay: number, bx: number, by: number) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, larguraPt: 0.6 });
/** Um L: a de baixo certa (≈ 1,9 m) e a vertical 2° torta (≈ 1,4 m, a ponta de cima 50 mm para o lado). */
const L = [seg(0, 0, 1956, 0), seg(0, 72, 1884, 72), seg(1884, 72, 1884 + t, 1512), seg(1956, 0, 1956 + t, 1512)];

function abrir() {
  const onGerar = vi.fn();
  const onPreviaDasParedes = vi.fn();
  render(
    <PainelGerarParedes
      underlay={UNDERLAY}
      temFundo
      pranchaId="u1"
      limitesDaVista={null}
      regiao={null}
      regiaoArmada={false}
      onArmarRegiao={vi.fn()}
      onLimparRegiao={vi.fn()}
      onExtrair={vi.fn()}
      onVetorGuardado={vi.fn().mockResolvedValue({ segmentos: L, arcos: [], temArcos: false, paraPixel: [1, 0, 0, 1, 0, 0] })}
      onRegravar={vi.fn()}
      onGerar={onGerar}
      ocupado={false}
      semAfericao={false}
      onPreviaDasParedes={onPreviaDasParedes}
    />,
  );
  return { onGerar, onPreviaDasParedes };
}
const fora = (p: { a: { x: number; y: number }; b: { x: number; y: number } }) => Math.min(Math.abs(p.b.x - p.a.x), Math.abs(p.b.y - p.a.y));

describe('gerar paredes do PDF · ângulos das paredes (09/12/2026)', () => {
  it('escolhido o traço, a pergunta aparece sem nada marcado e o Gerar espera dizendo o motivo', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: /0,60 pt/ }));
    expect(screen.getByRole('radiogroup', { name: 'Ângulos das paredes' })).toBeTruthy();
    const gerar = screen.getByRole('button', { name: /^Gerar 2 paredes/ }) as HTMLButtonElement;
    expect(gerar.disabled).toBe(true);
    expect(gerar.title).toBe('Escolha como tratar os ângulos das paredes');
  });

  it('a prévia no desenho acompanha a escolha', async () => {
    const { onPreviaDasParedes } = abrir();
    fireEvent.click(await screen.findByRole('button', { name: /0,60 pt/ }));
    const ultima = () => onPreviaDasParedes.mock.calls.at(-1)![0] as Array<{ a: { x: number; y: number }; b: { x: number; y: number } }>;
    await waitFor(() => expect(onPreviaDasParedes.mock.calls.at(-1)?.[0]).toBeTruthy());
    expect(Math.max(...ultima().map(fora))).toBeGreaterThan(40);
    fireEvent.click(screen.getByRole('radio', { name: 'Esquadrejar' }));
    expect(Math.max(...ultima().map(fora))).toBeLessThanOrEqual(1);
  });

  it('"Manter como no arquivo" gera a vertical torta; "Esquadrejar" gera as duas no esquadro', async () => {
    const { onGerar } = abrir();
    fireEvent.click(await screen.findByRole('button', { name: /0,60 pt/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Manter como no arquivo' }));
    fireEvent.click(screen.getByRole('button', { name: /^Gerar 2 paredes/ }));
    expect(Math.max(...onGerar.mock.calls[0][0].map(fora))).toBeGreaterThan(40);
    fireEvent.click(screen.getByRole('radio', { name: 'Esquadrejar' }));
    expect(screen.getByTestId('resultado-do-esquadro').textContent).toMatch(/1 parede\(s\) postas no esquadro/);
    fireEvent.click(screen.getByRole('button', { name: /^Gerar 2 paredes/ }));
    for (const p of onGerar.mock.calls[1][0]) expect(fora(p)).toBeLessThanOrEqual(1);
  });
});
