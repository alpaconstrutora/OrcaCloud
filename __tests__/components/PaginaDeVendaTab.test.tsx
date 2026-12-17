// @vitest-environment jsdom
/**
 * Empreendimento › Página de venda (docs/planos/2026-12-15-pagina-de-venda.md, F1): escolher o formato, as imagens do
 * mesmo tamanho, a grade pré-marcando as paradas disponíveis, o Publicar que diz o motivo e o Salvar que grava.
 * Os serviços, o editor dos cantos (MarcarFachada) e o campo de imagem são simulados — a geometria tem testes próprios.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { FachadaDaVista } from '../../utils/landingFachada';

const svc = vi.hoisted(() => ({
  ler: vi.fn(),
  gravar: vi.fn(),
  enviarImagem: vi.fn(),
  apagarArquivos: vi.fn(async () => undefined),
}));

vi.mock('../../services/paginaDeVendaService', async (orig) => ({
  ...(await orig<typeof import('../../services/paginaDeVendaService')>()),
  paginaDeVendaService: svc,
}));
vi.mock('../../services/empreendimentoService', () => ({
  empreendimentoService: {
    listTowers: vi.fn(async () => [{ id: 't1', name: 'Torre A' }]),
    listAllUnitsForEmpreendimento: vi.fn(async () => [
      { id: 'u101', name: '101', tower_id: 't1', floor: 1, status: 'DISPONIVEL', typology: 'Tipo 3' },
      { id: 'u102', name: '102', tower_id: 't1', floor: 1, status: 'VENDIDO', typology: 'Tipo 4' },
      { id: 'u201', name: '201', tower_id: 't1', floor: 2, status: 'DISPONIVEL', typology: 'Tipo 3' },
      { id: 'u202', name: '202', tower_id: 't1', floor: 2, status: 'RESERVADO', typology: 'Tipo 4' },
    ]),
  },
}));
vi.mock('../../services/empreendimentoTipologiaPlantasService', () => ({
  empreendimentoTipologiaPlantasService: { listar: vi.fn(async () => []) },
}));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));
vi.mock('../../components/paginaDeVenda/FachadaQueAcende', () => ({ default: () => <div data-testid="cena" /> }));
vi.mock('../../components/paginaDeVenda/CenaDaPaginaDeVenda', () => ({ default: () => <div data-testid="cena" /> }));

const FACHADA: FachadaDaVista = {
  id: 'f1', tower_id: 't1',
  cantos: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }, { x: 0.8, y: 0.8 }, { x: 0.2, y: 0.8 }],
  andar_de: 1, andar_ate: 2, colunas: 2,
  celulas: [['u201', 'u202'], ['u101', 'u102']],
};
vi.mock('../../components/investor/MarcarFachada', () => ({
  default: ({ onFachadas }: { onFachadas: (f: FachadaDaVista[]) => void }) => (
    <button type="button" onClick={() => onFachadas([FACHADA])}>marcar fachada</button>
  ),
}));
vi.mock('../../components/ui/ImageDropzone', () => ({
  default: ({ onSelect, value }: { onSelect: (f: File) => void; value: string | null }) => (
    <button type="button" data-tem={value ? 'sim' : 'nao'} onClick={() => onSelect(new File(['x'], 'a.png', { type: 'image/png' }))}>enviar imagem</button>
  ),
}));

import { PaginaDeVendaTab } from '../../components/empreendimento/PaginaDeVendaTab';

const EMP = { id: 'e1', organization_id: 'org1', name: 'Residencial Teste' } as never;
const imagem = (n: number, largura = 3840, altura = 2160) => ({
  imagem: { url: `https://x/${n}.webp`, path: `org1/e1/pagina-de-venda/${n}.webp`, url_celular: `https://x/${n}-m.webp`, path_celular: `org1/e1/pagina-de-venda/${n}-m.webp` },
  largura, altura,
});

async function abrirComFormato(nome = 'Fachada que acende') {
  render(<PaginaDeVendaTab empreendimento={EMP} />);
  fireEvent.click(await screen.findByRole('button', { name: `Usar este formato: ${nome}` }));
}

beforeEach(() => {
  vi.clearAllMocks();
  svc.ler.mockResolvedValue(null);
  svc.gravar.mockImplementation(async (_id: string, p: unknown) => p);
});

describe('PaginaDeVendaTab', () => {
  it('sem página, mostra a lista de formatos; escolher abre o editor com Publicar desligado e o motivo', async () => {
    await abrirComFormato();
    expect(screen.getByRole('region', { name: 'Fachada que acende' })).toBeInTheDocument();
    const publicar = screen.getByRole('checkbox', { name: /Publicar no link do comprador/ });
    expect(publicar).toBeDisabled();
    expect(screen.getByText('Envie a imagem da noite com os apartamentos apagados.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ver prévia/ })).toHaveAttribute('title', 'Envie as duas imagens da noite para ver a prévia.');
  });

  it('recusa imagem de tamanho diferente das outras e apaga o arquivo recusado', async () => {
    await abrirComFormato();
    const [noite, acesa] = screen.getAllByRole('button', { name: 'enviar imagem' });
    svc.enviarImagem.mockResolvedValueOnce(imagem(1));
    fireEvent.click(noite);
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'enviar imagem' })[0]).toHaveAttribute('data-tem', 'sim'));
    svc.enviarImagem.mockResolvedValueOnce(imagem(2, 1920, 1080));
    fireEvent.click(acesa);
    expect(await screen.findByRole('status')).toHaveTextContent(/1920 × 1080 px e as outras têm 3840 × 2160 px/);
    expect(svc.apagarArquivos).toHaveBeenCalledWith(['org1/e1/pagina-de-venda/2.webp', 'org1/e1/pagina-de-venda/2-m.webp']);
    expect(screen.getAllByRole('button', { name: 'enviar imagem' })[1]).toHaveAttribute('data-tem', 'nao');
  });

  it('marcar a fachada pré-marca as disponíveis de baixo para cima; com tudo pronto, publica e grava', async () => {
    await abrirComFormato();
    const [noite, acesa] = screen.getAllByRole('button', { name: 'enviar imagem' });
    svc.enviarImagem.mockResolvedValueOnce(imagem(1));
    fireEvent.click(noite);
    await waitFor(() => expect(svc.enviarImagem).toHaveBeenCalledTimes(1));
    svc.enviarImagem.mockResolvedValueOnce(imagem(2));
    fireEvent.click(acesa);
    fireEvent.click(await screen.findByRole('button', { name: 'marcar fachada' }));

    const lista = screen.getByRole('list', { name: 'Unidades da fachada' });
    const marcadas = within(lista).getAllByRole('checkbox').filter(c => (c as HTMLInputElement).checked);
    expect(marcadas.map(c => c.closest('label')?.textContent)).toEqual([expect.stringContaining('101'), expect.stringContaining('201')]);
    expect(screen.getByText('2 de 4 param a rolagem')).toBeInTheDocument();

    const publicar = screen.getByRole('checkbox', { name: /Publicar no link do comprador/ });
    expect(publicar).toBeEnabled();
    fireEvent.click(publicar);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(svc.gravar).toHaveBeenCalledTimes(1));
    const gravada = svc.gravar.mock.calls[0][1];
    expect(gravada).toMatchObject({ formato: 'FACHADA_QUE_ACENDE', publicada: true, largura: 3840, altura: 2160, paradas: ['u101', 'u201'] });
    expect(await screen.findByRole('status')).toHaveTextContent('Página salva e publicada.');
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });

  it('desmarcar todas volta a desligar o Publicar, com o motivo', async () => {
    svc.ler.mockResolvedValue({
      formato: 'FACHADA_QUE_ACENDE', versao: 1, publicada: true, titulo: null,
      imagens: { noite: imagem(1).imagem, acesa: imagem(2).imagem, dia: null }, largura: 3840, altura: 2160,
      fachadas: [FACHADA], paradas: ['u101'],
    });
    render(<PaginaDeVendaTab empreendimento={EMP} />);
    expect(await screen.findByText('Publicada nos links')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Desmarcar todas' }));
    expect(screen.getByRole('checkbox', { name: /Publicar no link do comprador/ })).toBeDisabled();
    expect(screen.getByText('Marque ao menos um apartamento para parar a rolagem.')).toBeInTheDocument();
  });

  it('Prédio que gira — vistas: cada vista com a sua fachada, na ordem escolhida; tirar a vista não salva apaga a imagem', async () => {
    await abrirComFormato('Prédio que gira — vistas');
    expect(screen.getByRole('region', { name: 'Prédio que gira — vistas' })).toBeInTheDocument();
    const publicar = () => screen.getByRole('checkbox', { name: /Publicar no link do comprador/ });
    expect(publicar()).toBeDisabled();
    expect(screen.getByText('Envie ao menos 2 imagens do prédio, de ângulos diferentes (faltam 2).')).toBeInTheDocument();

    svc.enviarImagem.mockResolvedValueOnce(imagem(1));
    fireEvent.click(screen.getByRole('button', { name: 'enviar imagem' }));
    fireEvent.click(await screen.findByRole('button', { name: 'marcar fachada' }));
    expect(await screen.findByText('Envie ao menos 2 imagens do prédio, de ângulos diferentes (falta 1).')).toBeInTheDocument();

    svc.enviarImagem.mockResolvedValueOnce(imagem(2, 1920, 1080));
    fireEvent.click(screen.getByRole('button', { name: 'enviar imagem' }));
    expect(await screen.findByText('Marque a fachada da vista "Vista 2": a torre, os andares e os apartamentos por andar.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'marcar fachada' }));
    await waitFor(() => expect(publicar()).toBeEnabled());

    // Uma 3ª vista enviada e tirada antes de salvar sai do bucket na hora.
    svc.enviarImagem.mockResolvedValueOnce(imagem(3));
    fireEvent.click(screen.getByRole('button', { name: 'enviar imagem' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar a vista Vista 3' }));
    await waitFor(() => expect(svc.apagarArquivos).toHaveBeenCalledWith(['org1/e1/pagina-de-venda/3.webp', 'org1/e1/pagina-de-venda/3-m.webp']));
    expect(screen.queryByRole('button', { name: 'Tirar a vista Vista 3' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nome da vista 1'), { target: { value: 'Frente' } });
    fireEvent.click(screen.getByRole('button', { name: 'Trazer a vista Vista 2 para antes' }));
    fireEvent.click(publicar());
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(svc.gravar).toHaveBeenCalledTimes(1));
    const gravada = svc.gravar.mock.calls[0][1];
    expect(gravada).toMatchObject({ formato: 'GIRO_VISTAS', publicada: true });
    expect(gravada.vistas.map((v: { nome: string | null; largura: number; imagem: { url: string }; fachadas: unknown[] }) => [v.nome, v.largura, v.imagem.url, v.fachadas.length]))
      .toEqual([[null, 1920, 'https://x/2.webp', 1], ['Frente', 3840, 'https://x/1.webp', 1]]);
    expect(await screen.findByRole('status')).toHaveTextContent('Página salva e publicada.');
  });
});
