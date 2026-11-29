// @vitest-environment jsdom
/**
 * Painel genérico de importação por planilha (28/11/2026, docs/planos/2026-11-28-planilha-unidades-e-areas-comuns.md):
 * arquivo → prévia → grava só as linhas com ação → resultado com as recusas por linha.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ImportarPlanilhaSheet from '../../components/empreendimento/ImportarPlanilhaSheet';
import type { LinhaPlanejada } from '../../utils/planilhaImportacao';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));

const PLANO: LinhaPlanejada<string>[] = [
  { numero: 2, identificacao: ['Torre A', '101'], acao: 'atualiza', detalhe: 'Área privativa 50 → 52', gravar: 'u101' },
  { numero: 3, identificacao: ['Torre A', '102'], acao: 'sem-mudanca', detalhe: 'Igual ao cadastro' },
  { numero: 4, identificacao: ['Torre Z', '1'], acao: 'erro', detalhe: 'Torre "Torre Z" não existe' },
  { numero: 5, identificacao: ['Torre A', '305'], acao: 'nova', detalhe: 'Unidade nova', gravar: 'novo305' },
];

function montar(gravar = vi.fn(async (g: string) => { if (g === 'novo305') throw new Error('recusada pelo banco'); }), planejar = vi.fn(async () => ({ plano: PLANO }))) {
  const onImportado = vi.fn();
  render(
    <ImportarPlanilhaSheet<string>
      open onClose={vi.fn()} titulo="Importar unidades" descricao="d" arquivoModelo="m.xlsx"
      gerarModelo={async () => new Blob(['x'])} planejar={planejar}
      identificacao={[{ rotulo: 'Torre', largura: 100 }, { rotulo: 'Unidade', largura: 80 }]}
      gravar={gravar} onImportado={onImportado} storageKey="teste:importacao"
    />,
  );
  return { gravar, planejar, onImportado };
}

const escolher = (nome = 'unidades.xlsx') => {
  const f = new File(['conteudo'], nome);
  if (!(f as { arrayBuffer?: unknown }).arrayBuffer) Object.defineProperty(f, 'arrayBuffer', { value: async () => new ArrayBuffer(8) });
  fireEvent.change(screen.getByLabelText('Planilha — Importar unidades'), { target: { files: [f] } });
};

describe('ImportarPlanilhaSheet', () => {
  it('sem arquivo, o Importar fica desligado com o motivo', () => {
    montar();
    const botao = screen.getByRole('button', { name: /Importar 0 linhas/ });
    expect(botao).toBeDisabled();
    expect(botao.parentElement).toHaveAttribute('title', 'Escolha a planilha primeiro.');
  });

  it('recusa arquivo que não é .xlsx sem ler', async () => {
    const { planejar } = montar();
    escolher('unidades.csv');
    expect(await screen.findByRole('alert')).toHaveTextContent('.xlsx');
    expect(planejar).not.toHaveBeenCalled();
  });

  it('prévia, grava só as linhas com ação e mostra a recusa da linha', async () => {
    const { gravar, onImportado } = montar();
    escolher();
    expect(await screen.findByTestId('resumo-da-previa')).toHaveTextContent('1 nova(s) · 1 atualização(ões) · 1 sem mudança · 1 com erro (não grava)');
    fireEvent.click(screen.getByRole('button', { name: /Importar 2 linhas/ }));
    expect(await screen.findByTestId('resultado-da-importacao')).toHaveTextContent('1 linha gravada');
    expect(gravar.mock.calls.map(c => c[0])).toEqual(['u101', 'novo305']);
    expect(screen.getByText('Linha 5: recusada pelo banco')).toBeInTheDocument();
    expect(onImportado).toHaveBeenCalledTimes(1);
  });

  it('erro de cabeçalho aparece e não há prévia', async () => {
    montar(undefined, vi.fn(async () => ({ plano: [], erro: 'A planilha não tem a coluna "Torre"' })));
    escolher();
    expect(await screen.findByRole('alert')).toHaveTextContent('coluna "Torre"');
    await waitFor(() => expect(screen.queryByTestId('resumo-da-previa')).not.toBeInTheDocument());
  });
});
