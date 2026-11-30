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
        const fachada = screen.getByLabelText('Tempo na tela de Fachada, em segundos') as HTMLInputElement;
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
});
