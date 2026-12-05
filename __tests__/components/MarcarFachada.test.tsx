// @vitest-environment jsdom
/**
 * LANDING DA OPORTUNIDADE E3 (docs/planos/2026-12-05-oportunidade-landing-e3-plano.md, Task 4): o editor da fachada —
 * torre, andares e unidades por andar; os 4 cantos clicados no render; a grade pela ordem; trocar células.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import MarcarFachada from '../../components/investor/MarcarFachada';
import type { FachadaDaVista } from '../../utils/landingFachada';
import type { VistaDaLanding } from '../../utils/landingDaOportunidade';

const TORRES = [{ id: 'tA', nome: 'Torre A' }, { id: 'tB', nome: 'Torre B' }];
const un = (id: string, floor: number, sort_order: number, tower_id = 'tA') => ({ id, name: id, floor, sort_order, tower_id });
const UNIDADES = [
    un('002', 0, 0), un('004', 0, 0),
    un('104', 1, 0), un('103', 1, 0), un('101', 1, 0), un('102', 1, 0),
    un('303', 3, 12), un('304', 3, 13), un('301', 3, 14), un('302', 3, 15),
    un('b2', 1, 1, 'tB'), un('b1', 1, 0, 'tB'),
];
const VISTA: VistaDaLanding = { id: 'v1', nome: 'Fachada', imagem_url: 'https://x/f.jpg', pontos: [], fachadas: [] };

let fachadas: FachadaDaVista[] = [];
const Montado: React.FC<{ inicial?: FachadaDaVista[] }> = ({ inicial = [] }) => {
    const [fs, setFs] = React.useState(inicial);
    fachadas = fs;
    return <MarcarFachada vista={{ ...VISTA, fachadas: fs }} torres={TORRES} unidades={UNIDADES} onFachadas={f => { fachadas = f; setFs(f); }} />;
};

beforeEach(() => { fachadas = []; });
afterEach(cleanup);

/** A imagem da fachada tem 100 × 100 px na tela. */
function imagem() {
    const el = screen.getByTestId('imagem-da-fachada');
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
    return el;
}
const clicar = (x: number, y: number) => fireEvent.click(imagem(), { clientX: x, clientY: y });
const quatroCantos = () => { clicar(10, 10); clicar(90, 10); clicar(90, 90); clicar(10, 90); };
const valor = (rotulo: string) => (screen.getByLabelText(rotulo) as HTMLInputElement).value;

describe('MarcarFachada', () => {
    it('"Adicionar fachada" cria a fachada da 1ª torre com os andares e as unidades por andar dela', () => {
        render(<Montado />);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar fachada' }));
        expect(fachadas).toHaveLength(1);
        expect(fachadas[0]).toMatchObject({ tower_id: 'tA', andar_de: 0, andar_ate: 3, colunas: 4, cantos: [] });
        expect(valor('Do andar')).toBe('0');
        expect(valor('Até o andar')).toBe('3');
        expect(valor('Unidades por andar')).toBe('4');
    });

    it('os 4 cliques marcam os cantos, com o texto guiando; depois aparecem as células com a unidade', () => {
        render(<Montado />);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar fachada' }));
        expect(screen.getByText('Clique o canto superior esquerdo da fachada (1 de 4).')).toBeTruthy();
        clicar(10, 10);
        expect(screen.getByText('Clique o canto superior direito da fachada (2 de 4).')).toBeTruthy();
        clicar(90, 10);
        clicar(90, 90);
        expect(screen.getByText('Clique o canto inferior esquerdo da fachada (4 de 4).')).toBeTruthy();
        clicar(10, 90);
        expect(fachadas[0].cantos).toEqual([{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }]);
        expect(screen.getAllByRole('button', { name: /, posição / })).toHaveLength(16);
        expect(screen.getByRole('button', { name: '3º andar, posição 1: 303' })).toBeTruthy();
    });

    it('clicar numa unidade e depois noutra célula troca as duas', () => {
        render(<Montado />);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar fachada' }));
        quatroCantos();
        fireEvent.click(screen.getByRole('button', { name: '3º andar, posição 1: 303' }));
        fireEvent.click(screen.getByRole('button', { name: 'Térreo, posição 3: vazia' }));
        expect(fachadas[0].celulas[0][0]).toBeNull();
        expect(fachadas[0].celulas[3][2]).toBe('303');
        expect(screen.getByRole('button', { name: 'Térreo, posição 3: 303' })).toBeTruthy();
    });

    it('mudar as unidades por andar depois de uma troca refaz a grade pela ordem e avisa (RF 3)', () => {
        render(<Montado />);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar fachada' }));
        quatroCantos();
        fireEvent.click(screen.getByRole('button', { name: '3º andar, posição 1: 303' }));
        fireEvent.click(screen.getByRole('button', { name: 'Térreo, posição 3: vazia' }));
        fireEvent.change(screen.getByLabelText('Unidades por andar'), { target: { value: '2' } });
        expect(fachadas[0].colunas).toBe(2);
        expect(fachadas[0].celulas).toEqual([['303', '304'], [null, null], ['101', '102'], ['002', '004']]);
        expect(screen.getByText('As trocas desta fachada foram refeitas pela ordem.')).toBeTruthy();
    });

    it('escolher outra torre refaz a fachada com as unidades dela', () => {
        render(<Montado />);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar fachada' }));
        fireEvent.change(screen.getByLabelText('Torre'), { target: { value: 'tB' } });
        expect(fachadas[0]).toMatchObject({ tower_id: 'tB', andar_de: 1, andar_ate: 1, colunas: 2, celulas: [['b1', 'b2']] });
    });

    it('escolher um canto e clicar na imagem move só esse canto', () => {
        render(<Montado />);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar fachada' }));
        quatroCantos();
        fireEvent.click(screen.getByRole('button', { name: 'Canto superior direito' }));
        expect(screen.getByText('Clique na imagem para mover o canto superior direito.')).toBeTruthy();
        clicar(50, 50);
        expect(fachadas[0].cantos).toEqual([{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }]);
    });

    it('cantos que se cruzam: diz por quê e não desenha células (RF 2)', () => {
        const cruzada: FachadaDaVista = {
            id: 'f1', tower_id: 'tA', cantos: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 0, y: 1 }],
            andar_de: 1, andar_ate: 1, colunas: 2, celulas: [['101', '102']],
        };
        render(<Montado inicial={[cruzada]} />);
        expect(screen.getByText(/se cruzam: clique na ordem superior esquerdo/)).toBeTruthy();
        expect(screen.queryAllByRole('button', { name: /, posição / })).toHaveLength(0);
    });

    it('"Refazer cantos" limpa os cantos; "Tirar fachada" tira', () => {
        render(<Montado />);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar fachada' }));
        quatroCantos();
        fireEvent.click(screen.getByRole('button', { name: 'Refazer cantos' }));
        expect(fachadas[0].cantos).toEqual([]);
        fireEvent.click(screen.getByRole('button', { name: 'Tirar fachada' }));
        expect(fachadas).toEqual([]);
    });

    it('revisão final: "Até o andar" absurdo não trava — no máximo 200 andares, com aviso', () => {
        render(<Montado />);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar fachada' }));
        fireEvent.change(screen.getByLabelText('Até o andar'), { target: { value: '99999' } });
        expect(fachadas[0].celulas.length).toBeLessThanOrEqual(200);
        expect(fachadas[0].andar_ate - fachadas[0].andar_de + 1).toBe(fachadas[0].celulas.length);
        expect(screen.getByText('No máximo 200 andares por fachada.')).toBeTruthy();
    });

    it('revisão final: digitar não inverte os andares; faixa invertida diz por quê e não tem células', () => {
        render(<Montado />);
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar fachada' }));
        fireEvent.change(screen.getByLabelText('Até o andar'), { target: { value: '-1' } });
        expect(fachadas[0]).toMatchObject({ andar_de: 0, andar_ate: -1, celulas: [] });
        expect(valor('Do andar')).toBe('0');
        expect(valor('Até o andar')).toBe('-1');
        expect(screen.getByText('"Do andar" está acima de "Até o andar" na fachada 1 da vista "Fachada".')).toBeTruthy();
        fireEvent.change(screen.getByLabelText('Até o andar'), { target: { value: '3' } });
        expect(fachadas[0].celulas).toHaveLength(4);
    });

    it('revisão final: célula com unidade de outra torre aparece como tal no editor', () => {
        const f: FachadaDaVista = {
            id: 'f1', tower_id: 'tA', cantos: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
            andar_de: 1, andar_ate: 1, colunas: 2, celulas: [['101', 'b1']],
        };
        render(<Montado inicial={[f]} />);
        expect(screen.getByRole('button', { name: '1º andar, posição 2: unidade de outra torre' })).toBeTruthy();
    });
});
