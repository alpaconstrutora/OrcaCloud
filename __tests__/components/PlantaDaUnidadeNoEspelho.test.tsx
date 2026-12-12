// @vitest-environment jsdom
/**
 * A PLANTA DA UNIDADE NOS PORTAIS (P1 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md): o seletor só com os
 * estilos que existem, os pinos valendo para todos os estilos, o cartão do cômodo com a foto do decorado de mesmo nome,
 * o selo de onde a planta veio e o Esc (o Modal escuta no `document`).
 */
import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PlantaDaUnidadeNoEspelho from '../../components/espelho3d/PlantaDaUnidadeNoEspelho';
import type { PlantaNaFicha } from '../../utils/espelhoPlantaDaTipologia';
import type { DecoradoDaFicha } from '../../utils/espelhoDecoradoDaTipologia';

const GERADA: PlantaNaFicha = {
    origem: 'PLANTA',
    estilos: { HUMANIZADA: 'https://x/h.png', TECNICA: 'https://x/t.png', COM_MEDIDAS: 'https://x/m.png' },
    pinos: [
        { x: 0.2, y: 0.3, nome: 'Sala', area_m2: 18.4 },
        { x: 0.7, y: 0.3, nome: 'Dormitório 1', area_m2: 9 },
        { x: 0.7, y: 0.8, nome: 'Banheiro', area_m2: 0 },
    ],
};
const DECORADO: DecoradoDaFicha = {
    imagens: [
        { url: 'https://x/passeio.mp4', titulo: 'Sala', origem: 'TOUR', tipo: 'VIDEO' },
        { url: 'https://x/sala.jpg', titulo: 'SALA', origem: 'ENVIADA', tipo: 'IMAGEM' },
        { url: 'https://x/dorm.jpg', titulo: 'Dormitório', origem: 'ENVIADA', tipo: 'IMAGEM' },
    ],
};

const montar = (planta: PlantaNaFicha = GERADA, onFechar = vi.fn()) => {
    render(<PlantaDaUnidadeNoEspelho planta={planta} titulo="Planta da tipologia Tipo 3" subtitulo="Unidade 101 · Torre A" decorado={DECORADO} onFechar={onFechar} />);
    return { dialogo: screen.getByRole('dialog'), onFechar };
};

describe('PlantaDaUnidadeNoEspelho', () => {
    it('humanizada EXTERNA (P1b): os pinos dela e o selo de ilustração; a técnica volta aos pinos e ao selo da gerada', () => {
        const externa: PlantaNaFicha = { ...GERADA, estilos: { ...GERADA.estilos, HUMANIZADA: 'https://x/render.jpg' }, humanizadaExterna: true, pinosDaHumanizada: [{ x: 0.5, y: 0.5, nome: 'Sala', area_m2: 18.4 }] };
        const { dialogo } = montar(externa);
        expect(within(dialogo).getByAltText('Planta da tipologia Tipo 3').getAttribute('src')).toBe('https://x/render.jpg');
        expect(within(dialogo).getAllByTestId('pino')).toHaveLength(1);
        expect(within(dialogo).getByTestId('planta-selo').textContent).toBe('Imagem ilustrativa');
        fireEvent.click(within(dialogo).getAllByTestId('pino')[0]);
        expect(within(dialogo).getByTestId('cartao-do-comodo')).toBeTruthy();
        // Trocar de estilo desmarca o cômodo (a lista pode ser outra).
        fireEvent.click(within(dialogo).getByRole('button', { name: 'Técnica' }));
        expect(within(dialogo).queryByTestId('cartao-do-comodo')).toBeNull();
        expect(within(dialogo).getAllByTestId('pino')).toHaveLength(3);
        expect(within(dialogo).getByTestId('planta-selo').textContent).toBe('Gerada do projeto · mobiliário ilustrativo');
    });

    it('humanizada externa SEM pinos: só a imagem nela; os outros estilos seguem com os pinos', () => {
        const { dialogo } = montar({ ...GERADA, humanizadaExterna: true, pinosDaHumanizada: [] });
        expect(within(dialogo).queryAllByTestId('pino')).toHaveLength(0);
        expect(within(dialogo).queryByRole('list', { name: 'Cômodos' })).toBeNull();
        fireEvent.click(within(dialogo).getByRole('button', { name: 'Com medidas' }));
        expect(within(dialogo).getAllByTestId('pino')).toHaveLength(3);
    });

    it('gerada pela Planta: abre na humanizada; trocar o estilo troca a imagem e mantém os pinos', () => {
        const { dialogo } = montar();
        const estilos = within(dialogo).getByRole('group', { name: 'Estilo da planta' });
        expect(within(estilos).getAllByRole('button').map((b) => b.textContent)).toEqual(['Humanizada', 'Técnica', 'Com medidas']);
        expect(within(dialogo).getByAltText('Planta da tipologia Tipo 3').getAttribute('src')).toBe('https://x/h.png');
        fireEvent.click(within(estilos).getByRole('button', { name: 'Técnica' }));
        expect(within(dialogo).getByAltText('Planta da tipologia Tipo 3 · Técnica').getAttribute('src')).toBe('https://x/t.png');
        expect(within(estilos).getByRole('button', { name: 'Técnica' }).getAttribute('aria-pressed')).toBe('true');
        expect(within(dialogo).getAllByTestId('pino')).toHaveLength(3);
        expect(within(dialogo).getByTestId('planta-selo').textContent).toBe('Gerada do projeto · mobiliário ilustrativo');
    });

    it('tocar no pino abre o cartão com o nome, a área e a foto do decorado de mesmo nome (nunca o vídeo)', () => {
        const { dialogo } = montar();
        fireEvent.click(within(dialogo).getAllByTestId('pino')[0]);
        const cartao = within(dialogo).getByTestId('cartao-do-comodo');
        expect(within(cartao).getByText('Sala')).toBeTruthy();
        expect(within(cartao).getByText('18,4 m²')).toBeTruthy();
        expect(within(cartao).getByAltText('Decorado: SALA').getAttribute('src')).toBe('https://x/sala.jpg');
    });

    it('a lista faz o mesmo que o pino; "Dormitório 1" acha a foto "Dormitório"; cômodo sem foto diz que não tem', () => {
        const { dialogo } = montar();
        const lista = within(dialogo).getByRole('list', { name: 'Cômodos' });
        fireEvent.click(within(lista).getByRole('button', { name: /Dormitório 1/ }));
        expect(within(within(dialogo).getByTestId('cartao-do-comodo')).getByAltText('Decorado: Dormitório')).toBeTruthy();
        fireEvent.click(within(lista).getByRole('button', { name: /Banheiro/ }));
        const cartao = within(dialogo).getByTestId('cartao-do-comodo');
        expect(within(cartao).getByText('Este cômodo não tem foto no decorado.')).toBeTruthy();
        expect(within(cartao).queryByText(/m²/)).toBeNull();
    });

    it('enviada à mão: só a imagem, sem seletor, sem pinos, com o selo de imagem ilustrativa', () => {
        const { dialogo } = montar({ origem: 'ENVIADA', estilos: { HUMANIZADA: 'https://x/h.png' }, pinos: [] });
        expect(within(dialogo).queryByRole('group', { name: 'Estilo da planta' })).toBeNull();
        expect(within(dialogo).queryAllByTestId('pino')).toHaveLength(0);
        expect(within(dialogo).getByAltText('Planta da tipologia Tipo 3').getAttribute('src')).toBe('https://x/h.png');
        expect(within(dialogo).getByTestId('planta-selo').textContent).toBe('Imagem ilustrativa');
    });

    it('Esc e o botão fecham', () => {
        const { dialogo, onFechar } = montar();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onFechar).toHaveBeenCalledTimes(1);
        fireEvent.click(within(dialogo).getByRole('button', { name: 'Fechar a planta' }));
        expect(onFechar).toHaveBeenCalledTimes(2);
    });
});
