// @vitest-environment jsdom
/**
 * O PAINEL ENQUANTO A WORKER CALCULA (F3, 17/12/2026). Pedido: "iniciar f3" — reconhecer as paredes do SketchUp sem
 * travar a tela. A Worker de mentira segura cada resposta até o teste liberar: é como se vê o painel no meio do cálculo.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PainelImportarCollada from '../../components/blueprint/PainelImportarCollada';
import { applyBatch, applyCommand, emptyModel, point, type Command } from '../../utils/blueprintKernel';
import { gerarCollada } from '../../utils/blueprintCollada';
import { WorkerDeMentira } from '../apoio/workerDeMentira';

function casa() {
  const nivel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const t = nivel.model.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  const m = applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
  return { xml: gerarCollada(m, { titulo: 'Casa', revisao: 1, hash: 'h' }), model: m, levelId: t };
}

/** Espera a Worker ter a resposta pronta e a entrega. */
async function liberar(w: WorkerDeMentira) {
  await waitFor(() => expect(w.prontas.length).toBeGreaterThan(0));
  act(() => w.liberar());
}

afterEach(() => {
  vi.unstubAllGlobals();
  WorkerDeMentira.criadas = [];
  WorkerDeMentira.nascerSegurando = false;
});

describe('importar SketchUp · reconhecimento em segundo plano', () => {
  it('a tela diz que está reconhecendo; ao mudar uma hipótese mantém o resultado anterior e o Importar espera dizendo o motivo', async () => {
    vi.stubGlobal('Worker', WorkerDeMentira);
    WorkerDeMentira.nascerSegurando = true;
    const { xml, model, levelId } = casa();
    const { container, unmount } = render(<PainelImportarCollada model={model} levelIdAtivo={levelId} onImportar={vi.fn()} />);
    const input = container.querySelector('#importar-collada-arquivo') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([xml], 'casa.dae', { type: 'model/vnd.collada+xml' })] } });
    const w = await waitFor(() => WorkerDeMentira.ultima());
    await liberar(w); // abrir

    // Primeiro reconhecimento: o nome do arquivo, o aviso e o Cancelar; nada de paredes ainda.
    expect(await screen.findByTestId('reconhecendo-collada')).toHaveTextContent(/Reconhecendo as paredes/);
    expect(screen.getByText('casa.dae')).toBeTruthy();
    expect(screen.queryByTestId('paredes-collada')).toBeNull();
    await liberar(w);
    await waitFor(() => expect(screen.getByTestId('paredes-collada')).toHaveTextContent(/^4 parede\(s\)/));
    expect(screen.queryByTestId('reconhecendo-collada')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Manter como no arquivo' }));
    expect((screen.getByTestId('importar-collada') as HTMLButtonElement).disabled).toBe(false);

    // Hipótese mudada: o resultado anterior continua na tela, e o Importar espera o novo.
    fireEvent.change(screen.getByLabelText('Comprimento mínimo de parede (mm)'), { target: { value: '99999' } });
    expect(await screen.findByTestId('reconhecendo-collada')).toHaveTextContent(/Reconhecendo de novo/);
    expect(screen.getByTestId('paredes-collada')).toHaveTextContent(/^4 parede\(s\)/);
    const botao = screen.getByTestId('importar-collada') as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    expect(botao.title).toBe('Aguarde: o reconhecimento das paredes ainda está rodando');
    await liberar(w);
    await waitFor(() => expect(screen.getByTestId('paredes-collada')).toHaveTextContent('Nenhuma parede reconhecida.'));
    expect(screen.queryByTestId('reconhecendo-collada')).toBeNull();
    expect(w.recebidos).toEqual(['abrir', 'reconhecer', 'reconhecer']);

    // Cancelar libera a Worker (e a memória do arquivo).
    fireEvent.click(screen.getByRole('button', { name: /^cancelar$/i }));
    expect(w.encerrada).toBe(true);
    expect(screen.getByTestId('arquivo-collada')).toBeTruthy();
    unmount();
  });

  it('a Worker caiu no meio do reconhecimento: volta à escolha do arquivo com a mensagem de exportar o .dae', async () => {
    vi.stubGlobal('Worker', WorkerDeMentira);
    WorkerDeMentira.nascerSegurando = true;
    const { xml, model, levelId } = casa();
    const { container } = render(<PainelImportarCollada model={model} levelIdAtivo={levelId} onImportar={vi.fn()} />);
    const input = container.querySelector('#importar-collada-arquivo') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([xml], 'casa.dae', { type: 'model/vnd.collada+xml' })] } });
    const w = await waitFor(() => WorkerDeMentira.ultima());
    await liberar(w);
    await screen.findByTestId('reconhecendo-collada');
    act(() => w.cair('Out of memory'));
    expect(await screen.findByTestId('erro-collada')).toHaveTextContent(/COLLADA \(\.dae\)/);
    expect(screen.getByTestId('arquivo-collada')).toBeTruthy();
  });

  it('fechar o painel no meio do cálculo termina a Worker', async () => {
    vi.stubGlobal('Worker', WorkerDeMentira);
    WorkerDeMentira.nascerSegurando = true;
    const { xml, model, levelId } = casa();
    const { container, unmount } = render(<PainelImportarCollada model={model} levelIdAtivo={levelId} onImportar={vi.fn()} />);
    const input = container.querySelector('#importar-collada-arquivo') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([xml], 'casa.dae', { type: 'model/vnd.collada+xml' })] } });
    const w = await waitFor(() => WorkerDeMentira.ultima());
    unmount();
    expect(w.encerrada).toBe(true);
  });

  it('.skp a partir de 300 MB: avisa ANTES de ler que demora (e o risco de faltar memória); lê só com "Ler mesmo assim"', async () => {
    // Medido 17/12/2026 no Chrome com a leitura pela cena instanciada: .skp reais de 187 a 480 MB abriram (o de 480 MB
    // em ~4 min). Na leitura antiga (COLLADA) os de 183 MB já esgotavam a memória. "Tentar sempre": avisa, nunca proíbe.
    vi.stubGlobal('Worker', WorkerDeMentira);
    const { model, levelId } = casa();
    const { container } = render(<PainelImportarCollada model={model} levelIdAtivo={levelId} onImportar={vi.fn()} />);
    const skp = (nome: string, mb: number) => {
      const f = new File([new Uint8Array(16)], nome);
      Object.defineProperty(f, 'size', { value: mb * 1024 * 1024 });
      return f;
    };
    const escolherArquivo = (f: File) => fireEvent.change(container.querySelector('#importar-collada-arquivo') as HTMLInputElement, { target: { files: [f] } });

    escolherArquivo(skp('FACHADA.skp', 320));
    const aviso = await screen.findByTestId('aviso-arquivo-grande');
    expect(aviso).toHaveTextContent('FACHADA.skp');
    expect(aviso).toHaveTextContent('320 MB');
    expect(aviso).toHaveTextContent(/alguns minutos/);
    expect(aviso).toHaveTextContent(/o Chrome fecha a aba/);
    expect(WorkerDeMentira.criadas).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Escolher outro' }));
    expect(screen.queryByTestId('aviso-arquivo-grande')).toBeNull();
    expect(screen.getByText('Escolher arquivo (.skp ou .dae)')).toBeTruthy();
    expect(WorkerDeMentira.criadas).toHaveLength(0);

    escolherArquivo(skp('FACHADA.skp', 320));
    fireEvent.click(await screen.findByRole('button', { name: 'Ler mesmo assim' }));
    expect(screen.queryByTestId('aviso-arquivo-grande')).toBeNull();
    await waitFor(() => expect(WorkerDeMentira.ultima().recebidos).toEqual(['abrir']));

    // Abaixo de 300 MB lê direto — inclusive os 183 MB que antes derrubavam a aba.
    WorkerDeMentira.criadas = [];
    await screen.findByTestId('erro-collada'); // os 16 bytes não são .skp: volta à escolha do arquivo
    escolherArquivo(skp('FACHADA.skp', 183));
    await waitFor(() => expect(WorkerDeMentira.ultima().recebidos).toEqual(['abrir']));
    expect(screen.queryByTestId('aviso-arquivo-grande')).toBeNull();
  });
});
