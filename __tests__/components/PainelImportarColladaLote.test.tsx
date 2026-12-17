// @vitest-environment jsdom
/**
 * O LOTE PELO GRUPO DO SKETCHUP (09/12/2026). Pedido: "inserir > importar (… sketchup …)" cria o lote. No .dae não há
 * camada de linha, há GRUPO: o pareamento é pelo nome do grupo (como a camada no DXF), e o contorno sai da superfície
 * do grupo (as faces que olham para cima).
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PainelImportarCollada from '../../components/blueprint/PainelImportarCollada';
import { ConfirmProvider } from '../../components/ui/confirm';
import { applyBatch, applyCommand, emptyModel, point, type Command } from '../../utils/blueprintKernel';
import { gerarCollada } from '../../utils/blueprintCollada';

function casaComTerreno(nomeDoGrupo = 'Terreno'): { xml: string; model: ReturnType<typeof emptyModel>; levelId: string } {
  const nivel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const t = nivel.model.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  const m = applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
  const dae = gerarCollada(m, { titulo: 'Casa', revisao: 1, hash: 'h' });
  // Um chão de 20 × 30 m (em metro, a unidade do arquivo) em volta da casa: dois triângulos olhando para cima.
  const chao = `<geometry id="ter" name="${nomeDoGrupo}"><mesh><source id="ter-pos"><float_array id="ter-pos-a" count="12">-5 -5 0 15 -5 0 15 25 0 -5 25 0</float_array><technique_common><accessor source="#ter-pos-a" count="4" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source><vertices id="ter-vtx"><input semantic="POSITION" source="#ter-pos"/></vertices><triangles count="2"><input semantic="VERTEX" source="#ter-vtx" offset="0"/><p>0 1 2 0 2 3</p></triangles></mesh></geometry>`;
  const xml = dae.replace('</library_geometries>', chao + '</library_geometries>').replace('<node id="pav-', `<node id="no-ter" name="${nomeDoGrupo}"><instance_geometry url="#ter"/></node><node id="pav-`);
  return { xml, model: m, levelId: t };
}

async function abrir(xml: string, model: ReturnType<typeof emptyModel>, levelId: string) {
  const onImportar = vi.fn();
  const { container } = render(<PainelImportarCollada model={model} levelIdAtivo={levelId} onImportar={onImportar} />);
  const input = container.querySelector('#importar-collada-arquivo') as HTMLInputElement;
  const arquivo = new File([xml], 'casa.dae', { type: 'model/vnd.collada+xml' });
  Object.defineProperty(arquivo, 'text', { value: async () => xml });
  fireEvent.change(input, { target: { files: [arquivo] } });
  await waitFor(() => expect(screen.getByTestId('paredes-collada')).toBeTruthy());
  return { onImportar };
}

describe('importar SketchUp · lote/terreno pelo grupo (09/12/2026)', () => {
  it('o grupo "Terreno" chega como Lote/Terreno; o Importar leva as paredes E o terreno de 20 × 30 m', async () => {
    const { xml, model, levelId } = casaComTerreno();
    const { onImportar } = await abrir(xml, model, levelId);
    expect((screen.getByLabelText('Grupo Terreno') as HTMLSelectElement).value).toBe('TERRENO');
    // O contorno sai da Worker (F3, 17/12/2026): chega depois das paredes.
    expect(await screen.findByText(/600,00 m²/)).toBeTruthy();
    // ESQUADREJAR (09/12/2026): o Importar espera a escolha dos ângulos; aqui, como no arquivo.
    fireEvent.click(screen.getByRole('radio', { name: 'Manter como no arquivo' }));
    fireEvent.click(screen.getByTestId('importar-collada'));
    const lote = onImportar.mock.calls[0][0] as Array<{ type: string; kind?: string; a?: { x: number; y: number }; b?: { x: number; y: number } }>;
    const terreno = lote.filter((c) => c.type === 'AddBoundary' && c.kind === 'TERRENO');
    expect(terreno).toHaveLength(4);
    const xs = terreno.flatMap((c) => [c.a!.x, c.b!.x]);
    expect(Math.max(...xs) - Math.min(...xs)).toBe(20000);
    expect(lote.filter((c) => c.type === 'AddWall')).toHaveLength(4);
  });

  it('grupo de nome neutro: aparece com "—", e escolhê-lo como Lote/Terreno traz o contorno', async () => {
    const { xml, model, levelId } = casaComTerreno('Chao');
    await abrir(xml, model, levelId);
    const sel = screen.getByLabelText('Grupo Chao') as HTMLSelectElement;
    expect(sel.value).toBe('');
    expect(screen.queryByText(/600,00 m²/)).toBeNull();
    fireEvent.change(sel, { target: { value: 'TERRENO' } });
    expect(await screen.findByText(/600,00 m²/)).toBeTruthy();
  });
});

describe('um lote por estudo (L1, 14/12/2026)', () => {
  /** A casa de `casaComTerreno` com um lote de 10 × 10 m já desenhado num OUTRO pavimento. */
  function comLoteNoPav1() {
    const base = casaComTerreno();
    const comPav = applyCommand(base.model, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 3000, defaultHeightMm: 2800 }).model;
    const pav1 = comPav.levels[1].id;
    const anel = [point(0, 0), point(10000, 0), point(10000, 10000), point(0, 10000)];
    const model = applyBatch(comPav, anel.map((a, i): Command => ({ type: 'AddBoundary', levelId: pav1, a, b: anel[(i + 1) % 4], kind: 'TERRENO' }))).model;
    return { ...base, model };
  }
  type Cmd = { type: string; kind?: string };

  it('sem quem pergunte (painel sozinho): o lote atual fica e o do arquivo não entra — nunca substitui calado', async () => {
    const { xml, model, levelId } = comLoteNoPav1();
    const { onImportar } = await abrir(xml, model, levelId);
    // O contorno sai da Worker (F3, 17/12/2026): chega depois das paredes, e o Importar espera por ele.
    expect((await screen.findByTestId('contornos-lote-substitui')).textContent).toMatch(/pergunta se substitui/);
    fireEvent.click(screen.getByRole('radio', { name: 'Manter como no arquivo' }));
    fireEvent.click(screen.getByTestId('importar-collada'));
    await waitFor(() => expect(onImportar).toHaveBeenCalled());
    const cmds = onImportar.mock.calls[0][0] as Cmd[];
    expect(cmds.filter((c) => c.type === 'AddWall')).toHaveLength(4);
    expect(cmds.filter((c) => c.type === 'AddBoundary' || c.type === 'DeleteBoundary')).toHaveLength(0);
  });

  it('com a pergunta: "Substituir o lote" tira o lote do outro pavimento e põe o do arquivo', async () => {
    const { xml, model, levelId } = comLoteNoPav1();
    const onImportar = vi.fn();
    const { container } = render(
      <ConfirmProvider>
        <PainelImportarCollada model={model} levelIdAtivo={levelId} onImportar={onImportar} />
      </ConfirmProvider>,
    );
    const input = container.querySelector('#importar-collada-arquivo') as HTMLInputElement;
    const arquivo = new File([xml], 'casa.dae', { type: 'model/vnd.collada+xml' });
    Object.defineProperty(arquivo, 'text', { value: async () => xml });
    fireEvent.change(input, { target: { files: [arquivo] } });
    await waitFor(() => expect(screen.getByTestId('paredes-collada')).toBeTruthy());
    await screen.findByTestId('contornos-lote-substitui');
    fireEvent.click(screen.getByRole('radio', { name: 'Manter como no arquivo' }));
    fireEvent.click(screen.getByTestId('importar-collada'));
    expect(await screen.findByText('Substituir o lote atual?')).toBeTruthy();
    expect(screen.getByText(/em Pavimento 1 \(4 divisas\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Substituir o lote/ }));
    await waitFor(() => expect(onImportar).toHaveBeenCalled());
    const cmds = onImportar.mock.calls[0][0] as Cmd[];
    expect(cmds.filter((c) => c.type === 'DeleteBoundary')).toHaveLength(4);
    expect(cmds.filter((c) => c.type === 'AddBoundary' && c.kind === 'TERRENO')).toHaveLength(4);
  });
});
