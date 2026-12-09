// @vitest-environment jsdom
/**
 * A PERGUNTA DO ESQUADRO no painel de DXF/DWG (09/12/2026). O Importar espera a escolha; "Manter" importa como no
 * arquivo; "Esquadrejar" põe no esquadro a parede 2° torta. DXF sintético (o repositório é público).
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PainelImportarDxf from '../../components/blueprint/PainelImportarDxf';
import { applyCommand, emptyModel } from '../../utils/blueprintKernel';

vi.mock('../../services/blueprintDwgService', () => ({ converterDwgParaDxf: vi.fn() }));

type P = { x: number; y: number };
const LINE = (a: P, b: P): string[] => ['0', 'LINE', '8', 'PAREDE', '10', String(a.x), '20', String(a.y), '11', String(b.x), '21', String(b.y)];
/** Um L de faces: a de baixo certa (4 m) e a vertical 2° torta (3 m, a ponta de cima 105 mm para a direita). */
function dxfDoL(): string {
  const t = Math.round(3000 * Math.tan((2 * Math.PI) / 180));
  return [
    '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
    ...LINE({ x: 0, y: -75 }, { x: 4075, y: -75 }), ...LINE({ x: 0, y: 75 }, { x: 3925, y: 75 }),
    ...LINE({ x: 3925, y: 75 }, { x: 3925 + t, y: 3000 }), ...LINE({ x: 4075, y: -75 }, { x: 4075 + t, y: 3000 }),
    '0', 'ENDSEC', '0', 'EOF',
  ].join('\n');
}

async function abrir() {
  const onImportar = vi.fn();
  const onPreviaDasParedes = vi.fn();
  const nivel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const { container } = render(<PainelImportarDxf model={nivel.model} levelIdAtivo={nivel.model.levels[0].id} onImportar={onImportar} onPreviaDasParedes={onPreviaDasParedes} />);
  const input = container.querySelector('#importar-dxf-arquivo') as HTMLInputElement;
  const texto = dxfDoL();
  const arquivo = new File([texto], 'planta.dxf', { type: 'application/dxf' });
  Object.defineProperty(arquivo, 'text', { value: async () => texto });
  fireEvent.change(input, { target: { files: [arquivo] } });
  await waitFor(() => expect(screen.getByText('planta.dxf')).toBeTruthy());
  return { onImportar, onPreviaDasParedes };
}
const botaoImportar = () => screen.getByRole('button', { name: /^Importar/ }) as HTMLButtonElement;
const paredesDe = (onImportar: ReturnType<typeof vi.fn>) =>
  (onImportar.mock.calls[0][0] as Array<{ type: string; a: P; b: P }>).filter((c) => c.type === 'AddWall');
const fora = (c: { a: P; b: P }) => Math.min(Math.abs(c.b.x - c.a.x), Math.abs(c.b.y - c.a.y));

describe('importar DXF · ângulos das paredes (09/12/2026)', () => {
  it('a pergunta aparece sem nada marcado, e o Importar espera a escolha dizendo o motivo', async () => {
    await abrir();
    expect(screen.getByRole('radiogroup', { name: 'Ângulos das paredes' })).toBeTruthy();
    expect(botaoImportar().disabled).toBe(true);
    expect(botaoImportar().title).toBe('Escolha como tratar os ângulos das paredes');
  });

  it('"Manter como no arquivo": a vertical entra torta, como desenhada', async () => {
    const { onImportar } = await abrir();
    fireEvent.click(screen.getByRole('radio', { name: 'Manter como no arquivo' }));
    expect(botaoImportar().disabled).toBe(false);
    fireEvent.click(botaoImportar());
    expect(Math.max(...paredesDe(onImportar).map(fora))).toBeGreaterThan(90);
  });

  it('a prévia no desenho é o que o Importar traria, e muda quando a escolha muda', async () => {
    const { onImportar, onPreviaDasParedes } = await abrir();
    const ultima = () => onPreviaDasParedes.mock.calls.at(-1)![0] as Array<{ a: P; b: P }>;
    // A leitura do arquivo é assíncrona: a prévia chega num efeito depois da tela.
    await waitFor(() => expect(onPreviaDasParedes.mock.calls.at(-1)?.[0]).toBeTruthy());
    expect(Math.max(...ultima().map(fora))).toBeGreaterThan(90);
    fireEvent.click(screen.getByRole('radio', { name: 'Esquadrejar' }));
    expect(Math.max(...ultima().map(fora))).toBeLessThanOrEqual(1);
    const previa = ultima();
    fireEvent.click(botaoImportar());
    expect(paredesDe(onImportar).map((c) => [c.a, c.b])).toEqual(previa.map((c) => [c.a, c.b]));
    // Importado, a prévia some.
    expect(onPreviaDasParedes.mock.calls.at(-1)![0]).toBeNull();
  });

  it('"Esquadrejar": as duas entram no esquadro e o resumo conta a corrigida', async () => {
    const { onImportar } = await abrir();
    fireEvent.click(screen.getByRole('radio', { name: 'Esquadrejar' }));
    expect(screen.getByTestId('resultado-do-esquadro').textContent).toMatch(/1 parede\(s\) postas no esquadro/);
    fireEvent.click(botaoImportar());
    const paredes = paredesDe(onImportar);
    expect(paredes).toHaveLength(2);
    for (const p of paredes) expect(fora(p)).toBeLessThanOrEqual(1);
  });
});
