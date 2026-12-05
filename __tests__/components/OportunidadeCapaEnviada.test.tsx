// @vitest-environment jsdom
/**
 * Editar Oportunidade › Capa (30/11/2026, pedidos do usuário: upload de imagem, depois "permita upload de vídeo" e
 * "permita mais de uma imagem ou vídeo com transição automática com ajuste de tempo de cada transição").
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({
    getStudies: vi.fn(), listarVersoes: vi.fn(), lidoDoEstudo: vi.fn(), enviarCapa: vi.fn(), apagarCapaEnviada: vi.fn(),
}));
vi.mock('../../services/imovibService', () => ({ imovibService: { getStudies: svc.getStudies, listarVersoes: svc.listarVersoes } }));
vi.mock('../../services/investorPortalService', async (orig) => ({
    ...(await orig<typeof import('../../services/investorPortalService')>()),
    investorPortalService: { lidoDoEstudo: svc.lidoDoEstudo, enviarCapa: svc.enviarCapa, apagarCapaEnviada: svc.apagarCapaEnviada },
}));
vi.mock('../../services/storageService', () => ({ storageService: {} }));
vi.mock('../../services/empreendimentoService', () => ({ empreendimentoService: {
    listCommonAreas: () => Promise.resolve([]), listTowers: () => Promise.resolve([]), listAllUnitsForEmpreendimento: () => Promise.resolve([]),
} }));
vi.mock('../../services/speService', () => ({ speService: { list: () => Promise.resolve([]) } }));
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));

import OpportunityForm from '../../components/investor/OpportunityForm';

const FOTOS = [{ url: 'https://x/fachada.jpg', legenda: 'Fachada' }, { url: 'https://x/piscina.jpg', legenda: 'Piscina' }];
const campoDoArquivo = () => document.querySelector('input[type="file"]') as HTMLInputElement;
const lista = () => screen.getByRole('list', { name: 'Mídias da capa' });
const itens = () => within(lista()).getAllByRole('listitem').map(li => li.querySelector('p')!.textContent);
const salvar = () => screen.getByRole('button', { name: /Salvar alterações|Criar oportunidade/ });

beforeEach(() => {
    Object.values(svc).forEach(f => f.mockReset());
    svc.getStudies.mockResolvedValue([{ id: 'e1', name: 'Garden', version: '1.0' }]);
    svc.listarVersoes.mockResolvedValue([]);
    svc.lidoDoEstudo.mockResolvedValue({ local: null, parecer: 'aprovar', empreendimento: null, fotos: FOTOS });
    svc.apagarCapaEnviada.mockResolvedValue(undefined);
});

const abrir = (initial: Record<string, unknown> = {}) => {
    const onSave = vi.fn();
    render(<OpportunityForm initial={{ id: 'o1', title: 'Garden', imovib_study_id: 'e1', ...initial }} organizationId="org" onSave={onSave} onClose={vi.fn()} />);
    return onSave;
};

describe('capa com várias mídias em Editar Oportunidade', () => {
    it('imagem do empreendimento + vídeo enviado, com tempo e ordem; a 1ª IMAGEM vai em thumbnail_url', async () => {
        const user = userEvent.setup();
        svc.enviarCapa.mockResolvedValue({ url: 'https://bucket/drone.mp4', path: 'org/oportunidades/capas/1-drone.mp4', tipo: 'VIDEO' });
        const onSave = abrir();
        expect(screen.getByText('Sem mídia escolhida, a capa é a primeira imagem do empreendimento.')).toBeTruthy();
        await screen.findByRole('option', { name: 'Piscina' });

        await user.selectOptions(screen.getByLabelText('Adicionar imagem do empreendimento'), 'https://x/piscina.jpg');
        await user.upload(campoDoArquivo(), new File(['x'], 'drone.mp4', { type: 'video/mp4' }));
        await waitFor(() => expect(itens()).toEqual(['Piscina', 'Vídeo 2']));
        expect(screen.getByText('A capa troca sozinha, na ordem abaixo, pelo tempo de cada mídia.')).toBeTruthy();
        // A imagem já na capa sai da lista de adicionar.
        expect(screen.queryByRole('option', { name: 'Piscina' })).toBeNull();

        await user.type(screen.getByLabelText('Tempo na tela de Piscina, em segundos'), '4');
        expect((screen.getByLabelText('Tempo na tela de Vídeo 2, em segundos') as HTMLInputElement).placeholder).toBe('até o fim');
        await user.click(screen.getByRole('button', { name: 'Subir Vídeo 2' }));
        expect(itens()).toEqual(['Vídeo 1', 'Piscina']);

        await user.click(salvar());
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
            capa_midias: [
                { url: 'https://bucket/drone.mp4', tipo: 'VIDEO', segundos: null },
                { url: 'https://x/piscina.jpg', tipo: 'IMAGEM', segundos: 4 },
            ],
            thumbnail_url: 'https://x/piscina.jpg',
        }));
    });

    it('o tempo fica entre 2 e 60 segundos — e "15" se digita sem virar outro número', async () => {
        const user = userEvent.setup();
        const onSave = abrir({ capa_midias: [{ url: 'https://x/fachada.jpg', tipo: 'IMAGEM', segundos: null }, { url: 'https://x/piscina.jpg', tipo: 'IMAGEM', segundos: null }] });
        await screen.findByText('A capa troca sozinha, na ordem abaixo, pelo tempo de cada mídia.');
        // O nome "Fachada" vem da leitura do estudo (assíncrona): esperar por ele, não só pela lista.
        const fachada = (await screen.findByLabelText('Tempo na tela de Fachada, em segundos')) as HTMLInputElement;
        await user.type(fachada, '15');
        expect(fachada.value).toBe('15');
        await user.clear(fachada);
        await user.type(fachada, '90');
        expect(fachada.value).toBe('60');
        const piscina = screen.getByLabelText('Tempo na tela de Piscina, em segundos') as HTMLInputElement;
        await user.type(piscina, '1');
        await user.tab();
        expect(piscina.value).toBe('2');
        await user.click(salvar());
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ capa_midias: [
            { url: 'https://x/fachada.jpg', tipo: 'IMAGEM', segundos: 60 }, { url: 'https://x/piscina.jpg', tipo: 'IMAGEM', segundos: 2 },
        ] }));
    });

    it('oportunidade de antes (só thumbnail_url) abre com essa imagem na lista', async () => {
        const onSave = abrir({ thumbnail_url: 'https://x/fachada.jpg' });
        await screen.findByRole('option', { name: 'Piscina' });
        expect(itens()).toEqual(['Fachada']);
        await userEvent.setup().click(salvar());
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ capa_midias: [{ url: 'https://x/fachada.jpg', tipo: 'IMAGEM', segundos: null }], thumbnail_url: 'https://x/fachada.jpg' }));
    });

    it('tirar o enviado nesta edição apaga o arquivo; o que já estava salvo, não; lista vazia salva sem capa', async () => {
        const user = userEvent.setup();
        svc.enviarCapa.mockResolvedValue({ url: 'https://bucket/a.jpg', path: 'org/oportunidades/capas/a.jpg', tipo: 'IMAGEM' });
        const onSave = abrir({ capa_midias: [{ url: 'https://bucket/salva.jpg', tipo: 'IMAGEM', segundos: null }] });
        await screen.findByRole('option', { name: 'Piscina' });
        await user.upload(campoDoArquivo(), new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
        await waitFor(() => expect(itens()).toHaveLength(2));

        await user.click(screen.getByRole('button', { name: 'Tirar Imagem enviada 2 da capa' }));
        expect(svc.apagarCapaEnviada).toHaveBeenCalledWith('org/oportunidades/capas/a.jpg');
        await user.click(screen.getByRole('button', { name: 'Tirar Imagem enviada 1 da capa' }));
        expect(svc.apagarCapaEnviada).toHaveBeenCalledTimes(1);

        await user.click(salvar());
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ capa_midias: null, thumbnail_url: '' }));
    });

    it('falha no envio diz o motivo e não mexe na lista', async () => {
        const user = userEvent.setup();
        svc.enviarCapa.mockRejectedValue(new Error('O vídeo passa de 50 MB.'));
        abrir({ capa_midias: [{ url: 'https://x/fachada.jpg', tipo: 'IMAGEM', segundos: null }] });
        await screen.findByRole('option', { name: 'Piscina' });
        await user.upload(campoDoArquivo(), new File(['x'], 'grande.mp4', { type: 'video/mp4' }));
        expect((await screen.findByRole('alert')).textContent).toBe('O vídeo passa de 50 MB.');
        expect(itens()).toEqual(['Fachada']);
    });
    it('E2: salvar preserva as frases e as outras chaves de landing, com as vistas na ordem', async () => {
        const user = userEvent.setup();
        const v1 = { id: 'v1', nome: 'Aérea', imagem_url: 'https://x/aerea.jpg', pontos: [{ area_id: 'p', x: 0.2, y: 0.3 }] };
        const v2 = { id: 'v2', nome: 'Fachada', imagem_url: 'https://x/fachada2.jpg', pontos: [] };
        const onSave = abrir({ landing: { frases: ['Idealizamos o morar.'], outra: 1, vistas: [v1, v2] } });
        await user.click(await screen.findByRole('button', { name: 'Subir vista 2' }));
        await user.click(salvar());
        const landing = onSave.mock.calls[0][0].landing;
        expect(landing.frases).toEqual(['Idealizamos o morar.']);
        expect(landing.outra).toBe(1);
        expect(landing.vistas.map((v: { id: string }) => v.id)).toEqual(['v2', 'v1']);
        expect(landing.vistas[1]).toMatchObject({ nome: 'Aérea', imagem_url: 'https://x/aerea.jpg', pontos: [{ area_id: 'p', x: 0.2, y: 0.3 }] });
    });

    it('E3: salvar sem mexer mantém a fachada gravada na vista', async () => {
        const user = userEvent.setup();
        const fachada = { id: 'f1', tower_id: 't1', cantos: [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }], andar_de: 1, andar_ate: 2, colunas: 2, celulas: [['a', null], ['b', 'c']] };
        const onSave = abrir({ landing: { vistas: [{ id: 'v1', nome: 'Fachada', imagem_url: 'https://x/f.jpg', pontos: [], fachadas: [fachada] }] } });
        await screen.findByRole('button', { name: 'Adicionar vista' });
        await user.click(salvar());
        expect(onSave.mock.calls[0][0].landing.vistas[0].fachadas).toEqual([fachada]);
    });

    it('E2: vista sem imagem não deixa salvar e diz por quê; sem vistas, landing sem a chave', async () => {
        const user = userEvent.setup();
        const onSave = abrir({ landing: { frases: ['F'] } });
        await user.click(await screen.findByRole('button', { name: 'Adicionar vista' }));
        const botao = salvar() as HTMLButtonElement;
        expect(botao.disabled).toBe(true);
        expect(botao.title).toBe('Escolha a imagem da vista 1.');
        expect(screen.getAllByText('Escolha a imagem da vista 1.').length).toBeGreaterThan(0);
        await user.click(screen.getByRole('button', { name: 'Tirar vista 1' }));
        expect((salvar() as HTMLButtonElement).disabled).toBe(false);
        await user.click(salvar());
        expect(onSave.mock.calls[0][0].landing).toEqual({ frases: ['F'] });
    });
    it('revisão final: tirar da capa a imagem enviada que uma vista usa não a apaga do bucket', async () => {
        const user = userEvent.setup();
        svc.enviarCapa.mockResolvedValue({ url: 'https://bucket/render.jpg', path: 'org/oportunidades/capas/render.jpg', tipo: 'IMAGEM' });
        abrir();
        await screen.findAllByRole('option', { name: 'Piscina' });
        await user.upload(campoDoArquivo(), new File(['x'], 'render.jpg', { type: 'image/jpeg' }));
        await waitFor(() => expect(itens()).toEqual(['Imagem enviada 1']));
        await user.click(screen.getByRole('button', { name: 'Adicionar vista' }));
        await user.selectOptions(screen.getByLabelText('Imagem da vista 1'), 'https://bucket/render.jpg');
        await user.click(screen.getByRole('button', { name: 'Tirar Imagem enviada 1 da capa' }));
        expect(svc.apagarCapaEnviada).not.toHaveBeenCalled();
    });
});
