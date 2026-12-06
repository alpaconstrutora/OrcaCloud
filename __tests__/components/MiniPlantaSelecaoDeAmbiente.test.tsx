// @vitest-environment jsdom
/**
 * MINIATURA NA TELA AMBIENTES (05/12/2026): clicar num cômodo da miniatura marca a linha dele na
 * tabela; os marcados aparecem em azul. Sem `onClicarAmbiente`, a miniatura segue só leitura.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import MiniPlanta, { caixaDosModelos } from '../../components/blueprint/MiniPlanta';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';

function cena(): { m: BlueprintModel; sala: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
  const [sala, quarto] = [...m.spaces].sort((p, q) => Math.min(...p.ring.map((r) => r.x)) - Math.min(...q.ring.map((r) => r.x))).map((s) => s.id);
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: sala, name: 'Sala' },
    { type: 'NameSpace', spaceId: quarto, name: 'Quarto' },
  ]).model;
  return { m, sala: m.spaces.find((s) => s.name === 'Sala')!.id };
}

describe('MiniPlanta · ambiente clicável e selecionado', () => {
  it('o clique no cômodo devolve o id do espaço', () => {
    const { m, sala } = cena();
    const onClicar = vi.fn();
    render(<MiniPlanta model={m} levelId={m.levels[0].id} caixa={caixaDosModelos([m])!} onClicarAmbiente={onClicar} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ambiente Sala' }));
    expect(onClicar).toHaveBeenCalledWith(sala);
  });

  it('o selecionado sai azul e com aria-pressed; o outro não', () => {
    const { m, sala } = cena();
    render(<MiniPlanta model={m} levelId={m.levels[0].id} caixa={caixaDosModelos([m])!} onClicarAmbiente={() => {}} selecionados={new Set([sala])} />);
    const s = screen.getByRole('button', { name: 'Ambiente Sala' });
    expect(s).toHaveAttribute('aria-pressed', 'true');
    expect(s).toHaveAttribute('fill', '#bfdbfe');
    expect(screen.getByRole('button', { name: 'Ambiente Quarto' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('o nome escrito em cima do cômodo não engole o clique', () => {
    const { m } = cena();
    const { container } = render(<MiniPlanta model={m} levelId={m.levels[0].id} caixa={caixaDosModelos([m])!} onClicarAmbiente={() => {}} />);
    const textos = [...container.querySelectorAll('text')];
    expect(textos.length).toBeGreaterThan(0);
    for (const t of textos) expect(t).toHaveAttribute('pointer-events', 'none');
  });

  it('sem onClicarAmbiente a miniatura não tem botões', () => {
    const { m } = cena();
    render(<MiniPlanta model={m} levelId={m.levels[0].id} caixa={caixaDosModelos([m])!} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
