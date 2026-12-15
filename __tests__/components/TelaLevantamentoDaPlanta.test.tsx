// @vitest-environment jsdom
/**
 * F2 (14/12/2026) — a tela "Levantamento da Planta" no orçamento: lê o levantamento congelado na versão (por
 * `garantir`) e a prévia da MESMA versão, detalha por nível, mostra a situação de cada medida no orçamento aberto, as
 * pendências acima da tabela e a memória de cálculo. Dados sintéticos — o repositório é público.
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import type { BudgetEntry } from '../../types';
import type { Levantamento } from '../../utils/blueprintLevantamento';

const garantir = vi.fn();
vi.mock('../../services/blueprintSnapshotLevantamentoService', () => ({
  blueprintSnapshotLevantamentoService: { garantir: (...a: unknown[]) => garantir(...a) },
}));
const preverLancamentos = vi.fn();
const referenciaDoOrcamento = vi.fn();
vi.mock('../../services/blueprintBudgetService', () => ({
  preverLancamentos: (...a: unknown[]) => preverLancamentos(...a),
  referenciaDoOrcamento: (...a: unknown[]) => referenciaDoOrcamento(...a),
}));
const writeFile = vi.fn();
vi.mock('xlsx', () => ({
  utils: { book_new: () => ({ folhas: [] as unknown[] }), aoa_to_sheet: (aoa: unknown) => ({ aoa }), book_append_sheet: (l: { folhas: unknown[] }, f: unknown) => l.folhas.push(f) },
  writeFile: (...a: unknown[]) => writeFile(...a),
}));

import { TelaLevantamentoDaPlanta } from '../../components/TelaLevantamentoDaPlanta';

const LEV: Levantamento = {
  versao: 'levantamento-1',
  pavimentos: [{ uid: 'p0', nome: 'Térreo', elevacaoMm: 0, situacao: { tipo: 'SEM_TORRE' } }],
  torres: [
    { id: 'tA', nome: 'Torre A' },
    { id: 'tB', nome: 'Torre B' },
  ],
  unidades: [{ chave: 'u101', numero: '101', pavimento: 'p0' }],
  motivoSemTorre: null,
  medidas: [
    { medida: 'PISO', rotulo: 'Área de piso', dimensao: 'M2', total: 50, nivel: 'AMBIENTE', motivo: null },
    { medida: 'TERRA', rotulo: 'Escavação', dimensao: 'M3', total: 100, nivel: 'GLOBAL', motivo: 'É do terreno ou da obra inteira.' },
  ],
  linhas: [
    { medida: 'PISO', ref: 's1', rotulo: 'Sala 101', valor: 38, formula: 'área do contorno', variaveis: { area: 38 }, pavimento: 'p0', torres: [{ torreId: 'tA', fracao: 1 }], motivoDaTorre: 'UNIDADE', unidade: 'u101', ambiente: 's1' },
    { medida: 'PISO', ref: 's3', rotulo: 'Hall', valor: 12, formula: 'área do contorno', variaveis: {}, pavimento: 'p0', torres: [{ torreId: 'tA', fracao: 0.5 }, { torreId: 'tB', fracao: 0.5 }], motivoDaTorre: 'VIZINHAS', unidade: null, ambiente: 's3' },
    { medida: 'TERRA', ref: 'terreno', rotulo: 'Terraplenagem', valor: 100, formula: null, variaveis: {}, pavimento: null, torres: [], motivoDaTorre: 'SEM_TORRE', unidade: null, ambiente: null },
  ],
} as unknown as Levantamento;

const PREVIA = {
  entries: [{ id: 'bp:std-1:m1:total', quantity: 50, sinapiItem: { code: '87251', description: 'Piso cerâmico', unit: 'M2', price: 1 } }],
  divergencias: [],
  mapeamentos: [{ id: 'm1', medida: 'PISO', active: true, item_code: '87251' }],
  cobertura: {
    linhas: [
      { medidaId: 'PISO', rotulo: 'Área de piso', dimensao: 'M2', quantidade: 50, estado: 'COM_PRECO', itemCode: '87251', precoUnitario: 1, valor: 50 },
      { medidaId: 'TERRA', rotulo: 'Escavação', dimensao: 'M3', quantidade: 100, estado: 'SEM_MAPEAMENTO', itemCode: '', precoUnitario: null, valor: null },
    ],
  },
};

const PLANTA = {
  study: { id: 'std-1', name: 'Planta Teste', organization_id: 'org-1' },
  ultimoSnapshotId: 'snap-3',
  ultimaRevisao: 3,
  ultimaPublicacaoEm: '2026-12-14T15:25:00Z',
} as never;

const NO_ORCAMENTO = [{ id: 'bp:std-1:m1:total', quantity: 50 } as unknown as BudgetEntry];

function montar(props: Partial<React.ComponentProps<typeof TelaLevantamentoDaPlanta>> = {}) {
  const onVoltar = vi.fn();
  const onAbrirDePara = vi.fn();
  const r = render(<TelaLevantamentoDaPlanta planta={PLANTA} orcamentoId="orc-1" budget={NO_ORCAMENTO} onVoltar={onVoltar} onAbrirDePara={onAbrirDePara} recarga={0} {...props} />);
  return { ...r, onVoltar, onAbrirDePara };
}

/** As linhas de DADO da tabela (sem cabeçalho, grupo e totais): o texto de cada célula. */
const linhasDeDado = () =>
  screen
    .getAllByRole('row')
    .filter((tr) => tr.querySelector('button[aria-label^="Detalhes de"]'))
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim()).filter(Boolean));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  garantir.mockResolvedValue(LEV);
  referenciaDoOrcamento.mockResolvedValue({ uf: 'SP' });
  preverLancamentos.mockResolvedValue(PREVIA);
});

describe('TelaLevantamentoDaPlanta', () => {
  it('abre na versão publicada: lê por garantir e a prévia da MESMA versão, com a referência do orçamento', async () => {
    montar();
    expect(screen.getByRole('heading', { name: 'Levantamento da Planta' })).toHaveFocus();
    expect(screen.getByText(/Planta "Planta Teste" · versão 3, publicada em 14\/12\/2026/)).toBeInTheDocument();
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    expect(garantir).toHaveBeenCalledWith('snap-3');
    expect(referenciaDoOrcamento).toHaveBeenCalledWith('orc-1');
    expect(preverLancamentos).toHaveBeenCalledWith('snap-3', undefined, { uf: 'SP' });
    expect(linhasDeDado()).toEqual([
      ['Área de piso', 'Toda a obra', '50,00 m²', '2', 'No orçamento', '87251'],
      ['Escavação', 'Toda a obra', '100,00 m³', '1', 'Sem item', '—'],
    ]);
    expect(screen.getByTestId('resumo-do-levantamento')).toHaveTextContent('1 sem item+1 no orçamento=2 medidas');
  });

  it('Detalhar por Torre: a peça dividida entra pela fração; a medida do terreno diz que o nível não existe para ela', async () => {
    montar();
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    await userEvent.click(within(screen.getByTestId('detalhar-por')).getByRole('button', { name: 'Torre' }));
    expect(within(screen.getByTestId('detalhar-por')).getByRole('button', { name: 'Torre' })).toHaveAttribute('aria-pressed', 'true');
    expect(linhasDeDado()).toEqual([
      ['Área de piso', 'Torre A', '44,00 m²', '2', 'No orçamento', '87251'],
      ['Área de piso', 'Torre B', '6,00 m²', '1', 'No orçamento', '87251'],
      ['Escavação', 'Toda a obra', '100,00 m³', '1', 'Nível indisponível', '—'],
    ]);
    expect(screen.getByText('Nível indisponível')).toHaveAttribute('title', expect.stringMatching(/^Chega até global\. É do terreno/));
    // A escolha fica para a próxima abertura.
    expect(localStorage.getItem('orcamento:levantamento:nivel')).toContain('TORRE');
  });

  it('a situação acompanha o orçamento aberto, sem ir ao banco de novo', async () => {
    const { rerender, onVoltar, onAbrirDePara } = montar();
    await waitFor(() => expect(linhasDeDado()[0]).toContain('No orçamento'));
    rerender(<TelaLevantamentoDaPlanta planta={PLANTA} orcamentoId="orc-1" budget={[]} onVoltar={onVoltar} onAbrirDePara={onAbrirDePara} recarga={0} />);
    expect(linhasDeDado()[0]).toContain('Fora');
    expect(preverLancamentos).toHaveBeenCalledTimes(1);
  });

  it('memória de cálculo: os elementos da linha e a parte de cada um', async () => {
    montar();
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    await userEvent.click(within(screen.getByTestId('detalhar-por')).getByRole('button', { name: 'Torre' }));
    const abrir = screen.getByRole('button', { name: 'Detalhes de Área de piso · Torre A' });
    expect(abrir).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(abrir);
    expect(abrir).toHaveAttribute('aria-expanded', 'true');
    const memoria = screen.getByRole('region', { name: 'Memória de cálculo de Área de piso · Torre A' });
    const celulas = within(memoria)
      .getAllByRole('row')
      .slice(1)
      .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(celulas).toEqual([
      ['Sala 101', 'área do contorno', '100%', '38,00 m²'],
      ['Hall', 'área do contorno', '50%', '6,00 m²'],
    ]);
    // A fórmula longa é cortada na célula: o título traz o texto inteiro e as variáveis.
    expect(within(memoria).getAllByText('área do contorno')[0].getAttribute('title')).toBe('área do contorno\narea = 38');
  });

  it('pendências acima da tabela, recolhidas; o que é do de-para abre o drawer', async () => {
    const { onAbrirDePara } = montar();
    const titulo = await screen.findByRole('button', { name: /Pendências do levantamento/ });
    expect(titulo).toHaveAttribute('aria-expanded', 'false');
    expect(titulo).toHaveTextContent('3 pendências');
    await userEvent.click(titulo);
    expect(screen.getByText(/1 pavimento\(s\) sem ligação com os andares do Empreendimento: Térreo/)).toBeInTheDocument();
    expect(screen.getByText(/1 medida\(s\) sem item no de-para: Escavação/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Abrir o de-para' }));
    expect(onAbrirDePara).toHaveBeenCalledTimes(1);
  });

  it('filtro de situação e Exportar Excel com as linhas do nível e do filtro', async () => {
    montar();
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    await userEvent.click(screen.getByRole('button', { name: /^Situação/ }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Sem item' }));
    expect(linhasDeDado()).toEqual([['Escavação', 'Toda a obra', '100,00 m³', '1', 'Sem item', '—']]);

    await userEvent.click(screen.getByRole('button', { name: 'Exportar Excel' }));
    await waitFor(() => expect(writeFile).toHaveBeenCalledTimes(1));
    const [livro, nome] = writeFile.mock.calls[0] as [{ folhas: { aoa: unknown[][] }[] }, string];
    expect(nome).toBe('levantamento-planta-v3-global.xlsx');
    expect(livro.folhas[0].aoa).toHaveLength(2);
    expect(livro.folhas[0].aoa[1]).toEqual(expect.arrayContaining(['Escavação', 'Global', 100, 'm³', 'Sem item']));
  });

  it('falha ao carregar: diz o motivo e tenta de novo', async () => {
    garantir.mockRejectedValueOnce(new Error('sem rede'));
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Não deu para carregar o levantamento.*sem rede/);
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(linhasDeDado()).toHaveLength(2));
    expect(garantir).toHaveBeenCalledTimes(2);
  });

  it('planta sem versão publicada: diz como resolver, sem ler nada; Exportar desligado com o motivo', async () => {
    montar({ planta: { ...(PLANTA as object), ultimoSnapshotId: null, ultimaRevisao: 0, ultimaPublicacaoEm: null } as never });
    expect(screen.getByText('A planta ainda não publicou uma versão')).toBeInTheDocument();
    expect(screen.getByText(/Arquivo › Publicar versão/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar Excel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Exportar Excel' }).parentElement).toHaveAttribute('title', 'A planta ainda não publicou uma versão');
    expect(garantir).not.toHaveBeenCalled();
    expect(preverLancamentos).not.toHaveBeenCalled();
  });

  it('voltar e De-para e envio chamam quem abriu a tela', async () => {
    const { onVoltar, onAbrirDePara } = montar();
    await userEvent.click(screen.getByRole('button', { name: 'De-para e envio' }));
    expect(onAbrirDePara).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Voltar ao orçamento' }));
    expect(onVoltar).toHaveBeenCalledTimes(1);
  });
});
