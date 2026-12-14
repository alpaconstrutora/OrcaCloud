// @vitest-environment jsdom
/**
 * O PONTO DE ORIGEM NAS IMPORTAÇÕES (L3, 14/12/2026) — pelo painel de DXF, o mesmo componente do IFC e do Collada.
 *
 * Pedido do usuário: *"implementar uma forma de inserir um ponto de origem ou um ponto que o usuário escolher para que
 * uma importação caia na mesma coordenada que a outra"*.
 *
 * - sem origem, a primeira importação a define: o ponto do arquivo que foi para (0, 0);
 * - com origem, a Posição nasce "Ponto de origem do projeto" e o mesmo ponto do arquivo cai no zero;
 * - desmarcar a caixinha não grava nada.
 *
 * DXF sintético: uma parede de 150 mm, em mm, longe da origem do arquivo (como o CAD real, a km do zero).
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PainelImportarDxf from '../../components/blueprint/PainelImportarDxf';
import { applyCommand, emptyModel, type BlueprintModel } from '../../utils/blueprintKernel';

vi.mock('../../services/blueprintDwgService', () => ({ converterDwgParaDxf: vi.fn() }));

/** As duas faces de uma parede de 4 m, a partir de (500.000; 300.000) mm do arquivo. */
function dxfLonge(): string {
  const X = 500_000;
  const Y = 300_000;
  const pares: [string, string | number][] = [
    ['0', 'SECTION'], ['2', 'HEADER'], ['9', '$INSUNITS'], ['70', 4], ['0', 'ENDSEC'],
    ['0', 'SECTION'], ['2', 'ENTITIES'],
    ['0', 'LINE'], ['8', 'PAREDE'], ['10', X], ['20', Y], ['11', X + 4000], ['21', Y],
    ['0', 'LINE'], ['8', 'PAREDE'], ['10', X], ['20', Y + 150], ['11', X + 4000], ['21', Y + 150],
    ['0', 'ENDSEC'], ['0', 'EOF'],
  ];
  return pares.flatMap(([c, v]) => [c, String(v)]).join('\n');
}

function estudo(origem?: { xM: number; yM: number }): { model: BlueprintModel; levelId: string } {
  let model = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  if (origem) model = applyCommand(model, { type: 'SetOrigemDoProjeto', origem: { noArquivo: { ...origem, sistema: 'LOCAL' } } }).model;
  return { model, levelId: model.levels[0].id };
}

async function abrir(model: BlueprintModel, levelId: string) {
  const onImportar = vi.fn();
  const { container } = render(<PainelImportarDxf model={model} levelIdAtivo={levelId} onImportar={onImportar} />);
  const input = container.querySelector('#importar-dxf-arquivo') as HTMLInputElement;
  const texto = dxfLonge();
  const arquivo = new File([texto], 'arquitetura.dxf', { type: 'application/dxf' });
  Object.defineProperty(arquivo, 'text', { value: async () => texto });
  fireEvent.change(input, { target: { files: [arquivo] } });
  await waitFor(() => expect(screen.getByText('arquitetura.dxf')).toBeTruthy());
  return { onImportar };
}

function importar() {
  const manter = screen.queryByRole('radio', { name: 'Manter como no arquivo' });
  if (manter && manter.getAttribute('aria-checked') !== 'true') fireEvent.click(manter);
  fireEvent.click(screen.getByRole('button', { name: /Importar/ }));
}

type Cmd = { type: string; a?: { x: number; y: number }; origem?: { noArquivo?: { xM: number; yM: number; sistema: string }; definidaPor?: string } };

describe('ponto de origem do projeto na importação (L3)', () => {
  it('sem origem: a primeira importação a define — o ponto do arquivo que foi para o zero', async () => {
    const { model, levelId } = estudo();
    const { onImportar } = await abrir(model, levelId);
    expect((screen.getByLabelText('Onde ancorar o desenho importado') as HTMLSelectElement).value).toBe('ORIGEM');
    expect(screen.getByRole('option', { name: /Ponto de origem do projeto \(ainda não definido\)/ })).toBeDisabled();
    expect(screen.getByTestId('definir-origem-do-projeto').querySelector('input')).toBeChecked();
    importar();
    const cmds = onImportar.mock.calls[0][0] as Cmd[];
    const parede = cmds.find((c) => c.type === 'AddWall')!;
    const origem = cmds.find((c) => c.type === 'SetOrigemDoProjeto')!.origem!;
    // "Encostar na origem": o canto da pegada no zero — e esse canto, no arquivo, é a origem gravada.
    // O eixo da parede (meio das faces) começa em (500.000; 300.075) mm do arquivo e foi para (0; 0).
    expect(parede.a).toEqual({ x: 0, y: 0 });
    expect(origem.noArquivo).toEqual({ xM: 500, yM: 300.075, sistema: 'LOCAL' });
    expect(origem.definidaPor).toBe('Importação DXF — arquitetura.dxf');
  });

  it('com origem: a posição nasce nela e o mesmo ponto do arquivo cai no zero — sem gravar de novo', async () => {
    const { model, levelId } = estudo({ xM: 500, yM: 300 });
    const { onImportar } = await abrir(model, levelId);
    expect((screen.getByLabelText('Onde ancorar o desenho importado') as HTMLSelectElement).value).toBe('PONTO_DE_ORIGEM');
    expect(screen.getByTestId('origem-do-projeto-na-importacao').textContent).toMatch(/\(500; 300\) m do arquivo vai para o zero/);
    expect(screen.queryByTestId('definir-origem-do-projeto')).toBeNull();
    importar();
    const cmds = onImportar.mock.calls[0][0] as Cmd[];
    expect(cmds.some((c) => c.type === 'SetOrigemDoProjeto')).toBe(false);
    // O eixo da parede (meio das faces, 75 mm) a 0 do zero em X: o ponto (500; 300) m do arquivo é o (0; 0).
    expect(cmds.find((c) => c.type === 'AddWall')!.a).toEqual({ x: 0, y: 75 });
  });

  it('desmarcar a caixinha: a importação entra e a origem continua sem definir', async () => {
    const { model, levelId } = estudo();
    const { onImportar } = await abrir(model, levelId);
    fireEvent.click(screen.getByTestId('definir-origem-do-projeto').querySelector('input')!);
    importar();
    expect((onImportar.mock.calls[0][0] as Cmd[]).some((c) => c.type === 'SetOrigemDoProjeto')).toBe(false);
  });
});

describe('"Por um ponto" (L3b): um canto do arquivo sobre um canto do desenho', () => {
  const posicao = () => screen.getByLabelText('Onde ancorar o desenho importado') as HTMLSelectElement;
  const botaoImportar = () => screen.getByRole('button', { name: /^Importar/ }) as HTMLButtonElement;
  const digitar = (rotulo: string, valor: string) => {
    const campo = screen.getByLabelText(rotulo);
    fireEvent.change(campo, { target: { value: valor } });
    fireEvent.blur(campo);
  };

  it('digitados: o ponto do arquivo cai no ponto do desenho; sem os dois, o Importar diz o que falta', async () => {
    const { model, levelId } = estudo();
    const { onImportar } = await abrir(model, levelId);
    fireEvent.change(posicao(), { target: { value: 'POR_UM_PONTO' } });
    expect(botaoImportar()).toBeDisabled();
    expect(botaoImportar().title).toBe('Por um ponto: falta apontar o ponto do arquivo e o do desenho');
    // Só o X: meio ponto não grava, e o X digitado não some do campo.
    digitar('Ponto do arquivo: X (m)', '500');
    expect((screen.getByLabelText('Ponto do arquivo: X (m)') as HTMLInputElement).value).toBe('500');
    expect(botaoImportar().title).toBe('Por um ponto: falta apontar o ponto do arquivo e o do desenho');
    digitar('Ponto do arquivo: Y (m)', '300');
    expect(botaoImportar().title).toBe('Por um ponto: falta o ponto no desenho');
    digitar('Ponto no desenho: X (m)', '10');
    digitar('Ponto no desenho: Y (m)', '20');
    expect(screen.getByTestId('resumo-por-um-ponto').textContent).toMatch(/\(500; 300\) m do arquivo cai em \(10; 20\) m do desenho/);
    importar();
    const cmds = onImportar.mock.calls[0][0] as Cmd[];
    // A face de baixo da parede começa em (500; 300) m do arquivo → (10; 20) m; o eixo fica 75 mm acima.
    expect(cmds.find((c) => c.type === 'AddWall')!.a).toEqual({ x: 10_000, y: 20_075 });
    // Sem origem no projeto, esta importação a define: o ponto do arquivo que foi para o zero.
    expect(cmds.find((c) => c.type === 'SetOrigemDoProjeto')!.origem!.noArquivo).toEqual({ xM: 490, yM: 280, sistema: 'LOCAL' });
  });

  it('apontados: o clique na prévia encaixa no canto do arquivo; o do desenho vem do editor', async () => {
    const { model, levelId } = estudo();
    const onImportar = vi.fn();
    const onArmarPonto = vi.fn();
    const props = { model, levelIdAtivo: levelId, onImportar, onArmarPonto };
    const { container, rerender } = render(<PainelImportarDxf {...props} />);
    const texto = dxfLonge();
    const arquivo = new File([texto], 'arquitetura.dxf', { type: 'application/dxf' });
    Object.defineProperty(arquivo, 'text', { value: async () => texto });
    fireEvent.change(container.querySelector('#importar-dxf-arquivo') as HTMLInputElement, { target: { files: [arquivo] } });
    await waitFor(() => expect(screen.getByText('arquitetura.dxf')).toBeTruthy());
    fireEvent.change(posicao(), { target: { value: 'POR_UM_PONTO' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apontar na prévia' }));
    expect(onArmarPonto).toHaveBeenCalledWith('ARQUIVO');
    // Enquanto falta um ponto, a prévia fica encostada na origem: o canto (500.000; 300.000) do arquivo aparece em
    // (0; −75). O clique solto, a 3 cm dele, encaixa no canto.
    rerender(<PainelImportarDxf {...props} pontoDoAlinhamento={{ seq: 1, qual: 'ARQUIVO', p: { x: 30, y: -60 } }} />);
    await waitFor(() => expect((screen.getByLabelText('Ponto do arquivo: X (m)') as HTMLInputElement).value).toBe('500'));
    expect((screen.getByLabelText('Ponto do arquivo: Y (m)') as HTMLInputElement).value).toBe('300');
    expect(screen.queryByTestId('aviso-por-um-ponto')).toBeNull();
    rerender(<PainelImportarDxf {...props} pontoDoAlinhamento={{ seq: 2, qual: 'DESENHO', p: { x: 10_000, y: 20_000 } }} />);
    await waitFor(() => expect(screen.getByTestId('resumo-por-um-ponto').textContent).toMatch(/\(500; 300\) m do arquivo cai em \(10; 20\) m/));
    importar();
    expect((onImportar.mock.calls[0][0] as Cmd[]).find((c) => c.type === 'AddWall')!.a).toEqual({ x: 10_000, y: 20_075 });
  });

  it('um ponto que joga o desenho a mais de 900 m do zero é recusado na tela, e não pelo kernel', async () => {
    const { model, levelId } = estudo();
    await abrir(model, levelId);
    fireEvent.change(posicao(), { target: { value: 'POR_UM_PONTO' } });
    digitar('Ponto do arquivo: X (m)', '500');
    digitar('Ponto do arquivo: Y (m)', '300');
    digitar('Ponto no desenho: X (m)', '2000');
    digitar('Ponto no desenho: Y (m)', '0');
    expect(screen.getByTestId('aviso-longe-posicao').textContent).toMatch(/confira os dois pontos/);
    expect(botaoImportar()).toBeDisabled();
  });
});
