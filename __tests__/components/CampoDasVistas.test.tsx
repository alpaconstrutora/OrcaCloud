// @vitest-environment jsdom
/**
 * LANDING DA OPORTUNIDADE E2 (docs/planos/2026-12-04-oportunidade-landing-e2-plano.md, Task 4): Editar Oportunidade ›
 * Vistas da apresentação — vistas, imagem, e os pontos de lazer marcados à mão sobre a imagem, cada um apontando para
 * uma área Lazer de Empreendimento › Áreas comuns.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const svc = vi.hoisted(() => ({ listCommonAreas: vi.fn(), listTowers: vi.fn(), listAllUnitsForEmpreendimento: vi.fn(), enviarCapa: vi.fn(), apagarCapaEnviada: vi.fn() }));
vi.mock('../../services/empreendimentoService', () => ({ empreendimentoService: {
    listCommonAreas: svc.listCommonAreas, listTowers: svc.listTowers, listAllUnitsForEmpreendimento: svc.listAllUnitsForEmpreendimento,
} }));
vi.mock('../../services/investorPortalService', () => ({ investorPortalService: { enviarCapa: svc.enviarCapa, apagarCapaEnviada: svc.apagarCapaEnviada } }));

import CampoDasVistas from '../../components/investor/CampoDasVistas';
import type { VistaDaLanding } from '../../utils/landingDaOportunidade';

const AREAS = [
    { id: 'p', name: 'Piscina', category: 'LAZER', sort_order: 1 },
    { id: 'g', name: 'Shaft', category: 'TECNICA', sort_order: 2 },
    { id: 's', name: 'Salão de festas', category: 'LAZER', sort_order: 3 },
];
const IMAGENS = [{ url: 'https://x/aerea.jpg', legenda: 'Vista aérea' }, { url: 'https://x/fachada.jpg', legenda: 'Fachada' }];

let atual: VistaDaLanding[] = [];
const Montado: React.FC<{ inicial: VistaDaLanding[]; empreendimentoId?: string | null }> = ({ inicial, empreendimentoId = 'emp1' }) => {
    const [vistas, setVistas] = React.useState(inicial);
    atual = vistas;
    return <CampoDasVistas organizationId="org" empreendimentoId={empreendimentoId} vistas={vistas} onChange={v => { atual = v; setVistas(v); }} imagens={IMAGENS} />;
};

const comImagem: VistaDaLanding = { id: 'v1', nome: 'Aérea', imagem_url: 'https://x/aerea.jpg', pontos: [] };

beforeEach(() => {
    Object.values(svc).forEach(f => f.mockReset());
    svc.listCommonAreas.mockResolvedValue(AREAS);
    svc.listTowers.mockResolvedValue([{ id: 'tA', name: 'Torre A' }]);
    svc.listAllUnitsForEmpreendimento.mockResolvedValue([{ id: 'u1', name: '101', floor: 1, sort_order: 0, tower_id: 'tA' }]);
    svc.apagarCapaEnviada.mockResolvedValue(undefined);
    atual = [];
});
afterEach(cleanup);

/** A imagem de marcar tem 200 × 100 px na tela. */
function imagemDeMarcar() {
    const el = screen.getByTestId('imagem-de-marcar');
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
    return el;
}

describe('CampoDasVistas', () => {
    it('"Adicionar vista" cria uma vista vazia', () => {
        render(<Montado inicial={[]} />);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar vista' }));
        expect(atual).toHaveLength(1);
        expect(atual[0]).toMatchObject({ nome: '', imagem_url: '', pontos: [] });
        expect(atual[0].id).toBeTruthy();
    });

    it('escolher uma das imagens grava imagem_url', () => {
        render(<Montado inicial={[{ id: 'v1', nome: '', imagem_url: '', pontos: [] }]} />);
        fireEvent.change(screen.getByLabelText('Imagem da vista 1'), { target: { value: 'https://x/fachada.jpg' } });
        expect(atual[0].imagem_url).toBe('https://x/fachada.jpg');
    });

    it('marca, move e tira pontos de lazer; só áreas Lazer no select', async () => {
        render(<Montado inicial={[comImagem]} />);
        const marcar = await screen.findByRole('button', { name: 'Marcar lazer' });
        await waitFor(() => expect((marcar as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(marcar);

        fireEvent.click(imagemDeMarcar(), { clientX: 50, clientY: 25 });
        expect(atual[0].pontos).toEqual([{ area_id: 'p', x: 0.25, y: 0.25 }]);
        const opcoes = Array.from((screen.getByLabelText('Área de lazer do ponto 1') as HTMLSelectElement).options).map(o => o.textContent);
        expect(opcoes).toEqual(['Piscina', 'Salão de festas']);

        // O 2º ponto já vem com a área ainda não usada.
        fireEvent.click(imagemDeMarcar(), { clientX: 150, clientY: 75 });
        expect(atual[0].pontos[1]).toEqual({ area_id: 's', x: 0.75, y: 0.75 });

        // Escolher o ponto 1 e clicar na imagem move-o.
        fireEvent.click(screen.getByRole('button', { name: 'Ponto 1: Piscina' }));
        fireEvent.click(imagemDeMarcar(), { clientX: 100, clientY: 50 });
        expect(atual[0].pontos[0]).toEqual({ area_id: 'p', x: 0.5, y: 0.5 });
        expect(atual[0].pontos).toHaveLength(2);

        fireEvent.change(screen.getByLabelText('Área de lazer do ponto 2'), { target: { value: 'p' } });
        expect(atual[0].pontos[1].area_id).toBe('p');

        fireEvent.click(screen.getByRole('button', { name: 'Tirar ponto 1' }));
        expect(atual[0].pontos).toEqual([{ area_id: 'p', x: 0.75, y: 0.75 }]);
        expect(svc.listCommonAreas).toHaveBeenCalledWith('emp1');
    });

    it('sem empreendimento: "Marcar lazer" desligado, com o motivo no title e na tela', () => {
        render(<Montado inicial={[comImagem]} empreendimentoId={null} />);
        const marcar = screen.getByRole('button', { name: 'Marcar lazer' }) as HTMLButtonElement;
        expect(marcar.disabled).toBe(true);
        expect(marcar.title).toBe('Ligue um empreendimento ao estudo para marcar o lazer.');
        expect(screen.getByText('Ligue um empreendimento ao estudo para marcar o lazer.')).toBeTruthy();
        expect(svc.listCommonAreas).not.toHaveBeenCalled();
    });

    it('sem imagem, "Marcar lazer" pede a imagem; sem áreas Lazer, pede o cadastro', async () => {
        render(<Montado inicial={[{ id: 'v1', nome: '', imagem_url: '', pontos: [] }]} />);
        expect((screen.getByRole('button', { name: 'Marcar lazer' }) as HTMLButtonElement).title).toBe('Escolha a imagem da vista primeiro.');
        cleanup();
        svc.listCommonAreas.mockResolvedValue([{ id: 'g', name: 'Shaft', category: 'TECNICA', sort_order: 1 }]);
        render(<Montado inicial={[comImagem]} />);
        expect(await screen.findByText('Cadastre as áreas de lazer em Empreendimento › Áreas comuns.')).toBeTruthy();
        expect((screen.getByRole('button', { name: 'Marcar lazer' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('imagem enviada nesta edição e depois trocada é apagada do bucket', async () => {
        svc.enviarCapa.mockResolvedValue({ url: 'https://bucket/aerea.webp', path: 'org/oportunidades/capas/1-aerea.webp', tipo: 'IMAGEM' });
        const { container } = render(<Montado inicial={[{ id: 'v1', nome: '', imagem_url: '', pontos: [] }]} />);
        const arquivo = container.querySelector('input[type="file"][accept*=".webp"]') as HTMLInputElement;
        fireEvent.change(arquivo, { target: { files: [new File(['x'], 'aerea.webp', { type: 'image/webp' })] } });
        await waitFor(() => expect(atual[0].imagem_url).toBe('https://bucket/aerea.webp'));
        fireEvent.change(screen.getByLabelText('Imagem da vista 1'), { target: { value: 'https://x/fachada.jpg' } });
        expect(svc.apagarCapaEnviada).toHaveBeenCalledWith('org/oportunidades/capas/1-aerea.webp');
    });
    it('revisão final: envio demorado não desfaz o que foi digitado nem traz de volta vista tirada', async () => {
        let terminar!: (r: unknown) => void;
        svc.enviarCapa.mockImplementation(() => new Promise(r => { terminar = r; }));
        const { container } = render(<Montado inicial={[{ id: 'v1', nome: '', imagem_url: '', pontos: [] }, { id: 'v2', nome: 'B', imagem_url: '', pontos: [] }]} />);
        const arquivos = () => container.querySelectorAll('input[type="file"][accept*=".webp"]');
        fireEvent.change(arquivos()[0], { target: { files: [new File(['x'], 'a.webp', { type: 'image/webp' })] } });
        fireEvent.change(screen.getAllByLabelText('Nome da vista')[0], { target: { value: 'Vista aérea' } });
        terminar({ url: 'https://bucket/a.webp', path: 'org/a.webp', tipo: 'IMAGEM' });
        await waitFor(() => expect(atual[0].imagem_url).toBe('https://bucket/a.webp'));
        expect(atual[0].nome).toBe('Vista aérea');

        fireEvent.change(arquivos()[1], { target: { files: [new File(['x'], 'b.webp', { type: 'image/webp' })] } });
        fireEvent.click(screen.getByRole('button', { name: 'Tirar vista 2' }));
        terminar({ url: 'https://bucket/b.webp', path: 'org/b.webp', tipo: 'IMAGEM' });
        await waitFor(() => expect(svc.apagarCapaEnviada).toHaveBeenCalledWith('org/b.webp'));
        expect(atual.map(v => v.id)).toEqual(['v1']);
    });

    it('E3: sem empreendimento, "Marcar fachada" desligado com o motivo; sem torres, pede o cadastro', async () => {
        render(<Montado inicial={[comImagem]} empreendimentoId={null} />);
        const marcar = screen.getByRole('button', { name: 'Marcar fachada' }) as HTMLButtonElement;
        expect(marcar.disabled).toBe(true);
        expect(marcar.title).toBe('Ligue um empreendimento ao estudo para marcar a fachada.');
        expect(screen.getByText('Ligue um empreendimento ao estudo para marcar a fachada.')).toBeTruthy();
        cleanup();
        svc.listTowers.mockResolvedValue([]);
        render(<Montado inicial={[comImagem]} />);
        expect(await screen.findByText('Cadastre as torres em Empreendimento › Torres e Unidades.')).toBeTruthy();
        expect((screen.getByRole('button', { name: 'Marcar fachada' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('E3: "Marcar fachada" abre o editor da fachada e a fachada nova vai para a vista', async () => {
        render(<Montado inicial={[comImagem]} />);
        const marcar = screen.getByRole('button', { name: 'Marcar fachada' }) as HTMLButtonElement;
        await waitFor(() => expect(marcar.disabled).toBe(false));
        fireEvent.click(marcar);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar fachada' }));
        expect(atual[0].fachadas).toHaveLength(1);
        expect(atual[0].fachadas[0]).toMatchObject({ tower_id: 'tA', andar_de: 1, andar_ate: 1, colunas: 1, celulas: [['u1']] });
        expect(svc.listTowers).toHaveBeenCalledWith('emp1');
    });
});
