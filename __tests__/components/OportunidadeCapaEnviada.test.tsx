// @vitest-environment jsdom
/**
 * Editar Oportunidade › Capa (30/11/2026, pedido do usuário: "crie campo opcional em editar Oportunidade para upload
 * de imagem para capa"). Além de escolher uma imagem do empreendimento, dá para enviar uma só para a capa.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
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

const FOTOS = [{ url: 'https://x/fachada.jpg', legenda: 'Fachada' }];
const arquivo = (nome = 'capa.jpg') => new File(['x'], nome, { type: 'image/jpeg' });
const campoDoArquivo = () => document.querySelector('input[type="file"]') as HTMLInputElement;
const capa = () => screen.getByLabelText('Capa') as HTMLSelectElement;

beforeEach(() => {
    Object.values(svc).forEach(f => f.mockReset());
    svc.getStudies.mockResolvedValue([{ id: 'e1', name: 'Garden', version: '1.0' }]);
    svc.listarVersoes.mockResolvedValue([]);
    svc.lidoDoEstudo.mockResolvedValue({ local: null, parecer: 'aprovar', empreendimento: null, fotos: FOTOS });
    svc.apagarCapaEnviada.mockResolvedValue(undefined);
});

describe('capa enviada em Editar Oportunidade', () => {
    it('a imagem enviada vira a capa e é o que se salva', async () => {
        const user = userEvent.setup();
        const onSave = vi.fn();
        svc.enviarCapa.mockResolvedValue({ url: 'https://bucket/org/oportunidades/capas/1-capa.jpg', path: 'org/oportunidades/capas/1-capa.jpg' });
        render(<OpportunityForm initial={{ id: 'o1', title: 'Garden', imovib_study_id: 'e1' }} organizationId="org" onSave={onSave} onClose={vi.fn()} />);
        await screen.findByRole('option', { name: 'Fachada' });
        expect(screen.getByText('Enviar imagem para a capa (opcional)')).toBeTruthy();

        await user.upload(campoDoArquivo(), arquivo());
        expect(svc.enviarCapa).toHaveBeenCalledWith('org', expect.any(File));
        await waitFor(() => expect(capa().value).toBe('https://bucket/org/oportunidades/capas/1-capa.jpg'));
        expect(screen.getByRole('option', { name: 'Imagem enviada para a capa' })).toBeTruthy();
        expect(screen.getByAltText('Prévia da imagem').getAttribute('src')).toBe('https://bucket/org/oportunidades/capas/1-capa.jpg');

        await user.click(screen.getByRole('button', { name: /Salvar|Criar oportunidade/ }));
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ thumbnail_url: 'https://bucket/org/oportunidades/capas/1-capa.jpg' }));
    });

    it('trocar a enviada por uma do empreendimento apaga o arquivo desta edição; a do empreendimento não mostra prévia aqui', async () => {
        const user = userEvent.setup();
        svc.enviarCapa.mockResolvedValue({ url: 'https://bucket/a.jpg', path: 'org/oportunidades/capas/a.jpg' });
        render(<OpportunityForm initial={{ id: 'o1', title: 'Garden', imovib_study_id: 'e1' }} organizationId="org" onSave={vi.fn()} onClose={vi.fn()} />);
        await screen.findByRole('option', { name: 'Fachada' });
        await user.upload(campoDoArquivo(), arquivo());
        await waitFor(() => expect(capa().value).toBe('https://bucket/a.jpg'));

        await user.selectOptions(capa(), 'https://x/fachada.jpg');
        expect(svc.apagarCapaEnviada).toHaveBeenCalledWith('org/oportunidades/capas/a.jpg');
        expect(screen.queryByAltText('Prévia da imagem')).toBeNull();
    });

    it('falha no envio diz o motivo e não mexe na capa', async () => {
        const user = userEvent.setup();
        svc.enviarCapa.mockRejectedValue(new Error('A imagem excede o limite de 5 MB.'));
        render(<OpportunityForm initial={{ id: 'o1', title: 'Garden', imovib_study_id: 'e1', thumbnail_url: 'https://x/fachada.jpg' }} organizationId="org" onSave={vi.fn()} onClose={vi.fn()} />);
        await screen.findByRole('option', { name: 'Fachada' });
        await user.upload(campoDoArquivo(), arquivo());
        expect((await screen.findByRole('alert')).textContent).toBe('A imagem excede o limite de 5 MB.');
        expect(capa().value).toBe('https://x/fachada.jpg');
    });

    it('capa já salva fora do empreendimento: remover volta para a primeira imagem, sem apagar o arquivo salvo', async () => {
        const user = userEvent.setup();
        render(<OpportunityForm initial={{ id: 'o1', title: 'Garden', imovib_study_id: 'e1', thumbnail_url: 'https://bucket/salva.jpg' }} organizationId="org" onSave={vi.fn()} onClose={vi.fn()} />);
        await screen.findByRole('option', { name: 'Fachada' });
        await user.click(screen.getByTitle('Remover imagem'));
        expect(capa().value).toBe('');
        expect(svc.apagarCapaEnviada).not.toHaveBeenCalled();
    });
});
