// @vitest-environment jsdom
/**
 * MAPA DO LAZER no Empreendimento (E5 de docs/planos/2026-12-02-espelho-publico-do-comprador.md): subir a implantação,
 * pôr o pino (nasce na primeira área de lazer livre), mover, trocar a área, excluir — tudo grava na hora; sem área de
 * lazer cadastrada, o "pôr" fica desligado e diz por quê; o erro do servidor aparece como está.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mapas = vi.hoisted(() => ({
  mapaDoLazer: vi.fn(),
  enviarImagem: vi.fn(),
  removerMapa: vi.fn(),
  adicionarPino: vi.fn(),
  atualizarPino: vi.fn(),
  reordenar: vi.fn(),
  enviarFoto: vi.fn(),
  tirarFoto: vi.fn(),
  removerPino: vi.fn(),
}));
const emp = vi.hoisted(() => ({ listCommonAreas: vi.fn() }));
const confirmar = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../../services/empreendimentoMapasService', () => ({ empreendimentoMapasService: mapas }));
vi.mock('../../services/empreendimentoService', () => ({ empreendimentoService: emp }));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => confirmar }));

import MapaDoLazerSecao from '../../components/empreendimento/MapaDoLazerSecao';

const AREAS = [
  { id: 'piscina', name: 'Piscina', category: 'LAZER' },
  { id: 'casa-maq', name: 'Casa de máquinas', category: 'TECNICA' },
  { id: 'salao', name: 'Salão de festas', category: 'LAZER' },
];
const pino = (id: string, over: object = {}) => ({ id, mapa_id: 'm1', x: 0.1, y: 0.2, ordem: 1, area_id: 'piscina', foto_url: null, foto_path: null, ...over });
const MAPA = { id: 'm1', empreendimento_id: 'emp-1', imagem_url: 'https://x/impl.jpg', imagem_path: 'o/e/lazer/impl.jpg', pinos: [pino('p1')] };

const montar = (somenteLeitura?: string) => render(<MapaDoLazerSecao empreendimentoId="emp-1" organizationId="org-1" somenteLeitura={somenteLeitura} />);

beforeEach(() => {
  Object.values(mapas).forEach((f) => f.mockReset());
  emp.listCommonAreas.mockResolvedValue(AREAS);
  confirmar.mockResolvedValue(true);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
});
afterEach(() => vi.restoreAllMocks());

describe('MapaDoLazerSecao', () => {
  it('sem mapa: sobe a implantação e o mapa aparece', async () => {
    mapas.mapaDoLazer.mockResolvedValue(null);
    mapas.enviarImagem.mockResolvedValue({ ...MAPA, pinos: [] });
    const { container } = montar();
    await screen.findByText('Imagem da implantação');
    const arquivo = new File(['x'], 'impl.jpg', { type: 'image/jpeg' });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [arquivo] } });
    await screen.findByTestId('imagem-com-pinos');
    expect(mapas.enviarImagem).toHaveBeenCalledWith({ organizationId: 'org-1', empreendimentoId: 'emp-1', atual: null, arquivo });
    expect(screen.getByText('Nenhum pino ainda.')).toBeTruthy();
  });

  it('o clique na imagem põe o pino na primeira área de LAZER ainda sem pino (a técnica não entra na lista)', async () => {
    mapas.mapaDoLazer.mockResolvedValue(MAPA);
    mapas.adicionarPino.mockResolvedValue(pino('p2', { x: 0.5, y: 0.25, ordem: 2, area_id: 'salao' }));
    montar();
    fireEvent.click(await screen.findByTestId('imagem-com-pinos'), { clientX: 100, clientY: 25 });
    await waitFor(() => expect(screen.getAllByTestId('pino-da-lista')).toHaveLength(2));
    expect(mapas.adicionarPino).toHaveBeenCalledWith(MAPA, { x: 0.5, y: 0.25, area_id: 'salao' });
    const opcoes = within(screen.getByLabelText('Área de lazer do pino 2')).getAllByRole('option').map((o) => o.textContent);
    expect(opcoes).toEqual(['Piscina (já tem pino)', 'Salão de festas']);
  });

  it('mover pelas setas e trocar a área gravam na hora', async () => {
    mapas.mapaDoLazer.mockResolvedValue(MAPA);
    mapas.atualizarPino.mockImplementation(async (p: object, campos: object) => ({ ...p, ...campos }));
    montar();
    fireEvent.keyDown((await screen.findAllByTestId('pino'))[0], { key: 'ArrowRight' });
    await waitFor(() => expect(mapas.atualizarPino).toHaveBeenCalledWith(MAPA.pinos[0], { x: 0.11, y: 0.2 }));
    fireEvent.change(screen.getByLabelText('Área de lazer do pino 1'), { target: { value: 'salao' } });
    await waitFor(() => expect(mapas.atualizarPino).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'p1', x: 0.11 }), { area_id: 'salao' }));
    expect((screen.getByLabelText('Área de lazer do pino 1') as HTMLSelectElement).value).toBe('salao');
  });

  it('excluir o pino com foto pede confirmação; o erro do servidor aparece como está', async () => {
    mapas.mapaDoLazer.mockResolvedValue({ ...MAPA, pinos: [pino('p1', { foto_url: 'https://x/f.jpg', foto_path: 'o/e/lazer/f.jpg' })] });
    mapas.removerPino.mockRejectedValueOnce(new Error('O pino não foi excluído — você não tem permissão para alterar este empreendimento.'));
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir o pino 1' }));
    expect((await screen.findByTestId('mapa-do-lazer-erro')).textContent).toBe('O pino não foi excluído — você não tem permissão para alterar este empreendimento.');
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(screen.getAllByTestId('pino-da-lista')).toHaveLength(1);

    mapas.removerPino.mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Excluir o pino 1' }));
    await waitFor(() => expect(screen.queryAllByTestId('pino-da-lista')).toHaveLength(0));
  });

  it('pino cuja área foi apagada: cinza, com o aviso de que não aparece no espelho', async () => {
    mapas.mapaDoLazer.mockResolvedValue({ ...MAPA, pinos: [pino('p1', { area_id: null })] });
    montar();
    expect(await screen.findByText('Sem área de lazer: este pino não aparece no espelho.')).toBeTruthy();
    expect(screen.getAllByTestId('pino')[0].className).toContain('bg-gray-400');
  });

  it('sem área de lazer cadastrada: o "pôr" fica desligado e diz onde cadastrar', async () => {
    mapas.mapaDoLazer.mockResolvedValue({ ...MAPA, pinos: [] });
    emp.listCommonAreas.mockResolvedValue([AREAS[1]]);
    montar();
    expect((await screen.findByTestId('mapa-do-lazer-dica')).textContent).toBe('Cadastre as áreas de lazer na aba Áreas comuns (categoria Lazer) para pôr os pinos.');
    fireEvent.click(screen.getByTestId('imagem-com-pinos'), { clientX: 100, clientY: 25 });
    expect(mapas.adicionarPino).not.toHaveBeenCalled();
  });

  it('só leitura: mostra o mapa sem os controles de edição', async () => {
    mapas.mapaDoLazer.mockResolvedValue(MAPA);
    montar('Somente leitura: sem permissão de edição.');
    await screen.findByTestId('imagem-com-pinos');
    expect(screen.queryByRole('button', { name: /Trocar implantação/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Excluir o pino 1' })).toBeNull();
    expect(screen.getByLabelText('Área de lazer do pino 1')).toBeDisabled();
  });
});
