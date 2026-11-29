// @vitest-environment jsdom
/**
 * Aprovação do tour antes de publicar (T7 de docs/planos/2026-11-28-tour-virtual.md, 28/11/2026): no decorado do
 * Empreendimento, a geração nova chega oculta com tudo proposto; Publicar grava a escolha; o tour no ar só sai com
 * confirmação; o vídeo próprio é MP4 e entra no lugar do passeio gerado.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImagemDoDecorado } from '../../utils/espelhoDecoradoDaTipologia';

const servico = vi.hoisted(() => ({ publicarTour: vi.fn(), listar: vi.fn(), salvarVideoProprio: vi.fn(), remover: vi.fn(), removerVarios: vi.fn(), limparArquivosOrfaos: vi.fn(), renomearNoTour: vi.fn(), reordenarTour: vi.fn() }));
vi.mock('../../services/empreendimentoTipologiaDecoradoService', () => ({ empreendimentoTipologiaDecoradoService: servico }));
const confirmar = vi.hoisted(() => vi.fn());
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => confirmar }));
const showToast = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast, localToast: null }) }));

import TourVirtualDaTipologia from '../../components/empreendimento/TourVirtualDaTipologia';

const linha = (over: Partial<ImagemDoDecorado>): ImagemDoDecorado => ({
  empreendimento_id: 'e1', tipologia: 'Tipo 3', tipologia_chave: 'tipo 3', papel: 'AMBIENTE', legenda: 'Sala', ordem: 1,
  imagem_url: 'https://x/a.jpg', origem: 'TOUR', publicado: false, ...over,
});
const geracao = (pedido: string, publicado: boolean, criado: string) => [
  linha({ id: `${pedido}-p`, papel: 'PASSEIO', legenda: 'Passeio', ordem: 0, tour_pedido_id: pedido, publicado, created_at: criado, imagem_url: `https://x/${pedido}.mp4` }),
  linha({ id: `${pedido}-sala`, legenda: 'Sala', tour_pedido_id: pedido, publicado, created_at: criado }),
  linha({ id: `${pedido}-sala-m`, papel: 'MAQUETE', legenda: 'Sala', tour_pedido_id: pedido, publicado, created_at: criado }),
  linha({ id: `${pedido}-coz`, legenda: 'Cozinha', ordem: 2, tour_pedido_id: pedido, publicado, created_at: criado }),
];
const NOVA = geracao('P2', false, '2026-11-28T18:00:00Z');
const NO_AR = geracao('P1', true, '2026-11-28T10:00:00Z');

const aoMudar = vi.fn();
const montar = (imagens: ImagemDoDecorado[], somenteLeitura?: string) =>
  render(<TourVirtualDaTipologia empreendimentoId="e1" organizationId="o1" tipologia={{ chave: 'tipo 3', rotulo: 'Tipo 3' }} imagens={imagens} aoMudar={aoMudar} somenteLeitura={somenteLeitura} />);

beforeEach(() => {
  for (const f of Object.values(servico)) f.mockReset();
  confirmar.mockReset();
  showToast.mockReset();
  aoMudar.mockReset();
  servico.listar.mockResolvedValue([]);
  servico.limparArquivosOrfaos.mockResolvedValue(0);
});

describe('TourVirtualDaTipologia', () => {
  it('geração nova: aguardando aprovação, tudo proposto (a maquete não é item próprio) e Publicar grava a escolha', async () => {
    servico.publicarTour.mockResolvedValue(3);
    montar(NOVA);
    const g = screen.getByTestId('tour-geracao');
    expect(within(g).getByTestId('tour-situacao').textContent).toBe('Aguardando aprovação — ainda não aparece nos portais');
    expect(within(g).getAllByTestId('tour-item')).toHaveLength(3); // passeio + Sala + Cozinha
    expect(within(g).getByText('A maquete vai junto com o ambiente.')).toBeTruthy();
    expect(screen.getByTestId('tour-por-publicar')).toBeTruthy();
    // tira a Cozinha e publica
    fireEvent.click(screen.getByRole('checkbox', { name: 'Publicar Cozinha' }));
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(servico.publicarTour).toHaveBeenCalledWith('P2', ['P2-p', 'P2-sala']));
    expect(confirmar).not.toHaveBeenCalled(); // não havia tour no ar
    await waitFor(() => expect(aoMudar).toHaveBeenCalledWith([]));
    expect(servico.listar).toHaveBeenCalledWith('e1');
  });

  it('com um tour no ar, publicar o novo pede confirmação (o antigo sai) — sem confirmar, nada grava', async () => {
    confirmar.mockResolvedValue(false);
    montar([...NO_AR, ...NOVA]);
    const [nova, noAr] = screen.getAllByTestId('tour-geracao');
    expect(within(nova).getByTestId('tour-situacao').textContent).toBe('Aguardando aprovação — o tour anterior continua no ar');
    expect(within(noAr).getByTestId('tour-situacao').textContent).toBe('No ar nos portais');
    fireEvent.click(within(nova).getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ confirmLabel: 'Publicar tour novo' })));
    expect(servico.publicarTour).not.toHaveBeenCalled();
  });

  it('tour no ar sem mudança: Publicar desligado dizendo por quê; ocultar tudo pede confirmação', async () => {
    confirmar.mockResolvedValue(true);
    servico.publicarTour.mockResolvedValue(0);
    montar(NO_AR);
    const botao = screen.getByRole('button', { name: 'Publicar' });
    expect(botao).toBeDisabled();
    expect(botao.parentElement!.getAttribute('title')).toBe('Nada mudou: ligue ou desligue os itens que vão aos portais.');
    for (const nome of ['Passeio (vídeo)', 'Sala', 'Cozinha']) fireEvent.click(screen.getByRole('checkbox', { name: `Publicar ${nome}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(servico.publicarTour).toHaveBeenCalledWith('P1', []));
    expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ confirmLabel: 'Ocultar tour' }));
  });

  it('vídeo próprio: envia o MP4 escolhido e avisa que o passeio gerado sai da ficha', async () => {
    const salvo = linha({ id: 'V', papel: 'PASSEIO', origem: 'ENVIADA', publicado: true, legenda: 'Passeio', imagem_url: 'https://x/proprio.mp4' });
    servico.salvarVideoProprio.mockResolvedValue(salvo);
    const { rerender } = montar(NO_AR);
    const mp4 = new File(['x'], 'tour.mp4', { type: 'video/mp4' });
    fireEvent.change(screen.getByTestId('tour-video-arquivo'), { target: { files: [mp4] } });
    await waitFor(() => expect(servico.salvarVideoProprio).toHaveBeenCalledWith(expect.objectContaining({ arquivo: mp4, tipologia: 'Tipo 3', anterior: null })));
    expect(aoMudar).toHaveBeenCalledWith([...NO_AR, salvo]);
    rerender(<TourVirtualDaTipologia empreendimentoId="e1" organizationId="o1" tipologia={{ chave: 'tipo 3', rotulo: 'Tipo 3' }} imagens={[...NO_AR, salvo]} aoMudar={aoMudar} />);
    expect(screen.getByText('Com vídeo próprio, a ficha mostra o próprio no lugar deste.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Trocar vídeo' })).toBeTruthy();
  });

  it('só leitura: mostra a situação, sem Publicar nem envio de vídeo', () => {
    montar(NOVA, 'Sem permissão para editar este empreendimento.');
    expect(screen.getByTestId('tour-situacao')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Publicar' })).toBeNull();
    expect(screen.queryByTestId('tour-video-arquivo')).toBeNull();
    expect(screen.getAllByRole('checkbox').every((c) => (c as HTMLInputElement).disabled)).toBe(true);
  });

  it('nenhuma geração: diz que não há tour', () => {
    montar([]);
    expect(screen.getByText('Nenhum tour gerado para esta tipologia.')).toBeTruthy();
  });

  // T8 (28/11/2026): "ao clicar na imagem ela deveria amplicar … O mesmo acontece para os videis"; Baixar; Excluir.
  it('clicar na linha amplia: o ambiente abre no visualizador, com a maquete logo depois, e o passeio toca como vídeo', () => {
    montar(NO_AR);
    fireEvent.click(screen.getByRole('row', { name: 'Sala: ampliar' }));
    expect(screen.getByTestId('visualizador-imagem').getAttribute('src')).toBe('https://x/a.jpg');
    expect(screen.getByTestId('visualizador-posicao').textContent).toContain('2 de 4'); // passeio, Sala, Sala · maquete, Cozinha
    expect(screen.getByTestId('visualizador-baixar').getAttribute('href')).toBe('https://x/a.jpg?download=Sala.jpg');
    fireEvent.click(screen.getByRole('tab', { name: 'Passeio (vídeo)' }));
    expect(screen.getByTestId('visualizador-video').getAttribute('src')).toBe('https://x/P1.mp4');
    expect(screen.getByTestId('visualizador-baixar').getAttribute('href')).toBe('https://x/P1.mp4?download=Passeio%20(v%C3%ADdeo).mp4');
  });

  it('Ações: Baixar baixa o arquivo com o nome do ambiente, sem abrir o visualizador', () => {
    const clicou = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { baixados.push(this.href); });
    const baixados: string[] = [];
    montar(NO_AR);
    fireEvent.click(screen.getByRole('button', { name: 'Baixar Cozinha' }));
    expect(baixados).toEqual(['https://x/a.jpg?download=Cozinha.jpg']);
    expect(screen.queryByTestId('visualizador-imagem')).toBeNull();
    clicou.mockRestore();
  });

  it('Ações: Excluir confirma (está no ar, maquete junto, sem volta) e exclui o ambiente com a maquete', async () => {
    confirmar.mockResolvedValue(true);
    servico.removerVarios.mockResolvedValue(undefined);
    montar(NO_AR);
    fireEvent.click(screen.getByRole('button', { name: 'Excluir Sala' }));
    await waitFor(() => expect(servico.removerVarios).toHaveBeenCalled());
    const msg = confirmar.mock.calls[0][0].message as string;
    expect(msg).toContain('sai da ficha das unidades e da vitrine agora');
    expect(msg).toContain('A maquete deste ambiente é excluída junto');
    expect(msg).toContain('não tem como desfazer');
    expect(servico.removerVarios.mock.calls[0][0].map((i: ImagemDoDecorado) => i.id)).toEqual(['P1-sala', 'P1-sala-m']);
    await waitFor(() => expect(aoMudar).toHaveBeenCalledWith(NO_AR.filter((i) => !['P1-sala', 'P1-sala-m'].includes(i.id!))));
  });

  it('Excluir sem confirmar não apaga nada; só leitura não tem Excluir, mas amplia e baixa', async () => {
    confirmar.mockResolvedValue(false);
    const { unmount } = montar(NO_AR);
    fireEvent.click(screen.getByRole('button', { name: 'Excluir Cozinha' }));
    await waitFor(() => expect(confirmar).toHaveBeenCalled());
    expect(servico.removerVarios).not.toHaveBeenCalled();
    unmount();
    montar(NO_AR, 'Sem permissão para editar este empreendimento.');
    expect(screen.queryByRole('button', { name: 'Excluir Cozinha' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Baixar Cozinha' })).toBeTruthy();
  });

  // T8, item 4 (escolhido pelo usuário em 28/11/2026): órfãos, excluir geração, quem publicou, nome e ordem.
  it('publicar limpa os arquivos que nenhuma linha usa mais', async () => {
    servico.publicarTour.mockResolvedValue(3);
    montar(NOVA);
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(servico.limparArquivosOrfaos).toHaveBeenCalledWith('e1'));
  });

  it('Excluir geração: confirma (no ar, sem volta), apaga passeio + ambientes + maquetes e limpa os arquivos', async () => {
    confirmar.mockResolvedValue(true);
    servico.removerVarios.mockResolvedValue(undefined);
    montar(NO_AR);
    fireEvent.click(screen.getByRole('button', { name: 'Excluir geração' }));
    await waitFor(() => expect(servico.removerVarios).toHaveBeenCalled());
    expect(confirmar.mock.calls[0][0].message).toContain('Ela está no ar');
    expect(servico.removerVarios.mock.calls[0][0].map((i: ImagemDoDecorado) => i.id).sort()).toEqual(['P1-coz', 'P1-p', 'P1-sala', 'P1-sala-m']);
    await waitFor(() => expect(aoMudar).toHaveBeenCalledWith([]));
    expect(servico.limparArquivosOrfaos).toHaveBeenCalledWith('e1');
  });

  it('mostra quem publicou e quando', () => {
    montar(NO_AR.map((i) => ({ ...i, publicado_alterado_por_nome: 'Ana Souza', publicado_alterado_em: '2026-11-28T19:40:00Z' })));
    expect(screen.getByTestId('tour-aprovacao').textContent).toMatch(/^Publicado por Ana Souza em 28\/11\/2026/);
  });

  it('renomear: o ambiente e a maquete juntos, pelo campo da própria linha', async () => {
    servico.renomearNoTour.mockResolvedValue(undefined);
    montar(NO_AR);
    fireEvent.click(screen.getByRole('button', { name: 'Renomear Sala' }));
    const campo = screen.getByRole('textbox', { name: 'Nome de Sala' });
    fireEvent.change(campo, { target: { value: '  Sala de estar ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(servico.renomearNoTour).toHaveBeenCalled());
    expect(servico.renomearNoTour.mock.calls[0][0].map((i: ImagemDoDecorado) => i.id)).toEqual(['P1-sala', 'P1-sala-m']);
    expect(servico.renomearNoTour.mock.calls[0][1]).toBe('  Sala de estar ');
    const novas = aoMudar.mock.calls[0][0] as ImagemDoDecorado[];
    expect(novas.filter((i) => i.legenda === 'Sala de estar').map((i) => i.id)).toEqual(['P1-sala', 'P1-sala-m']);
  });

  it('ordem: descer a Sala troca de lugar com a Cozinha (cada ambiente com a sua maquete); o primeiro não sobe', async () => {
    servico.reordenarTour.mockResolvedValue(undefined);
    montar(NO_AR);
    expect(screen.getByRole('button', { name: 'Subir Sala' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Descer Cozinha' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Descer Sala' }));
    await waitFor(() => expect(servico.reordenarTour).toHaveBeenCalledWith([
      { ids: ['P1-coz'], ordem: 1, antes: 2 },
      { ids: ['P1-sala', 'P1-sala-m'], ordem: 2, antes: 1 },
    ]));
  });
});
