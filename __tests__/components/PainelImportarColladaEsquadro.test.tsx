// @vitest-environment jsdom
/**
 * A PERGUNTA DO ESQUADRO no painel do SketchUp (09/12/2026). O Importar espera a escolha; "Esquadrejar" põe no esquadro
 * a parede 2° torta. O .dae é gerado aqui a partir de um modelo sintético (o repositório é público).
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PainelImportarCollada from '../../components/blueprint/PainelImportarCollada';
import { applyBatch, applyCommand, emptyModel, point, type Command } from '../../utils/blueprintKernel';
import { gerarCollada } from '../../utils/blueprintCollada';

const DX = Math.round(4000 * Math.tan((2 * Math.PI) / 180)); // 140 mm
function salaTorta() {
  const nivel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const t = nivel.model.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  const m = applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000 + DX, 4000), w(6000 + DX, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
  return { xml: gerarCollada(m, { titulo: 'Casa', revisao: 1, hash: 'h' }), model: m, levelId: t };
}

async function abrir() {
  const { xml, model, levelId } = salaTorta();
  const onImportar = vi.fn();
  const onPreviaDasParedes = vi.fn();
  const { container } = render(<PainelImportarCollada model={model} levelIdAtivo={levelId} onImportar={onImportar} onPreviaDasParedes={onPreviaDasParedes} />);
  const input = container.querySelector('#importar-collada-arquivo') as HTMLInputElement;
  const arquivo = new File([xml], 'casa.dae', { type: 'model/vnd.collada+xml' });
  Object.defineProperty(arquivo, 'text', { value: async () => xml });
  fireEvent.change(input, { target: { files: [arquivo] } });
  await waitFor(() => expect(screen.getByTestId('paredes-collada')).toBeTruthy());
  return { onImportar, onPreviaDasParedes };
}
type P = { x: number; y: number };
const paredesDe = (onImportar: ReturnType<typeof vi.fn>) => (onImportar.mock.calls[0][0] as Array<{ type: string; a: P; b: P }>).filter((c) => c.type === 'AddWall');
const fora = (c: { a: P; b: P }) => Math.min(Math.abs(c.b.x - c.a.x), Math.abs(c.b.y - c.a.y));

describe('importar SketchUp · ângulos das paredes (09/12/2026)', () => {
  it('a pergunta aparece sem nada marcado, e o Importar espera dizendo o motivo', async () => {
    await abrir();
    expect(screen.getByRole('radiogroup', { name: 'Ângulos das paredes' })).toBeTruthy();
    const botao = screen.getByTestId('importar-collada') as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    expect(botao.title).toBe('Escolha como tratar os ângulos das paredes');
  });

  it('"Manter" importa a parede torta, como no arquivo', async () => {
    const manter = await abrir();
    fireEvent.click(screen.getByRole('radio', { name: 'Manter como no arquivo' }));
    fireEvent.click(screen.getByTestId('importar-collada'));
    expect(Math.max(...paredesDe(manter.onImportar).map(fora))).toBeGreaterThan(100);
  });

  it('a prévia no desenho é o que o Importar traria, e muda com a escolha', async () => {
    const { onImportar, onPreviaDasParedes } = await abrir();
    const ultima = () => onPreviaDasParedes.mock.calls.at(-1)![0] as Array<{ a: P; b: P }>;
    // A leitura do arquivo é assíncrona: a prévia chega num efeito depois da tela.
    await waitFor(() => expect(onPreviaDasParedes.mock.calls.at(-1)?.[0]).toBeTruthy());
    expect(Math.max(...ultima().map(fora))).toBeGreaterThan(100);
    fireEvent.click(screen.getByRole('radio', { name: 'Esquadrejar' }));
    expect(Math.max(...ultima().map(fora))).toBeLessThanOrEqual(1);
    const previa = ultima();
    fireEvent.click(screen.getByTestId('importar-collada'));
    expect(paredesDe(onImportar).map((c) => [c.a, c.b])).toEqual(previa.map((c) => [c.a, c.b]));
    // Importado, a prévia some.
    expect(onPreviaDasParedes.mock.calls.at(-1)![0]).toBeNull();
  });

  it('"Esquadrejar" importa as quatro no esquadro', async () => {
    const { onImportar } = await abrir();
    fireEvent.click(screen.getByRole('radio', { name: 'Esquadrejar' }));
    expect(screen.getByTestId('resultado-do-esquadro').textContent).toMatch(/1 parede\(s\) postas no esquadro/);
    fireEvent.click(screen.getByTestId('importar-collada'));
    const paredes = paredesDe(onImportar);
    expect(paredes).toHaveLength(4);
    for (const p of paredes) expect(fora(p)).toBeLessThanOrEqual(1);
  });
});
